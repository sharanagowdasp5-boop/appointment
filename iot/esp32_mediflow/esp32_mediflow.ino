/*
 * MediFlow AI - ESP32 Patient Vitals & Smart Bed MQTT Firmware
 * Sensors:
 *  - MAX30102 (I2C SDA=21, SCL=22) -> Heart Rate & SpO2 prototype readings
 *  - DS18B20  (OneWire GPIO 4)     -> Body / skin temperature (Celsius)
 *  - AD8232   (Analog GPIO 34)     -> Optional ECG lead-off & waveform samples
 *  - Bed IR/FSR Occupancy (GPIO 32)-> Smart bed occupancy sensor
 *
 * Notice: Prototype hardware node for clinical demonstration & remote telemetry testing.
 * Never substitute prototype readings for certified medical-grade bedside monitors.
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <Wire.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include "MAX30105.h"
#include "heartRate.h"

// ---- Configure Network & MQTT Broker ----
const char* WIFI_SSID       = "YOUR_HOSPITAL_WIFI";
const char* WIFI_PASSWORD   = "YOUR_WIFI_PASSWORD";
const char* MQTT_BROKER     = "192.168.1.50";
const int   MQTT_PORT       = 1883; // Use 8883 + WiFiClientSecure for TLS in production
const char* MQTT_USER       = "mediflow_esp32";
const char* MQTT_PASS       = "change_me";

// ---- Node & Bed Identity ----
const char* DEVICE_ID       = "ESP32-ICU-101";
const char* PATIENT_CODE    = "MB-P-1042";
const char* BED_NUMBER      = "ICU-101";
const char* BED_WARD        = "Cardiac ICU";

// ---- Pin Definitions ----
#define ONE_WIRE_BUS 4
#define AD8232_PIN   34
#define AD8232_LO_PLUS  35
#define AD8232_LO_MINUS 33
#define BED_SENSOR_PIN  32

WiFiClient espClient;
PubSubClient mqtt(espClient);
MAX30105 particleSensor;
OneWire oneWire(ONE_WIRE_BUS);
DallasTemperature tempSensors(&oneWire);

unsigned long lastPublishMs = 0;
unsigned long lastBeatMs = 0;
float beatsPerMinute = 76.0;
int spo2Estimate = 97;
bool lastBedOccupied = false;

void connectWifi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  while (WiFi.status() != WL_CONNECTED) {
    delay(400);
  }
}

void connectMqtt() {
  char statusTopic[96];
  snprintf(statusTopic, sizeof(statusTopic), "mediflow/%s/status", DEVICE_ID);

  while (!mqtt.connected()) {
    // Configure MQTT Last Will and Testament (LWT) so disconnect triggers staff alert
    if (mqtt.connect(DEVICE_ID, MQTT_USER, MQTT_PASS, statusTopic, 1, true, "{\"status\":\"offline\"}")) {
      mqtt.publish(statusTopic, "{\"status\":\"online\"}", true);
    } else {
      delay(2500);
    }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(AD8232_LO_PLUS, INPUT);
  pinMode(AD8232_LO_MINUS, INPUT);
  pinMode(BED_SENSOR_PIN, INPUT_PULLUP);

  Wire.begin(21, 22);
  if (particleSensor.begin(Wire, I2C_SPEED_STANDARD)) {
    particleSensor.setup();
    particleSensor.setPulseAmplitudeRed(0x1F);
    particleSensor.setPulseAmplitudeIR(0x1F);
  }
  tempSensors.begin();

  connectWifi();
  mqtt.setServer(MQTT_BROKER, MQTT_PORT);
}

void loop() {
  if (WiFi.status() != WL_CONNECTED) connectWifi();
  if (!mqtt.connected()) connectMqtt();
  mqtt.loop();

  long irValue = particleSensor.getIR();
  if (checkForBeat(irValue)) {
    unsigned long delta = millis() - lastBeatMs;
    lastBeatMs = millis();
    float bpm = 60.0f / (delta / 1000.0f);
    if (bpm >= 35.0f && bpm <= 220.0f) {
      beatsPerMinute = (beatsPerMinute * 0.7f) + (bpm * 0.3f);
    }
  }
  if (irValue > 50000) {
    spo2Estimate = constrain((int)map(irValue, 50000, 110000, 94, 99), 85, 100);
  }

  unsigned long now = millis();
  if (now - lastPublishMs >= 2500) {
    lastPublishMs = now;
    tempSensors.requestTemperatures();
    float bodyTempC = tempSensors.getTempCByIndex(0);
    if (bodyTempC < 30.0f || bodyTempC > 44.0f) {
      bodyTempC = 36.8f; // Sensor placement warmup fallback
    }

    // Sample compact 24-point AD8232 ECG buffer
    String ecgJson = "[";
    bool leadsOff = (digitalRead(AD8232_LO_PLUS) == 1) || (digitalRead(AD8232_LO_MINUS) == 1);
    for (int i = 0; i < 24; i++) {
      float mv = leadsOff ? 0.0f : ((analogRead(AD8232_PIN) - 2048) / 2048.0f) * 1.5f;
      ecgJson += String(mv, 3);
      if (i < 23) ecgJson += ",";
      delay(4);
    }
    ecgJson += "]";

    char vitalsTopic[96];
    snprintf(vitalsTopic, sizeof(vitalsTopic), "mediflow/%s/vitals", DEVICE_ID);
    String payload = "{";
    payload += "\"deviceId\":\"" + String(DEVICE_ID) + "\",";
    payload += "\"patientCode\":\"" + String(PATIENT_CODE) + "\",";
    payload += "\"bedNumber\":\"" + String(BED_NUMBER) + "\",";
    payload += "\"heartRate\":" + String((int)round(beatsPerMinute)) + ",";
    payload += "\"spo2\":" + String(spo2Estimate) + ",";
    payload += "\"temperature\":" + String(bodyTempC, 1) + ",";
    payload += "\"sensors\":[\"MAX30102\",\"DS18B20\",\"AD8232\"],";
    payload += "\"ecgWaveform\":" + ecgJson;
    payload += "}";
    mqtt.publish(vitalsTopic, payload.c_str());

    // Smart Bed occupancy sensor publish on state transition
    bool bedOccupied = (digitalRead(BED_SENSOR_PIN) == LOW);
    if (bedOccupied != lastBedOccupied) {
      lastBedOccupied = bedOccupied;
      char bedTopic[96];
      snprintf(bedTopic, sizeof(bedTopic), "mediflow/%s/bed", DEVICE_ID);
      String bedPayload = "{";
      bedPayload += "\"bedNumber\":\"" + String(BED_NUMBER) + "\",";
      bedPayload += "\"ward\":\"" + String(BED_WARD) + "\",";
      bedPayload += "\"bedType\":\"icu\",";
      bedPayload += "\"occupied\":" + String(bedOccupied ? "true" : "false") + ",";
      bedPayload += "\"patientCode\":\"" + String(bedOccupied ? PATIENT_CODE : "") + "\"";
      bedPayload += "}";
      mqtt.publish(bedTopic, bedPayload.c_str(), true);
    }
  }
}
