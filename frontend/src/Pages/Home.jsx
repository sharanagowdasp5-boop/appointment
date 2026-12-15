import { useEffect, useState } from "react";
import { m as motion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { formatDoctorExperience } from "../services/formatDoctorExperience";
import { commonSpecialties } from "../services/specialties";
import DoctorImage from "../Components/DoctorImage";
import DoctorCardSkeleton from "../Components/DoctorCardSkeleton";
import heroCareTeam from "../assets/header_img.png";

const MotionLink = motion.create(Link);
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
        <motion.div className="hero-copy" initial={{ opacity: 0.96, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: "easeOut" }}>
          <div className="hero-pill"><span /> YOUR HEALTH, OUR PRIORITY</div>
          <h1>Quality healthcare<br />for a healthier <em>life.</em></h1>
          <p>Find trusted doctors, explore specialties, and book a visit with care that fits your life.</p>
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
        <motion.div className="hero-visual" initial={{ opacity: 0.96, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.55, delay: 0.08, ease: "easeOut" }}>
          <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
          <img className="hero-team-photo" src={heroCareTeam} alt="MediBook doctors ready to help" />
          <div className="floating-card card-availability"><span className="availability-icon">✓</span><span><strong>Clear doctor profiles</strong><small>Compare specialties and experience</small></span></div>
          <div className="floating-card card-rating"><span className="rating-star">＋</span><span><strong>Choose your visit</strong><small>See times before you request</small></span></div>
          <div className="hero-sparkle sparkle-a">✦</div><div className="hero-sparkle sparkle-b">✧</div>
        </motion.div>
      </section>

      <section className="home-feature-grid" aria-label="Explore MediBook care">
        <MotionLink className="home-feature-card" to="/hospitals" initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.28, delay: 0, ease: [0.16, 1, 0.3, 1] }} whileHover={{ y: -3 }} whileTap={{ scale: 0.99 }}>
          <span className="home-feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21h18M5 21V5l7-3v19M12 8h7v13M8 7h1M8 11h1M8 15h1M15 12h1M15 16h1" /></svg></span>
          <span><strong>Find a care location</strong><small>Explore hospitals and verified contact details.</small></span>
          <span className="home-feature-arrow" aria-hidden="true">↗</span>
        </MotionLink>
        <MotionLink className="home-feature-card" to="/doctors" initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.28, delay: 0.05, ease: [0.16, 1, 0.3, 1] }} whileHover={{ y: -3 }} whileTap={{ scale: 0.99 }}>
          <span className="home-feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2M12 11v5m-2.5-2.5h5" /></svg></span>
          <span><strong>Explore our doctors</strong><small>Compare specialties, experience, and fees.</small></span>
          <span className="home-feature-arrow" aria-hidden="true">↗</span>
        </MotionLink>
        <MotionLink className="home-feature-card" to="/doctors" initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.28, delay: 0.1, ease: [0.16, 1, 0.3, 1] }} whileHover={{ y: -3 }} whileTap={{ scale: 0.99 }}>
          <span className="home-feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18m-12 5h3m-3 3h6" /></svg></span>
          <span><strong>Easy appointments</strong><small>Choose an available time and request a visit.</small></span>
          <span className="home-feature-arrow" aria-hidden="true">↗</span>
        </MotionLink>
      </section>

      <section className="section-block departments-section" id="services">
        <div className="section-heading">
          <div><span className="eyebrow">COMPREHENSIVE MEDICAL SERVICES</span><h2>Care across specialties</h2><p>Explore clinician specialties and find the right next step for your care.</p></div>
          <button className="text-link" onClick={() => navigate("/doctors")}>View all specialists <span className="arrow-inline" aria-hidden="true">→</span></button>
        </div>
        <div className="department-grid">
          {displayedSpecialities.map((speciality, index) => (
            <motion.button className="department-card" key={speciality} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.28, delay: index * 0.04, ease: [0.16, 1, 0.3, 1] }} whileHover={{ y: -3 }} whileTap={{ scale: 0.985 }} onClick={() => navigate(`/doctors/${encodeURIComponent(speciality)}`)}>
              <span className={`department-icon ${specialtyTints[index]}`}>{specialtyIcons[index]}</span><strong>{speciality}</strong><span className="department-arrow">↗</span>
            </motion.button>
          ))}
        </div>
        {specialityError && <p className="specialty-data-note" role="status">Showing common specialties while live options are unavailable. {specialityError}</p>}
      </section>

      <section className="section-block doctors-section">
        <div className="section-heading">
          <div><span className="eyebrow">MEET YOUR CARE TEAM</span><h2>Meet our expert doctors</h2><p>Review verified clinician profiles before requesting an appointment.</p></div>
          <button className="text-link" onClick={() => navigate("/doctors")}>Meet all doctors <span className="arrow-inline" aria-hidden="true">→</span></button>
        </div>
        {loading ? <DoctorCardSkeleton count={4} /> : doctors.length ? (
          <div className="doctor-grid">
            {doctors.slice(0, 4).map((doctor, index) => (
              <motion.button className="doctor-card" key={doctor._id} onClick={() => navigate(`/appointment/${doctor._id}`)} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.32, delay: index * 0.045, ease: [0.16, 1, 0.3, 1] }} whileHover={{ y: -4 }} whileTap={{ scale: 0.985 }}>
                <div className="doctor-photo-wrap"><DoctorImage src={doctor.image} name={doctor.name} alt="" /><span className="availability-tag"><i /> Verified</span></div>
                <div className="doctor-card-content"><div className="doctor-name-row"><strong>{doctor.name}</strong>{doctor.rating > 0 && <span className="doctor-rating">★ {doctor.rating}</span>}</div><p>{doctor.speciality}</p><div className="doctor-experience"><span>Experience</span><strong>{formatDoctorExperience(doctor.experience)}</strong></div><div className="doctor-card-foot"><span>{doctor.hospital?.name || doctor.hospital?.address?.city || "MediBook clinician"}</span><span className="card-arrow">Book appointment <span aria-hidden="true">→</span></span></div></div>
              </motion.button>
            ))}
          </div>
        ) : error ? <div className="error-state" role="alert"><strong>We couldn’t load your care team.</strong><p>{error}</p><button className="button button-outline" onClick={() => window.location.reload()}>Try again</button></div> : <div className="empty-state compact-empty"><strong>Your care team is getting ready</strong><p>There are no doctors listed yet. Please check back soon.</p></div>}
      </section>

      <nav className="home-quick-actions" aria-label="Quick care links">
        <MotionLink to="/emergency" initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.26, delay: 0 }} whileHover={{ y: -2 }} whileTap={{ scale: 0.99 }}><span className="quick-action-icon emergency-quick-icon" aria-hidden="true">!</span><span><strong>Need urgent help?</strong><small>Find emergency care and directions</small></span><span className="quick-action-arrow" aria-hidden="true">→</span></MotionLink>
        <MotionLink to="/contact" initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.26, delay: 0.04 }} whileHover={{ y: -2 }} whileTap={{ scale: 0.99 }}><span className="quick-action-icon" aria-hidden="true">⌖</span><span><strong>Hospital contacts</strong><small>Call or find a care location</small></span><span className="quick-action-arrow" aria-hidden="true">→</span></MotionLink>
        <MotionLink to="/faq" initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.26, delay: 0.08 }} whileHover={{ y: -2 }} whileTap={{ scale: 0.99 }}><span className="quick-action-icon" aria-hidden="true">?</span><span><strong>Booking help</strong><small>Answers to common questions</small></span><span className="quick-action-arrow" aria-hidden="true">→</span></MotionLink>
      </nav>

      <motion.section className="care-banner" initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}>
        <div><span className="eyebrow">A SIMPLE WAY TO GET STARTED</span><h2>Book your next visit<br />with confidence.</h2><p>Choose a specialist, select an available time, and send your appointment request online.</p><button className="button button-white" onClick={() => navigate("/doctors")}>Book an appointment <span className="button-arrow" aria-hidden="true">→</span></button></div>
        <div className="home-booking-steps" aria-label="How appointment booking works">
          <motion.div initial={{ opacity: 0, x: 12 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.26, delay: 0.04 }}><span>01</span><strong>Choose a specialist</strong></motion.div>
          <motion.div initial={{ opacity: 0, x: 12 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.26, delay: 0.1 }}><span>02</span><strong>Select an available time</strong></motion.div>
          <motion.div initial={{ opacity: 0, x: 12 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true, amount: "some" }} transition={{ duration: 0.26, delay: 0.16 }}><span>03</span><strong>Wait for confirmation</strong></motion.div>
        </div>
      </motion.section>
    </div>
  );
}
