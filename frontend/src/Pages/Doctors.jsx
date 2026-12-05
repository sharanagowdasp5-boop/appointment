import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../lib/api";
import { commonSpecialties } from "../lib/specialties";
import DoctorImage from "../Components/DoctorImage";

const hasFee = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));

export default function Doctors() {
  const { speciality } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [specialities, setSpecialities] = useState(commonSpecialties);
  const [specialityError, setSpecialityError] = useState("");
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [selected, setSelected] = useState(speciality || "All specialties");
  const [selectedHospital, setSelectedHospital] = useState("");
  const [maximumFee, setMaximumFee] = useState("");
  const [sortBy, setSortBy] = useState("rating");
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

  const hospitalOptions = useMemo(() => [...new Map(doctors
    .filter((doctor) => doctor.hospital?._id && doctor.hospital?.name)
    .map((doctor) => [doctor.hospital._id, doctor.hospital.name])).entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((first, second) => first.name.localeCompare(second.name)), [doctors]);

  const visibleDoctors = useMemo(() => doctors.filter((doctor) => {
    const matchesSpeciality = selected === "All specialties" || doctor.speciality?.toLowerCase() === selected.toLowerCase();
    const terms = `${doctor.name} ${doctor.speciality} ${doctor.hospital?.name || ""}`.toLowerCase();
    const matchesHospital = !selectedHospital || doctor.hospital?._id === selectedHospital;
    const fee = Number(doctor.fees);
    const matchesFee = !maximumFee || (hasFee(doctor.fees) && fee <= Number(maximumFee));
    return matchesSpeciality && matchesHospital && matchesFee && terms.includes(query.trim().toLowerCase());
  }).sort((first, second) => {
    if (sortBy === "fee-asc" || sortBy === "fee-desc") {
      const firstHasFee = hasFee(first.fees);
      const secondHasFee = hasFee(second.fees);
      if (firstHasFee !== secondHasFee) return firstHasFee ? -1 : 1;
      const firstFee = Number(first.fees);
      const secondFee = Number(second.fees);
      return (sortBy === "fee-asc" ? firstFee - secondFee : secondFee - firstFee) || first.name.localeCompare(second.name);
    }
    if (sortBy === "name") return first.name.localeCompare(second.name);
    return (Number(second.rating) || 0) - (Number(first.rating) || 0) || first.name.localeCompare(second.name);
  }), [doctors, selected, query, selectedHospital, maximumFee, sortBy]);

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
      <div className="directory-filter-row">
        <label className="select-wrap"><span className="sr-only">Filter by hospital</span><select aria-label="Filter by hospital" value={selectedHospital} onChange={(event) => setSelectedHospital(event.target.value)}><option value="">All hospitals</option>{hospitalOptions.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select><span aria-hidden="true">⌄</span></label>
        <label className="directory-fee-filter">Maximum fee <span>₹</span><input type="number" min="0" step="100" value={maximumFee} onChange={(event) => setMaximumFee(event.target.value)} placeholder="Any fee" aria-label="Maximum consultation fee in rupees" /></label>
        <label className="select-wrap"><span className="sr-only">Sort doctors</span><select aria-label="Sort doctors" value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="rating">Top rated</option><option value="fee-asc">Fee: low to high</option><option value="fee-desc">Fee: high to low</option><option value="name">Name: A to Z</option></select><span aria-hidden="true">⌄</span></label>
        {(selectedHospital || maximumFee) && <button type="button" className="text-link filter-clear-button" onClick={() => { setSelectedHospital(""); setMaximumFee(""); }}>Clear extra filters</button>}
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
              <div className="doctor-photo-wrap"><DoctorImage src={doctor.image} name={doctor.name} alt="" /><span className="availability-tag"><i /> Verified</span></div>
              <div className="doctor-card-content"><div className="doctor-name-row"><strong>{doctor.name}</strong>{doctor.rating > 0 && <span className="doctor-rating">★ {doctor.rating}</span>}</div><p>{doctor.speciality}</p><div className="doctor-card-foot"><span>{doctor.hospital?.name || doctor.experience || "MediBook clinician"}</span><span className="card-arrow">Book appointment <span aria-hidden="true">→</span></span></div></div>
            </button>
          ))}
        </div>
      ) : <div className="empty-state"><span className="empty-icon">⌕</span><strong>No doctors found</strong><p>Try a different name or specialty. Our directory is updated regularly.</p><button className="text-link" onClick={() => { setQuery(""); chooseSpecialty("All specialties"); }}>Clear filters <span className="arrow-inline" aria-hidden="true">→</span></button></div>}
    </div>
  );
}
