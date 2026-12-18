import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, hospitalDate } from "../api/client";
import { distanceInKilometers, getBrowserLocation } from "../services/geo";

const categories = {
  general_ward: { label: "General Ward", bedType: "general" },
  semi_private: { label: "Semi-Private", bedType: "semi_private" },
  private_room: { label: "Private Room", bedType: "private" },
  deluxe_room: { label: "Deluxe Room", bedType: "private" },
  icu_room: { label: "ICU", bedType: "icu" },
  maternity_room: { label: "Maternity", bedType: "maternity" },
  pediatric_room: { label: "Pediatric", bedType: "pediatric" },
};
const bedLabels = {
  general: "General Ward",
  semi_private: "Semi-Private",
  private: "Private",
  icu: "ICU",
  emergency: "Emergency",
  pediatric: "Pediatric",
  maternity: "Maternity",
  isolation: "Isolation",
  other: "Other",
};

const statusLabels = {
  pending: "Pending",
  under_review: "Under Review",
  approved: "Approved",
  confirmed: "Confirmed",
  rejected: "Rejected",
  cancelled: "Cancelled",
  completed: "Completed",
};

const money = (value) => new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
}).format(value || 0);

function AvailabilityBadge({ count }) {
  const state = count <= 0 ? "unavailable" : count < 3 ? "limited" : "available";
  return <span className={`admission-availability admission-${state}`}>
    {state === "unavailable" ? "Unavailable" : state === "limited" ? `${count} available · limited` : `${count} available`}
  </span>;
}

function BookingDialog({ hospital, saving, error, onClose, onSubmit }) {
  const roomTypes = hospital.roomTypes || [];
  const firstRoomType = roomTypes[0]?.roomType || "";
  const [values, setValues] = useState({
    roomType: firstRoomType,
    requestedAdmissionDate: hospitalDate(),
    estimatedDischargeDate: "",
    admissionReason: "",
    patientName: "",
    patientPhone: "",
  });
  const selectedType = roomTypes.find(({ roomType }) => roomType === values.roomType);
  const category = categories[values.roomType];
  const estimatedDays = values.estimatedDischargeDate
    ? Math.max(1, Math.ceil((new Date(`${values.estimatedDischargeDate}T00:00:00Z`) - new Date(`${values.requestedAdmissionDate}T00:00:00Z`)) / 86400000))
    : 1;
  const estimate = (selectedType?.pricePerDay || 0) * estimatedDays;

  const submit = (event) => {
    event.preventDefault();
    if (!category) return;
    onSubmit({
      hospital: hospital._id,
      roomType: values.roomType,
      bedType: category.bedType,
      requestedAdmissionDate: values.requestedAdmissionDate,
      ...(values.estimatedDischargeDate ? { estimatedDischargeDate: values.estimatedDischargeDate } : {}),
      admissionReason: values.admissionReason,
      ...(values.patientName.trim() ? { patientName: values.patientName.trim() } : {}),
      ...(values.patientPhone.trim() ? { patientPhone: values.patientPhone.trim() } : {}),
    });
  };

  return <div className="admission-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <section className="admission-dialog" role="dialog" aria-modal="true" aria-labelledby="admission-dialog-title">
      <header><div><span className="admission-eyebrow">ADMISSION REQUEST</span><h2 id="admission-dialog-title">Request a bed</h2><p>{hospital.name}</p></div><button type="button" className="admission-close" onClick={onClose} disabled={saving} aria-label="Close">×</button></header>
      {error && <p className="admission-error" role="alert">{error}</p>}
      {!roomTypes.length ? <div className="admission-empty">This hospital has not configured bookable room categories yet.</div> : <form onSubmit={submit}>
        <div className="admission-form-grid">
          <label>Room category
            <select required value={values.roomType} onChange={(event) => setValues((current) => ({ ...current, roomType: event.target.value }))}>
              {roomTypes.map((item) => <option value={item.roomType} key={item.roomType}>{item.roomLabel} · {item.availableBedCount} beds available</option>)}
            </select>
          </label>
          <label>Admission date<input type="date" min={hospitalDate(0, hospital.timeZone || "Asia/Kolkata")} required value={values.requestedAdmissionDate} onChange={(event) => setValues((current) => ({ ...current, requestedAdmissionDate: event.target.value }))} /></label>
          <label>Estimated discharge (optional)<input type="date" min={values.requestedAdmissionDate || hospitalDate(0, hospital.timeZone || "Asia/Kolkata")} value={values.estimatedDischargeDate} onChange={(event) => setValues((current) => ({ ...current, estimatedDischargeDate: event.target.value }))} /></label>
          <label>Your name (optional)<input maxLength="80" value={values.patientName} onChange={(event) => setValues((current) => ({ ...current, patientName: event.target.value }))} placeholder="Use profile name" /></label>
          <label>Contact phone<input type="tel" maxLength="30" value={values.patientPhone} onChange={(event) => setValues((current) => ({ ...current, patientPhone: event.target.value }))} placeholder="Use profile phone" /></label>
        </div>
        <label>Admission reason<textarea required minLength="5" maxLength="1000" rows="3" value={values.admissionReason} onChange={(event) => setValues((current) => ({ ...current, admissionReason: event.target.value }))} placeholder="Briefly describe the reason for admission" /></label>
        <div className="admission-estimate"><span>Estimated room charges</span><strong>{money(estimate)}</strong><small>Based on {money(selectedType?.pricePerDay)} per day for at least one day. Final charges are confirmed by the hospital.</small></div>
        <p className="admission-form-note">Submitting sends a request only. No bed is reserved until hospital staff review and approve it.</p>
        <footer><button type="button" className="admission-button admission-button-light" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="admission-button admission-button-primary" disabled={saving || !roomTypes.length}>{saving ? "Submitting…" : "Submit request"}</button></footer>
      </form>}
    </section>
  </div>;
}

function HospitalCard({ hospital, mode, onBook, onShowDetails, details, detailsLoading, distance }) {
  const availability = hospital.availability || {};
  const bedTypes = Object.entries(availability.byType || {});
  const roomTypes = hospital.roomTypes || [];
  const facilities = [...new Set([...(hospital.facilities || []), ...(hospital.services || [])])];
  const image = hospital.image || hospital.images?.[0];
  const directions = Number.isFinite(hospital.location?.latitude) && Number.isFinite(hospital.location?.longitude)
    ? `https://www.google.com/maps/dir/?api=1&destination=${hospital.location.latitude},${hospital.location.longitude}`
    : "";
  return <article className="admission-hospital-card">
    {image ? <img className="admission-hospital-image" src={image} alt={`${hospital.name}`} loading="lazy" /> : <div className="admission-hospital-image admission-hospital-placeholder" aria-hidden="true">+</div>}
    <div className="admission-hospital-body">
      <div className="admission-hospital-heading"><div><span className="admission-hospital-type">{hospital.hospitalType || "Hospital"}</span><h2>{hospital.name}</h2><p>{hospital.address?.city || "Location details not published"}{hospital.address?.region ? ` · ${hospital.address.region}` : ""}{distance != null ? ` · ${distance.toFixed(1)} km away` : ""}</p></div>
        <AvailabilityBadge count={availability.availableBeds || 0} />
      </div>
      {hospital.contactDetailsVerified && <div className="admission-contact">{hospital.phone && <a href={`tel:${hospital.phone}`}>{hospital.phone}</a>}{hospital.address?.line1 && <span>{[hospital.address.line1, hospital.address.line2, hospital.address.city, hospital.address.region].filter(Boolean).join(", ")}</span>}</div>}
      {(mode === "search" || mode === "beds" || mode === "quick") && <section className="admission-card-section"><h3>Live bed availability</h3>
        {bedTypes.length ? <><div className="admission-bed-grid">{bedTypes.map(([type, counts]) => <div className="admission-bed-type" key={type}><span>{bedLabels[type] || type.replaceAll("_", " ")}</span><AvailabilityBadge count={counts.available || 0} /><small>{counts.total || 0} total · {counts.occupied || 0} occupied · {counts.reserved || 0} reserved · {counts.maintenance || 0} maintenance</small></div>)}</div>{availability.lastUpdatedAt && <small className="admission-inventory-updated">Inventory updated {new Date(availability.lastUpdatedAt).toLocaleString()}</small>}</> : <p className="admission-muted">No live bed inventory has been configured.</p>}
      </section>}
      {(mode === "search" || mode === "rooms" || mode === "quick") && <section className="admission-card-section"><h3>Room availability</h3>
        {roomTypes.length ? <div className="admission-room-grid">{roomTypes.map((room) => <div className="admission-room-type" key={room.roomType}><span>{room.roomLabel}</span><AvailabilityBadge count={room.availableBedCount || 0} /><small>{room.availableRoomCount} available / {room.roomCount} rooms · {room.availableBedCount} beds · from {money(room.pricePerDay)}/day · {room.airConditioning}</small><small>{(room.facilities || []).join(" · ") || "Standard facilities"}</small>{room.lastUpdatedAt && <small>Updated {new Date(room.lastUpdatedAt).toLocaleString()}</small>}</div>)}</div> : <p className="admission-muted">No room categories are listed.</p>}
      </section>}
      {(mode === "facilities" || mode === "search" || mode === "quick") && <section className="admission-card-section"><h3>Facilities & services</h3><div className="admission-chip-list">{facilities.length ? facilities.map((item) => <span key={item}>{item}</span>) : <small className="admission-muted">No facilities listed.</small>}</div></section>}
      {details && <section className="admission-card-section admission-details"><h3>Departments and clinicians</h3>{detailsLoading ? <p className="admission-muted">Loading hospital details…</p> : <>
        <p><strong>Departments:</strong> {details.departments?.map((item) => item.name).join(", ") || "Not listed"}</p>
        {details.doctors?.length ? <ul>{details.doctors.map((doctor) => <li key={doctor._id}><strong>{doctor.name}</strong> · {doctor.speciality}{doctor.upcomingAvailability?.length ? <small> · next available {new Date(doctor.upcomingAvailability[0].date).toLocaleDateString()} at {doctor.upcomingAvailability[0].startAt}</small> : <small> · no upcoming openings</small>}</li>)}</ul> : <p className="admission-muted">No clinicians listed.</p>}
      </>}</section>}
      <div className="admission-card-actions">
        <button type="button" className="admission-button admission-button-light" onClick={() => onShowDetails(hospital)}>{details ? "Hide details" : "Departments & doctors"}</button>
        {directions && <a className="admission-button admission-button-light" href={directions} target="_blank" rel="noreferrer">Directions ↗</a>}
        {(mode === "search" || mode === "quick" || mode === "rooms") && <button type="button" className="admission-button admission-button-primary" onClick={() => onBook(hospital)}>Request a bed</button>}
        <Link className="admission-button admission-button-light" to={`/patient/doctors?hospitalId=${encodeURIComponent(hospital._id)}`}>Find doctors</Link>
      </div>
    </div>
  </article>;
}

export default function PatientAdmissions({ mode = "search" }) {
  const [hospitals, setHospitals] = useState([]);
  const [bookings, setBookings] = useState([]);
  const [generatedAt, setGeneratedAt] = useState("");
  const [filters, setFilters] = useState({ q: "", city: "", type: "" });
  const [sortBy, setSortBy] = useState("availability");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedHospital, setSelectedHospital] = useState(null);
  const [details, setDetails] = useState({});
  const [detailLoading, setDetailLoading] = useState("");
  const [location, setLocation] = useState(null);
  const [bookingError, setBookingError] = useState("");

  const isBookingView = mode === "bookings" || mode === "history";
  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (isBookingView) {
        const result = await api("/admissions/bookings/me");
        setBookings(result.bookings || []);
      } else {
        const params = new URLSearchParams();
        if (filters.q.trim()) params.set("q", filters.q.trim());
        if (filters.city.trim()) params.set("city", filters.city.trim());
        if (filters.type) params.set("type", filters.type);
        const result = await api(`/admissions/hospitals${params.size ? `?${params}` : ""}`);
        setHospitals(result.hospitals || []);
        setGeneratedAt(result.generatedAt || "");
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [filters, isBookingView]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    if (isBookingView) return undefined;
    const timer = window.setInterval(() => { void refresh(); }, 30000);
    return () => window.clearInterval(timer);
  }, [isBookingView, refresh]);

  const title = {
    search: "Find hospitals",
    beds: "Live bed availability",
    rooms: "Room availability",
    facilities: "Hospital facilities",
    quick: "Quick booking",
    bookings: "My bookings",
    history: "Admission history",
  }[mode] || "Find hospitals";
  const filteredBookings = useMemo(() => bookings.filter((booking) => (
    mode === "history" ? ["completed", "rejected", "cancelled"].includes(booking.status) : !["completed", "rejected", "cancelled"].includes(booking.status)
  )), [bookings, mode]);
  const visibleHospitals = useMemo(() => {
    const sorted = [...hospitals];
    if (location) {
      sorted.sort((a, b) => {
        const first = distanceInKilometers(location, a.location) ?? Number.POSITIVE_INFINITY;
        const second = distanceInKilometers(location, b.location) ?? Number.POSITIVE_INFINITY;
        return first - second;
      });
    } else if (sortBy === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortBy === "price") {
      sorted.sort((a, b) => {
        const first = Math.min(...(a.roomTypes || []).map((room) => room.pricePerDay), Number.POSITIVE_INFINITY);
        const second = Math.min(...(b.roomTypes || []).map((room) => room.pricePerDay), Number.POSITIVE_INFINITY);
        return first - second;
      });
    } else {
      sorted.sort((a, b) => (b.availability?.availableBeds || 0) - (a.availability?.availableBeds || 0));
    }
    return sorted;
  }, [hospitals, location, sortBy]);

  const openBooking = (hospital) => {
    setBookingError("");
    setSelectedHospital(hospital);
  };
  const submitBooking = async (payload) => {
    setSaving(true);
    setBookingError("");
    try {
      const { booking } = await api("/admissions/bookings", { method: "POST", body: JSON.stringify(payload) });
      setSelectedHospital(null);
      setNotice(`Request ${booking.bookingId} submitted. The hospital will review it before allocating a bed.`);
      await refresh();
    } catch (requestError) {
      setBookingError(requestError.message);
    } finally {
      setSaving(false);
    }
  };
  const toggleDetails = async (hospital) => {
    if (details[hospital._id]) {
      setDetails((current) => ({ ...current, [hospital._id]: null }));
      return;
    }
    setDetailLoading(hospital._id);
    try {
      const result = await api(`/admissions/hospitals/${hospital._id}`);
      setDetails((current) => ({ ...current, [hospital._id]: result.hospital }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDetailLoading("");
    }
  };
  const cancelBooking = async (booking) => {
    if (!window.confirm(`Cancel admission request ${booking.bookingId}?`)) return;
    setError("");
    try {
      await api(`/admissions/bookings/${booking._id}/cancel`, { method: "PATCH", body: "{}" });
      setNotice(`Request ${booking.bookingId} cancelled.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  };
  const useLocationForQuickBook = async () => {
    setError("");
    try {
      setLocation(await getBrowserLocation());
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return <main className="patient-admissions-page">
    <header className="patient-admissions-heading"><div><span className="admission-eyebrow">MEDIBOOK ADMISSIONS</span><h1>{title}</h1><p>Live room and bed information from hospital inventory. Admission requests are reviewed by hospital staff.</p></div>
      {!isBookingView && <div className="admission-live-status"><i /> Live availability <small>{generatedAt ? `updated ${new Date(generatedAt).toLocaleTimeString()}` : "refreshes every 30 seconds"}</small></div>}
    </header>
    {notice && <div className="admission-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
    {error && <div className="admission-error" role="alert">{error}<button type="button" onClick={() => void refresh()}>Retry</button></div>}

    {isBookingView ? <section className="admission-booking-list" aria-live="polite">
      {loading ? <div className="admission-loading">Loading your admission requests…</div> : filteredBookings.length ? filteredBookings.map((booking) => <article className="admission-booking-card" key={booking._id}>
        <div className="admission-booking-heading"><div><span className="admission-eyebrow">{booking.bookingId}</span><h2>{booking.hospital?.name || "Hospital"}</h2><p>{categories[booking.roomType]?.label || booking.roomType} · Requested {new Date(booking.requestedAdmissionDate).toLocaleDateString()}</p></div><span className={`admission-status admission-status-${booking.status}`}>{statusLabels[booking.status] || booking.status}</span></div>
        <div className="admission-booking-facts"><span>Estimated charges <strong>{money(booking.estimatedCost)}</strong></span><span>Request date <strong>{new Date(booking.createdAt).toLocaleDateString()}</strong></span>{booking.bed && <span>Assigned bed <strong>{booking.bed.bedNumber} · {booking.room?.roomNumber}</strong></span>}</div>
        <div className="admission-history-timeline">{(booking.statusHistory || []).map((entry, index) => <span key={`${entry.status}-${index}`}><i />{statusLabels[entry.status] || entry.status.replaceAll("_", " ")} · {new Date(entry.changedAt).toLocaleString()}</span>)}</div>
        {["pending", "under_review", "approved"].includes(booking.status) && <button type="button" className="admission-button admission-button-light" onClick={() => void cancelBooking(booking)}>Cancel request</button>}
      </article>) : <div className="admission-empty"><strong>{mode === "history" ? "No previous admissions" : "No active admission requests"}</strong><p>When you submit a request, its status and updates will appear here.</p><Link className="admission-button admission-button-primary" to="/patient/quick-book">Find a hospital</Link></div>}
    </section> : <>
      <form className="admission-search-form" onSubmit={(event) => { event.preventDefault(); void refresh(); }}>
        <label>Hospital or location<input maxLength="100" placeholder="Search a hospital name" value={filters.q} onChange={(event) => setFilters((current) => ({ ...current, q: event.target.value }))} /></label>
        <label>City<input maxLength="80" placeholder="City" value={filters.city} onChange={(event) => setFilters((current) => ({ ...current, city: event.target.value }))} /></label>
        <label>Hospital type<select value={filters.type} onChange={(event) => setFilters((current) => ({ ...current, type: event.target.value }))}><option value="">All types</option>{["general", "multispecialty", "specialty", "clinic", "maternity", "pediatric"].map((item) => <option key={item} value={item}>{item.replaceAll("_", " ")}</option>)}</select></label>
        <label>Sort by<select value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="availability">Availability</option><option value="name">Name</option><option value="price">Lowest room rate</option></select></label>
        <button className="admission-button admission-button-primary" type="submit" disabled={loading}>Search</button>
        {mode === "quick" && <button className="admission-button admission-button-light" type="button" onClick={() => void useLocationForQuickBook()}>Find nearest</button>}
      </form>
      {loading ? <div className="admission-loading" aria-live="polite">Loading hospitals and live availability…</div> : visibleHospitals.length ? <div className="admission-hospital-list">
        {visibleHospitals.map((hospital) => <HospitalCard
          key={hospital._id}
          hospital={hospital}
          mode={mode}
          onBook={openBooking}
          onShowDetails={toggleDetails}
          details={details[hospital._id]}
          detailsLoading={detailLoading === hospital._id}
          distance={location ? distanceInKilometers(location, hospital.location) : null}
        />)}
      </div> : <div className="admission-empty"><strong>No hospitals match these filters</strong><p>Try a nearby city or broaden your search.</p></div>}
    </>}
    {selectedHospital && <BookingDialog key={selectedHospital._id} hospital={selectedHospital} saving={saving} error={bookingError} onClose={() => setSelectedHospital(null)} onSubmit={submitBooking} />}
  </main>;
}
