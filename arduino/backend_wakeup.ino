/**
 * Backend Wake-up Firmware for Smart Flood Detection
 * 
 * Purpose: Wake up Render backend after 15-minute sleep timeout
 * 
 * Features:
 * - Automatically wakes up Render backend before sending data
 * - Handles initial timeout (backend asleep)
 * - Retries with configurable delays
 * - Confirms backend is fully awake with two successful pings
 * - Returns status: ALREADY_AWAKE, WOKEN_UP, or FAILED
 * - Works with ESP8266 and ESP32
 * 
 * Usage:
 * 1. Set your WiFi credentials
 * 2. Set your Render backend URL
 * 3. Call wakeBackend() before any API calls
 * 
 * Render free tier sleeps after 15 minutes of inactivity and takes ~1 minute to wake up.
 * This firmware handles the wake-up sequence and confirms the backend is ready.
 */

#include <ESP8266WiFi.h>  // For ESP8266
// #include <WiFi.h>     // For ESP32 (uncomment and comment above)

// ===================================================================
// CONFIGURATION - Update these values
// ===================================================================

const char* ssid = "YOUR_WIFI_SSID";
const char* password = "YOUR_WIFI_PASSWORD";
const char* backendUrl = "smart-flood-detection-83ow.onrender.com";

// ===================================================================
// WAKE-UP CONFIGURATION
// ===================================================================

const int WAKEUP_RETRIES = 15;        // Maximum number of retry attempts
const int WAKEUP_DELAY_MS = 4000;     // Delay between retries (ms)
const int TIMEOUT_MS = 10000;         // HTTP connection timeout (ms)
const int CONFIRMATION_DELAY = 1000;  // Delay after first success to confirm (ms)

// ===================================================================
// BACKEND STATUS ENUM
// ===================================================================

enum BackendStatus {
  BACKEND_ALREADY_AWAKE,  // Backend was already awake
  BACKEND_WOKEN_UP,       // Backend had to be woken up
  BACKEND_FAILED          // Failed to wake backend
};

// ===================================================================
// GLOBAL VARIABLES
// ===================================================================

WiFiClient client;

// ===================================================================
// WAKE BACKEND - Blocks until backend is confirmed awake or retries exhausted
// 
// Returns: BackendStatus enum value:
//   BACKEND_ALREADY_AWAKE - Backend was already awake
//   BACKEND_WOKEN_UP - Backend was asleep and successfully woken
//   BACKEND_FAILED - Failed to wake backend after maximum retries
// ===================================================================
BackendStatus wakeBackend() {
  Serial.println("🔍 Checking backend status...");

  // First, check if backend is already awake
  if (makeRequest("/api/health")) {
    Serial.println("✅ Backend already awake!");
    return BACKEND_ALREADY_AWAKE;
  }

  // Backend is asleep - need to wake it up
  Serial.println("🛌 Backend asleep - waking up...");

  int retryCount = 0;

  while (retryCount < WAKEUP_RETRIES) {
    retryCount++;
    Serial.print("⏳ Attempt ");
    Serial.print(retryCount);
    Serial.print("/");
    Serial.print(WAKEUP_RETRIES);
    Serial.println("...");

    if (makeRequest("/api/health")) {
      // Success! But wait a bit to confirm it's fully awake
      Serial.println("✅ Initial response received");
      delay(CONFIRMATION_DELAY);

      // Send second request to confirm
      if (makeRequest("/api/health")) {
        Serial.println("✅ Backend fully awake!");
        return BACKEND_WOKEN_UP;
      } else {
        Serial.println("⚠️  First response succeeded but confirmation failed, retrying...");
      }
    }

    if (retryCount < WAKEUP_RETRIES) {
      delay(WAKEUP_DELAY_MS);
    }
  }

  Serial.println("❌ Failed to wake backend after maximum retries");
  return BACKEND_FAILED;
}

// ===================================================================
// Make HTTP GET request to backend
// 
// path: API endpoint path (e.g., "/api/health")
// Returns: true if HTTP 200 response received, false otherwise
// ===================================================================
bool makeRequest(const char* path) {
  if (!client.connect(backendUrl, 443)) {
    Serial.println("  ❌ Connection failed");
    client.stop();
    return false;
  }

  // Send HTTP request
  client.print(String("GET ") + path + " HTTP/1.1\r\n" +
               "Host: " + backendUrl + "\r\n" +
               "Connection: close\r\n\r\n");

  // Wait for response with timeout
  unsigned long startTime = millis();
  while (client.connected() && millis() - startTime < TIMEOUT_MS) {
    if (client.available()) {
      String response = client.readStringUntil('\n');
      if (response.startsWith("HTTP/1.1 200")) {
        client.stop();
        return true;
      }
      // Read rest of headers to clear buffer
      while (client.available()) {
        client.read();
      }
    }
    delay(10);
  }

  client.stop();
  return false;
}

// ===================================================================
// Helper function to get status as human-readable string
// ===================================================================
const char* getStatusString(BackendStatus status) {
  switch (status) {
    case BACKEND_ALREADY_AWAKE:
      return "Already awake";
    case BACKEND_WOKEN_UP:
      return "Woken up";
    case BACKEND_FAILED:
      return "Failed";
    default:
      return "Unknown";
  }
}

// ===================================================================
// SETUP - Runs once at startup
// ===================================================================
void setup() {
  Serial.begin(115200);
  delay(2000);

  Serial.println("🚀 Starting Backend Wake-up Firmware");

  // Connect to WiFi
  Serial.print("📶 Connecting to WiFi ");
  WiFi.begin(ssid, password);

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println(" ✅ Connected!");
  Serial.print("📡 IP: ");
  Serial.println(WiFi.localIP());

  // Check backend status
  BackendStatus status = wakeBackend();
  Serial.print("📊 Backend status: ");
  Serial.println(getStatusString(status));
}

// ===================================================================
// LOOP - Example usage with error handling
// ===================================================================
void loop() {
  // Wake up backend before sending data
  BackendStatus status = wakeBackend();
  
  if (status == BACKEND_ALREADY_AWAKE || status == BACKEND_WOKEN_UP) {
    // Backend is ready - safe to send actual sensor data
    // Example: sendSensorDataToBackend(yourDistanceValue);
    Serial.print("🎯 Backend is ready (");
    Serial.print(getStatusString(status));
    Serial.println(") - Ready to send sensor data!");
  } else {
    Serial.println("⚠️  Cannot proceed - backend unavailable");
  }

  delay(60000); // Wait 1 minute before next cycle
}
