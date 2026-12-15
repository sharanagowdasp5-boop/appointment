import { useMemo, useState } from "react";
import { m as motion } from "framer-motion";
import { Link } from "react-router-dom";

const questions = [
  ["How do I find a doctor?", "Browse the doctor directory and filter by a listed specialty. Open a clinician’s profile to review the available appointment times."],
  ["When is my appointment confirmed?", "A booking is a request until the doctor or hospital accepts it. Its status changes from Pending to Confirmed, and you’ll receive an in-app notification."],
  ["When can I pay for an appointment?", "Payment is available after the appointment has been confirmed. Payment options depend on the hospital’s configuration."],
  ["Can I cancel or reschedule?", "Open My appointments to cancel or choose another available date and time for an active appointment."],
  ["How do doctors join MediBook?", "Doctors can submit a registration from the sign-in page. The hospital reviews the submitted professional details before the profile appears in the directory."],
];

export default function Faq() {
  const [query, setQuery] = useState("");
  const visibleQuestions = useMemo(() => questions.filter(([question, answer]) => `${question} ${answer}`.toLowerCase().includes(query.trim().toLowerCase())), [query]);

  return (
    <article className="info-page faq-page">
      <span className="eyebrow">HELP & SUPPORT</span>
      <h1>Frequently asked questions</h1>
      <p>Helpful details about finding care, booking a visit, and managing your account.</p>
      <label className="directory-search faq-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} aria-label="Search help questions" placeholder="Search questions or topics" />{query && <button className="directory-search-clear" type="button" onClick={() => setQuery("")} aria-label="Clear help search">×</button>}</label>
      <p className="faq-result-count" aria-live="polite">{visibleQuestions.length} helpful answer{visibleQuestions.length === 1 ? "" : "s"}</p>
      <div className="faq-list">
        {visibleQuestions.map(([question, answer], index) => (
          <motion.details
            key={question}
            className="faq-item"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: index * 0.045, ease: [0.16, 1, 0.3, 1] }}
          >
            <summary>{question}<span aria-hidden="true">+</span></summary>
            <p>{answer}</p>
          </motion.details>
        ))}
      </div>
      {!visibleQuestions.length && <div className="empty-state compact-empty"><strong>No matching answers</strong><p>Try a different search or contact your care location for help.</p><button className="text-link" type="button" onClick={() => setQuery("")}>Clear search <span className="arrow-inline" aria-hidden="true">→</span></button></div>}
      <p className="faq-contact-link">Still need help? <Link to="/contact">Contact a hospital <span className="arrow-inline" aria-hidden="true">→</span></Link></p>
    </article>
  );
}
