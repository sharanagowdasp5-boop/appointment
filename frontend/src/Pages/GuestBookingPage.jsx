import GuestBookingPanel from "../Components/GuestBookingPanel";

export default function GuestBookingPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      <div className="space-y-1">
        <span className="text-xs font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
          MediFlow Smart OPD Access
        </span>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white sm:text-3xl">
          Guest Appointment &amp; QR Check-In
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Book a consultation in seconds using mobile OTP verification—receive an automatic Patient ID, live wait-time prediction, and scannable hospital QR pass.
        </p>
      </div>
      <GuestBookingPanel />
    </div>
  );
}
