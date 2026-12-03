import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../lib/api";

const departments = [
  { name: "Primary care", speciality: "General physician", icon: "✚", tint: "mint" },
  { name: "Cardiology", speciality: "Cardiologist", icon: "♡", tint: "rose" },
  { name: "Dermatology", speciality: "Dermatologist", icon: "✳", tint: "lilac" },
  { name: "Pediatrics", speciality: "Pediatrician", icon: "☼", tint: "yellow" },
  { name: "Neurology", speciality: "Neurologist", icon: "⌘", tint: "blue" },
  { name: "Women's health", speciality: "Gynecologist", icon: "✿", tint: "peach" },
];

export default function Home() {
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/doctors?limit=4")
      .then(({ doctors: results }) => { setDoctors(results || []); setError(""); })
      .catch((requestError) => { setDoctors([]); setError(requestError.message); })
      .finally(() => setLoading(false));
  }, []);

  const submitSearch = (event) => {
    event.preventDefault();
    navigate(`/doctors${search.trim() ? `?q=${encodeURIComponent(search.trim())}` : ""}`);
  };

  return (
    <div className="home-page">
      <section className="hero-panel">
        <div className="hero-copy">
          <div className="hero-pill"><span /> CARE THAT COMES FIRST</div>
          <h1>Good health starts<br />with <em>the right care.</em></h1>
          <p>Find trusted specialists, book a visit, and feel confident about your care — all in one place.</p>
          <form className="hero-search" onSubmit={submitSearch}>
            <span className="search-icon" aria-hidden="true">⌕</span>
            <input aria-label="Search doctors or specialties" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Doctor, specialty, or condition" />
            <button type="submit" className="button button-primary">Find care <span>→</span></button>
          </form>
          <div className="hero-proof">
            <div className="proof-avatars"><span>DR</span><span>MK</span><span>AL</span></div>
            <p><strong>4.9/5</strong> from 2,400+ patient reviews</p>
          </div>
        </div>
        <div className="hero-visual">
          <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
          <div className="hero-doctor">
            <div className="doctor-illustration">✚</div>
            <span className="doctor-emoji">👩🏽‍⚕️</span>
          </div>
          <div className="floating-card card-availability"><span className="availability-icon">✓</span><span><strong>Appointments made easy</strong><small>Care on your schedule</small></span></div>
          <div className="floating-card card-rating"><span className="rating-star">★</span><span><strong>4.9 <small>/ 5.0</small></strong><small>Patient satisfaction</small></span></div>
          <div className="hero-sparkle sparkle-a">✦</div><div className="hero-sparkle sparkle-b">✧</div>
        </div>
      </section>

      <section className="section-block departments-section">
        <div className="section-heading">
          <div><span className="eyebrow">PERSONALIZED FOR YOU</span><h2>Explore specialties</h2><p>Expert care for every stage of your health journey.</p></div>
          <button className="text-link" onClick={() => navigate("/doctors")}>View all specialists <span>→</span></button>
        </div>
        <div className="department-grid">
          {departments.map((item) => (
            <button className="department-card" key={item.name} onClick={() => navigate(`/doctors/${encodeURIComponent(item.speciality)}`)}>
              <span className={`department-icon ${item.tint}`}>{item.icon}</span><strong>{item.name}</strong><span className="department-arrow">↗</span>
            </button>
          ))}
        </div>
      </section>

      <section className="section-block doctors-section">
        <div className="section-heading">
          <div><span className="eyebrow">MEET YOUR CARE TEAM</span><h2>Doctors patients love</h2><p>Get to know the people behind your care.</p></div>
          <button className="text-link" onClick={() => navigate("/doctors")}>Meet all doctors <span>→</span></button>
        </div>
        {loading ? <div className="loading-line">Finding your care team…</div> : doctors.length ? (
          <div className="doctor-grid">
            {doctors.slice(0, 4).map((doctor) => (
              <button className="doctor-card" key={doctor._id} onClick={() => navigate(`/appointment/${doctor._id}`)}>
                <div className="doctor-photo-wrap"><img src={doctor.image} alt={doctor.name} /><span className="availability-tag"><i /> Available</span></div>
                <div className="doctor-card-content"><div className="doctor-name-row"><strong>{doctor.name}</strong><span className="doctor-rating">★ {doctor.rating || "4.9"}</span></div><p>{doctor.speciality}</p><div className="doctor-card-foot"><span>{doctor.experience || "Experienced specialist"}</span><span className="card-arrow">↗</span></div></div>
              </button>
            ))}
          </div>
        ) : error ? <div className="error-state" role="alert"><strong>We couldn’t load your care team.</strong><p>{error}</p><button className="button button-outline" onClick={() => window.location.reload()}>Try again</button></div> : <div className="empty-state compact-empty"><strong>Your care team is getting ready</strong><p>There are no doctors listed yet. Please check back soon.</p></div>}
      </section>

      <section className="care-banner">
        <div><span className="eyebrow">HERE FOR YOU, EVERY STEP</span><h2>Care that fits<br />your everyday.</h2><p>From finding a specialist to managing your next visit, your health journey is easier with MediBook.</p><button className="button button-white" onClick={() => navigate("/doctors")}>Find your doctor <span>→</span></button></div>
        <div className="care-banner-art"><span>✦</span><div className="care-heart">♡</div><small>Better care, together</small></div>
      </section>
    </div>
  );
}
