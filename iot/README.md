# MediFlow IoT Firmware & Mosquitto MQTT Setup

## Hardware Wiring (ESP32 DevKit v1)
- **MAX30102 (Heart Rate & SpO2)**: SDA -> GPIO 21, SCL -> GPIO 22, VIN -> 3.3V, GND -> GND
- **DS18B20 (Temperature)**: DATA -> GPIO 4 (with 4.7kΩ pull-up resistor to 3.3V)
- **AD8232 (Optional ECG Prototype)**: OUTPUT -> GPIO 34, LO+ -> GPIO 35, LO- -> GPIO 33
- **Smart Bed Occupancy Sensor (FSR / IR)**: OUT -> GPIO 32

## Running Mosquitto Broker
```bash
mosquitto_passwd -c ./mosquitto/passwd mediflow_esp32
mosquitto -c ./mosquitto/mosquitto.conf
```

Set `MQTT_BROKER_URL=mqtt://localhost:1883`, `MQTT_USERNAME=mediflow_esp32`, and `MQTT_PASSWORD=...` in the backend `.env` so ESP32 MQTT payloads stream directly into `/api/iot` and Socket.IO!
