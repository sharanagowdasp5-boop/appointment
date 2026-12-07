import { useEffect, useState } from "react";
import { m as motion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { formatDoctorExperience } from "../lib/formatDoctorExperience";
import { commonSpecialties } from "../lib/specialties";
import DoctorImage from "../Components/DoctorImage";
import DoctorCardSkeleton from "../Components/DoctorCardSkeleton";
import heroCareTeam from "../assets/header_img.png";

const specialtyIcons = ["✚", "♡", "✳", "☼", "⌘", "✿"];
const specialtyTints = ["mint", "rose", "lilac", "yellow", "blue", "peach"];

export default function Home() {
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [specialities, setSpecialities] = useState(commonSpecialties);
  const [specialityError, setSpecialityError] = useState("");
  const [search, setSearch] = useState("");
  const [searchType, setSearchType] = useState("doctors");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/doctors?limit=100")
      .then(({ doctors: results }) => { setDoctors(results || []); setError(""); })
      .catch((requestError) => { setDoctors([]); setError(requestError.message); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let active = true;
    api("/specializations")
      .then(({ specializations: results }) => {
        if (!active) return;
        const names = (results || []).map((item) => item.name).filter(Boolean);
        setSpecialities([...new Set([...names, ...commonSpecialties])].sort());
        setSpecialityError("");
      })
      .catch((requestError) => { if (active) setSpecialityError(requestError.message); });
    return () => { active = false; };
  }, []);

  const submitSearch = (event) => {
    event.preventDefault();
    const destination = searchType === "hospitals" ? "/hospitals" : "/doctors";
    navigate(`${destination}${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ""}`);
  };
  const displayedSpecialities = [...new Set([...doctors.map((doctor) => doctor.speciality).filter(Boolean), ...specialities])].slice(0, 6);

  return (
    <div className="home-page">
      <section className="hero-panel">
        <motion.div className="hero-copy" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: "easeOut" }}>
          <div className="hero-pill"><span /> CARE THAT COMES FIRST</div>
          <h1>Care that moves<br />you <em>forward.</em></h1>
          <p>Find a specialist, compare real profiles, and request an appointment that fits your schedule.</p>
          <div className="hero-search-tabs" role="group" aria-label="Choose what to search">
            <button type="button" aria-pressed={searchType === "doctors"} className={searchType === "doctors" ? "active" : ""} onClick={() => setSearchType("doctors")}>Doctors</button>
            <button type="button" aria-pressed={searchType === "hospitals"} className={searchType === "hospitals" ? "active" : ""} onClick={() => setSearchType("hospitals")}>Hospitals</button>
          </div>
          <form className="hero-search" onSubmit={submitSearch}>
            <span className="search-icon" aria-hidden="true">⌕</span>
            <input aria-label={searchType === "hospitals" ? "Search hospitals by name or city" : "Search doctors by name, specialty, or hospital"} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={searchType === "hospitals" ? "Hospital name or city" : "Doctor, specialty, or hospital"} />
            <button type="submit" className="button button-primary">{searchType === "hospitals" ? "Find hospitals" : "Find care"} <span className="button-arrow" aria-hidden="true">→</span></button>
          </form>
          <div className="hero-proof">
            <span className="hero-proof-icon" aria-hidden="true">✓</span>
            <p><strong>Simple, secure booking</strong><small>Choose a clinician and request a time online.</small></p>
          </div>
        </motion.div>
        <motion.div className="hero-visual" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.7, delay: 0.12, ease: "easeOut" }}>
          <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
          <img className="hero-team-photo" src={heroCareTeam} alt="MediBook doctors ready to help" />
          <div className="floating-card card-availability"><span className="availability-icon">✓</span><span><strong>Clear doctor profiles</strong><small>Compare specialties and experience</small></span></div>
          <div className="floating-card card-rating"><span className="rating-star">＋</span><span><strong>Choose your visit</strong><small>See times before you request</small></span></div>
          <div className="hero-sparkle sparkle-a">✦</div><div className="hero-sparkle sparkle-b">✧</div>
        </motion.div>
      </section>

      <section className="section-block departments-section">
        <div className="section-heading">
          <div><span className="eyebrow">PERSONALIZED FOR YOU</span><h2>Explore specialties</h2><p>Expert care for every stage of your health journey.</p></div>
          <button className="text-link" onClick={() => navigate("/doctors")}>View all specialists <span className="arrow-inline" aria-hidden="true">→</span></button>
        </div>
        <div className="department-grid">
          {displayedSpecialities.map((speciality, index) => (
            <motion.button className="department-card" key={speciality} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.3 }} transition={{ duration: 0.3, delay: index * 0.045 }} onClick={() => navigate(`/doctors/${encodeURIComponent(speciality)}`)}>
              <span className={`department-icon ${specialtyTints[index]}`}>{specialtyIcons[index]}</span><strong>{speciality}</strong><span className="department-arrow">↗</span>
            </motion.button>
          ))}
        </div>
        {specialityError && <p className="specialty-data-note" role="status">Showing common specialties while live options are unavailable. {specialityError}</p>}
      </section>

      <section className="section-block doctors-section">
        <div className="section-heading">
          <div><span className="eyebrow">MEET YOUR CARE TEAM</span><h2>Meet our specialists</h2><p>Explore clinician profiles and find the right next step.</p></div>
          <button className="text-link" onClick={() => navigate("/doctors")}>Meet all doctors <span className="arrow-inline" aria-hidden="true">→</span></button>
        </div>
        {loading ? <DoctorCardSkeleton count={4} /> : doctors.length ? (
          <div className="doctor-grid">
            {doctors.slice(0, 4).map((doctor) => (
              <motion.button className="doctor-card" key={doctor._id} onClick={() => navigate(`/appointment/${doctor._id}`)} initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.2 }} transition={{ duration: 0.35 }}>
                <div className="doctor-photo-wrap"><DoctorImage src={doctor.image} name={doctor.name} alt="" /><span className="availability-tag"><i /> Verified</span></div>
                <div className="doctor-card-content"><div className="doctor-name-row"><strong>{doctor.name}</strong>{doctor.rating > 0 && <span className="doctor-rating">★ {doctor.rating}</span>}</div><p>{doctor.speciality}</p><div className="doctor-experience"><span>Experience</span><strong>{formatDoctorExperience(doctor.experience)}</strong></div><div className="doctor-card-foot"><span>{doctor.hospital?.name || doctor.hospital?.address?.city || "MediBook clinician"}</span><span className="card-arrow">Book appointment <span aria-hidden="true">→</span></span></div></div>
              </motion.button>
            ))}
          </div>
        ) : error ? <div className="error-state" role="alert"><strong>We couldn’t load your care team.</strong><p>{error}</p><button className="button button-outline" onClick={() => window.location.reload()}>Try again</button></div> : <div className="empty-state compact-empty"><strong>Your care team is getting ready</strong><p>There are no doctors listed yet. Please check back soon.</p></div>}
      </section>

      <nav className="home-quick-actions" aria-label="Quick care links">
        <Link to="/emergency"><span className="quick-action-icon emergency-quick-icon" aria-hidden="true">!</span><span><strong>Need urgent help?</strong><small>Find emergency care and directions</small></span><span className="quick-action-arrow" aria-hidden="true">→</span></Link>
        <Link to="/contact"><span className="quick-action-icon" aria-hidden="true">⌖</span><span><strong>Hospital contacts</strong><small>Call or find a care location</small></span><span className="quick-action-arrow" aria-hidden="true">→</span></Link>
        <Link to="/faq"><span className="quick-action-icon" aria-hidden="true">?</span><span><strong>Booking help</strong><small>Answers to common questions</small></span><span className="quick-action-arrow" aria-hidden="true">→</span></Link>
      </nav>

      <section className="care-banner">
        <div><span className="eyebrow">HERE FOR YOU, EVERY STEP</span><h2>Care that fits<br />your everyday.</h2><p>From finding a specialist to managing your next visit, your health journey is easier with MediBook.</p><button className="button button-white" onClick={() => navigate("/doctors")}>Find your doctor <span className="button-arrow" aria-hidden="true">→</span></button></div>
        <div className="care-banner-art"><span>✦</span><div className="care-heart">♡</div><small>Better care, together</small></div>
      </section>
    </div>
  );
}
