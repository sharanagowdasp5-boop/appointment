import { useEffect, useRef, useState } from "react";
import { m as motion } from "framer-motion";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";
import { directionsUrl } from "../services/geo";
import { isAdminRole } from "../services/roleRouting";

const pageSize = 12;

function locationLabel(hospital) {
  return [hospital.address?.city, hospital.address?.region].filter(Boolean).join(", ") || "Location details not published";
}

function bedAvailabilityLabel(availability) {
  if (!availability?.totalBeds) return "Availability not reported";
  return `${availability.availableBeds || 0} of ${availability.totalBeds} beds available`;
}

function displayDate(value) {
  return new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(value));
}

export default function Hospitals() {
  const { user } = useApp();
  const canEditHospitalContacts = isAdminRole(user?.role);
  const [searchParams] = useSearchParams();
  const [hospitals, setHospitals] = useState([]);
  const [search, setSearch] = useState(() => searchParams.get("q") || "");
  const [city, setCity] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [ownership, setOwnership] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [detailHospitalId, setDetailHospitalId] = useState("");
  const [detailPreview, setDetailPreview] = useState(null);
  const [detailHospital, setDetailHospital] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");
  const detailDialogRef = useRef(null);

  useEffect(() => {
    setSearch(searchParams.get("q") || "");
    setPage(1);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (search.trim()) params.set("q", search.trim());
      if (city.trim()) params.set("city", city.trim());
      if (specialty.trim()) params.set("specialty", specialty.trim());
      if (ownership) params.set("ownership", ownership);
      setLoading(true);
      setError("");
      try {
        const result = await api(`/admissions/hospitals?${params}`);
        if (!active) return;
        setHospitals(result.hospitals || []);
        setTotal(result.total || 0);
        setTotalPages(Math.max(1, result.totalPages || 1));
      } catch (requestError) {
        if (!active) return;
        setHospitals([]);
        setTotal(0);
        setTotalPages(1);
        setError(requestError.message);
      } finally {
        if (active) setLoading(false);
      }
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [city, ownership, page, retryKey, search, specialty]);

  useEffect(() => {
    const dialog = detailDialogRef.current;
    if (!dialog) return;
    if (detailHospitalId && !dialog.open) dialog.showModal();
    else if (!detailHospitalId && dialog.open) dialog.close();
  }, [detailHospitalId]);

  useEffect(() => {
    if (!detailHospitalId) {
      setDetailHospital(null);
      setDetailLoading(false);
      return undefined;
    }
    let active = true;
    setDetailHospital(null);
    setDetailError("");
    setDetailLoading(true);
    api(`/admissions/hospitals/${encodeURIComponent(detailHospitalId)}`)
      .then(({ hospital }) => { if (active) setDetailHospital(hospital); })
      .catch((requestError) => { if (active) setDetailError(requestError.message); })
      .finally(() => { if (active) setDetailLoading(false); });
    return () => { active = false; };
  }, [detailHospitalId]);

  const openDetails = (hospital) => {
    setDetailPreview(hospital);
    setDetailHospitalId(hospital._id);
  };

  const closeDetails = () => {
    setDetailHospitalId("");
    setDetailPreview(null);
    setDetailHospital(null);
  };

  const clearFilters = () => {
    setSearch("");
    setCity("");
    setSpecialty("");
    setOwnership("");
    setPage(1);
  };

  const displayHospital = detailHospital || detailPreview;
  const details = detailHospital || {};

  return (
    <div className="patient-directory-page">
      <header className="patient-page-heading">
        <span className="patient-eyebrow">CARE LOCATIONS</span>
        <h1>Find a hospital</h1>
        <p>Explore verified hospitals, departments, doctors with available appointment slots, and current bed availability.</p>
      </header>

      <section className="patient-hospital-filters" aria-label="Filter hospitals">
        <label className="patient-hospital-filter-search">Hospital or specialty
          <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Search hospital name" aria-label="Search hospital names" />
        </label>
        <label>City
          <input value={city} onChange={(event) => { setCity(event.target.value); setPage(1); }} placeholder="Any city" aria-label="Filter hospitals by city" />
        </label>
        <label>Department or specialty
          <input value={specialty} onChange={(event) => { setSpecialty(event.target.value); setPage(1); }} placeholder="e.g. Cardiology" aria-label="Filter by department or specialty" />
        </label>
        <label>Ownership
          <select value={ownership} onChange={(event) => { setOwnership(event.target.value); setPage(1); }} aria-label="Filter hospitals by ownership">
            <option value="">All ownership types</option>
            <option value="government">Government</option>
            <option value="private">Private</option>
          </select>
        </label>
        <button type="button" className="button button-outline button-small" onClick={clearFilters}>Clear filters</button>
      </section>

      {error && <div className="inline-error error-banner" role="alert">{error}<button className="text-link" type="button" onClick={() => setRetryKey((value) => value + 1)}>Retry</button></div>}
      <div className="patient-hospital-result-summary" aria-live="polite">
        <span>{loading ? "Finding hospitals…" : `${total} verified hospital${total === 1 ? "" : "s"}`}</span>
        {loading && <span className="hospital-listing-spinner" aria-hidden="true" />}
      </div>

      {loading ? (
        <div className="patient-hospital-grid" aria-label="Loading hospitals">
          {[1, 2, 3].map((item) => <div className="patient-hospital-skeleton" key={item} />)}
        </div>
      ) : hospitals.length ? (
        <>
          <div className="patient-hospital-grid">
            {hospitals.map((hospital, index) => {
              const hasCoordinates = Number.isFinite(hospital.location?.latitude) && Number.isFinite(hospital.location?.longitude);
              const departments = hospital.departments || [];
              const availableDoctors = hospital.availableDoctors || [];
              const doctorDirectory = user?.role === "patient" ? "/patient/doctors" : "/doctors";
              const bookingPath = `${doctorDirectory}?hospitalId=${encodeURIComponent(hospital._id)}`;
              return (
                <motion.article
                  className="patient-hospital-card"
                  key={hospital._id}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, delay: Math.min(index * 0.04, 0.24), ease: [0.16, 1, 0.3, 1] }}
                  whileHover={{ y: -3 }}
                >
                  <div className="patient-hospital-card-art">
                    {hospital.image
                      ? <img className="patient-hospital-card-image" src={hospital.image} alt={`${hospital.name} hospital`} loading="lazy" />
                      : <><span aria-hidden="true">+</span><i /><i /></>}
                  </div>
                  <div className="patient-hospital-card-body">
                    <div className="patient-hospital-title">
                      <span className="patient-hospital-symbol" aria-hidden="true">⌂</span>
                      <div><h2>{hospital.name}</h2><p>{locationLabel(hospital)}</p></div>
                    </div>
                    <div className="patient-hospital-tags">
                      {hospital.ownership && <span className="hospital-ownership-badge">{hospital.ownership}</span>}
                      {hospital.hasEmergencyDepartment && <span className="hospital-emergency-tag">Emergency department</span>}
                      {hospital.contactDetailsVerified && <span className="hospital-verified-tag">Verified</span>}
                    </div>
                    <div className="patient-hospital-facts">
                      <p><strong>Bed availability</strong><span>{bedAvailabilityLabel(hospital.availability)}</span></p>
                      <p><strong>Departments</strong><span>{departments.length ? departments.map((department) => department.name).join(", ") : "No departments listed"}</span></p>
                      <p><strong>Doctors with open slots</strong><span>{availableDoctors.length ? availableDoctors.map((doctor) => doctor.name).join(", ") : "No open appointment slots reported"}</span></p>
                    </div>
                    {hospital.contactDetailsVerified && (hospital.phone || hospital.workingHours) && (
                      <div className="patient-hospital-contact">
                        {hospital.phone && <a href={`tel:${hospital.phone}`}>{hospital.phone}</a>}
                        {hospital.workingHours && <span>{hospital.workingHours}</span>}
                      </div>
                    )}
                    <div className="patient-hospital-actions">
                      <button type="button" className="button button-outline button-small" onClick={() => openDetails(hospital)}>View details</button>
                      <Link to={bookingPath} className="button button-primary button-small">Book appointment</Link>
                      {hasCoordinates && <a className="button button-outline button-small" href={directionsUrl(hospital.location)} target="_blank" rel="noreferrer">Directions <span aria-hidden="true">↗</span></a>}
                      {canEditHospitalContacts && <Link className="button button-outline button-small" to={`/admin?editHospitalContact=${encodeURIComponent(hospital._id)}#admin-settings`}>Edit public contact</Link>}
                    </div>
                  </div>
                </motion.article>
              );
            })}
          </div>
          <nav className="patient-hospital-pagination" aria-label="Hospital directory pages">
            <span>Page {page} of {totalPages}</span>
            <div>
              <button type="button" className="button button-outline button-small" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
              <button type="button" className="button button-outline button-small" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</button>
            </div>
          </nav>
        </>
      ) : (
        <div className="patient-empty-state">
          <span aria-hidden="true">⌂</span>
          <strong>{search || city || specialty || ownership ? "No verified hospitals match these filters" : "Hospital listings aren’t available yet"}</strong>
          <p>{search || city || specialty || ownership ? "Try a nearby city, a different specialty, or clear the filters." : "Active, verified care locations will appear here once they’re listed by the hospital team."}</p>
          {(search || city || specialty || ownership) && <button className="text-link" type="button" onClick={clearFilters}>Clear filters</button>}
        </div>
      )}
      <p className="patient-directory-disclaimer">Bed and appointment availability comes from hospital records and can change. Confirm availability when booking. If you have an emergency, contact local emergency services.</p>

      <dialog ref={detailDialogRef} className="hospital-management-dialog patient-hospital-details-dialog" aria-labelledby="patient-hospital-detail-title" onClose={closeDetails}>
        {displayHospital && (
          <div className="hospital-details-content">
            <div className="hospital-dialog-heading">
              <div><span className="patient-eyebrow">VERIFIED CARE LOCATION</span><h2 id="patient-hospital-detail-title">{displayHospital.name}</h2></div>
              <button type="button" className="hospital-dialog-close" aria-label="Close hospital details" onClick={closeDetails}>×</button>
            </div>
            {detailLoading && <div className="hospital-detail-loading" role="status">Loading hospital details…</div>}
            {detailError && <div className="inline-error error-banner" role="alert">{detailError}</div>}
            {details.image && <img className="hospital-details-image" src={details.image} alt={`${details.name} facility`} />}
            {details.images?.length > 0 && <div className="hospital-gallery-preview">
              {details.images.map((image, index) => <img src={image} alt={`${details.name} gallery image ${index + 1}`} key={image} loading="lazy" />)}
            </div>}
            {detailHospital && (
              <>
                <div className="hospital-detail-badges">
                  {details.ownership && <span className="hospital-ownership-badge">{details.ownership}</span>}
                  <span className="hospital-verification-badge verified">Verified</span>
                  <span className="hospital-status-badge active">Active</span>
                </div>
                <dl className="hospital-detail-list">
                  <div><dt>Address</dt><dd>{[details.address?.line1, details.address?.line2, details.address?.city, details.address?.region, details.address?.postalCode, details.address?.country].filter(Boolean).join(", ") || "Not published"}</dd></div>
                  <div><dt>Contact</dt><dd>{[details.phone, details.email, details.workingHours].filter(Boolean).join(" · ") || "Not published"}</dd></div>
                  <div><dt>Bed availability</dt><dd>{bedAvailabilityLabel(details.availability)}{details.availability?.lastUpdatedAt ? ` · Updated ${new Date(details.availability.lastUpdatedAt).toLocaleString()}` : ""}</dd></div>
                  <div><dt>Facilities</dt><dd>{details.facilities?.join(", ") || "Not listed"}</dd></div>
                  <div><dt>Services</dt><dd>{details.services?.join(", ") || "Not listed"}</dd></div>
                </dl>
                <section className="patient-hospital-detail-section">
                  <h3>Departments and specialties</h3>
                  {details.departments?.length ? <ul>{details.departments.map((department) => <li key={department._id}><strong>{department.name}</strong>{department.specialties?.length > 0 && <span>{department.specialties.join(", ")}</span>}</li>)}</ul> : <p>No active departments are listed.</p>}
                </section>
                <section className="patient-hospital-detail-section">
                  <h3>Room availability</h3>
                  {details.roomTypes?.length ? <ul>{details.roomTypes.map((room) => <li key={room.roomType}><strong>{room.roomLabel}</strong><span>{room.availableBedCount} available bed{room.availableBedCount === 1 ? "" : "s"} · {room.availableRoomCount} available room{room.availableRoomCount === 1 ? "" : "s"}</span></li>)}</ul> : <p>No active room availability is reported.</p>}
                </section>
                <section className="patient-hospital-detail-section">
                  <h3>Doctors with open appointment slots</h3>
                  {details.doctors?.length ? <ul>{details.doctors.map((doctor) => <li key={doctor._id}>
                    <strong>{doctor.name}</strong><span>{doctor.speciality}{doctor.degree ? ` · ${doctor.degree}` : ""}</span>
                    {doctor.upcomingAvailability?.length > 0 && <small>Next availability: {displayDate(doctor.upcomingAvailability[0].date)} at {doctor.upcomingAvailability[0].startAt}</small>}
                  </li>)}</ul> : <p>No upcoming open appointment slots are reported.</p>}
                </section>
              </>
            )}
            <div className="hospital-dialog-actions">
              <button type="button" className="button button-outline" onClick={closeDetails}>Close</button>
              <Link className="button button-primary" to={`${user?.role === "patient" ? "/patient/doctors" : "/doctors"}?hospitalId=${encodeURIComponent(displayHospital._id)}`}>Book appointment</Link>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
