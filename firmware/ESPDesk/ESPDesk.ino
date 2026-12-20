#include <Arduino.h>
#include <LittleFS.h>

// Set this to your board's onboard LED GPIO if it has one.
#ifndef DESK_LED_PIN
#ifdef LED_BUILTIN
#define DESK_LED_PIN LED_BUILTIN
#else
#define DESK_LED_PIN -1
#endif
#endif

static const char *STATE = "/desk.json";
static const char *TEMP = "/desk.tmp";
static const size_t MAX_BYTES = 20000;
static String line;
static bool mounted = false;
static bool overflowed = false;

int nibble(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

void handleCommand(const String &cmd) {
  if (cmd == "INFO") {
    Serial.printf("INFO {\"chip\":\"%s\",\"flash\":%u,\"heap\":%u,\"used\":%u,\"total\":%u,\"led\":%s}\n",
      ESP.getChipModel(), (unsigned)ESP.getFlashChipSize(), (unsigned)ESP.getFreeHeap(),
      mounted ? (unsigned)LittleFS.usedBytes() : 0, mounted ? (unsigned)LittleFS.totalBytes() : 0,
      DESK_LED_PIN >= 0 ? "true" : "false");
  } else if (cmd == "GET") {
    if (!mounted) { Serial.println("ERR filesystem"); return; }
    File file = LittleFS.open(STATE, "r");
    Serial.print("DATA ");
    const char *digits = "0123456789abcdef";
    if (file) {
      while (file.available()) {
        uint8_t b = file.read();
        Serial.write(digits[b >> 4]);
        Serial.write(digits[b & 15]);
      }
      file.close();
    }
    Serial.println();
  } else if (cmd.startsWith("SET ")) {
    size_t n = cmd.length() - 4;
    if (!mounted || n % 2 || n / 2 > MAX_BYTES) { Serial.println("ERR size"); return; }
    for (size_t i = 4; i < cmd.length(); i++) {
      if (nibble(cmd[i]) < 0) { Serial.println("ERR hex"); return; }
    }
    File file = LittleFS.open(TEMP, "w");
    if (!file) { Serial.println("ERR open"); return; }
    bool ok = true;
    for (size_t i = 4; i < cmd.length(); i += 2) {
      if (file.write((uint8_t)((nibble(cmd[i]) << 4) | nibble(cmd[i + 1]))) != 1) { ok = false; break; }
    }
    file.close();
    // LittleFS rename replaces the destination atomically.
    if (!ok || !LittleFS.rename(TEMP, STATE)) { LittleFS.remove(TEMP); Serial.println("ERR write"); return; }
    Serial.println("OK");
  } else if (cmd == "LED 0" || cmd == "LED 1") {
    if (DESK_LED_PIN < 0) { Serial.println("ERR no LED configured"); return; }
    digitalWrite(DESK_LED_PIN, cmd == "LED 1" ? HIGH : LOW);
    Serial.println("OK");
  } else {
    Serial.println("ERR unknown command");
  }
}

void setup() {
  Serial.begin(115200);
  mounted = LittleFS.begin(true);
  if (DESK_LED_PIN >= 0) { pinMode(DESK_LED_PIN, OUTPUT); digitalWrite(DESK_LED_PIN, LOW); }
  line.reserve(MAX_BYTES * 2 + 4);
}

void loop() {
  while (Serial.available()) {
    char c = Serial.read();
    if (c == '\n') {
      if (overflowed) Serial.println("ERR overflow");
      else handleCommand(line);
      line = "";
      overflowed = false;
    } else if (c != '\r' && !overflowed) {
      if (line.length() >= MAX_BYTES * 2 + 4) overflowed = true;
      else line += c;
    }
  }
  delay(1);
}
