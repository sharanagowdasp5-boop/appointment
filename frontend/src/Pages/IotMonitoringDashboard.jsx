import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CategoryScale,
  Chart as ChartJS,
  Filler,
  Legend,
  LinearScale,
  LineElement,
  PointElement,
  Tooltip,
} from "chart.js";
import { Line } from "react-chartjs-2";
import { io } from "socket.io-client";
import {
  Activity,
  AlertTriangle,
  BedDouble,
  CheckCircle2,
  Cpu,
  HeartPulse,
  Pause,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Thermometer,
  Wifi,
  WifiOff,
} from "lucide-react";
import { api, API_ORIGIN } from "../api/client";
import { useApp } from "../contexts/AppContext";

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Tooltip, Legend, Filler);

const CLINICAL_ROLES = ["doctor", "nurse", "hospital_admin", "staff_admin", "admin", "super_admin", "receptionist"];

export default function IotMonitoringDashboard() {
  const { user, token: contextToken } = useApp();
  const isClinicalStaff = Boolean(user && CLINICAL_ROLES.includes(user.role));
  const authToken = useMemo(() => {
    if (!isClinicalStaff) return null;
    if (contextToken) return contextToken;
    try {
      return localStorage.getItem("medibook-token");
    } catch {
      return null;
    }
  }, [contextToken, isClinicalStaff]);

  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [readingsByDevice, setReadingsByDevice] = useState({});
  const [alerts, setAlerts] = useState([]);
  const [beds, setBeds] = useState([]);
  const [mqttStatus, setMqttStatus] = useState({ brokerConfigured: false, brokerConnected: false, simulatorEnabled: true });
  const [disclaimer, setDisclaimer] = useState("");
  const [socketLive, setSocketLive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [savingThresholds, setSavingThresholds] = useState(false);
  const [thresholdForm, setThresholdForm] = useState({ heartRateMin: 50, heartRateMax: 120, spo2Min: 92, temperatureMax: 38.0 });

  const loadDashboard = useCallback(async () => {
    try {
      setError("");
      const data = await api("/iot/dashboard");
      setDevices(data.devices || []);
      setReadingsByDevice(data.readingsByDevice || {});
      setAlerts(data.alerts || []);
      setBeds(data.beds || []);
      setMqttStatus(data.mqttStatus || {});
      setDisclaimer(data.disclaimer || "");
      setSelectedDeviceId((prev) => {
        if (prev && (data.devices || []).some((d) => d.deviceId === prev)) return prev;
        return data.devices?.[0]?.deviceId || "";
      });
    } catch (err) {
      setError(err.message || "Unable to load IoT patient telemetry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isClinicalStaff) {
      setLoading(false);
      return;
    }
    void loadDashboard();
  }, [isClinicalStaff, loadDashboard]);

  useEffect(() => {
    const active = devices.find((d) => d.deviceId === selectedDeviceId);
    if (active?.thresholds) {
      setThresholdForm({ ...active.thresholds });
    }
  }, [devices, selectedDeviceId]);

  useEffect(() => {
    if (!isClinicalStaff || !authToken) return undefined;
    const socketUrl = API_ORIGIN || window.location.origin;
    const socket = io(socketUrl, {
      auth: { token: authToken },
      transports: ["websocket", "polling"],
    });

    socket.on("connect", () => setSocketLive(true));
    socket.on("disconnect", () => setSocketLive(false));

    socket.on("iot:vitals", ({ device, reading }) => {
      if (!device || !reading) return;
      setDevices((prev) => {
        const exists = prev.some((d) => d.deviceId === device.deviceId);
        return exists
          ? prev.map((d) => (d.deviceId === device.deviceId ? { ...d, ...device } : d))
          : [...prev, device];
      });
      setReadingsByDevice((prev) => {
        const current = prev[reading.deviceId] || [];
        return { ...prev, [reading.deviceId]: [...current.slice(-35), reading] };
      });
    });

    socket.on("iot:device-status", ({ device }) => {
      if (!device) return;
      setDevices((prev) => prev.map((d) => (d.deviceId === device.deviceId ? { ...d, ...device } : d)));
    });

    socket.on("iot:alert", ({ alert }) => {
      if (!alert) return;
      setAlerts((prev) => [alert, ...prev.filter((a) => a.alertId !== alert.alertId)]);
    });

    socket.on("iot:alert-updated", ({ alert }) => {
      if (!alert) return;
      setAlerts((prev) => prev.map((a) => (a.alertId === alert.alertId ? alert : a)));
    });

    socket.on("iot:simulator-status", ({ simulatorEnabled }) => {
      setMqttStatus((prev) => ({ ...prev, simulatorEnabled }));
    });

    socket.on("bed:telemetry", ({ beds: updatedBeds }) => {
      if (Array.isArray(updatedBeds)) setBeds(updatedBeds);
    });

    return () => socket.disconnect();
  }, [authToken, isClinicalStaff]);

  const activeDevice = useMemo(
    () => devices.find((d) => d.deviceId === selectedDeviceId) || devices[0] || null,
    [devices, selectedDeviceId],
  );

  const activeReadings = useMemo(
    () => (activeDevice ? readingsByDevice[activeDevice.deviceId] || [] : []),
    [activeDevice, readingsByDevice],
  );

  const latestReading = activeReadings[activeReadings.length - 1] || null;

  const vitalsChartData = useMemo(() => ({
    labels: activeReadings.map((r) =>
      new Date(r.recordedAt).toLocaleTimeString([], { minute: "2-digit", second: "2-digit" }),
    ),
    datasets: [
      {
        label: "Heart Rate (bpm)",
        data: activeReadings.map((r) => r.heartRate),
        borderColor: "#ef4444",
        backgroundColor: "rgba(239, 68, 68, 0.12)",
        tension: 0.35,
        fill: true,
        pointRadius: 2,
      },
      {
        label: "SpO2 (%)",
        data: activeReadings.map((r) => r.spo2),
        borderColor: "#1677f2",
        backgroundColor: "rgba(22, 119, 242, 0.1)",
        tension: 0.35,
        fill: false,
        pointRadius: 2,
      },
    ],
  }), [activeReadings]);

  const ecgWaveform = latestReading?.ecgWaveform || [];
  const ecgChartData = useMemo(() => ({
    labels: ecgWaveform.map((_, idx) => `${idx * 16}ms`),
    datasets: [
      {
        label: "AD8232 Lead-I ECG (mV)",
        data: ecgWaveform,
        borderColor: "#10b981",
        backgroundColor: "rgba(16, 185, 129, 0.1)",
        tension: 0.25,
        pointRadius: 0,
        borderWidth: 2,
      },
    ],
  }), [ecgWaveform]);

  const toggleSimulator = async () => {
    try {
      setError("");
      const next = !mqttStatus.simulatorEnabled;
      const res = await api("/iot/simulator", {
        method: "POST",
        body: JSON.stringify({ enabled: next }),
      });
      setMqttStatus(res.mqttStatus);
      setNotice(next ? "Demo ESP32 telemetry simulator resumed." : "Demo simulator paused.");
    } catch (err) {
      setError(err.message);
    }
  };

  const saveThresholds = async (event) => {
    event.preventDefault();
    if (!activeDevice) return;
    try {
      setSavingThresholds(true);
      setError("");
      const res = await api(`/iot/devices/${encodeURIComponent(activeDevice.deviceId)}/thresholds`, {
        method: "PATCH",
        body: JSON.stringify({
          heartRateMin: Number(thresholdForm.heartRateMin),
          heartRateMax: Number(thresholdForm.heartRateMax),
          spo2Min: Number(thresholdForm.spo2Min),
          temperatureMax: Number(thresholdForm.temperatureMax),
        }),
      });
      setDevices((prev) => prev.map((d) => (d.deviceId === res.device.deviceId ? res.device : d)));
      setNotice(`Clinician alert thresholds saved for ${activeDevice.deviceId}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingThresholds(false);
    }
  };

  const handleAlertAction = async (alertId, action) => {
    try {
      setError("");
      const res = await api(`/iot/alerts/${encodeURIComponent(alertId)}/${action}`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setAlerts((prev) => prev.map((a) => (a.alertId === alertId ? res.alert : a)));
      setNotice(`Alert ${alertId} ${action === "acknowledge" ? "acknowledged" : "resolved"}.`);
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleBedOccupancy = async (bed) => {
    try {
      setError("");
      const res = await api(`/iot/beds/${encodeURIComponent(bed.bedNumber)}`, {
        method: "PATCH",
        body: JSON.stringify({ occupied: !bed.occupied, patientCode: !bed.occupied ? "MB-P-WARD" : "" }),
      });
      setBeds((prev) => prev.map((b) => (b.bedNumber === res.bed.bedNumber ? res.bed : b)));
    } catch (err) {
      setError(err.message);
    }
  };

  const activeAlerts = alerts.filter((a) => a.status !== "resolved");
  const occupiedCount = beds.filter((b) => b.occupied).length;

  if (!isClinicalStaff) return null;

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-10">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              <Cpu className="h-4 w-4" />
              <span>MediFlow IoT Telemetry · ESP32 + MQTT + Socket.IO</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Live Smart Patient &amp; Bed Monitoring
            </h1>
            <p className="max-w-2xl text-sm text-slate-600 dark:text-slate-300">
              Real-time prototype telemetry from MAX30102 (Heart Rate &amp; SpO2), DS18B20 (Temperature), AD8232 (ECG), and Smart Bed occupancy nodes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${socketLive ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"}`}>
              <Radio className="h-3.5 w-3.5" />
              {socketLive ? "Socket.IO Live" : "Connecting Stream"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              {mqttStatus.brokerConnected ? "MQTT Broker Connected" : "Simulated Demo Telemetry Active"}
            </span>
            {isClinicalStaff && (
              <button
                type="button"
                onClick={toggleSimulator}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {mqttStatus.simulatorEnabled ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                {mqttStatus.simulatorEnabled ? "Pause Simulator" : "Resume Simulator"}
              </button>
            )}
            <button
              type="button"
              onClick={loadDashboard}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <p>{disclaimer || "Prototype sensor readings are for demonstration and engineering workflows only—never treat as a substitute for certified medical-grade patient monitoring."}</p>
        </div>

        {notice && <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">{notice}</p>}
        {error && <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">{error}</p>}
      </section>

      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
          Initializing ESP32 telemetry channels…
        </div>
      ) : (
        <>
          <section className="grid gap-4 md:grid-cols-3">
            {devices.map((device) => {
              const rows = readingsByDevice[device.deviceId] || [];
              const latest = rows[rows.length - 1];
              const isSelected = activeDevice?.deviceId === device.deviceId;
              return (
                <button
                  key={device.deviceId}
                  type="button"
                  onClick={() => setSelectedDeviceId(device.deviceId)}
                  className={`rounded-2xl border p-4 text-left transition ${
                    isSelected
                      ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/20 dark:border-blue-400 dark:bg-blue-950/40"
                      : "border-slate-200 bg-white hover:border-blue-300 dark:border-slate-800 dark:bg-slate-900"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      {device.bedNumber} · {device.ward}
                    </span>
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${device.status === "online" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"}`}>
                      {device.status === "online" ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                      {device.status}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between">
                    <div>
                      <strong className="text-base font-bold text-slate-900 dark:text-white">{device.patientCode}</strong>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{device.patientName} · {device.deviceId}</p>
                    </div>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {device.dataSource === "esp32_mqtt" ? "Hardware MQTT" : "Simulated"}
                    </span>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center tabular-nums dark:border-slate-800">
                    <div>
                      <small className="block text-[11px] text-slate-500 dark:text-slate-400">HR</small>
                      <strong className="text-sm font-bold text-rose-600 dark:text-rose-400">{latest?.heartRate ?? "—"} bpm</strong>
                    </div>
                    <div>
                      <small className="block text-[11px] text-slate-500 dark:text-slate-400">SpO2</small>
                      <strong className="text-sm font-bold text-blue-600 dark:text-blue-400">{latest?.spo2 ?? "—"}%</strong>
                    </div>
                    <div>
                      <small className="block text-[11px] text-slate-500 dark:text-slate-400">Temp</small>
                      <strong className="text-sm font-bold text-amber-600 dark:text-amber-400">{latest?.temperature ?? "—"}°C</strong>
                    </div>
                  </div>
                </button>
              );
            })}
          </section>

          {activeDevice && (
            <section className="grid gap-6 lg:grid-cols-3">
              <div className="space-y-6 lg:col-span-2">
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span>Heart Rate (MAX30102)</span>
                      <HeartPulse className="h-4 w-4 text-rose-500" />
                    </div>
                    <div className="mt-2 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {latestReading?.heartRate ?? "—"} <span className="text-sm font-medium text-slate-500">bpm</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Range: {activeDevice.thresholds?.heartRateMin}–{activeDevice.thresholds?.heartRateMax} bpm
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span>SpO2 Oxygenation</span>
                      <Activity className="h-4 w-4 text-blue-500" />
                    </div>
                    <div className="mt-2 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {latestReading?.spo2 ?? "—"} <span className="text-sm font-medium text-slate-500">%</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Minimum Alert: &lt; {activeDevice.thresholds?.spo2Min}%
                    </p>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 dark:text-slate-400">
                      <span>Temperature (DS18B20)</span>
                      <Thermometer className="h-4 w-4 text-amber-500" />
                    </div>
                    <div className="mt-2 text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {latestReading?.temperature ?? "—"} <span className="text-sm font-medium text-slate-500">°C</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      Updated {latestReading?.recordedAt ? new Date(latestReading.recordedAt).toLocaleTimeString() : "—"}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="mb-3 text-base font-bold text-slate-900 dark:text-white">
                    Real-Time Vitals Trend — {activeDevice.patientCode} ({activeDevice.deviceId})
                  </h2>
                  <div className="h-64">
                    <Line
                      data={vitalsChartData}
                      options={{
                        responsive: true,
                        maintainAspectRatio: false,
                        animation: false,
                        plugins: { legend: { labels: { color: "#64748b" } } },
                        scales: {
                          x: { ticks: { color: "#64748b", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.12)" } },
                          y: { ticks: { color: "#64748b" }, grid: { color: "rgba(148,163,184,0.12)" } },
                        },
                      }}
                    />
                  </div>
                </div>

                {ecgWaveform.length > 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="text-base font-bold text-slate-900 dark:text-white">
                        AD8232 Live ECG Lead-I Prototype Waveform
                      </h2>
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        250 Hz Packet Sample
                      </span>
                    </div>
                    <div className="h-48">
                      <Line
                        data={ecgChartData}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          animation: false,
                          plugins: { legend: { display: false } },
                          scales: {
                            x: { ticks: { color: "#64748b", maxTicksLimit: 8 }, grid: { color: "rgba(148,163,184,0.1)" } },
                            y: { min: -0.8, max: 1.6, ticks: { color: "#64748b" }, grid: { color: "rgba(148,163,184,0.1)" } },
                          },
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="space-y-6">
                <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                      <AlertTriangle className="h-4 w-4 text-rose-500" />
                      Clinical Alerts ({activeAlerts.length})
                    </h2>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="rounded-xl bg-slate-50 p-4 text-xs text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                      No vital threshold violations detected.
                    </p>
                  ) : (
                    <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
                      {alerts.slice(0, 12).map((alert) => (
                        <div
                          key={alert.alertId}
                          className={`rounded-xl border p-3 text-xs ${
                            alert.status === "resolved"
                              ? "border-slate-200 bg-slate-50 opacity-75 dark:border-slate-800 dark:bg-slate-800/40"
                              : alert.severity === "critical"
                                ? "border-rose-200 bg-rose-50/70 dark:border-rose-900 dark:bg-rose-950/30"
                                : "border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 font-bold">
                            <span className="uppercase text-slate-900 dark:text-white">{alert.patientCode} · {alert.metric}</span>
                            <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] uppercase text-slate-700 dark:bg-slate-900 dark:text-slate-200">
                              {alert.status}
                            </span>
                          </div>
                          <p className="mt-1 text-slate-700 dark:text-slate-300">{alert.message}</p>
                          {isClinicalStaff && alert.status !== "resolved" && (
                            <div className="mt-2.5 flex gap-2">
                              {alert.status === "active" && (
                                <button
                                  type="button"
                                  onClick={() => handleAlertAction(alert.alertId, "acknowledge")}
                                  className="rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-700"
                                >
                                  Acknowledge
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleAlertAction(alert.alertId, "resolve")}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Resolve
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <form onSubmit={saveThresholds} className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
                    <SlidersHorizontal className="h-4 w-4 text-blue-500" />
                    Alert Thresholds ({activeDevice.deviceId})
                  </h2>
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <label className="space-y-1">
                      <span className="font-medium text-slate-600 dark:text-slate-300">Min HR (bpm)</span>
                      <input
                        type="number"
                        value={thresholdForm.heartRateMin}
                        onChange={(e) => setThresholdForm((prev) => ({ ...prev, heartRateMin: e.target.value }))}
                        disabled={!isClinicalStaff}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-slate-600 dark:text-slate-300">Max HR (bpm)</span>
                      <input
                        type="number"
                        value={thresholdForm.heartRateMax}
                        onChange={(e) => setThresholdForm((prev) => ({ ...prev, heartRateMax: e.target.value }))}
                        disabled={!isClinicalStaff}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-slate-600 dark:text-slate-300">Min SpO2 (%)</span>
                      <input
                        type="number"
                        value={thresholdForm.spo2Min}
                        onChange={(e) => setThresholdForm((prev) => ({ ...prev, spo2Min: e.target.value }))}
                        disabled={!isClinicalStaff}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="font-medium text-slate-600 dark:text-slate-300">Max Temp (°C)</span>
                      <input
                        type="number"
                        step="0.1"
                        value={thresholdForm.temperatureMax}
                        onChange={(e) => setThresholdForm((prev) => ({ ...prev, temperatureMax: e.target.value }))}
                        disabled={!isClinicalStaff}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </label>
                  </div>
                  {isClinicalStaff ? (
                    <button
                      type="submit"
                      disabled={savingThresholds}
                      className="mt-4 w-full rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                    >
                      {savingThresholds ? "Saving Thresholds…" : "Save Clinician Thresholds"}
                    </button>
                  ) : (
                    <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                      Sign in as clinical staff (Doctor, Nurse, or Admin) to edit alert thresholds or resolve alerts.
                    </p>
                  )}
                </form>
              </div>
            </section>
          )}

          <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
                  <BedDouble className="h-5 w-5 text-blue-600" />
                  Smart Bed Sensor Occupancy ({occupiedCount}/{beds.length} Occupied)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Live ESP32 bed pressure/IR sensor status synchronized with Hospital Bed Management.
                </p>
              </div>
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {beds.length - occupiedCount} Available Now
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {beds.map((bed) => (
                <div
                  key={bed.bedNumber}
                  className={`rounded-xl border p-3.5 transition ${
                    bed.occupied
                      ? "border-rose-200 bg-rose-50/50 dark:border-rose-900/60 dark:bg-rose-950/20"
                      : "border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <strong className="text-sm font-bold text-slate-900 dark:text-white">{bed.bedNumber}</strong>
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${bed.occupied ? "bg-rose-100 text-rose-700 dark:bg-rose-900 dark:text-rose-200" : "bg-emerald-100 text-emerald-700 dark:bg-emerald-900 dark:text-emerald-200"}`}>
                      {bed.occupied ? "Occupied" : "Available"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{bed.ward} · {bed.bedType.toUpperCase()}</p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Sensor: {bed.sensorId} {bed.patientCode ? `· ${bed.patientCode}` : ""}
                  </p>
                  {isClinicalStaff && (
                    <button
                      type="button"
                      onClick={() => toggleBedOccupancy(bed)}
                      className="mt-2.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      Simulate {bed.occupied ? "Discharge / Vacant" : "Admission / Occupied"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
