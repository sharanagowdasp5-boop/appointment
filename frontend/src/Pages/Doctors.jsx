import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";

export default function Doctors() {
  const { speciality } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [specialities, setSpecialities] = useState([]);
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [selected, setSelected] = useState(speciality || "All specialties");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    setSelected(speciality ? decodeURIComponent(speciality) : "All specialties");
  }, [speciality]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api("/doctors")
      .then(({ doctors: results }) => {
        if (!active) return;
        setDoctors(results || []);
        setSpecialities([...new Set((results || []).map((doctor) => doctor.speciality).filter(Boolean))].sort());
        setError("");
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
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

  return (
    <div className="directory-page">
      <div className="page-intro"><span className="eyebrow">YOUR CARE TEAM</span><h1>Find the right doctor</h1><p>Browse experienced specialists and book a time that works for you.</p></div>
      <div className="directory-tools">
        <label className="directory-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => { setQuery(event.target.value); setSearchParams(event.target.value ? { q: event.target.value } : {}); }} aria-label="Search doctors" placeholder="Search a doctor or specialty" /><kbd>⌘ K</kbd></label>
        <label className="select-wrap"><span className="sr-only">Filter by specialty</span><select value={selected} onChange={(event) => chooseSpecialty(event.target.value)}><option>All specialties</option>{specialities.map((item) => <option key={item}>{item}</option>)}</select><span aria-hidden="true">⌄</span></label>
      </div>
      <div className="directory-meta"><strong>{visibleDoctors.length} specialist{visibleDoctors.length === 1 ? "" : "s"}</strong><span>Verified clinicians · Secure booking</span></div>
      {loading ? <div className="loading-line">Loading available doctors…</div> : error ? <div className="error-state" role="alert"><strong>We couldn’t load the doctor directory.</strong><p>{error}</p><button className="button button-outline" onClick={() => window.location.reload()}>Try again</button></div> : visibleDoctors.length ? (
        <div className="doctor-grid directory-grid">
          {visibleDoctors.map((doctor) => (
            <button className="doctor-card" key={doctor._id} onClick={() => navigate(`/appointment/${doctor._id}`)}>
              <div className="doctor-photo-wrap"><img src={doctor.image} alt={doctor.name} /><span className="availability-tag"><i /> Available</span></div>
              <div className="doctor-card-content"><div className="doctor-name-row"><strong>{doctor.name}</strong><span className="doctor-rating">★ {doctor.rating || "4.9"}</span></div><p>{doctor.speciality}</p><div className="doctor-card-foot"><span>{doctor.hospital?.name || doctor.experience || "MediBook clinician"}</span><span className="card-arrow">↗</span></div></div>
            </button>
          ))}
        </div>
      ) : <div className="empty-state"><span className="empty-icon">⌕</span><strong>No doctors found</strong><p>Try a different name or specialty. Our directory is updated regularly.</p><button className="text-link" onClick={() => { setQuery(""); chooseSpecialty("All specialties"); }}>Clear filters <span>→</span></button></div>}
    </div>
  );
}
