import { useEffect, useMemo, useState } from "react";
import { m as motion } from "framer-motion";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { directionsUrl } from "../services/geo";
import LogoMark from "./LogoMark";
import hospitalBuildingImage from "../assets/medibook_hospital_building.jpg";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const SOCIAL_META = [
  { key: "facebook", label: "Facebook" },
  { key: "instagram", label: "Instagram" },
  { key: "youtube", label: "YouTube" },
  { key: "linkedin", label: "LinkedIn" },
  { key: "x", label: "X" },
];

const QUICK_LINKS = [
  { label: "Home", to: "/" },
  { label: "About Us", to: "/about" },
  { label: "Our Hospitals", to: "/hospitals" },
  { label: "Departments", to: "/hospitals" },
  { label: "Doctors", to: "/doctors" },
  { label: "Appointment Booking", to: "/doctors" },
  { label: "Health Tips", to: "/faq" },
  { label: "Contact Us", to: "/contact" },
];

const SERVICE_LINKS = [
  { label: "OPD Services", to: "/doctors" },
  { label: "Inpatient Services", to: "/hospitals" },
  { label: "Emergency Care", to: "/emergency" },
  { label: "Diagnostic Services", to: "/doctors/General%20physician" },
  { label: "Surgery & Procedures", to: "/doctors" },
  { label: "Maternal Care", to: "/doctors/Gynecologist" },
  { label: "Child Care", to: "/doctors/Pediatrician" },
  { label: "Health Checkup Packages", to: "/hospitals" },
];

const COMMITMENT_ITEMS = [
  "Quality Healthcare",
  "Advanced Technology",
  "Experienced Doctors",
  "Patient-Centric Care",
];

function SocialIcon({ platform }) {
  if (platform === "facebook") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 8h3V4h-3c-3 0-5 2-5 5v2H6v4h3v5h4v-5h3l1-4h-4V9c0-.7.3-1 1-1Z" />
      </svg>
    );
  }
  if (platform === "instagram") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="4" y="4" width="16" height="16" rx="4.5" />
        <circle cx="12" cy="12" r="3.6" />
        <circle cx="17.3" cy="6.7" r=".9" className="social-icon-fill" />
      </svg>
    );
  }
  if (platform === "youtube") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <rect x="3" y="6" width="18" height="12" rx="3.5" />
        <path d="m10.2 9.4 5 2.6-5 2.6z" className="social-icon-fill" />
      </svg>
    );
  }
  if (platform === "linkedin") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M6.5 9.5v8.5M6.5 6.3v.2M10.5 18v-8.5h3v1.4c.6-1 1.5-1.6 2.8-1.6 2.2 0 3.2 1.4 3.2 3.9V18h-3v-4.4c0-1.3-.4-2.1-1.5-2.1s-1.6.8-1.6 2.1V18z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 4.5h3.2l4 5.5 4.6-5.5H19l-5.7 6.8L19.5 19.5h-3.2l-4.4-6-5 6H4.7l6.1-7.2z" />
    </svg>
  );
}

function addressText(address) {
  return [
    address?.line1,
    address?.line2,
    address?.city,
    address?.region,
    address?.postalCode,
    address?.country,
  ].filter(Boolean).join(", ");
}

function extractApiError(error) {
  return error?.cause?.response?.data?.message || error?.message || "Unable to complete your request right now.";
}

export default function Footer({ compact = false }) {
  const [hospitals, setHospitals] = useState([]);
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [unsubscribing, setUnsubscribing] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");
  const [contactError, setContactError] = useState("");
  const [imageError, setImageError] = useState(false);

  const verifiedHospitals = useMemo(
    () => hospitals.filter((hospital) => hospital.contactDetailsVerified),
    [hospitals],
  );
  const primaryHospital = verifiedHospitals[0] || null;
  const footerName = primaryHospital?.name || "MediBook";
  const hasVerifiedNabh = useMemo(
    () => verifiedHospitals.some((hospital) => Boolean(hospital.hasVerifiedNabhCertificate)),
    [verifiedHospitals],
  );

  const configuredSocials = useMemo(() => {
    const seen = new Set();
    const links = [];
    for (const hospital of verifiedHospitals) {
      const socialLinks = hospital.socialLinks || {};
      for (const { key, label } of SOCIAL_META) {
        const url = key === "x" ? (socialLinks.x || socialLinks.twitter) : socialLinks[key];
        if (!url || typeof url !== "string") continue;
        const normalized = url.trim();
        if (!normalized || seen.has(`${key}:${normalized}`)) continue;
        seen.add(`${key}:${normalized}`);
        links.push({
          key: `${hospital._id}-${key}`,
          platform: key,
          label: verifiedHospitals.length > 1 ? `${hospital.name} on ${label}` : label,
          url: normalized,
        });
      }
    }
    return links;
  }, [verifiedHospitals]);

  useEffect(() => {
    if (compact) return undefined;
    let active = true;
    api("/hospitals")
      .then(({ hospitals: items }) => {
        if (active) {
          setHospitals(items || []);
          setContactError("");
        }
      })
      .catch((error) => {
        if (active) {
          setHospitals([]);
          setContactError(extractApiError(error));
        }
      });
    return () => { active = false; };
  }, [compact]);

  const subscribe = async (event) => {
    event.preventDefault();
    if (submitting) return;

    const trimmedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      setMessage("Please enter a valid email address.");
      setMessageType("error");
      return;
    }

    if (!unsubscribing && !consent) {
      setMessage("Please confirm that you agree to receive MediBook updates.");
      setMessageType("error");
      return;
    }

    setSubmitting(true);
    setMessage("");
    setMessageType("");
    try {
      const path = unsubscribing ? "/newsletter/unsubscribe" : "/newsletter";
      const payload = unsubscribing ? { email: trimmedEmail } : { email: trimmedEmail, consent: true };
      const result = await api(path, { method: "POST", body: JSON.stringify(payload) });
      setMessage(
        unsubscribing
          ? (result?.message || "If that address was subscribed, it has been removed.")
          : (result?.message || "Thank you for subscribing! Your MediBook newsletter subscription is active."),
      );
      setMessageType("success");
      setEmail("");
      setConsent(false);
    } catch (error) {
      setMessage(extractApiError(error));
      setMessageType("error");
    } finally {
      setSubmitting(false);
    }
  };

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

  if (compact) {
    return (
      <footer className="footer footer-compact">
        <div className="footer-bottom">
          <span>© 2026 {footerName}. All Rights Reserved.</span>
          <nav className="footer-legal-links" aria-label="Legal navigation">
            <Link to="/privacy">Privacy Policy</Link>
            <Link to="/terms">Terms &amp; Conditions</Link>
            <Link to="/sitemap">Sitemap</Link>
          </nav>
          <button className="footer-top-button" type="button" onClick={scrollToTop} aria-label="Back to top">
            <span className="footer-top-arrow" aria-hidden="true">↑</span>
            <span>Back to Top</span>
          </button>
        </div>
      </footer>
    );
  }

  return (
    <div className="footer-shell">
      <motion.section
        className="footer-newsletter-banner"
        aria-labelledby="footer-newsletter-heading"
        initial={{ y: 10 }}
        animate={{ y: 0 }}
        transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      >
        <div className="footer-newsletter-card">
          <div className="footer-newsletter-content">
            <div className="footer-newsletter-brand">
              <LogoMark className="footer-newsletter-logo" />
              <span>MediBook</span>
            </div>
            <h2 id="footer-newsletter-heading">Stay Updated with MediBook</h2>
            <p className="footer-newsletter-lead">
              Get the latest health tips, hospital updates and new features.
            </p>
            <form className="footer-newsletter-form" onSubmit={subscribe} noValidate>
              <label className="visually-hidden" htmlFor="footer-newsletter-email">Email address</label>
              <div className="footer-subscribe-row">
                <input
                  id="footer-newsletter-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="Enter your email address"
                  maxLength={254}
                  disabled={submitting}
                  required
                />
                <button type="submit" disabled={submitting}>
                  {submitting ? (unsubscribing ? "Updating…" : "Subscribing…") : (unsubscribing ? "Unsubscribe" : "Subscribe")}
                </button>
              </div>
              <div className="footer-newsletter-controls">
                {!unsubscribing && (
                  <label className="footer-consent">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(event) => setConsent(event.target.checked)}
                      disabled={submitting}
                      required
                    />
                    <span>I agree to receive MediBook health updates and hospital news.</span>
                  </label>
                )}
                <button
                  type="button"
                  className="footer-mode-toggle"
                  onClick={() => {
                    setUnsubscribing((current) => !current);
                    setMessage("");
                    setMessageType("");
                  }}
                >
                  {unsubscribing ? "Subscribe to updates instead" : "Unsubscribe from updates"}
                </button>
              </div>
              {message && (
                <p
                  className={`footer-form-message ${messageType}`}
                  role={messageType === "error" ? "alert" : "status"}
                  aria-live="polite"
                >
                  {message}
                </p>
              )}
            </form>
          </div>
          <div className="footer-newsletter-media">
            {!imageError ? (
              <img
                src={hospitalBuildingImage}
                alt="Modern MediBook healthcare campus exterior"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImageError(true)}
              />
            ) : (
              <div className="footer-newsletter-media-fallback" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M3 21h18M5 21V5l7-3v19M12 8h7v13M8 7h1M8 11h1M8 15h1M15 12h1M15 16h1" />
                </svg>
                <span>Connected Hospital Network</span>
              </div>
            )}
          </div>
        </div>
      </motion.section>

      <footer className="footer footer-modern">
        <div className="footer-inner-wrap">
          <div className="footer-main-grid">
            <section className="footer-col footer-brand-column" aria-label="MediBook branding">
              <Link className="footer-brand" to="/" aria-label="MediBook Home">
                <LogoMark className="footer-brand-mark" />
                <span className="footer-brand-text">
                  <strong>MediBook</strong>
                  <small>Hospital Management System</small>
                </span>
              </Link>
              <p className="footer-description">
                Your trusted healthcare partner, providing quality medical services with innovation and compassion.
              </p>
              <div className="footer-socials" aria-label="Hospital social media">
                {configuredSocials.length > 0 ? (
                  configuredSocials.map(({ key, platform, label, url }) => (
                    <a
                      key={key}
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={label}
                      title={label}
                    >
                      <SocialIcon platform={platform} />
                    </a>
                  ))
                ) : (
                  <div className="footer-social-fallback">
                    <div className="footer-social-badges" aria-hidden="true">
                      {SOCIAL_META.map(({ key }) => (
                        <span key={key} className="footer-social-badge">
                          <SocialIcon platform={key} />
                        </span>
                      ))}
                    </div>
                    <Link className="footer-social-connect-link" to="/contact">
                      Hospital contact directory →
                    </Link>
                  </div>
                )}
              </div>
            </section>

            <nav className="footer-col footer-links-col" aria-label="Quick Links">
              <h2>Quick Links</h2>
              <ul className="footer-nav-list">
                {QUICK_LINKS.map((item) => (
                  <li key={item.label}>
                    <Link to={item.to}>{item.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>

            <nav className="footer-col footer-links-col" aria-label="Our Services">
              <h2>Our Services</h2>
              <ul className="footer-nav-list">
                {SERVICE_LINKS.map((item) => (
                  <li key={item.label}>
                    <Link to={item.to}>{item.label}</Link>
                  </li>
                ))}
              </ul>
            </nav>

            <section className="footer-col footer-contact-col" aria-label="Contact Us">
              <h2>Contact Us</h2>
              {contactError ? (
                <p className="footer-unconfigured" role="status">
                  Hospital contact details are temporarily unavailable. Please visit our{" "}
                  <Link to="/contact">contact directory</Link>.
                </p>
              ) : verifiedHospitals.length ? (
                <div className="footer-hospitals-list">
                  {verifiedHospitals.slice(0, 2).map((hospital) => {
                    const fullAddress = addressText(hospital.address);
                    const hasCoords = Number.isFinite(hospital.location?.latitude) && Number.isFinite(hospital.location?.longitude);
                    return (
                      <address className="footer-hospital-card" key={hospital._id}>
                        <strong>{hospital.name}</strong>
                        {fullAddress && (
                          <p className="footer-contact-line">
                            <span className="footer-contact-icon" aria-hidden="true">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M12 21s-6-5.2-6-10.2a6 6 0 1 1 12 0C18 15.8 12 21 12 21Z" />
                                <circle cx="12" cy="10.8" r="2.2" />
                              </svg>
                            </span>
                            <span>{fullAddress}</span>
                          </p>
                        )}
                        {hospital.phone && (
                          <p className="footer-contact-line">
                            <span className="footer-contact-icon" aria-hidden="true">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.7 2.7a2 2 0 0 1-.4 2.1L8.1 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.4 1.8.6 2.7.7A2 2 0 0 1 22 16.9Z" />
                              </svg>
                            </span>
                            <a href={`tel:${hospital.phone}`}>{hospital.phone}</a>
                          </p>
                        )}
                        {hospital.email && (
                          <p className="footer-contact-line">
                            <span className="footer-contact-icon" aria-hidden="true">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="3" y="5" width="18" height="14" rx="2" />
                                <path d="m3 7 9 6 9-6" />
                              </svg>
                            </span>
                            <a href={`mailto:${hospital.email}`}>{hospital.email}</a>
                          </p>
                        )}
                        {hospital.emergencyPhone && (
                          <p className="footer-contact-line footer-emergency-line">
                            <span className="footer-contact-icon" aria-hidden="true">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M12 6v12M6 12h12" />
                              </svg>
                            </span>
                            <span>Emergency: <a href={`tel:${hospital.emergencyPhone}`}>{hospital.emergencyPhone}</a></span>
                          </p>
                        )}
                        {hospital.workingHours && (
                          <p className="footer-contact-line">
                            <span className="footer-contact-icon" aria-hidden="true">
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="9" />
                                <path d="M12 7v5l3 2" />
                              </svg>
                            </span>
                            <span>{hospital.workingHours}</span>
                          </p>
                        )}
                        {hasCoords ? (
                          <a
                            className="footer-map-link"
                            href={directionsUrl(hospital.location)}
                            target="_blank"
                            rel="noreferrer"
                          >
                            View on Map <span aria-hidden="true">↗</span>
                          </a>
                        ) : (
                          <Link className="footer-map-link" to="/contact">
                            Hospital Contact Details <span aria-hidden="true">→</span>
                          </Link>
                        )}
                      </address>
                    );
                  })}
                </div>
              ) : (
                <p className="footer-unconfigured">
                  Verified hospital contact details have not been published yet.{" "}
                  <Link to="/contact">Open contact directory →</Link>
                </p>
              )}

              <div className="footer-commitment-card" aria-label="Healthcare commitment">
                <h3>Our Commitment</h3>
                <ul>
                  {COMMITMENT_ITEMS.map((item) => (
                    <li key={item}>
                      <span aria-hidden="true">✓</span>
                      <span>{item}</span>
                    </li>
                  ))}
                  {hasVerifiedNabh && (
                    <li className="footer-nabh-verified">
                      <span aria-hidden="true">✓</span>
                      <span>NABH Accredited</span>
                    </li>
                  )}
                </ul>
              </div>
            </section>
          </div>

          <div className="footer-bottom-bar">
            <div className="footer-bottom-left">
              <span>© 2026 MediBook. All Rights Reserved.</span>
              <span className="footer-heart-credit">Developed with ❤️ for Better Healthcare.</span>
            </div>

            <div className="footer-heartbeat" aria-hidden="true">
              <svg viewBox="0 0 200 28" fill="none">
                <path
                  className="footer-heartbeat-track"
                  d="M0 14h58l8-9 8 18 9-20 7 11h110"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  className="footer-heartbeat-pulse"
                  d="M0 14h58l8-9 8 18 9-20 7 11h110"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <div className="footer-bottom-right">
              <nav className="footer-legal-links" aria-label="Legal navigation">
                <Link to="/privacy">Privacy Policy</Link>
                <Link to="/terms">Terms &amp; Conditions</Link>
                <Link to="/sitemap">Sitemap</Link>
              </nav>
              <button
                className="footer-top-button"
                type="button"
                onClick={scrollToTop}
                aria-label="Back to top"
              >
                <span>Back to Top</span>
                <span className="footer-top-arrow" aria-hidden="true">↑</span>
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
