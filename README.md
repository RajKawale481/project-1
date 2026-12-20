# ESPDesk

An Android-style workspace backed by an ESP32 connected to a Windows computer over USB. The project includes a desktop browser dashboard, an Android emulator app, ESP32 firmware, and a local USB bridge.

## What works

- Home screen, searchable app drawer, app icons and navigation
- Notes, tasks, text files with export, calculator, clock and countdown
- Assistant commands for opening apps, saving notes, reading the time and controlling the board LED
- Local speech output when a suitable English voice is installed
- Device information, flash filesystem usage and LED control
- Light and dark themes, speech preference and workspace backup export
- Android app shell lists and opens launcher apps installed on the emulator

Workspace notes, tasks, files and preferences are saved in the ESP32's LittleFS partition. The computer serves the interface and relays USB messages. Android apps themselves remain installed on Android. The ESP32 does not run Android or arbitrary Android APKs. This project provides a workspace and launcher, with a 20 KB workspace data limit.

## Try the dashboard without hardware

Install Node.js 18 or later. From PowerShell in the project folder run

```powershell
node server.js --demo
```

Open [http://localhost:8787](http://localhost:8787). Demo data is saved in `.demo-state.json` on the computer. Demo mode does not access an ESP32.

## Connect an ESP32

1. Install Arduino IDE and the **esp32** board package by Espressif Systems. Select your board and a partition scheme with a filesystem partition.
2. Open `firmware/ESPDesk/ESPDesk.ino` and upload it to the board. LittleFS is included with the ESP32 board package. The firmware mounts LittleFS at startup and formats it if mounting fails. Back up any existing filesystem data before uploading or changing partitions.
3. Close the Arduino Serial Monitor so the bridge can use the USB serial port. Find the board's COM number in Arduino IDE or Windows Device Manager.
4. Run the bridge, replacing `COM3` with your board's port.

```powershell
node server.js --port COM3
```

5. Open [http://localhost:8787](http://localhost:8787). Create a note, then restart the bridge and reload the page to verify persistence.

The bridge uses Windows PowerShell's serial port support. If your organization's PowerShell policy prevents running `serial.ps1`, use an approved environment or ask your administrator about running the script. Only one program can use the serial port at a time.

The LED control uses the board's `LED_BUILTIN` definition when present. If your board needs a different GPIO, set `DESK_LED_PIN` at the top of the sketch to the board's onboard LED pin before uploading. Some boards have no controllable onboard LED or use an addressable RGB LED that this simple digital output does not support.

## Run the Android app

The Android app is designed for an **Android Studio emulator on the same computer as the USB bridge**. Its WebView opens the host bridge through the emulator's `10.0.2.2` address. The same ESP32 stays connected to the computer.

1. Open the `android` folder in Android Studio. Install Android SDK 35 and JDK 17 if prompted. The project uses Android Gradle Plugin 8.7.3 with Gradle 8.9.
2. Start the bridge in demo or hardware mode as described above.
3. Create and start an Android emulator, then run the **app** configuration. If the bridge was started later, tap **Retry connection** in ESPDesk.
4. Open **All apps** to search workspace apps and the emulator's launchable Android apps. The Assistant can read responses using an installed local English text-to-speech voice.

For a command-line build with Gradle 8.9 installed, run `gradle -p android assembleDebug`. The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`.

The included Android shell targets the emulator. A physical phone cannot use the emulator's host address. The browser dashboard runs directly on the computer.

## Project structure

| Path | Purpose |
| --- | --- |
| `web/` | Dashboard interface and workspace apps |
| `server.js` | Local HTTP server and device bridge |
| `serial.ps1` | Windows USB serial transport |
| `firmware/ESPDesk/` | ESP32 sketch and LittleFS storage |
| `android/` | Android app shell, launcher and speech integration |
| `tests/` | Automated demo bridge test |

## Checks and troubleshooting

```powershell
node --test tests/bridge.test.js
```

The test uses port 8787, so stop the running bridge first. It checks the demo API, persistence and dashboard delivery.

- **Offline:** Check the COM number, USB data cable and serial monitor. Restart the bridge after reconnecting the board, then reload the dashboard.
- **Filesystem error:** Check the selected ESP32 partition scheme. Formatting a filesystem erases its contents.
- **Storage full:** Export and remove older notes or files. The workspace is limited to 20 KB of UTF-8 JSON, including metadata.
- **No speech:** Install a local English text-to-speech voice on Android or the computer. Browser voice availability depends on the browser and operating system.
- **Countdown:** Alerts run while the dashboard is open.

The desktop bridge listens on the computer's loopback interface. It is intended for a single local workspace. Avoid editing the same workspace in multiple open dashboard windows because each save writes the entire workspace.

## Publish a hosted demo

The hosted version is a browser-only demo. Its workspace is saved in the visitor's browser. It cannot access the USB-connected ESP32.

## Publish a Vercel demo

The included `vercel.json` builds the same static demo in `dist`. Import the project into Vercel with the project root as the Root Directory and **Other** as the framework preset. Deploy the updated files, including `vercel.json` and `scripts/`. The hosted demo saves data in the visitor's browser.

## Publish a Netlify demo

For a manual deploy, run `node scripts/build-netlify.js` in the project folder. In Netlify, open your project, go to **Deploys**, and drag the generated `dist` folder into the manual deploy area. The folder contains `index.html` at its top level.

For a Git-connected deploy, commit the project including `netlify.toml` and `scripts/`. The configuration builds the demo and publishes `dist`. The local USB bridge remains available through `node server.js --port COM3`.
