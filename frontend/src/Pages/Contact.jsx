import { useEffect, useState } from "react";
import { api } from "../lib/api";

export default function Contact() {
  const [hospitals, setHospitals] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/hospitals")
      .then(({ hospitals: items }) => { setHospitals((items || []).filter((hospital) => hospital.contactDetailsVerified)); setError(""); })
      .catch((requestError) => setError(requestError.message));
  }, []);

  return (
    <article className="info-page">
      <span className="eyebrow">WE’RE HERE TO HELP</span>
      <h1>Let’s talk about your care.</h1>
      <p>For appointment changes and hospital-specific questions, contact the care location where you booked your visit.</p>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {hospitals.length ? <div className="contact-card">{hospitals.map((hospital) => {
        const address = [hospital.address?.line1, hospital.address?.line2, hospital.address?.city, hospital.address?.region, hospital.address?.postalCode, hospital.address?.country].filter(Boolean).join(", ");
        return <div key={hospital._id}><strong>{hospital.name}</strong>{address && <p>{address}</p>}{hospital.phone && <p><a className="text-link" href={`tel:${hospital.phone}`}>{hospital.phone} →</a></p>}{hospital.emergencyPhone && <p>Emergency: <a className="text-link" href={`tel:${hospital.emergencyPhone}`}>{hospital.emergencyPhone} →</a></p>}{hospital.email && <p><a className="text-link" href={`mailto:${hospital.email}`}>{hospital.email} →</a></p>}{hospital.workingHours && <p>Working hours: {hospital.workingHours}</p>}</div>;
      })}</div> : !error && <p className="muted-copy">Hospital contact information has not been published yet. Please check back later.</p>}
      <p className="contact-emergency">For urgent or emergency care, contact your local emergency services. Please don’t send private health information through the AI assistant.</p>
    </article>
  );
}
