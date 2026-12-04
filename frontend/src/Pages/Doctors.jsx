import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { commonSpecialties } from "../lib/specialties";

export default function Doctors() {
  const { speciality } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [specialities, setSpecialities] = useState(commonSpecialties);
  const [specialityError, setSpecialityError] = useState("");
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [selected, setSelected] = useState(speciality || "All specialties");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const nextSelection = speciality ? decodeURIComponent(speciality) : "All specialties";
    setSelected(nextSelection);
    if (speciality) setSpecialities((current) => [...new Set([...current, nextSelection])].sort());
  }, [speciality]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api("/doctors")
      .then(({ doctors: results }) => {
        if (!active) return;
        setDoctors(results || []);
        setSpecialities((current) => [...new Set([...current, ...(results || []).map((doctor) => doctor.speciality).filter(Boolean)])].sort());
        setError("");
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    api("/specializations")
      .then(({ specializations: results }) => {
        if (!active) return;
        const names = (results || []).map((item) => item.name).filter(Boolean);
        setSpecialities((current) => [...new Set([...current, ...names])].sort());
        setSpecialityError("");
      })
      .catch((requestError) => { if (active) setSpecialityError(requestError.message); });
    return () => { active = false; };
  }, []);

  const visibleDoctors = useMemo(() => doctors.filter((doctor) => {
    const matchesSpeciality = selected === "All specialties" || doctor.speciality?.toLowerCase() === selected.toLowerCase();
    const terms = `${doctor.name} ${doctor.speciality} ${doctor.hospital?.name || ""}`.toLowerCase();
    return matchesSpeciality && terms.includes(query.trim().toLowerCase());
  }), [doctors, selected, query]);

  const chooseSpecialty = (value) => {
    setSelected(value);
    if (value === "All specialties") navigate("/doctors");
    else navigate(`/doctors/${encodeURIComponent(value)}`);
  };
  const updateQuery = (value) => {
    setQuery(value);
    setSearchParams(value ? { q: value } : {}, { replace: true });
  };

  return (
    <div className="directory-page">
      <div className="page-intro"><span className="eyebrow">YOUR CARE TEAM</span><h1>Find the right doctor</h1><p>Browse experienced specialists and book a time that works for you.</p></div>
      <div className="directory-tools">
        <div className="directory-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => updateQuery(event.target.value)} aria-label="Search doctors by name, specialty, or hospital" placeholder="Doctor, specialty, or hospital" />{query && <button className="directory-search-clear" type="button" onClick={() => updateQuery("")} aria-label="Clear search">×</button>}</div>
        <label className="select-wrap"><span className="sr-only">Filter by specialty</span><select value={selected} onChange={(event) => chooseSpecialty(event.target.value)}><option>All specialties</option>{specialities.map((item) => <option key={item}>{item}</option>)}</select><span aria-hidden="true">⌄</span></label>
      </div>
      <div className="specialty-filters" role="group" aria-label="Browse doctors by specialty">
        {["All specialties", ...specialities].map((item, index) => <button key={item} type="button" className={`specialty-chip${selected.toLowerCase() === item.toLowerCase() ? " active" : ""}`} style={{ animationDelay: `${index * 45}ms` }} aria-pressed={selected.toLowerCase() === item.toLowerCase()} onClick={() => chooseSpecialty(item)}>{item}</button>)}
      </div>
      {specialityError && !error && <p className="specialty-data-note" role="status">Live specialty options are unavailable. Showing common specialties instead. {specialityError}</p>}
      <div className="directory-meta"><strong>{visibleDoctors.length} specialist{visibleDoctors.length === 1 ? "" : "s"}</strong><span>Verified clinicians · Secure booking</span></div>
      {loading ? <div className="loading-line">Loading available doctors…</div> : error ? <div className="error-state" role="alert"><strong>We couldn’t load the doctor directory.</strong><p>{error}</p><button className="button button-outline" onClick={() => window.location.reload()}>Try again</button></div> : visibleDoctors.length ? (
        <div className="doctor-grid directory-grid">
          {visibleDoctors.map((doctor) => (
            <button className="doctor-card" key={doctor._id} onClick={() => navigate(`/appointment/${doctor._id}`)}>
              <div className="doctor-photo-wrap"><img src={doctor.image} alt={doctor.name} /><span className="availability-tag"><i /> Available</span></div>
              <div className="doctor-card-content"><div className="doctor-name-row"><strong>{doctor.name}</strong>{doctor.rating > 0 && <span className="doctor-rating">★ {doctor.rating}</span>}</div><p>{doctor.speciality}</p><div className="doctor-card-foot"><span>{doctor.hospital?.name || doctor.experience || "MediBook clinician"}</span><span className="card-arrow">↗</span></div></div>
            </button>
          ))}
        </div>
      ) : <div className="empty-state"><span className="empty-icon">⌕</span><strong>No doctors found</strong><p>Try a different name or specialty. Our directory is updated regularly.</p><button className="text-link" onClick={() => { setQuery(""); chooseSpecialty("All specialties"); }}>Clear filters <span>→</span></button></div>}
    </div>
  );
}
