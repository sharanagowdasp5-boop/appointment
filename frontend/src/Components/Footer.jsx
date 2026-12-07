import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import LogoMark from "./LogoMark";

const socialNames = { facebook: "Facebook", instagram: "Instagram", linkedin: "LinkedIn" };

function SocialIcon({ platform }) {
  if (platform === "facebook") return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8h3V4h-3c-3 0-5 2-5 5v2H6v4h3v5h4v-5h3l1-4h-4V9c0-.7.3-1 1-1Z" /></svg>;
  if (platform === "instagram") return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4" /><circle cx="12" cy="12" r="3.5" /><circle cx="17.5" cy="6.8" r=".8" className="social-icon-fill" /></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9v9M6 6.5v.1M10 18v-9h3v1.5c.6-1 1.5-1.7 2.8-1.7 2.3 0 3.2 1.5 3.2 4V18h-3v-4.6c0-1.3-.4-2.1-1.5-2.1s-1.7.8-1.7 2.1V18z" /></svg>;
}

function addressText(address) {
  return [address?.line1, address?.line2, address?.city, address?.region, address?.postalCode, address?.country].filter(Boolean).join(", ");
}

function FooterAccordion({ title, className, children }) {
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 600);
  const [isOpen, setIsOpen] = useState(window.innerWidth > 600);

  useEffect(() => {
    const syncOpenState = () => {
      const mobile = window.innerWidth <= 600;
      setIsMobile(mobile);
      setIsOpen(!mobile);
    };
    window.addEventListener("resize", syncOpenState);
    return () => window.removeEventListener("resize", syncOpenState);
  }, []);

  return <details open={isOpen} onToggle={(event) => { if (isMobile) setIsOpen(event.currentTarget.open); }} className={`footer-accordion ${className}`}>
    <summary onClick={(event) => { if (window.innerWidth > 600) event.preventDefault(); }}>{title}<span aria-hidden="true">+</span></summary>
    {children}
  </details>;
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
  const verifiedHospitals = hospitals.filter((hospital) => hospital.contactDetailsVerified);
  const footerName = verifiedHospitals[0]?.name || "MediBook Care";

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
          setContactError(error.message);
        }
      });
    return () => { active = false; };
  }, [compact]);

  const subscribe = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setMessage("");
    try {
      const path = unsubscribing ? "/newsletter/unsubscribe" : "/newsletter";
      const payload = unsubscribing ? { email } : { email, consent };
      const result = await api(path, { method: "POST", body: JSON.stringify(payload) });
      setMessage(unsubscribing ? "If that address was subscribed, it has been removed." : result.message);
      setMessageType("success");
      setEmail("");
      setConsent(false);
    } catch (error) {
      setMessage(error.message);
      setMessageType("error");
    } finally {
      setSubmitting(false);
    }
  };

  const scrollToTop = () => window.scrollTo({ top: 0, behavior: "smooth" });

  if (compact) return (
    <footer className="footer footer-compact">
      <div className="footer-bottom">
        <span>© 2026 {footerName}. All rights reserved.</span>
        <nav className="footer-legal-links" aria-label="Legal navigation">
          <Link to="/privacy">Privacy</Link><Link to="/terms">Terms</Link><Link to="/cookies">Cookies</Link>
        </nav>
        <button className="footer-top-button" type="button" onClick={scrollToTop}>Back to top ↑</button>
      </div>
    </footer>
  );

  return (
    <footer className="footer">
      <div className="footer-main">
        <section className="footer-brand-column">
          <Link className="footer-brand" to="/" aria-label="MediBook Care home">
            <LogoMark className="footer-brand-mark" />
            <span className="footer-brand-name">medibook<span>care</span></span>
          </Link>
          <p className="footer-description">Our mission: make quality care easier to find, book, and manage.</p>
          <div className="footer-socials" aria-label="Hospital social media">
            {verifiedHospitals.flatMap((hospital) => Object.entries(hospital.socialLinks || {})
              .filter(([platform, url]) => socialNames[platform] && url)
              .map(([platform, url]) => ({ platform, url, key: `${hospital._id}-${platform}` })))
              .map(({ platform, url, key }) => <a key={key} href={url} target="_blank" rel="noreferrer" aria-label={socialNames[platform]}><SocialIcon platform={platform} /></a>)}
          </div>
        </section>

        <FooterAccordion title="Explore" className="footer-link-accordion">
          <nav className="footer-link-column" aria-label="Quick links">
            <Link to="/">Home</Link><Link to="/about">About us</Link><Link to="/doctors">Our doctors</Link>
            <Link to="/doctors">Specializations</Link><Link to="/doctors">Book an appointment</Link><Link to="/contact">Contact us</Link>
          </nav>
        </FooterAccordion>

        <FooterAccordion title="Patient services" className="footer-link-accordion">
          <nav className="footer-link-column" aria-label="Patient services">
            <Link to="/login?mode=register">Patient registration</Link><Link to="/login">Patient login</Link>
            <Link to="/my-appointment">Appointment history</Link><Link to="/contact">Help &amp; support</Link>
            <Link to="/faq">Frequently asked questions</Link>
          </nav>
        </FooterAccordion>

        <FooterAccordion title="Contact" className="footer-contact-accordion">
          <section className="footer-contact-column">
            {contactError ? <p className="footer-unconfigured" role="status">Hospital contact details are temporarily unavailable. {contactError}</p> : verifiedHospitals.length ? verifiedHospitals.map((hospital) => <address className="footer-hospital" key={hospital._id}>
              <strong>{hospital.name}</strong>
              {addressText(hospital.address) && <span>{addressText(hospital.address)}</span>}
              {hospital.phone && <a href={`tel:${hospital.phone}`}>{hospital.phone}</a>}
              {hospital.emergencyPhone && <span>Emergency: <a href={`tel:${hospital.emergencyPhone}`}>{hospital.emergencyPhone}</a></span>}
              {hospital.email && <a href={`mailto:${hospital.email}`}>{hospital.email}</a>}
              {hospital.workingHours && <span>Hours: {hospital.workingHours}</span>}
            </address>) : <p className="footer-unconfigured">Verified hospital contact details have not been published yet.</p>}
          </section>
        </FooterAccordion>

        <FooterAccordion title="Newsletter" className="footer-newsletter-accordion">
          <section className="footer-newsletter">
            <div><h2>Hospital updates</h2><p>Occasional news and service updates from your care team.</p></div>
            <form onSubmit={subscribe}>
              <label className="visually-hidden" htmlFor="footer-newsletter-email">Email address</label>
              <div className="footer-subscribe-row">
                <input id="footer-newsletter-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Your email address" maxLength="254" required />
                <button type="submit" disabled={submitting}>{submitting ? "Saving…" : "Subscribe"}</button>
              </div>
              {!unsubscribing && <label className="footer-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required /><span>I agree to receive hospital updates at this address.</span></label>}
              <button type="button" className="footer-mode-toggle" onClick={() => { setUnsubscribing(!unsubscribing); setMessage(""); }}>{unsubscribing ? "Subscribe to updates instead" : "Unsubscribe from updates"}</button>
              {message && <p className={`footer-form-message ${messageType}`} role={messageType === "error" ? "alert" : "status"}>{message}</p>}
            </form>
            <p className="footer-delivery-note">Stored for the hospital team; email delivery is not configured.</p>
          </section>
        </FooterAccordion>
      </div>

      <div className="footer-bottom">
        <span>© 2026 {footerName}. All rights reserved.</span>
        <span className="footer-credit">Designed and developed by the hospital development team.</span>
        <nav className="footer-legal-links" aria-label="Legal navigation">
          <Link to="/privacy">Privacy policy</Link><Link to="/terms">Terms</Link><Link to="/cookies">Cookie policy</Link>
        </nav>
        <button className="footer-top-button" type="button" onClick={scrollToTop} aria-label="Back to top"><span className="footer-top-arrow" aria-hidden="true">↑</span><span>Top</span></button>
      </div>
    </footer>
  );
}
