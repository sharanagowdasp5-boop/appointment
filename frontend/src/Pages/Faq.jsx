const questions = [
  ["How do I find a doctor?", "Browse the doctor directory and filter by a listed specialty. Open a clinician’s profile to review the available appointment times."],
  ["When is my appointment confirmed?", "A booking is a request until the doctor or hospital accepts it. Its status changes from Pending to Confirmed, and you’ll receive an in-app notification."],
  ["When can I pay for an appointment?", "Payment is available after the appointment has been confirmed. Payment options depend on the hospital’s configuration."],
  ["Can I cancel or reschedule?", "Open My appointments to cancel or choose another available date and time for an active appointment."],
  ["How do doctors join MediBook?", "Doctors can submit a registration from the sign-in page. The hospital reviews the submitted professional details before the profile appears in the directory."],
];

export default function Faq() {
  return (
    <article className="info-page faq-page">
      <span className="eyebrow">HELP & SUPPORT</span>
      <h1>Frequently asked questions</h1>
      <p>Helpful details about finding care, booking a visit, and managing your account.</p>
      <div className="faq-list">
        {questions.map(([question, answer]) => <details key={question} className="faq-item">
          <summary>{question}<span aria-hidden="true">+</span></summary>
          <p>{answer}</p>
        </details>)}
      </div>
    </article>
  );
}
