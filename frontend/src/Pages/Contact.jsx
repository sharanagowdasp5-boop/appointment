import { useEffect, useMemo, useState } from "react";
import { m as motion } from "framer-motion";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";
import { directionsUrl } from "../services/geo";
import { isAdminRole } from "../services/roleRouting";

export default function Contact() {
  const { user } = useApp();
  const canEditHospitalContacts = isAdminRole(user?.role);
  const [hospitals, setHospitals] = useState([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const visibleHospitals = useMemo(() => hospitals.filter((hospital) => {
    const searchText = `${hospital.name} ${hospital.address?.city || ""} ${hospital.address?.region || ""}`.toLowerCase();
    return searchText.includes(query.trim().toLowerCase());
  }), [hospitals, query]);

  useEffect(() => {
    let active = true;
    api("/hospitals")
      .then(({ hospitals: items }) => {
        if (!active) return;
        setHospitals((items || []).filter((hospital) => hospital.contactDetailsVerified));
        setError("");
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return (
    <article className="info-page">
      <span className="eyebrow">WE’RE HERE TO HELP</span>
      <h1>Let’s talk about your care.</h1>
      <p>For appointment changes and hospital-specific questions, contact the care location where you booked your visit.</p>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {loading && <p className="loading-line">Loading verified hospital contacts…</p>}
      {hospitals.length > 0 && <div className="contact-search">
        <label className="directory-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search hospitals by name or location" placeholder="Search by hospital, city, or region" />{query && <button className="directory-search-clear" type="button" onClick={() => setQuery("")} aria-label="Clear hospital search">×</button>}</label>
        <span className="appointment-count">{visibleHospitals.length} locations</span>
      </div>}
      {visibleHospitals.length ? <div className="contact-card">{visibleHospitals.map((hospital, index) => {
        const address = [hospital.address?.line1, hospital.address?.line2, hospital.address?.city, hospital.address?.region, hospital.address?.postalCode, hospital.address?.country].filter(Boolean).join(", ");
        const hasCoordinates = Number.isFinite(hospital.location?.latitude) && Number.isFinite(hospital.location?.longitude);
        return <motion.div
          key={hospital._id}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.26, delay: Math.min(index * 0.04, 0.24), ease: [0.16, 1, 0.3, 1] }}
        ><strong>{hospital.name}</strong>{address && <p>{address}</p>}{hospital.phone && <p><a className="text-link" href={`tel:${hospital.phone}`}>{hospital.phone} →</a></p>}{hospital.emergencyPhone && <p>Emergency: <a className="text-link" href={`tel:${hospital.emergencyPhone}`}>{hospital.emergencyPhone} →</a></p>}{hospital.email && <p><a className="text-link" href={`mailto:${hospital.email}`}>{hospital.email} →</a></p>}{hospital.workingHours && <p>Working hours: {hospital.workingHours}</p>}{hasCoordinates && <a className="button button-outline button-small" href={directionsUrl(hospital.location)} target="_blank" rel="noreferrer">Get directions</a>}{canEditHospitalContacts && <p><Link className="button button-outline button-small" to={`/admin?editHospitalContact=${encodeURIComponent(hospital._id)}#admin-settings`}>Edit public contact</Link></p>}</motion.div>;
      })}</div> : !loading && !error && !hospitals.length && <p className="muted-copy">Hospital contact information has not been published yet. Please check back later.</p>}
      {!loading && !visibleHospitals.length && hospitals.length > 0 && <div className="empty-state compact-empty"><strong>No published hospitals match</strong><p>Try another hospital name, city, or region.</p><button className="text-link" type="button" onClick={() => setQuery("")}>Clear search <span className="arrow-inline" aria-hidden="true">→</span></button></div>}
      <p className="contact-emergency">For urgent or emergency care, contact your local emergency services. Please don’t send private health information through the AI assistant.</p>
    </article>
  );
}
