import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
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
    ["Payment date", "Appointment date", "Doctor", "Hospital", "Amount", "Currency", "Status"],
    ...payments.map((payment) => [
      payment.createdAt ? new Date(payment.createdAt).toISOString() : "",
      payment.appointment?.date ? new Date(payment.appointment.date).toISOString().slice(0, 10) : "",
      payment.appointment?.doctor?.name || "",
      payment.appointment?.doctor?.hospital || "",
      payment.amount,
      payment.currency,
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

  const visiblePayments = useMemo(() => payments.filter((payment) => statusFilter === "all" || payment.status === statusFilter), [payments, statusFilter]);
  const paidTotal = payments.filter((payment) => payment.status === "paid").reduce((total, payment) => total + payment.amount, 0);

  return (
    <div className="patient-payments-page">
      <header className="patient-page-heading">
        <span className="patient-eyebrow">TRANSPARENT & SECURE</span>
        <h1>Payments & bills</h1>
        <p>Review payment records linked to your appointments. Payment status is verified by the server.</p>
      </header>
      <section className="patient-payment-summary">
        <span className="patient-payment-summary-icon">₹</span>
        <span><small>Total verified payments</small><strong>{loading ? "—" : currency(paidTotal)}</strong></span>
        <span className="patient-payment-summary-count">{loading ? "—" : `${payments.length} transaction${payments.length === 1 ? "" : "s"}`}</span>
      </section>
      <div className="patient-record-toolbar">
        <label className="patient-filter-select"><span className="sr-only">Filter payment status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All transactions</option><option value="pending">Pending</option><option value="processing">Processing</option><option value="created">Awaiting payment</option><option value="paid">Paid</option><option value="failed">Failed</option><option value="refund-pending">Refund pending</option><option value="refunded">Refunded</option><option value="cancelled">Cancelled</option></select></label>
        <button type="button" className="button button-outline button-small" disabled={!visiblePayments.length} onClick={() => exportPayments(visiblePayments)}>Export CSV</button>
      </div>
      {error && <div className="inline-error error-banner" role="alert">{error}<button type="button" className="text-link" onClick={() => window.location.reload()}>Retry</button></div>}
      {loading ? <div className="patient-record-skeletons"><i /><i /><i /></div> : visiblePayments.length ? (
        <div className="patient-payment-list">
          {visiblePayments.map((payment) => <article className="patient-payment-card" key={payment.id}>
            <div className="patient-payment-icon" aria-hidden="true">₹</div>
            <div className="patient-payment-detail">
              <strong>{payment.appointment?.doctor?.name || "Appointment payment"}</strong>
              <span>{payment.appointment?.doctor?.speciality || "Consultation"}{payment.appointment?.doctor?.hospital ? ` · ${payment.appointment.doctor.hospital}` : ""} · {payment.paymentMethod === "cash-at-hospital" ? "Cash at Hospital" : "Razorpay"}</span>
              <small>{payment.appointment?.date ? `${formatDate(payment.appointment.date)} · ${payment.appointment.slot || ""}` : "Appointment details unavailable"} · Updated {payment.createdAt ? new Date(payment.createdAt).toLocaleDateString() : "date unavailable"}</small>
            </div>
            <strong className="patient-payment-amount">{currency(payment.amount, payment.currency)}</strong>
            <div className="patient-payment-actions"><span className={`patient-payment-status payment-${payment.status}`}>{payment.status.replaceAll("-", " ")}</span>{payment.status === "paid" && <button type="button" className="subtle-button" disabled={receiptLoading === payment.id} onClick={() => printReceipt(payment.id)}>{receiptLoading === payment.id ? "Preparing…" : "Print / Save receipt"}</button>}</div>
          </article>)}
        </div>
      ) : <div className="patient-empty-state"><span>₹</span><strong>{payments.length ? "No matching payments" : "No payment records yet"}</strong><p>{payments.length ? "Choose another status filter." : "Verified payments for your appointments will appear here."}</p>{!payments.length && <Link to="/my-appointment" className="text-link">View appointments <span aria-hidden="true">→</span></Link>}</div>}
      {receipt && createPortal(<section className="payment-receipt-print" aria-label="Payment receipt">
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
      </section>, document.body)}
      <p className="patient-privacy-note">This list shows records returned for your account only. It does not expose payment-provider credentials or card details.</p>
    </div>
  );
}
