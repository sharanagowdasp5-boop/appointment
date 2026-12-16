import { useCallback, useEffect, useRef, useState } from "react";
import { api, formatDate } from "../api/client";
import { appointmentIdFromInput } from "../services/appointmentQr";
import useAppointmentUpdates from "../hooks/useAppointmentUpdates";
import SmartAssignmentPanel from "../Components/SmartAssignmentPanel";

function ReceptionistDashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [cashPayments, setCashPayments] = useState([]);
  const [appointmentQuery, setAppointmentQuery] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [page, setPage] = useState(1);
  const [selectedAppointment, setSelectedAppointment] = useState(null);
  const [manualCode, setManualCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingCheckIn, setSavingCheckIn] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState("");
  const [scannerMessage, setScannerMessage] = useState("");
  const [syncedAt, setSyncedAt] = useState(null);
  const videoRef = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: "25",
        search: appointmentQuery,
      });
      const [result, paymentData] = await Promise.all([
        api(`/reception/dashboard?${params.toString()}`),
        api("/reception/cash-payments"),
      ]);
      setDashboard(result);
      setCashPayments(paymentData.payments || []);
      setSyncedAt(new Date());
      setError("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [appointmentQuery, page]);

  const connection = useAppointmentUpdates(refresh, null, { "appointment:assigned": refresh });

  useEffect(() => {
    refresh();
  }, [refresh]);

  const verifyAppointment = useCallback(async (input) => {
    const appointmentId = appointmentIdFromInput(input);
    if (!appointmentId) {
      setError("Enter a valid appointment ID or scan a MediBook appointment QR code.");
      return;
    }
    setError("");
    setNotice("");
    try {
      const { appointment } = await api(`/reception/appointments/${encodeURIComponent(appointmentId)}`);
      setSelectedAppointment(appointment);
      setManualCode(appointmentId);
      setScannerMessage("");
    } catch (requestError) {
      setSelectedAppointment(null);
      setError(requestError.message);
    }
  }, []);

  useEffect(() => {
    if (!scannerOpen) return undefined;
    let cancelled = false;
    let stream;
    let frameId;
    let detector;

    const stopScannerWithError = (message) => {
      setScannerError(message);
      setScannerOpen(false);
    };

    const scan = async () => {
      if (cancelled || !videoRef.current || !detector) return;
      try {
        const codes = await detector.detect(videoRef.current);
        if (cancelled) return;
        if (codes.length) {
          const appointmentId = appointmentIdFromInput(codes[0].rawValue);
          if (!appointmentId) {
            stopScannerWithError("This QR code is not a MediBook appointment code. Use the manual lookup instead.");
            return;
          }
          setScannerMessage("QR scanned. Verifying the appointment…");
          setScannerOpen(false);
          await verifyAppointment(appointmentId);
          return;
        }
      } catch (scanError) {
        stopScannerWithError(scanError.message || "QR scanning failed. Enter the appointment ID manually.");
        return;
      }
      frameId = window.requestAnimationFrame(scan);
    };

    const startScanner = async () => {
      const BarcodeDetectorConstructor = window.BarcodeDetector;
      if (!BarcodeDetectorConstructor) {
        stopScannerWithError("This browser does not support camera QR scanning. Enter the appointment ID manually.");
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        stopScannerWithError("Camera access is unavailable. Open this page over HTTPS or enter the appointment ID manually.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        detector = new BarcodeDetectorConstructor({ formats: ["qr_code"] });
        frameId = window.requestAnimationFrame(scan);
      } catch (cameraError) {
        stopScannerWithError(cameraError.message || "Camera permission was denied or the camera is unavailable.");
      }
    };

    setScannerError("");
    startScanner();
    return () => {
      cancelled = true;
      if (frameId) window.cancelAnimationFrame(frameId);
      stream?.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [scannerOpen, verifyAppointment]);

  const submitManualLookup = async (event) => {
    event.preventDefault();
    await verifyAppointment(manualCode);
  };

  const submitSearch = (event) => {
    event.preventDefault();
    setPage(1);
    setAppointmentQuery(searchDraft.trim());
  };

  const checkIn = async () => {
    if (!selectedAppointment) return;
    setSavingCheckIn(true);
    setError("");
    setNotice("");
    try {
      const { appointment } = await api(`/reception/appointments/${encodeURIComponent(selectedAppointment.id)}/check-in`, { method: "PATCH" });
      setSelectedAppointment((current) => current ? { ...current, status: appointment.status, queueToken: appointment.queueToken } : current);
      setNotice(appointment.queueToken
        ? `${selectedAppointment.patientName} checked in and assigned token #${appointment.queueToken}.`
        : `${selectedAppointment.patientName} checked in. The queue token is being assigned.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingCheckIn(false);
    }
  };

  const collectCashPayment = async (payment) => {
    if (!window.confirm(`Confirm that ₹${payment.amount.toLocaleString("en-IN")} was received at reception?`)) return;
    setError("");
    setNotice("");
    try {
      const { payment: collected } = await api(`/admin/payments/${encodeURIComponent(payment.id)}/cash-collected`, { method: "PATCH" });
      setNotice(`Cash payment recorded. Receipt ${collected.receiptNumber}.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const appointmentIsToday = selectedAppointment
    && dashboard?.date === new Date(selectedAppointment.date).toISOString().slice(0, 10);
  const canCheckIn = selectedAppointment?.status === "confirmed"
    && selectedAppointment.visitType !== "online"
    && appointmentIsToday;

  if (loading && !dashboard) return <div className="loading-line page-loading">Preparing the reception desk…</div>;

  return (
    <div className="staff-page receptionist-page">
      <div className="page-intro receptionist-intro">
        <span className="eyebrow">PATIENT ARRIVAL & QUEUE OPERATIONS</span>
        <h1>Reception desk</h1>
        <p>{dashboard?.hospital?.name || "Your assigned hospital"} · Today’s appointments, arrival verification, and live waiting queues.</p>
      </div>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status"><span>✓</span>{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}

      <section className="staff-metrics receptionist-metrics" id="reception-overview" aria-label="Today's reception metrics">
        <div className="metric-card"><span>▣</span><small>Today's appointments</small><strong>{dashboard?.total ?? "—"}</strong></div>
        <div className="metric-card"><span>✓</span><small>Confirmed · shown</small><strong>{dashboard?.appointments.filter((item) => item.status === "confirmed").length ?? "—"}</strong></div>
        <div className="metric-card"><span>◷</span><small>Checked in · shown</small><strong>{dashboard?.appointments.filter((item) => item.status === "checked-in").length ?? "—"}</strong></div>
        <div className="metric-card"><span>⌕</span><small>Active queues</small><strong>{dashboard?.queues.length ?? "—"}</strong></div>
      </section>

      <SmartAssignmentPanel onAssigned={refresh} />

      <div className="receptionist-workspace">
        <section className="staff-card receptionist-check-in-card" id="reception-check-in">
          <div className="staff-section-heading">
            <div><h2>Verify arrival</h2><p>Scan the appointment QR or enter its ID. Only appointments at this hospital can be checked in.</p></div>
            <button type="button" className="button button-outline button-small" onClick={() => { setScannerError(""); setScannerOpen((open) => !open); }}>
              {scannerOpen ? "Close scanner" : "Scan QR code"}
            </button>
          </div>
          {scannerError && <p className="inline-error" role="alert">{scannerError}</p>}
          {scannerMessage && <p className="muted-copy" role="status">{scannerMessage}</p>}
          {scannerOpen && <div className="reception-qr-scanner">
            <video ref={videoRef} autoPlay muted playsInline aria-label="Appointment QR scanner camera" />
            <p>Point the camera at the appointment QR code.</p>
          </div>}
          <form className="reception-lookup-form" onSubmit={submitManualLookup}>
            <label htmlFor="reception-appointment-code">Appointment ID or QR value</label>
            <div><input id="reception-appointment-code" value={manualCode} onChange={(event) => setManualCode(event.target.value)} placeholder="Paste or type the appointment ID" autoComplete="off" />
              <button className="button button-primary button-small">Verify appointment</button>
            </div>
          </form>

          {selectedAppointment && <article className="reception-verified-card" aria-live="polite">
            <div className="staff-section-heading">
              <div><span className="eyebrow">ARRIVAL RECORD VERIFIED</span><h3>{selectedAppointment.patientName}</h3></div>
              <span className={`status-pill status-${selectedAppointment.status}`}>{selectedAppointment.status.replaceAll("-", " ")}</span>
            </div>
            <dl className="reception-verified-details">
              <div><dt>Appointment ID</dt><dd>{selectedAppointment.id}</dd></div>
              <div><dt>Phone</dt><dd>{selectedAppointment.patientPhone || "Not provided"}</dd></div>
              <div><dt>Doctor</dt><dd>{selectedAppointment.doctor.name}{selectedAppointment.doctor.speciality ? ` · ${selectedAppointment.doctor.speciality}` : ""}</dd></div>
              <div><dt>Date & time</dt><dd>{formatDate(selectedAppointment.date)} · {selectedAppointment.slot}</dd></div>
              <div><dt>Visit type</dt><dd>{selectedAppointment.visitType || "In-person"}</dd></div>
              <div><dt>Queue token</dt><dd>{selectedAppointment.queueToken ? `#${selectedAppointment.queueToken}` : "Assigned by queue"}</dd></div>
            </dl>
            {selectedAppointment.status === "confirmed" && !appointmentIsToday && <p className="inline-error" role="alert">This appointment is not scheduled for today.</p>}
            <button type="button" className="button button-primary" disabled={!canCheckIn || savingCheckIn} onClick={checkIn}>
              {savingCheckIn ? "Checking in…" : selectedAppointment.status === "checked-in" ? "Patient already checked in" : "Confirm patient check-in"}
            </button>
          </article>}
        </section>

        <section className="staff-card receptionist-appointment-card">
          <div className="staff-section-heading">
            <div><h2>Today’s appointments</h2><p>Search by patient name, phone, or appointment ID.</p></div>
            <span className="appointment-count">{dashboard?.total ?? 0} records</span>
          </div>
          <form className="reception-search-form" onSubmit={submitSearch}>
            <input aria-label="Search today's appointments" value={searchDraft} onChange={(event) => setSearchDraft(event.target.value)} placeholder="Name, phone, or appointment ID" />
            <button className="button button-outline button-small">Search</button>
            <button type="button" className="subtle-button" onClick={() => { setSearchDraft(""); setAppointmentQuery(""); setPage(1); }}>Clear</button>
          </form>
          <div className="reception-appointment-list">
            {(dashboard?.appointments || []).map((appointment) => (
              <article className="reception-appointment-row" key={appointment.id}>
                <div>
                  <strong>{appointment.patientName} <span>·</span> {appointment.slot}</strong>
                  <small>{appointment.doctor.name} · {appointment.patientPhone || "Phone not provided"} · {appointment.id}</small>
                </div>
                <span className="reception-row-token">{appointment.queueToken ? `#${appointment.queueToken}` : "No token"}</span>
                <span className={`status-pill status-${appointment.status}`}>{appointment.status.replaceAll("-", " ")}</span>
                <button type="button" className="subtle-button" onClick={() => verifyAppointment(appointment.id)}>Verify</button>
              </article>
            ))}
            {!dashboard?.appointments?.length && <p className="muted-copy">No appointments match this search for today.</p>}
          </div>
          <div className="reception-pagination">
            <button type="button" className="subtle-button" disabled={!dashboard || dashboard.page <= 1} onClick={() => setPage((current) => Math.max(current - 1, 1))}>Previous</button>
            <span>Page {dashboard?.page || 1} of {Math.max(dashboard?.totalPages || 1, 1)}</span>
            <button type="button" className="subtle-button" disabled={!dashboard || dashboard.page >= dashboard.totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
          </div>
        </section>
      </div>

      <section className="staff-card live-queue-admin-card receptionist-queue-card" id="reception-queue">
        <div className="staff-section-heading">
          <div><h2>Live waiting queues</h2><p>Assigned-hospital queue status · {connection === "live" ? "real-time updates" : "automatic polling"}{syncedAt ? ` · Last updated ${syncedAt.toLocaleTimeString()}` : ""}.</p></div>
          <button type="button" className="subtle-button" onClick={refresh}>Refresh</button>
        </div>
        {dashboard?.queues.length ? <div className="live-queue-admin-list">
          {dashboard.queues.map(({ doctor, queue }) => (
            <article className="live-queue-admin-doctor" key={`${doctor.id}-${queue.date}`}>
              <div className="live-queue-admin-heading">
                <span><strong>{doctor.name}</strong><small>{doctor.speciality} · {doctor.hospital}</small></span>
                <span className={queue.isPaused ? "queue-live-paused" : "queue-live-active"}>{queue.isPaused ? "Paused" : "Active"}</span>
              </div>
              <div className="live-queue-admin-stats">
                <span><small>Now serving</small><strong>{queue.currentServing?.queueToken ? `#${queue.currentServing.queueToken}` : "Not started"}</strong></span>
                <span><small>Waiting</small><strong>{queue.waitingCount}</strong></span>
                <span><small>Scheduled</small><strong>{queue.scheduledCount}</strong></span>
              </div>
              <div className="live-queue-admin-patients">
                {queue.appointments.map((item) => <div key={item.appointmentId}>
                  <span><strong>#{item.queueToken ?? "—"} · {item.patientName}</strong><small>{item.slot} · {item.status.replaceAll("-", " ")} · {item.patientsAhead} ahead</small></span>
                  <span>{item.estimatedWaitMinutes == null ? "Paused" : `~${item.estimatedWaitMinutes} min`}</span>
                </div>)}
              </div>
            </article>
          ))}
        </div> : <p className="muted-copy">No active queues at this hospital right now.</p>}
      </section>

      <section className="staff-card receptionist-cash-card">
        <div className="staff-section-heading">
          <div><h2>Cash at hospital</h2><p>Record cash only after the full amount has been received.</p></div>
          <span className="appointment-count">{cashPayments.length} pending</span>
        </div>
        {cashPayments.length ? cashPayments.map((payment) => <div className="staff-row" key={payment.id}>
          <span><strong>{payment.patientName} · ₹{payment.amount.toLocaleString("en-IN")}</strong><small>{payment.appointment?.doctor || "Appointment"} · {payment.appointment?.date ? `${formatDate(payment.appointment.date)} · ${payment.appointment.slot}` : "Appointment details unavailable"}</small></span>
          <button type="button" className="button button-outline button-small" onClick={() => collectCashPayment(payment)}>Confirm cash received</button>
        </div>) : <p className="muted-copy">No pending cash payments at this hospital.</p>}
      </section>
    </div>
  );
}

export default ReceptionistDashboard;
