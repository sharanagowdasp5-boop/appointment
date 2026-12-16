import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Activity, AlertTriangle, BedDouble, Cpu, ShieldCheck, Sparkles } from "lucide-react";
import { api } from "../api/client";

export default function SmartHospitalOverviewWidget() {
  const [overview, setOverview] = useState(null);

  useEffect(() => {
    let active = true;
    api("/iot/overview")
      .then((res) => { if (active) setOverview(res); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  if (!overview) return null;

  return (
    <section className="mb-6 rounded-2xl border border-blue-200/80 bg-white p-5 shadow-xs dark:border-blue-900/50 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            <Cpu className="h-3.5 w-3.5" /> MediFlow Smart Hospital Command
          </span>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Live IoT Vitals, Smart Beds &amp; Clinical AI Overview</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/iot-monitoring" className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700">
            Open Live IoT Monitor
          </Link>
          <Link to="/doctor/ai-copilot" className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:border-blue-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            AI Doctor Copilot
          </Link>
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>ESP32 Nodes Online</span>
            <Activity className="h-4 w-4 text-emerald-500" />
          </div>
          <strong className="mt-1 block text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {overview.iotStats?.onlineDevices ?? 0} / {overview.iotStats?.totalDevices ?? 0}
          </strong>
          <small className="text-[11px] text-slate-500 dark:text-slate-400">
            {overview.mqttStatus?.brokerConnected ? "MQTT Hardware Connected" : "Demo Telemetry Active"}
          </small>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Active Vital Alerts</span>
            <AlertTriangle className="h-4 w-4 text-rose-500" />
          </div>
          <strong className="mt-1 block text-xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
            {overview.iotStats?.activeAlerts ?? 0}
          </strong>
          <small className="text-[11px] text-slate-500 dark:text-slate-400">
            {overview.iotStats?.acknowledgedAlerts ?? 0} Acknowledged
          </small>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Smart Sensor Beds</span>
            <BedDouble className="h-4 w-4 text-blue-500" />
          </div>
          <strong className="mt-1 block text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {overview.bedStats?.availableBeds ?? 0} Free
          </strong>
          <small className="text-[11px] text-slate-500 dark:text-slate-400">
            {overview.bedStats?.occupiedBeds ?? 0} of {overview.bedStats?.totalBeds ?? 0} Occupied
          </small>
        </div>

        <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/50">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>AI Clinical Activity</span>
            <Sparkles className="h-4 w-4 text-indigo-500" />
          </div>
          <strong className="mt-1 block text-xl font-bold tabular-nums text-slate-900 dark:text-white">
            {overview.aiStats?.approvedConsultations ?? 0} Approved
          </strong>
          <small className="text-[11px] text-slate-500 dark:text-slate-400">
            {overview.aiStats?.labReportsAnalyzed ?? 0} Lab Reports · {overview.aiStats?.guestVisitsToday ?? 0} Guest OPD
          </small>
        </div>
      </div>

      {overview.recentAuditLogs?.length > 0 && (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
          <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          <span className="truncate">
            Latest PHI Audit: <strong>{overview.recentAuditLogs[0].action}</strong> ({overview.recentAuditLogs[0].actorRole}) · {new Date(overview.recentAuditLogs[0].createdAt).toLocaleTimeString()}
          </span>
        </div>
      )}
    </section>
  );
}
