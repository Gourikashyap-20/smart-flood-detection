/* ==========================================================================
 *  Smart Flood Detection & Road Safety Alert System
 *  Arduino Uno + HC-SR04 + 3 status LEDs
 * ==========================================================================
 *
 *  Hardware
 *  --------
 *    Arduino Uno
 *    HC-SR04 ultrasonic sensor  - mounted on an elevated pole beside the water
 *                                 channel, PERFECTLY HORIZONTAL, facing the
 *                                 water surface.
 *    Green / Yellow / Red LEDs  - duplicate the three physical water-level
 *                                 markings (Safe / Warning / Danger) so the
 *                                 model is readable from a distance.
 *
 *  Wiring (defaults, change the pin constants if you wired it differently)
 *  ------
 *    HC-SR04 VCC   -> 5V
 *    HC-SR04 GND   -> GND
 *    HC-SR04 TRIG  -> D9
 *    HC-SR04 ECHO  -> D10
 *    Green  LED    -> D5  (through a 220R resistor to GND)
 *    Yellow LED    -> D6  (through a 220R resistor to GND)
 *    Red    LED    -> D7  (through a 220R resistor to GND)
 *
 *  Serial protocol
 *  ---------------
 *    9600 baud, newline terminated JSON, one frame per reading:
 *
 *        {"distance":25.6}
 *
 *    The dashboard can also accept a bare number ("25.6") and an optional
 *    "waterLevel" field, but this sketch only ever reports the measured
 *    distance - the project never derives a water depth from an uncalibrated
 *    "tank height".
 *
 *    A missed echo is reported as {"distance":0}. The dashboard rejects that
 *    value and shows SENSOR ERROR instead of silently treating it as 0 cm.
 *
 *  Detection logic (distance based)
 *  --------------------------------
 *    The water surface gets CLOSER to the sensor as the level rises, so the
 *    measured distance DECREASES.
 *
 *        SAFE     distance >  WARNING_DISTANCE
 *        WARNING  WARNING_DISTANCE >= distance > DANGER_DISTANCE
 *        DANGER   distance <= DANGER_DISTANCE
 *
 *    The three thresholds below must match the values recorded in the
 *    dashboard's Settings -> Calibration screen (put the water on each physical
 *    marking and press "Record").
 * ========================================================================== */

#include <Arduino.h>

/* ------------------------------- configuration --------------------------- */

// Calibrated distance thresholds in centimetres (water on each marking).
const float SAFE_DISTANCE    = 60.0;   // green marking - top of the visual scale
const float WARNING_DISTANCE = 30.0;   // yellow marking
const float DANGER_DISTANCE  = 15.0;   // red marking

// HC-SR04 valid window. Readings outside it are treated as invalid.
const float MIN_VALID_CM = 2.0;
const float MAX_VALID_CM = 400.0;

// Milliseconds between frames. 500 ms keeps the dashboard smooth without
// hammering the sensor.
const unsigned long FRAME_INTERVAL_MS = 500;

// After this many failed reads in a row we report a "no echo" frame.
const uint8_t MAX_CONSECUTIVE_FAILURES = 3;

/* ---------------------------------- pins --------------------------------- */

const uint8_t TRIG_PIN     = 9;
const uint8_t ECHO_PIN     = 10;
const uint8_t LED_SAFE     = 5;   // green
const uint8_t LED_WARNING  = 6;   // yellow
const uint8_t LED_DANGER   = 7;   // red

/* --------------------------------- state --------------------------------- */

unsigned long lastFrameAt = 0;
uint8_t consecutiveFailures = 0;
int lastKnownLevel = -1;   // -1 unknown, 0 safe, 1 warning, 2 danger

enum Level { LEVEL_SAFE = 0, LEVEL_WARNING = 1, LEVEL_DANGER = 2 };

/* -------------------------------- functions ------------------------------ */

void setLeds(Level level) {
  digitalWrite(LED_SAFE,    level == LEVEL_SAFE    ? HIGH : LOW);
  digitalWrite(LED_WARNING, level == LEVEL_WARNING ? HIGH : LOW);
  digitalWrite(LED_DANGER,  level == LEVEL_DANGER  ? HIGH : LOW);
}

Level classify(float distance) {
  if (distance <= DANGER_DISTANCE)  return LEVEL_DANGER;
  if (distance <= WARNING_DISTANCE) return LEVEL_WARNING;
  return LEVEL_SAFE;
}

/** Single HC-SR04 measurement. Returns a negative value when no echo arrives. */
float readDistanceCm() {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(3);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  // ~30 ms corresponds to roughly 5 m; anything longer is a missed echo.
  unsigned long duration = pulseIn(ECHO_PIN, HIGH, 30000UL);
  if (duration == 0) return -1.0f;

  return (duration * 0.0343f) / 2.0f;
}

void sendFrame(float distance) {
  Serial.print(F("{\"distance\":"));
  Serial.print(distance, 2);
  Serial.println(F("}"));
}

void setup() {
  Serial.begin(9600);

  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(LED_SAFE, OUTPUT);
  pinMode(LED_WARNING, OUTPUT);
  pinMode(LED_DANGER, OUTPUT);

  digitalWrite(TRIG_PIN, LOW);
  setLeds(LEVEL_SAFE);

  // Give the sensor a moment to settle before the first frame.
  delay(100);
}

void loop() {
  if (millis() - lastFrameAt < FRAME_INTERVAL_MS) return;
  lastFrameAt = millis();

  float distance = readDistanceCm();

  if (distance < MIN_VALID_CM || distance > MAX_VALID_CM) {
    consecutiveFailures++;

    // Only report once the failure is persistent, so a single hiccup does not
    // flash SENSOR ERROR on the dashboard.
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      sendFrame(0.0);   // the dashboard treats 0 as "no echo", never as 0 cm
    }
    return;
  }

  consecutiveFailures = 0;

  Level level = classify(distance);
  if (level != lastKnownLevel) {
    lastKnownLevel = level;
    setLeds(level);
  }

  sendFrame(distance);
}
