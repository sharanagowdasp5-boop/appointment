import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  IndianRupee,
  Printer,
  Receipt,
  ShieldCheck,
} from "lucide-react";
import { useApp } from "../contexts/AppContext";
import { api, formatDate } from "../api/client";

function currency(amount, code = "INR") {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: code, maximumFractionDigits: 2 }).format(amount || 0);
}

function csvCell(value) {
  const text = String(value ?? "");
  const safeText = /^[\s]*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replace(/"/g, '""')}"`;
}

function exportPayments(payments) {
  const rows = [
    ["Payment date", "Appointment date", "Doctor", "Hospital", "Amount", "Currency", "Method", "Status"],
    ...payments.map((payment) => [
      payment.createdAt ? new Date(payment.createdAt).toISOString() : "",
      payment.appointment?.date ? new Date(payment.appointment.date).toISOString().slice(0, 10) : "",
      payment.appointment?.doctor?.name || "",
      payment.appointment?.doctor?.hospital || "",
      payment.amount,
      payment.currency,
      payment.paymentMethod === "cash-at-hospital" ? "Cash at Hospital" : "Razorpay",
      payment.status,
    ]),
  ];
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "medibook-payment-history.csv";
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const statusClasses = {
  paid: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60",
  pending: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60",
  created: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60",
  processing: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60",
  failed: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/60",
  "refund-pending": "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60",
  refunded: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
  cancelled: "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700",
};

export default function PaymentHistory() {
  const { user } = useApp();
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [receipt, setReceipt] = useState(null);
  const [receiptLoading, setReceiptLoading] = useState("");

  useEffect(() => {
    let active = true;
    api("/payments/me")
      .then(({ payments: items }) => { if (active) setPayments(items || []); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!receipt) return undefined;
    document.body.classList.add("payment-receipt-mode");
    const printTimer = window.setTimeout(() => window.print(), 80);
    const clearReceipt = () => setReceipt(null);
    window.addEventListener("afterprint", clearReceipt);
    return () => {
      window.clearTimeout(printTimer);
      window.removeEventListener("afterprint", clearReceipt);
      document.body.classList.remove("payment-receipt-mode");
    };
  }, [receipt]);

  const printReceipt = async (paymentId) => {
    setError("");
    setReceiptLoading(paymentId);
    try {
      const { receipt: details } = await api(`/payments/${encodeURIComponent(paymentId)}/receipt`);
      setReceipt(details);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setReceiptLoading("");
    }
  };

  const visiblePayments = useMemo(
    () => payments.filter((payment) => statusFilter === "all" || payment.status === statusFilter),
    [payments, statusFilter],
  );
  const paidTotal = payments
    .filter((payment) => payment.status === "paid")
    .reduce((total, payment) => total + (Number(payment.amount) || 0), 0);
  const pendingTotal = payments
    .filter((payment) => ["pending", "created", "processing"].includes(payment.status))
    .reduce((total, payment) => total + (Number(payment.amount) || 0), 0);

  return (
    <div className="patient-payments-page space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-blue-600 dark:text-blue-400">
            TRANSPARENT BILLING LEDGER
          </span>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
            Payments &amp; bills
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Review consultation receipts, online Razorpay payments, and pay-at-hospital records verified by the server.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link
            to="/my-appointment"
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
          >
            <span>My appointments</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <section className="grid gap-4 sm:grid-cols-3" aria-label="Billing summary">
        <article className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400" aria-hidden="true">
            <CheckCircle2 className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <div>
            <small className="block text-xs font-medium text-slate-500 dark:text-slate-400">Total verified paid</small>
            <strong className="mt-0.5 block text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {loading ? "—" : currency(paidTotal)}
            </strong>
          </div>
        </article>

        <article className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400" aria-hidden="true">
            <Clock className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <div>
            <small className="block text-xs font-medium text-slate-500 dark:text-slate-400">Pending / due at visit</small>
            <strong className="mt-0.5 block text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {loading ? "—" : currency(pendingTotal)}
            </strong>
          </div>
        </article>

        <article className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400" aria-hidden="true">
            <Receipt className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <div>
            <small className="block text-xs font-medium text-slate-500 dark:text-slate-400">Transactions</small>
            <strong className="mt-0.5 block text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
              {loading ? "—" : payments.length}
            </strong>
          </div>
        </article>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <label htmlFor="payment-status-filter" className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 whitespace-nowrap">
            Status filter
          </label>
          <select
            id="payment-status-filter"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="all">All transactions</option>
            <option value="pending">Pending</option>
            <option value="processing">Processing</option>
            <option value="created">Awaiting payment</option>
            <option value="paid">Paid</option>
            <option value="failed">Failed</option>
            <option value="refund-pending">Refund pending</option>
            <option value="refunded">Refunded</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <button
          type="button"
          disabled={!visiblePayments.length}
          onClick={() => exportPayments(visiblePayments)}
          className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:border-blue-400 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 whitespace-nowrap"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Export CSV</span>
        </button>
      </div>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200" role="alert">
          <span>{error}</span>
          <button type="button" className="font-semibold underline" onClick={() => window.location.reload()}>Retry</button>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((item) => <div key={item} className="h-24 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800" />)}
        </div>
      ) : visiblePayments.length ? (
        <div className="space-y-3">
          {visiblePayments.map((payment) => {
            const isCash = payment.paymentMethod === "cash-at-hospital";
            const MethodIcon = isCash ? Banknote : CreditCard;
            return (
              <article
                key={payment.id}
                className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 md:flex-row md:items-center md:justify-between"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <span className={`mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    isCash
                      ? "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400"
                      : "bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400"
                  }`} aria-hidden="true">
                    <MethodIcon className="h-5 w-5" strokeWidth={1.85} />
                  </span>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-base font-bold text-slate-900 dark:text-white">
                        {payment.appointment?.doctor?.name || "Appointment payment"}
                      </strong>
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        · {isCash ? "Cash at Hospital" : "Razorpay"}
                      </span>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      {payment.appointment?.doctor?.speciality || "Consultation"}
                      {payment.appointment?.doctor?.hospital ? ` · ${payment.appointment.doctor.hospital}` : ""}
                    </p>
                    <small className="block text-xs text-slate-500 dark:text-slate-400">
                      {payment.appointment?.date ? `${formatDate(payment.appointment.date)} · ${payment.appointment.slot || ""}` : "Appointment details unavailable"}
                      {" · "}Updated {payment.createdAt ? new Date(payment.createdAt).toLocaleDateString() : "date unavailable"}
                    </small>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-3 dark:border-slate-800 md:justify-end md:border-t-0 md:pt-0">
                  <div className="text-left md:text-right">
                    <strong className="block text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                      {currency(payment.amount, payment.currency)}
                    </strong>
                    <span className={`mt-1 inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold capitalize ${
                      statusClasses[payment.status] || "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                    }`}>
                      {payment.status.replaceAll("-", " ")}
                    </span>
                  </div>

                  {payment.status === "paid" && (
                    <button
                      type="button"
                      disabled={receiptLoading === payment.id}
                      onClick={() => printReceipt(payment.id)}
                      className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-blue-500 whitespace-nowrap"
                    >
                      <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{receiptLoading === payment.id ? "Preparing…" : "Print / Save receipt"}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <span className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400" aria-hidden="true">
            <IndianRupee className="h-6 w-6" />
          </span>
          <strong className="block text-base font-bold text-slate-900 dark:text-white">
            {payments.length ? "No matching payments" : "No payment records yet"}
          </strong>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {payments.length ? "Choose another status filter to view your records." : "Verified payments for your appointments will appear here."}
          </p>
          {!payments.length && (
            <Link to="/my-appointment" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 hover:underline dark:text-blue-400">
              <span>View appointments</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </div>
      )}

      {receipt && createPortal(
        <section className="payment-receipt-print" aria-label="Payment receipt">
          <div className="payment-receipt-brand">MediBook Care</div>
          <h1>Payment receipt</h1>
          <p>Receipt number: <strong>{receipt.number || "—"}</strong></p>
          <p>Paid on: <strong>{receipt.paidAt ? new Date(receipt.paidAt).toLocaleString() : "—"}</strong></p>
          <p>Patient: <strong>{user?.name || "Patient"}</strong></p>
          <p>Doctor: <strong>{receipt.appointment?.doctor || "—"}</strong>{receipt.appointment?.speciality ? ` · ${receipt.appointment.speciality}` : ""}</p>
          <p>Hospital: <strong>{receipt.appointment?.hospital || "—"}</strong></p>
          <p>Appointment: <strong>{receipt.appointment?.date ? `${formatDate(receipt.appointment.date)} · ${receipt.appointment.slot || ""}` : "—"}</strong></p>
          <p>Payment method: <strong>{receipt.method === "cash-at-hospital" ? "Cash at Hospital" : "Razorpay"}</strong></p>
          {receipt.transactionId && <p>Transaction ID: <strong>{receipt.transactionId}</strong></p>}
          <div className="payment-receipt-total"><span>Total received</span><strong>{currency(receipt.amount, receipt.currency)}</strong></div>
          <small>This receipt confirms a payment recorded by MediBook Care.</small>
        </section>,
        document.body,
      )}

      <p className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
        <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        <span>This ledger displays billing records for your account only. Card numbers and provider secrets are never stored on MediBook.</span>
      </p>
    </div>
  );
}
