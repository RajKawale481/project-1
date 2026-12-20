package com.espdesk.app;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ResolveInfo;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import android.webkit.JavascriptInterface;
import android.view.Gravity;
import android.view.View;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

public class MainActivity extends Activity {
    private static final String DASHBOARD = "http://10.0.2.2:8787/";
    private WebView browser;
    private LinearLayout errorPanel;
    private TextToSpeech speech;
    private volatile boolean speechReady;
    private String pendingExport;
    private static final int EXPORT_REQUEST = 42;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(16, 23, 39));
        getWindow().setNavigationBarColor(Color.rgb(16, 23, 39));
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(16, 23, 39));
        browser = new WebView(this);
        browser.setBackgroundColor(Color.rgb(16, 23, 39));
        browser.getSettings().setJavaScriptEnabled(true);
        speech = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS && speech != null && speech.getVoices() != null) {
                for (Voice voice : speech.getVoices()) {
                    if (voice.getLocale().getLanguage().equals("en") && !voice.isNetworkConnectionRequired()
                            && speech.setVoice(voice) == TextToSpeech.SUCCESS) {
                        speechReady = true;
                        break;
                    }
                }
            }
        });
        browser.addJavascriptInterface(new Object() {
            @JavascriptInterface public boolean speak(String message) {
                if (!speechReady || speech == null) return false;
                speech.speak(message, TextToSpeech.QUEUE_FLUSH, null, "espdesk");
                return true;
            }
        }, "DeskSpeech");
        browser.addJavascriptInterface(new Object() {
            @JavascriptInterface public String list() {
                JSONArray result = new JSONArray();
                for (ResolveInfo app : launcherApps()) {
                    try {
                        JSONObject entry = new JSONObject();
                        entry.put("name", app.loadLabel(getPackageManager()).toString());
                        entry.put("component", new ComponentName(app.activityInfo.packageName, app.activityInfo.name).flattenToString());
                        Drawable drawable = app.loadIcon(getPackageManager());
                        Bitmap bitmap = Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888);
                        Canvas canvas = new Canvas(bitmap);
                        drawable.setBounds(0, 0, 64, 64);
                        drawable.draw(canvas);
                        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
                        bitmap.compress(Bitmap.CompressFormat.PNG, 100, bytes);
                        entry.put("icon", Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP));
                        result.put(entry);
                    } catch (Exception ignored) { }
                }
                return result.toString();
            }
            @JavascriptInterface public void launch(String component) {
                runOnUiThread(() -> {
                    for (ResolveInfo app : launcherApps()) {
                        ComponentName name = new ComponentName(app.activityInfo.packageName, app.activityInfo.name);
                        if (name.flattenToString().equals(component)) {
                            try {
                                startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                                    .setComponent(name).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                            } catch (Exception ignored) { }
                            return;
                        }
                    }
                });
            }
        }, "AndroidLauncher");
        browser.addJavascriptInterface(new Object() {
            @JavascriptInterface public void save(String name, String content, String type) {
                runOnUiThread(() -> {
                    pendingExport = content;
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(type)
                        .putExtra(Intent.EXTRA_TITLE, name);
                    try { startActivityForResult(intent, EXPORT_REQUEST); }
                    catch (Exception ignored) { pendingExport = null; }
                });
            }
        }, "DeskFiles");
        browser.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !request.getUrl().toString().startsWith(DASHBOARD);
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) errorPanel.setVisibility(View.VISIBLE);
            }
        });
        root.addView(browser, new FrameLayout.LayoutParams(-1, -1));
        errorPanel = new LinearLayout(this);
        errorPanel.setOrientation(LinearLayout.VERTICAL);
        errorPanel.setGravity(Gravity.CENTER);
        errorPanel.setBackgroundColor(Color.rgb(16, 23, 39));
        errorPanel.setPadding(32, 32, 32, 32);
        TextView message = new TextView(this);
        message.setText("Start the ESPDesk bridge on your computer, then retry.");
        message.setTextColor(Color.WHITE);
        message.setTextSize(18);
        message.setGravity(Gravity.CENTER);
        errorPanel.addView(message);
        Button retry = new Button(this);
        retry.setText("Retry connection");
        retry.setOnClickListener(v -> { errorPanel.setVisibility(View.GONE); browser.loadUrl(DASHBOARD); });
        errorPanel.addView(retry);
        errorPanel.setVisibility(View.GONE);
        root.addView(errorPanel, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        browser.loadUrl(DASHBOARD);
    }

    private List<ResolveInfo> launcherApps() {
        return getPackageManager().queryIntentActivities(
            new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0);
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == EXPORT_REQUEST) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null && pendingExport != null) {
                try (OutputStream stream = getContentResolver().openOutputStream(data.getData())) {
                    if (stream != null) stream.write(pendingExport.getBytes(StandardCharsets.UTF_8));
                } catch (Exception ignored) { }
            }
            pendingExport = null;
        }
    }

    @Override public void onDestroy() {
        if (speech != null) { speech.stop(); speech.shutdown(); speech = null; }
        if (browser != null) browser.destroy();
        super.onDestroy();
    }
}
