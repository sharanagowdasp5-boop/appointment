import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";
import { directionsUrl } from "../services/geo";
import { isAdminRole } from "../services/roleRouting";

export default function Hospitals() {
  const { user } = useApp();
  const canEditHospitalContacts = isAdminRole(user?.role);
  const [searchParams] = useSearchParams();
  const [hospitals, setHospitals] = useState([]);
  const [search, setSearch] = useState(() => searchParams.get("q") || "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setSearch(searchParams.get("q") || "");
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    api("/hospitals")
      .then(({ hospitals: items }) => { if (active) setHospitals(items || []); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const visibleHospitals = useMemo(() => hospitals.filter((hospital) => {
    const text = `${hospital.name} ${hospital.address?.city || ""} ${hospital.address?.region || ""}`.toLowerCase();
    return text.includes(search.trim().toLowerCase());
  }), [hospitals, search]);

  return (
    <div className="patient-directory-page">
      <header className="patient-page-heading">
        <span className="patient-eyebrow">CARE LOCATIONS</span>
        <h1>Find a hospital</h1>
        <p>Browse active hospitals and clinics. Contact details are shown only when verified by the hospital.</p>
      </header>
      <label className="patient-directory-search"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by hospital or city" aria-label="Search hospitals by name or city" />{search && <button type="button" onClick={() => setSearch("")} aria-label="Clear search">×</button>}</label>
      {error && <div className="inline-error error-banner" role="alert">{error}<button className="text-link" type="button" onClick={() => window.location.reload()}>Retry</button></div>}
      {loading ? <div className="patient-hospital-grid" aria-label="Loading hospitals">{[1, 2, 3].map((item) => <div className="patient-hospital-skeleton" key={item} />)}</div> : visibleHospitals.length ? (
        <div className="patient-hospital-grid">
          {visibleHospitals.map((hospital) => {
            const hasCoordinates = Number.isFinite(hospital.location?.latitude) && Number.isFinite(hospital.location?.longitude);
            return <article className="patient-hospital-card" key={hospital._id}>
              <div className="patient-hospital-card-art">
                {hospital.image
                  ? <img className="patient-hospital-card-image" src={hospital.image} alt={`${hospital.name} hospital`} loading="lazy" />
                  : <><span>+</span><i /><i /></>}
              </div>
              <div className="patient-hospital-card-body">
                <div className="patient-hospital-title"><span className="patient-hospital-symbol">⌂</span><div><h2>{hospital.name}</h2><p>{hospital.address?.city || "Location details not published"}{hospital.address?.region ? ` · ${hospital.address.region}` : ""}</p></div></div>
                <div className="patient-hospital-tags">{hospital.hasEmergencyDepartment && <span className="hospital-emergency-tag">Emergency department</span>}{hospital.contactDetailsVerified && <span className="hospital-verified-tag">Verified contact</span>}</div>
                {hospital.contactDetailsVerified && <div className="patient-hospital-contact">
                  {hospital.phone && <a href={`tel:${hospital.phone}`}>{hospital.phone}</a>}
                  {hospital.workingHours && <span>{hospital.workingHours}</span>}
                </div>}
                <div className="patient-hospital-actions">
                  <Link to={`/doctors?hospitalId=${encodeURIComponent(hospital._id)}`} className="button button-outline button-small">Find doctors</Link>
                  {hasCoordinates && <a className="button button-primary button-small" href={directionsUrl(hospital.location)} target="_blank" rel="noreferrer">Directions <span aria-hidden="true">↗</span></a>}
                  {canEditHospitalContacts && <Link className="button button-outline button-small" to={`/admin?editHospitalContact=${encodeURIComponent(hospital._id)}#admin-settings`}>Edit public contact</Link>}
                </div>
              </div>
            </article>;
          })}
        </div>
      ) : <div className="patient-empty-state"><span>⌂</span><strong>{search ? "No hospitals match your search" : "Hospital listings aren’t available yet"}</strong><p>{search ? "Try a nearby city or a different hospital name." : "Active care locations will appear here once they’re listed by the hospital team."}</p>{search && <button className="text-link" type="button" onClick={() => setSearch("")}>Clear search</button>}</div>}
      <p className="patient-directory-disclaimer">Directions open Google Maps. Emergency contact details are available only for verified hospital records. If you have an emergency, contact local emergency services.</p>
    </div>
  );
}
