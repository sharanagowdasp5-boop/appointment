import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  BedDouble,
  Building2,
  CalendarCheck2,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Info,
  Pill,
  Stethoscope,
} from "lucide-react";
import { useApp } from "../contexts/AppContext";
import DoctorImage from "../Components/DoctorImage";
import useAppointmentUpdates from "../hooks/useAppointmentUpdates";
import { api, formatDate, hospitalDate } from "../api/client";

const activeStatuses = new Set(["pending", "confirmed", "checked-in", "in-consultation"]);

function getAppointmentDate(appointment) {
  const date = new Date(appointment.date);
  return Number.isNaN(date.valueOf()) ? "" : date.toISOString().slice(0, 10);
}

function money(value) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value || 0);
}

const statusToneClasses = {
  confirmed: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60",
  "checked-in": "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60",
  "in-consultation": "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60",
  pending: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60",
};

export default function PatientDashboard() {
  const { user } = useApp();
  const [appointments, setAppointments] = useState([]);
  const [records, setRecords] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    const [appointmentResult, recordResult, hospitalResult] = await Promise.allSettled([
      api("/appointments/me?pageSize=100"),
      api("/medical-records"),
      api("/hospitals"),
    ]);
    const failures = [];
    if (appointmentResult.status === "fulfilled") setAppointments(appointmentResult.value.appointments || []);
    else failures.push(appointmentResult.reason.message);
    if (recordResult.status === "fulfilled") setRecords(recordResult.value.records || []);
    else failures.push(recordResult.reason.message);
    if (hospitalResult.status === "fulfilled") setHospitals(hospitalResult.value.hospitals || []);
    else failures.push(hospitalResult.reason.message);
    setError(failures.join(" "));
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);
  useAppointmentUpdates(refresh);

  const today = hospitalDate();
  const upcoming = useMemo(() => appointments
    .filter((item) => activeStatuses.has(item.status) && getAppointmentDate(item) >= today)
    .sort((first, second) => `${getAppointmentDate(first)} ${first.slot}`.localeCompare(`${getAppointmentDate(second)} ${second.slot}`)), [appointments, today]);
  const nextAppointment = upcoming[0];
  const completed = appointments.filter((item) => item.status === "completed");
  const pending = appointments.filter((item) => item.status === "pending");
  const recentRecords = records.slice(0, 4);

  const metricCards = [
    {
      label: "Upcoming visits",
      value: upcoming.length,
      icon: CalendarClock,
      tone: "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400",
    },
    {
      label: "Awaiting confirmation",
      value: pending.length,
      icon: Clock,
      tone: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400",
    },
    {
      label: "Completed visits",
      value: completed.length,
      icon: CheckCircle2,
      tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400",
    },
    {
      label: "Care records",
      value: records.length,
      icon: FileText,
      tone: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400",
    },
  ];

  const firstName = user?.name?.split(" ")[0] || "there";

  return (
    <div className="patient-dashboard space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-blue-600 dark:text-blue-400">
              PATIENT CARE HUB
            </span>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Good to see you, {firstName}.
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Manage upcoming consultations, queue tokens, prescriptions, and hospital bed requests in one workspace.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 whitespace-nowrap"
              to="/doctors"
            >
              <span>Find a doctor</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500 whitespace-nowrap"
              to="/my-appointment"
            >
              <span>View appointments</span>
            </Link>
            <Link
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500 whitespace-nowrap"
              to="/patient/quick-book"
            >
              <BedDouble className="h-4 w-4" aria-hidden="true" />
              <span>Quick bed booking</span>
            </Link>
          </div>
        </div>
      </section>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200" role="alert">
          <span>Some dashboard information could not be loaded. {error}</span>
          <button
            className="font-semibold underline hover:no-underline"
            type="button"
            onClick={() => { setLoading(true); void refresh(); }}
          >
            Retry
          </button>
        </div>
      )}

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Your care summary">
        {metricCards.map((item) => {
          const MetricIcon = item.icon;
          return (
            <article
              key={item.label}
              className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-5"
            >
              <span className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${item.tone}`} aria-hidden="true">
                <MetricIcon className="h-5 w-5" strokeWidth={1.85} />
              </span>
              <div className="min-w-0">
                <small className="block text-xs font-medium text-slate-500 dark:text-slate-400">{item.label}</small>
                <strong className="mt-0.5 block text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                  {loading ? "—" : item.value}
                </strong>
              </div>
            </article>
          );
        })}
      </section>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-blue-600 dark:text-blue-400">YOUR NEXT STEP</span>
              <h2 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">Next appointment</h2>
            </div>
            <Link to="/my-appointment" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap">
              <span>All appointments</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <div className="h-36 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" aria-label="Loading appointment" />
          ) : nextAppointment ? (
            <article className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-4">
                <div className="flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
                  <strong className="text-xl font-bold leading-none tabular-nums">
                    {new Date(`${getAppointmentDate(nextAppointment)}T12:00:00`).toLocaleDateString("en", { day: "2-digit" })}
                  </strong>
                  <span className="mt-1 text-[11px] font-semibold uppercase tracking-wide">
                    {new Date(`${getAppointmentDate(nextAppointment)}T12:00:00`).toLocaleDateString("en", { month: "short" })}
                  </span>
                </div>
                <div className="min-w-0 space-y-1.5">
                  <div className="flex items-center gap-2.5">
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border border-slate-200 dark:border-slate-700">
                      <DoctorImage src={nextAppointment.doctor?.image} name={nextAppointment.doctor?.name || "Doctor"} alt="" />
                    </div>
                    <div className="min-w-0">
                      <strong className="block truncate text-sm font-bold text-slate-900 dark:text-white">
                        {nextAppointment.doctor?.name || "Your doctor"}
                      </strong>
                      <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {nextAppointment.doctor?.speciality || "Care visit"}
                      </span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {formatDate(nextAppointment.date)} · <span className="tabular-nums font-medium">{nextAppointment.slot}</span> · {nextAppointment.doctor?.hospital?.name || "Hospital"}
                  </p>
                  <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                    statusToneClasses[nextAppointment.status] || "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                  }`}>
                    {nextAppointment.status.replaceAll("-", " ")}
                  </span>
                </div>
              </div>

              <div className="flex flex-row items-center justify-between gap-3 border-t border-slate-200 pt-3 dark:border-slate-800 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                {nextAppointment.status === "confirmed" && nextAppointment.paymentStatus !== "paid" && (
                  <div className="text-left sm:text-right">
                    <small className="block text-[11px] text-slate-500 dark:text-slate-400">Consultation fee</small>
                    <strong className="text-base font-bold text-slate-900 dark:text-white tabular-nums">{money(nextAppointment.amount)}</strong>
                  </div>
                )}
                <Link
                  to="/my-appointment"
                  className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                >
                  <span>{nextAppointment.status === "confirmed" && nextAppointment.paymentStatus !== "paid" && nextAppointment.paymentMethod !== "cash-at-hospital" ? "Pay or view" : "Manage visit"}</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ) : (
            <div className="flex flex-col items-start justify-between gap-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 dark:border-slate-700 dark:bg-slate-950/40 sm:flex-row sm:items-center">
              <div>
                <strong className="block text-sm font-semibold text-slate-900 dark:text-white">No upcoming visits scheduled</strong>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  When you request an appointment, live slot status and queue tokens will appear here.
                </p>
              </div>
              <Link
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
                to="/doctors"
              >
                <span>Find a doctor</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6 lg:col-span-5">
          <div className="mb-4">
            <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-blue-600 dark:text-blue-400">GET STARTED</span>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">Quick care actions</h2>
          </div>
          <div className="space-y-2.5">
            {[
              { to: "/doctors", icon: Stethoscope, title: "Book a visit", desc: "Browse verified clinicians", tone: "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400" },
              { to: "/hospitals", icon: Building2, title: "Find a hospital", desc: "Explore care locations", tone: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
              { to: "/patient/quick-book", icon: BedDouble, title: "Quick bed booking", desc: "Check availability and request admission", tone: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400" },
              { to: "/patient/bookings", icon: ClipboardList, title: "My admission requests", desc: "Track hospital review and status", tone: "bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400" },
              { to: "/emergency", icon: AlertCircle, title: "Urgent assistance", desc: "Emergency contacts and help", tone: "bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400" },
            ].map((action) => {
              const ActionIcon = action.icon;
              return (
                <Link
                  key={action.to + action.title}
                  to={action.to}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 transition hover:border-blue-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-blue-700 dark:hover:bg-slate-800/70"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${action.tone}`} aria-hidden="true">
                      <ActionIcon className="h-4 w-4" strokeWidth={1.85} />
                    </span>
                    <span className="min-w-0">
                      <strong className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{action.title}</strong>
                      <small className="block truncate text-xs text-slate-500 dark:text-slate-400">{action.desc}</small>
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                </Link>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-blue-600 dark:text-blue-400">YOUR CARE TEAM</span>
              <h2 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">Recent records</h2>
            </div>
            <Link to="/medical-records" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap">
              <span>View records</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((item) => <div key={item} className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}
            </div>
          ) : recentRecords.length ? (
            <div className="space-y-2.5">
              {recentRecords.map((record) => {
                const isPrescription = record.recordType === "prescription";
                const RecordIcon = isPrescription ? Pill : FileText;
                return (
                  <Link
                    to={isPrescription ? "/prescriptions" : "/medical-records"}
                    key={record.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 transition hover:border-blue-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-blue-700"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400" aria-hidden="true">
                        <RecordIcon className="h-4 w-4" strokeWidth={1.85} />
                      </span>
                      <span className="min-w-0">
                        <strong className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{record.title}</strong>
                        <small className="block truncate text-xs capitalize text-slate-500 dark:text-slate-400">
                          {record.recordType.replaceAll("-", " ")} · {new Date(record.createdAt).toLocaleDateString()}
                        </small>
                      </span>
                    </span>
                    <ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center dark:border-slate-700">
              <strong className="block text-sm font-semibold text-slate-900 dark:text-white">No records shared yet</strong>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Records added by your care team will appear here.</p>
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-6 lg:col-span-6">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-blue-600 dark:text-blue-400">CARE LOCATIONS</span>
              <h2 className="mt-0.5 text-lg font-bold text-slate-900 dark:text-white">Hospitals & clinics</h2>
            </div>
            <Link to="/hospitals" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap">
              <span>Explore all</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2].map((item) => <div key={item} className="h-14 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}
            </div>
          ) : hospitals.length ? (
            <div className="space-y-2.5">
              {hospitals.slice(0, 3).map((hospital) => (
                <Link
                  to="/hospitals"
                  key={hospital._id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 transition hover:border-blue-300 dark:border-slate-800 dark:bg-slate-950/50 dark:hover:border-blue-700"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400" aria-hidden="true">
                      <CalendarCheck2 className="h-4 w-4" strokeWidth={1.85} />
                    </span>
                    <span className="min-w-0">
                      <strong className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{hospital.name}</strong>
                      <small className="block truncate text-xs text-slate-500 dark:text-slate-400">
                        {hospital.address?.city || "Care location"}{hospital.hasEmergencyDepartment ? " · Emergency 24/7" : ""}
                      </small>
                    </span>
                  </span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                </Link>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-200 p-5 text-center dark:border-slate-700">
              <strong className="block text-sm font-semibold text-slate-900 dark:text-white">Hospital directory unavailable</strong>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Check back later or contact support.</p>
            </div>
          )}
        </section>
      </div>

      <section className="flex flex-col gap-3 rounded-2xl border border-rose-200/80 bg-rose-50/70 px-5 py-4 text-xs text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/35 dark:text-rose-200 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <p className="leading-relaxed">
            This portal helps you manage appointments and care records; it does not provide a medical diagnosis. If you face an emergency, contact local emergency services immediately.
          </p>
        </div>
        <Link
          to="/emergency"
          className="inline-flex min-h-[36px] shrink-0 items-center justify-center rounded-lg border border-rose-300 bg-white px-3.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300 whitespace-nowrap"
        >
          Emergency help
        </Link>
      </section>
    </div>
  );
}
