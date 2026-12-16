import mqtt from "mqtt";
import { z } from "zod";
import {
  appendVitalReading,
  buildSimulatedWaveform,
  createOrUpdateAlert,
  getAllDevices,
  getDevice,
  getSmartBeds,
  isSimulatorEnabled,
  upsertDevice,
  upsertSmartBed,
} from "./mediflow-store.js";

const vitalsPayloadSchema = z.object({
  deviceId: z.string().trim().min(2).max(80).optional(),
  patientCode: z.string().trim().max(60).optional(),
  bedNumber: z.string().trim().max(40).optional(),
  heartRate: z.number().min(20).max(260),
  spo2: z.number().min(40).max(100),
  temperature: z.number().min(30).max(45),
  ecgWaveform: z.array(z.number().min(-5).max(5)).max(128).optional(),
  sensors: z.array(z.string().trim().max(32)).max(8).optional(),
  firmwareVersion: z.string().trim().max(40).optional(),
});

const bedPayloadSchema = z.object({
  bedNumber: z.string().trim().min(1).max(40),
  ward: z.string().trim().max(80).optional(),
  bedType: z.enum(["general", "icu", "emergency", "maternity", "pediatric"]).optional(),
  occupied: z.boolean(),
  sensorId: z.string().trim().max(80).optional(),
  patientCode: z.string().trim().max(60).optional(),
});

let mqttClient = null;
let mqttConnected = false;
let simulatorTimer = null;
let watchdogTimer = null;
let ioRef = null;

function broadcastIotEvent(event, payload) {
  if (!ioRef) return;
  ioRef.to("staff").emit(event, payload);
  if (payload?.device) {
    ioRef.to("iot-monitoring").emit(event, {
      ...payload,
      device: { ...payload.device, patientName: "Protected Patient" },
    });
  } else {
    ioRef.to("iot-monitoring").emit(event, payload);
  }
}

export async function processVitalsTelemetry(rawPayload, { dataSource = "esp32_mqtt" } = {}) {
  const parsed = vitalsPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new Error(`Invalid IoT vital payload: ${parsed.error.issues.map((i) => i.message).join(", ")}`);
  }
  const data = parsed.data;
  const deviceId = data.deviceId || "ESP32-UNKNOWN";
  const existingDevice = getDevice(deviceId);
  const now = new Date();

  const device = await upsertDevice({
    deviceId,
    label: existingDevice?.label || `${deviceId} Clinical Node`,
    patientCode: data.patientCode || existingDevice?.patientCode || "UNASSIGNED",
    bedNumber: data.bedNumber || existingDevice?.bedNumber || "UNASSIGNED",
    sensors: data.sensors?.length ? data.sensors : (existingDevice?.sensors || ["MAX30102", "DS18B20"]),
    firmwareVersion: data.firmwareVersion || existingDevice?.firmwareVersion || "esp32-mqtt",
    status: "online",
    dataSource,
    lastSeenAt: now,
  });

  const reading = await appendVitalReading({
    deviceId: device.deviceId,
    patientCode: device.patientCode,
    bedNumber: device.bedNumber,
    heartRate: Math.round(data.heartRate),
    spo2: Math.round(data.spo2),
    temperature: Number(data.temperature.toFixed(1)),
    ecgWaveform: data.ecgWaveform || [],
    dataSource,
    recordedAt: now.toISOString(),
  });

  broadcastIotEvent("iot:vitals", { device, reading });

  const thresholds = device.thresholds || { heartRateMin: 50, heartRateMax: 120, spo2Min: 92, temperatureMax: 38.0 };
  const checks = [];
  if (reading.heartRate < thresholds.heartRateMin) {
    checks.push({
      metric: "heartRate",
      severity: reading.heartRate < thresholds.heartRateMin - 8 ? "critical" : "warning",
      value: reading.heartRate,
      threshold: thresholds.heartRateMin,
      message: `Low heart rate (${reading.heartRate} bpm < ${thresholds.heartRateMin} bpm threshold)`,
    });
  } else if (reading.heartRate > thresholds.heartRateMax) {
    checks.push({
      metric: "heartRate",
      severity: reading.heartRate > thresholds.heartRateMax + 15 ? "critical" : "warning",
      value: reading.heartRate,
      threshold: thresholds.heartRateMax,
      message: `Elevated heart rate (${reading.heartRate} bpm > ${thresholds.heartRateMax} bpm threshold)`,
    });
  }
  if (reading.spo2 < thresholds.spo2Min) {
    checks.push({
      metric: "spo2",
      severity: reading.spo2 < 88 ? "critical" : "warning",
      value: reading.spo2,
      threshold: thresholds.spo2Min,
      message: `Low SpO2 saturation (${reading.spo2}% < ${thresholds.spo2Min}% threshold)`,
    });
  }
  if (reading.temperature > thresholds.temperatureMax) {
    checks.push({
      metric: "temperature",
      severity: reading.temperature > 39.2 ? "critical" : "warning",
      value: reading.temperature,
      threshold: thresholds.temperatureMax,
      message: `Elevated temperature (${reading.temperature}°C > ${thresholds.temperatureMax}°C threshold)`,
    });
  }

  for (const check of checks) {
    const { alert, isNew } = await createOrUpdateAlert({
      deviceId: device.deviceId,
      patientCode: device.patientCode,
      severity: check.severity,
      metric: check.metric,
      value: check.value,
      threshold: check.threshold,
      message: check.message,
      dataSource,
    });
    if (isNew) broadcastIotEvent("iot:alert", { alert });
  }

  return { device, reading };
}

export async function processSmartBedTelemetry(rawPayload, { dataSource = "esp32_mqtt" } = {}) {
  const parsed = bedPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new Error(`Invalid bed sensor payload: ${parsed.error.issues.map((i) => i.message).join(", ")}`);
  }
  const bed = await upsertSmartBed({ ...parsed.data, dataSource });
  broadcastIotEvent("bed:telemetry", { bed, beds: getSmartBeds() });
  return bed;
}

async function runSimulatedStep() {
  if (!isSimulatorEnabled()) return;
  const devices = getAllDevices().filter((d) => d.dataSource === "simulated");
  for (const device of devices) {
    const baseHr = device.deviceId.includes("ICU") ? 82 : device.deviceId.includes("ER") ? 96 : 74;
    const baseSpo2 = device.deviceId.includes("ER") ? 94 : 97;
    const baseTemp = device.deviceId.includes("ER") ? 37.6 : 36.8;
    const spike = Math.random() < 0.08;
    const heartRate = spike ? baseHr + 34 : baseHr + Math.round((Math.random() - 0.5) * 10);
    const spo2 = spike ? Math.max(89, baseSpo2 - 5) : Math.min(100, baseSpo2 + Math.round((Math.random() - 0.4) * 2));
    const temperature = Number((baseTemp + (spike ? 0.9 : (Math.random() - 0.5) * 0.3)).toFixed(1));
    await processVitalsTelemetry({
      deviceId: device.deviceId,
      patientCode: device.patientCode,
      bedNumber: device.bedNumber,
      heartRate,
      spo2,
      temperature,
      ecgWaveform: device.sensors?.includes("AD8232") ? buildSimulatedWaveform(heartRate) : [],
      sensors: device.sensors,
    }, { dataSource: "simulated" });
  }
}

async function checkConnectivityWatchdog() {
  const now = Date.now();
  const devices = getAllDevices();
  for (const device of devices) {
    if (device.dataSource === "simulated" && isSimulatorEnabled()) continue;
    const lastSeen = new Date(device.lastSeenAt || 0).getTime();
    if (device.status === "online" && now - lastSeen > 25000) {
      const updated = await upsertDevice({ ...device, status: "offline" });
      broadcastIotEvent("iot:device-status", { device: updated });
      const { alert, isNew } = await createOrUpdateAlert({
        deviceId: device.deviceId,
        patientCode: device.patientCode,
        severity: "critical",
        metric: "connectivity",
        value: Math.round((now - lastSeen) / 1000),
        threshold: 25,
        message: `Sensor node ${device.deviceId} disconnected (no telemetry for >25s).`,
        dataSource: device.dataSource,
      });
      if (isNew) broadcastIotEvent("iot:alert", { alert });
    }
  }
}

export function getMqttStatus() {
  return {
    brokerConfigured: Boolean(process.env.MQTT_BROKER_URL?.trim()),
    brokerConnected: mqttConnected,
    simulatorEnabled: isSimulatorEnabled(),
  };
}

export function startIotServices(io) {
  ioRef = io;
  const brokerUrl = process.env.MQTT_BROKER_URL?.trim();

  if (brokerUrl && !mqttClient) {
    try {
      mqttClient = mqtt.connect(brokerUrl, {
        username: process.env.MQTT_USERNAME || undefined,
        password: process.env.MQTT_PASSWORD || undefined,
        reconnectPeriod: 5000,
        connectTimeout: 8000,
      });
      mqttClient.on("connect", () => {
        mqttConnected = true;
        console.log("[MediFlow IoT] Connected to MQTT broker:", brokerUrl);
        mqttClient.subscribe(["mediflow/+/vitals", "mediflow/+/bed", "mediflow/+/status"]);
      });
      mqttClient.on("close", () => { mqttConnected = false; });
      mqttClient.on("error", (err) => {
        mqttConnected = false;
        console.warn("[MediFlow IoT] MQTT connection warning:", err?.message);
      });
      mqttClient.on("message", async (topic, payloadBuffer) => {
        try {
          const parts = topic.split("/");
          if (parts.length !== 3 || parts[0] !== "mediflow") return;
          const [, deviceIdFromTopic, channel] = parts;
          const payload = JSON.parse(payloadBuffer.toString("utf8"));
          if (channel === "vitals") {
            await processVitalsTelemetry({ ...payload, deviceId: payload.deviceId || deviceIdFromTopic }, { dataSource: "esp32_mqtt" });
          } else if (channel === "bed") {
            await processSmartBedTelemetry({ ...payload, sensorId: payload.sensorId || deviceIdFromTopic }, { dataSource: "esp32_mqtt" });
          } else if (channel === "status") {
            const status = ["online", "offline", "degraded"].includes(payload.status) ? payload.status : "online";
            const updated = await upsertDevice({ deviceId: deviceIdFromTopic, status, dataSource: "esp32_mqtt", lastSeenAt: new Date() });
            broadcastIotEvent("iot:device-status", { device: updated });
          }
        } catch (err) {
          console.warn("[MediFlow IoT] Discarded invalid MQTT message:", err?.message);
        }
      });
    } catch (err) {
      console.warn("[MediFlow IoT] Failed to initialize MQTT client:", err?.message);
    }
  }

  if (!simulatorTimer) {
    simulatorTimer = setInterval(() => {
      void runSimulatedStep();
    }, 2500);
  }
  if (!watchdogTimer) {
    watchdogTimer = setInterval(() => {
      void checkConnectivityWatchdog();
    }, 10000);
  }
}

export function stopIotServices() {
  if (simulatorTimer) {
    clearInterval(simulatorTimer);
    simulatorTimer = null;
  }
  if (watchdogTimer) {
    clearInterval(watchdogTimer);
    watchdogTimer = null;
  }
  if (mqttClient) {
    mqttClient.end(true);
    mqttClient = null;
    mqttConnected = false;
  }
}
