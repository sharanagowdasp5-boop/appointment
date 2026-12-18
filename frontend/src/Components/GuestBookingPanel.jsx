import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { CheckCircle2, Clock, QrCode, Search, ShieldCheck, Smartphone, Sparkles } from "lucide-react";
import { api, hospitalDate } from "../api/client";

export default function GuestBookingPanel({
  doctorId = "doc-general-opd",
  doctorName = "On-Duty OPD Specialist",
  hospitalName = "MediBook Care Hospital",
  selectedDate = "",
  selectedSlot = "",
}) {
  const [mode, setMode] = useState("book"); // book | track
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [reasonForVisit, setReasonForVisit] = useState("");
  const [date, setDate] = useState(selectedDate || hospitalDate());
  const [slot, setSlot] = useState(selectedSlot || "10:30");

  const [otpSent, setOtpSent] = useState(false);
  const [sandboxOtp, setSandboxOtp] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [verificationToken, setVerificationToken] = useState("");

  const [bookingResult, setBookingResult] = useState(null);
  const [lookupCode, setLookupCode] = useState("");
  const [lookupResult, setLookupResult] = useState(null);
  const [checkInMessage, setCheckInMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const sendOtp = async () => {
    try {
      setError("");
      setBusy(true);
      const res = await api("/guest/otp/send", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
      setOtpSent(true);
      setSandboxOtp(res.sandboxOtp || "");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const verifyOtpAndBook = async (event) => {
    event.preventDefault();
    try {
      setError("");
      setBusy(true);
      let token = verificationToken;
      if (!token) {
        const verifyRes = await api("/guest/otp/verify", {
          method: "POST",
          body: JSON.stringify({ phone, otp: otpCode }),
        });
        token = verifyRes.verificationToken;
        setVerificationToken(token);
      }

      const booked = await api("/guest/bookings", {
        method: "POST",
        body: JSON.stringify({
          fullName,
          phone,
          doctorId: doctorId || "doc-general-opd",
          doctorName,
          hospitalName,
          date: selectedDate || date,
          slot: selectedSlot || slot,
          reasonForVisit,
          verificationToken: token,
        }),
      });
      setBookingResult(booked);
      setLookupCode(booked.booking.patientCode);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const triggerQrCheckIn = async (qrToken) => {
    try {
      setError("");
      setBusy(true);
      const res = await api("/guest/check-in", {
        method: "POST",
        body: JSON.stringify({ qrToken }),
      });
      setCheckInMessage(res.message);
      if (bookingResult) {
        setBookingResult((prev) => ({ ...prev, booking: res.booking, prediction: res.prediction }));
      }
      if (lookupResult) {
        setLookupResult((prev) => ({ ...prev, booking: res.booking, prediction: res.prediction }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const fetchGuestRecord = async (event) => {
    event.preventDefault();
    if (!lookupCode.trim()) return;
    try {
      setError("");
      setBusy(true);
      const res = await api(`/guest/bookings/${encodeURIComponent(lookupCode.trim())}`);
      setLookupResult(res);
    } catch (err) {
      setError(err.message);
      setLookupResult(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-blue-200 bg-white p-5 shadow-sm dark:border-blue-900/60 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
            <Sparkles className="h-3.5 w-3.5" />
            Express Guest Patient Flow
          </span>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">Book Without Registration &amp; QR Check-In</h3>
        </div>
        <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setMode("book")}
            className={`rounded-lg px-3 py-1.5 transition ${mode === "book" ? "bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-300" : "text-slate-600 dark:text-slate-300"}`}
          >
            Quick Guest Booking
          </button>
          <button
            type="button"
            onClick={() => setMode("track")}
            className={`rounded-lg px-3 py-1.5 transition ${mode === "track" ? "bg-white text-blue-700 shadow-xs dark:bg-slate-900 dark:text-blue-300" : "text-slate-600 dark:text-slate-300"}`}
          >
            Track / QR Pass
          </button>
        </div>
      </div>

      {error && (
        <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200" role="alert">
          {error}
        </p>
      )}
      {checkInMessage && (
        <p className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {checkInMessage}
        </p>
      )}

      {mode === "book" ? (
        bookingResult ? (
          <div className="mt-4 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900 dark:bg-emerald-950/20">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">
                  <ShieldCheck className="h-3.5 w-3.5" /> OTP Verified · Token #{bookingResult.booking.queueToken}
                </span>
                <h4 className="text-lg font-bold text-slate-900 dark:text-white">
                  Patient ID: {bookingResult.booking.patientCode}
                </h4>
                <p className="text-slate-700 dark:text-slate-300">
                  {bookingResult.booking.fullName} · {bookingResult.booking.doctorName} ({bookingResult.booking.date} at {bookingResult.booking.slot})
                </p>
                <p className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-blue-300">
                  <Clock className="h-3.5 w-3.5" />
                  Estimated Wait: ~{bookingResult.prediction?.estimatedWaitMinutes ?? bookingResult.booking.estimatedWaitMinutes} mins ({bookingResult.prediction?.delayStatus})
                </p>
              </div>
              <div className="rounded-xl bg-white p-3 shadow-xs">
                <QRCodeSVG value={bookingResult.qrCheckInValue} size={112} />
                <span className="mt-1.5 block text-center text-[10px] font-semibold text-slate-600">Scan at Reception Kiosk</span>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {bookingResult.booking.status !== "checked-in" && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => triggerQrCheckIn(bookingResult.booking.qrToken)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <QrCode className="h-3.5 w-3.5" /> Simulate QR Self Check-In
                </button>
              )}
              <button
                type="button"
                onClick={() => { setBookingResult(null); setOtpSent(false); setOtpCode(""); setVerificationToken(""); }}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Book Another Guest
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={verifyOtpAndBook} className="mt-4 space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Patient Full Name</span>
                <input
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter patient name"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="font-semibold text-slate-700 dark:text-slate-300">Mobile Number (OTP Verification)</span>
                <div className="flex gap-2">
                  <input
                    required
                    type="tel"
                    minLength={8}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+919876543210"
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    disabled={busy || phone.trim().length < 8}
                    onClick={sendOtp}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    <Smartphone className="h-3.5 w-3.5" /> {otpSent ? "Resend" : "Send OTP"}
                  </button>
                </div>
              </label>
            </div>

            {!selectedSlot && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Preferred Date</span>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">Preferred Time Slot</span>
                  <select
                    value={slot}
                    onChange={(e) => setSlot(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {["09:30", "10:30", "11:30", "14:00", "16:00", "17:30"].map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}

            <label className="block space-y-1">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Symptoms / Visit Reason (optional)</span>
              <input
                value={reasonForVisit}
                onChange={(e) => setReasonForVisit(e.target.value)}
                placeholder="Brief note for consultation"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </label>

            {otpSent && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-800 dark:bg-blue-950/40">
                {sandboxOtp && (
                  <p className="mb-2 text-xs font-semibold text-blue-800 dark:text-blue-200">
                    Demo Verification OTP Code: <span className="rounded bg-white px-2 py-0.5 font-mono text-sm tracking-widest text-blue-700">{sandboxOtp}</span>
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    required
                    pattern="\d{6}"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="Enter 6-digit OTP"
                    className="w-44 rounded-xl border border-blue-300 bg-white px-3 py-2 font-mono text-sm tracking-widest text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={busy || otpCode.length !== 6}
                    className="rounded-xl bg-emerald-600 px-4 py-2 font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {busy ? "Verifying & Booking…" : "Verify OTP & Generate QR Pass"}
                  </button>
                </div>
              </div>
            )}
          </form>
        )
      ) : (
        <div className="mt-4 space-y-4 text-xs">
          <form onSubmit={fetchGuestRecord} className="flex flex-wrap gap-2">
            <input
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="Enter Patient ID (e.g. MB-P-4821)"
              className="min-w-[200px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white hover:bg-blue-700"
            >
              <Search className="h-3.5 w-3.5" /> Lookup Wait Time &amp; Records
            </button>
          </form>

          {lookupResult && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <strong className="text-sm text-slate-900 dark:text-white">
                    {lookupResult.booking.patientCode} · {lookupResult.booking.fullName}
                  </strong>
                  <p className="text-slate-600 dark:text-slate-300">
                    Token #{lookupResult.booking.queueToken} · Status: <span className="font-semibold uppercase">{lookupResult.booking.status}</span>
                  </p>
                  <p className="mt-1 font-semibold text-blue-700 dark:text-blue-300">
                    Wait Estimate: ~{lookupResult.prediction?.estimatedWaitMinutes} mins ({lookupResult.prediction?.delayStatus})
                  </p>
                </div>
                {lookupResult.booking.status !== "checked-in" && (
                  <button
                    type="button"
                    onClick={() => triggerQrCheckIn(lookupResult.booking.qrToken)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-700"
                  >
                    <QrCode className="h-3.5 w-3.5" /> Check In Now
                  </button>
                )}
              </div>
              {lookupResult.prescriptions?.length > 0 && (
                <div className="mt-3 border-t border-slate-200 pt-2 dark:border-slate-700">
                  <strong className="text-slate-800 dark:text-slate-200">Verified Prescriptions:</strong>
                  <p className="text-slate-600 dark:text-slate-300">{lookupResult.prescriptions[0].diagnosisDraft}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
