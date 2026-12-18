import { useEffect, useState } from "react";
import { m as motion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Baby,
  Brain,
  Building2,
  CalendarCheck2,
  HeartPulse,
  HelpCircle,
  PhoneCall,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Stethoscope,
} from "lucide-react";
import { api } from "../api/client";
import { formatDoctorExperience } from "../services/formatDoctorExperience";
import { commonSpecialties } from "../services/specialties";
import { doctors as bundledDoctors } from "../assets/assets";
import hospitalCampusImage from "../assets/medibook_hospital_building.jpg";
import AutoScrollTrack from "../Components/AutoScrollTrack";
import DoctorImage from "../Components/DoctorImage";
import DoctorCardSkeleton from "../Components/DoctorCardSkeleton";
import HeroCarousel from "../Components/HeroCarousel";

const MotionLink = motion.create(Link);
const HERO_EASE = [0.16, 1, 0.3, 1];
const heroCopyVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.065,
      delayChildren: 0.04,
    },
  },
};
const heroItemVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.52, ease: HERO_EASE },
  },
};
const specialtyIcons = [Stethoscope, HeartPulse, Sparkles, Activity, Brain, Baby];
const specialtyTints = ["mint", "rose", "lilac", "yellow", "blue", "peach"];

const CARE_CENTER_SHOWCASE = [
  {
    _id: "center-cardiology",
    name: "Cardiology & Heart Care",
    locationText: "Specialized Cardiac Units",
    metaText: "Diagnostics · Preventive Care",
    summary: "Dedicated heart screening, ECG evaluation, and specialist follow-ups.",
    speciality: "Cardiologist",
    tone: "blue",
    icon: HeartPulse,
    isFallbackCenter: true,
  },
  {
    _id: "center-maternity",
    name: "Maternal & Women’s Care",
    locationText: "Obstetrics & Gynecology",
    metaText: "Prenatal · Specialist Clinics",
    summary: "Comprehensive women’s health consultations and scheduled maternity support.",
    speciality: "Gynecologist",
    tone: "rose",
    icon: ShieldCheck,
    isFallbackCenter: true,
  },
  {
    _id: "center-pediatrics",
    name: "Pediatrics & Child Health",
    locationText: "Family Care Departments",
    metaText: "Child Wellness · Immunizations",
    summary: "Gentle pediatric care, developmental checkups, and family appointments.",
    speciality: "Pediatrician",
    tone: "mint",
    icon: Baby,
    isFallbackCenter: true,
  },
  {
    _id: "center-neurology",
    name: "Neurology & Spine Center",
    locationText: "Neuroscience Clinics",
    metaText: "Specialist Consultations · Rehab",
    summary: "Targeted neurological assessments and coordinated clinical care plans.",
    speciality: "Neurologist",
    tone: "indigo",
    icon: Brain,
    isFallbackCenter: true,
  },
  {
    _id: "center-general",
    name: "General Medicine & OPD",
    locationText: "Primary Care Locations",
    metaText: "Same-Week Visits · Checkups",
    summary: "Everyday consultations, health checkups, and coordinated referrals.",
    speciality: "General physician",
    tone: "teal",
    icon: Stethoscope,
    isFallbackCenter: true,
  },
  {
    _id: "center-dermatology",
    name: "Dermatology & Clinical Care",
    locationText: "Outpatient Specialty Wing",
    metaText: "Skin Health · Procedures",
    summary: "Evidence-based dermatology visits with verified specialists.",
    speciality: "Dermatologist",
    tone: "amber",
    icon: Sparkles,
    isFallbackCenter: true,
  },
];

function hospitalLocationLabel(hospital) {
  if (hospital.locationText) return hospital.locationText;
  return [hospital.address?.city, hospital.address?.region].filter(Boolean).join(", ") || "Verified care location";
}

function hospitalMetaSummary(hospital) {
  if (hospital.metaText) return hospital.metaText;
  const parts = [];
  if (hospital.ownership) {
    parts.push(hospital.ownership.charAt(0).toUpperCase() + hospital.ownership.slice(1));
  }
  if (hospital.hasEmergencyDepartment) parts.push("Emergency 24/7");
  if (hospital.availability?.totalBeds > 0) {
    parts.push(`${hospital.availability.availableBeds || 0} beds open`);
  } else if (hospital.departments?.length > 0) {
    parts.push(`${hospital.departments.length} department${hospital.departments.length === 1 ? "" : "s"}`);
  }
  return parts.join(" · ") || "Verified MediBook hospital";
}

export default function Home() {
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [specialities, setSpecialities] = useState(commonSpecialties);
  const [specialityError, setSpecialityError] = useState("");
  const [search, setSearch] = useState("");
  const [searchType, setSearchType] = useState("doctors");
  const [loading, setLoading] = useState(true);
  const [hospitalsLoading, setHospitalsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/doctors?limit=100")
      .then(({ doctors: results }) => { setDoctors(results || []); setError(""); })
      .catch((requestError) => { setDoctors([]); setError(requestError.message); })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let active = true;
    api("/admissions/hospitals?page=1&pageSize=12")
      .then(async (result) => {
        if (!active) return;
        const listed = result?.hospitals || [];
        if (listed.length > 0) {
          setHospitals(listed);
          return;
        }
        try {
          const publicResult = await api("/hospitals");
          if (active) setHospitals(publicResult?.hospitals || []);
        } catch {
          if (active) setHospitals([]);
        }
      })
      .catch(() => {
        if (active) setHospitals([]);
      })
      .finally(() => {
        if (active) setHospitalsLoading(false);
      });
    return () => { active = false; };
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
  const usingFallbackDoctors = !loading && !error && doctors.length === 0;
  const rollingDoctors = doctors.length > 0
    ? doctors.slice(0, 12)
    : (!error ? bundledDoctors.slice(0, 8) : []);
  const usingFallbackHospitals = !hospitalsLoading && hospitals.length === 0;
  const rollingHospitals = hospitals.length > 0 ? hospitals : CARE_CENTER_SHOWCASE;

  return (
    <div className="home-page">
      <section className="mb-hero" aria-label="Find doctors and hospitals">
        <div className="mb-hero-ambient" aria-hidden="true" />

        <motion.div
          className="mb-hero-copy"
          variants={heroCopyVariants}
          initial="hidden"
          animate="visible"
        >
          <motion.span className="mb-hero-kicker" variants={heroItemVariants}>
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={2.2} aria-hidden="true" />
            <span>CONNECTED CARE PLATFORM</span>
          </motion.span>

          <motion.h1 variants={heroItemVariants}>
            Quality healthcare<br />for a healthier <em>life.</em>
          </motion.h1>

          <motion.p className="mb-hero-lead" variants={heroItemVariants}>
            Find trusted doctors, compare specialties across partner hospitals, and book visits with live slot visibility.
          </motion.p>

          <motion.div className="mb-hero-search-group" variants={heroItemVariants}>
            <div className="mb-hero-tabs" role="group" aria-label="Choose what to search">
              <button
                type="button"
                aria-pressed={searchType === "doctors"}
                className={`mb-hero-tab${searchType === "doctors" ? " is-active" : ""}`}
                onClick={() => setSearchType("doctors")}
              >
                Doctors
              </button>
              <button
                type="button"
                aria-pressed={searchType === "hospitals"}
                className={`mb-hero-tab${searchType === "hospitals" ? " is-active" : ""}`}
                onClick={() => setSearchType("hospitals")}
              >
                Hospitals
              </button>
            </div>

            <form className="mb-hero-search" onSubmit={submitSearch}>
              <Search className="mb-hero-search-icon h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              <input
                aria-label={searchType === "hospitals" ? "Search hospitals by name or city" : "Search doctors by name, specialty, or hospital"}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={searchType === "hospitals" ? "Hospital name or city" : "Doctor, specialty, or hospital"}
              />
              <button type="submit" className="mb-hero-submit">
                <span>{searchType === "hospitals" ? "Find hospitals" : "Find care"}</span>
                <ArrowRight className="mb-hero-submit-arrow h-4 w-4 shrink-0" strokeWidth={2} aria-hidden="true" />
              </button>
            </form>
          </motion.div>

          <motion.div className="mb-hero-proof" variants={heroItemVariants}>
            <span className="mb-hero-proof-icon" aria-hidden="true">
              <ShieldCheck className="h-4 w-4" strokeWidth={2} />
            </span>
            <p>
              <strong>Verified hospital directory · Instant guest OTP booking</strong>
              <small>Choose a specialist and request an appointment online in under a minute.</small>
            </p>
          </motion.div>
        </motion.div>

        <motion.div
          className="mb-hero-media"
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.62, delay: 0.1, ease: HERO_EASE }}
        >
          <HeroCarousel />
        </motion.div>
      </section>

      <section className="home-feature-grid" aria-label="Explore MediBook care">
        <MotionLink className="home-feature-card" to="/hospitals" initial={{ opacity: 0.92, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, delay: 0, ease: [0.16, 1, 0.3, 1] }} whileHover={{ y: -2 }}>
          <span className="home-feature-icon" aria-hidden="true">
            <Building2 className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <span>
            <strong>Find a care location</strong>
            <small>Explore partner hospitals, departments, and bed availability.</small>
          </span>
          <ArrowUpRight className="home-feature-arrow h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
        </MotionLink>
        <MotionLink className="home-feature-card" to="/doctors" initial={{ opacity: 0.92, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, delay: 0.05, ease: [0.16, 1, 0.3, 1] }} whileHover={{ y: -2 }}>
          <span className="home-feature-icon" aria-hidden="true">
            <Stethoscope className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <span>
            <strong>Explore verified doctors</strong>
            <small>Compare medical specialties, clinical experience, and fees.</small>
          </span>
          <ArrowUpRight className="home-feature-arrow h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
        </MotionLink>
        <MotionLink className="home-feature-card" to="/doctors" initial={{ opacity: 0.92, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, delay: 0.1, ease: [0.16, 1, 0.3, 1] }} whileHover={{ y: -2 }}>
          <span className="home-feature-icon" aria-hidden="true">
            <CalendarCheck2 className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <span>
            <strong>Easy appointments</strong>
            <small>Select an open slot and track queue progress in real time.</small>
          </span>
          <ArrowUpRight className="home-feature-arrow h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
        </MotionLink>
      </section>

      <section className="section-block departments-section" id="services">
        <div className="section-heading">
          <div>
            <span className="eyebrow">COMPREHENSIVE MEDICAL SERVICES</span>
            <h2>Care across specialties</h2>
            <p>Explore clinical departments and connect with the right specialist for your visit.</p>
          </div>
          <button type="button" className="text-link inline-flex items-center gap-1.5" onClick={() => navigate("/doctors")}>
            <span>View all specialists</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
        <div className="department-grid">
          {displayedSpecialities.map((speciality, index) => {
            const SpecIcon = specialtyIcons[index % specialtyIcons.length];
            return (
              <motion.button
                type="button"
                className="department-card"
                key={speciality}
                initial={{ opacity: 0.92, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, delay: index * 0.035, ease: [0.16, 1, 0.3, 1] }}
                whileHover={{ y: -2 }}
                onClick={() => navigate(`/doctors/${encodeURIComponent(speciality)}`)}
              >
                <span className={`department-icon ${specialtyTints[index % specialtyTints.length]}`} aria-hidden="true">
                  <SpecIcon className="h-5 w-5" strokeWidth={1.8} />
                </span>
                <strong>{speciality}</strong>
                <ArrowUpRight className="department-arrow h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
              </motion.button>
            );
          })}
        </div>
        {specialityError && <p className="specialty-data-note" role="status">Showing common specialties while live options are unavailable. {specialityError}</p>}
      </section>

      <section className="section-block doctors-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">MEET YOUR CARE TEAM</span>
            <h2>Meet our expert doctors</h2>
            <p>Browse verified clinician profiles — hover to pause or swipe to explore.</p>
          </div>
          <button type="button" className="text-link inline-flex items-center gap-1.5" onClick={() => navigate("/doctors")}>
            <span>Meet all doctors</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
        {loading ? <DoctorCardSkeleton count={4} /> : error ? (
          <div className="error-state" role="alert">
            <strong>We couldn’t load your care team.</strong>
            <p>{error}</p>
            <button type="button" className="button button-outline" onClick={() => window.location.reload()}>Try again</button>
          </div>
        ) : rollingDoctors.length ? (
          <>
            <AutoScrollTrack
              items={rollingDoctors}
              ariaLabel="Featured doctors"
              speed={36}
              getKey={(doctor) => doctor._id}
              renderItem={(doctor, { isClone }) => (
                <button
                  type="button"
                  className="doctor-card doctor-marquee-card"
                  tabIndex={isClone ? -1 : undefined}
                  onClick={() => navigate(usingFallbackDoctors
                    ? `/doctors/${encodeURIComponent(doctor.speciality)}`
                    : `/appointment/${doctor._id}`)}
                >
                  <div className="doctor-photo-wrap">
                    <DoctorImage src={doctor.image} name={doctor.name} alt="" />
                    <span className="availability-tag"><i /> {usingFallbackDoctors ? "Featured" : "Verified"}</span>
                  </div>
                  <div className="doctor-card-content">
                    <div className="doctor-name-row">
                      <strong>{doctor.name}</strong>
                      {doctor.rating > 0 && (
                        <span className="doctor-rating inline-flex items-center gap-1 tabular-nums">
                          <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                          {doctor.rating}
                        </span>
                      )}
                    </div>
                    <p>{doctor.speciality}</p>
                    <div className="doctor-experience">
                      <span>Experience</span>
                      <strong>{formatDoctorExperience(doctor.experience)}</strong>
                    </div>
                    <div className="doctor-card-foot">
                      <span>{doctor.hospital?.name || doctor.hospital?.address?.city || "MediBook clinician"}</span>
                      <span className="card-arrow inline-flex items-center gap-1">
                        {usingFallbackDoctors ? "Find specialist" : "Book appointment"}
                        <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                      </span>
                    </div>
                  </div>
                </button>
              )}
            />
            {usingFallbackDoctors && (
              <p className="specialty-data-note" role="status">
                Showing featured specialty clinicians. Live hospital-assigned doctor openings appear here once connected.
              </p>
            )}
          </>
        ) : (
          <div className="empty-state compact-empty">
            <strong>Your care team is getting ready</strong>
            <p>There are no doctors listed yet. Please check back soon.</p>
          </div>
        )}
      </section>

      <section className="section-block hospitals-showcase-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">TRUSTED CARE NETWORK</span>
            <h2>Explore partner hospitals</h2>
            <p>Compare verified hospital locations, departments, and available care services.</p>
          </div>
          <button type="button" className="text-link inline-flex items-center gap-1.5" onClick={() => navigate("/hospitals")}>
            <span>All hospitals</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
        {hospitalsLoading ? (
          <div className="patient-hospital-grid" aria-label="Loading hospitals">
            {[1, 2, 3].map((item) => <div className="patient-hospital-skeleton" key={item} />)}
          </div>
        ) : (
          <>
            <AutoScrollTrack
              items={rollingHospitals}
              ariaLabel="Partner hospitals"
              speed={32}
              getKey={(hospital) => hospital._id}
              renderItem={(hospital, { isClone }) => {
                const CenterIcon = hospital.icon || Building2;
                return (
                  <button
                    type="button"
                    className="hospital-marquee-card"
                    tabIndex={isClone ? -1 : undefined}
                    onClick={() => navigate(hospital.isFallbackCenter
                      ? `/doctors/${encodeURIComponent(hospital.speciality)}`
                      : `/doctors?hospitalId=${encodeURIComponent(hospital._id)}`)}
                  >
                    <div className={`hospital-marquee-media${hospital.isFallbackCenter ? ` is-center-tone tone-${hospital.tone}` : ""}`}>
                      {hospital.isFallbackCenter ? (
                        <div className="hospital-center-emblem" aria-hidden="true">
                          <span className="hospital-center-glyph">
                            <CenterIcon className="h-7 w-7" strokeWidth={1.7} />
                          </span>
                          <i />
                          <i />
                        </div>
                      ) : (
                        <>
                          <img
                            src={hospital.image || hospitalCampusImage}
                            alt={hospital.name}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                          <span className="hospital-marquee-scrim" aria-hidden="true" />
                        </>
                      )}
                    </div>
                    <div className="hospital-marquee-body">
                      <div className="hospital-marquee-header">
                        <strong>{hospital.name}</strong>
                        <small>{hospitalLocationLabel(hospital)}</small>
                      </div>
                      <p className="hospital-marquee-meta">{hospitalMetaSummary(hospital)}</p>
                      {hospital.summary && <p className="hospital-marquee-summary">{hospital.summary}</p>}
                      <div className="hospital-marquee-foot">
                        <span>{hospital.isFallbackCenter ? "Explore department" : "View open doctors"}</span>
                        <ArrowRight className="card-arrow h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
                      </div>
                    </div>
                  </button>
                );
              }}
            />
            {usingFallbackHospitals && (
              <p className="specialty-data-note" role="status">
                Live partner hospital directory details will sync automatically when published by hospital administrators.
              </p>
            )}
          </>
        )}
      </section>

      <nav className="home-quick-actions" aria-label="Quick care links">
        <MotionLink to="/emergency" initial={{ opacity: 0.92, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, delay: 0 }} whileHover={{ y: -2 }}>
          <span className="quick-action-icon emergency-quick-icon" aria-hidden="true">
            <AlertCircle className="h-5 w-5" strokeWidth={1.85} />
          </span>
          <span><strong>Need urgent help?</strong><small>Find emergency care and directions</small></span>
          <ArrowRight className="quick-action-arrow h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        </MotionLink>
        <MotionLink to="/contact" initial={{ opacity: 0.92, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, delay: 0.04 }} whileHover={{ y: -2 }}>
          <span className="quick-action-icon" aria-hidden="true">
            <PhoneCall className="h-5 w-5" strokeWidth={1.85} />
          </span>
          <span><strong>Hospital contacts</strong><small>Call or find a care location</small></span>
          <ArrowRight className="quick-action-arrow h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        </MotionLink>
        <MotionLink to="/faq" initial={{ opacity: 0.92, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.26, delay: 0.08 }} whileHover={{ y: -2 }}>
          <span className="quick-action-icon" aria-hidden="true">
            <HelpCircle className="h-5 w-5" strokeWidth={1.85} />
          </span>
          <span><strong>Booking help</strong><small>Answers to common questions</small></span>
          <ArrowRight className="quick-action-arrow h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        </MotionLink>
      </nav>

      <motion.section className="care-banner" initial={{ opacity: 0.94, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32 }}>
        <div>
          <span className="eyebrow">A SIMPLE WAY TO GET STARTED</span>
          <h2>Book your next visit<br />with confidence.</h2>
          <p>Choose a specialist, select an available time, and send your appointment request online.</p>
          <button type="button" className="button button-white" onClick={() => navigate("/doctors")}>
            <span>Book an appointment</span>
            <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        <div className="home-booking-steps" aria-label="How appointment booking works">
          <div><span className="tabular-nums">01</span><strong>Choose a specialist</strong></div>
          <div><span className="tabular-nums">02</span><strong>Select an available time</strong></div>
          <div><span className="tabular-nums">03</span><strong>Wait for confirmation</strong></div>
        </div>
      </motion.section>
    </div>
  );
}
