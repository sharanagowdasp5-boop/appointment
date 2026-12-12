export default function Privacy() {
  return (
    <article className="info-page">
      <span className="eyebrow">YOUR PRIVACY</span>
      <h1>Privacy & data protection</h1>
      <p>MediBook handles account details, appointment information, payment references, and any medical records entered by an authorized clinician to operate the booking service. Access is role-restricted, passwords are hashed, and record content is encrypted by the API when the operator configures its encryption key.</p>
      <p>When enabled, general care-navigation messages sent to the AI assistant are processed by Google Gemini. Appointment-status requests from signed-in patients are answered from their own MediBook records and are not sent to the AI provider. Don’t include symptoms, diagnoses, account credentials, or other sensitive personal information in assistant messages. Razorpay processes checkout information when online payment is enabled; MediBook does not receive or store card details.</p>
      <p>If you opt in to hospital updates, your email address and consent timestamp are stored so the hospital team can manage the subscription. This deployment does not send newsletter emails; you can remove a saved subscription from the footer form.</p>
      <p>Use a secure connection and sign out on shared devices. The service operator is responsible for retention periods, backups, access reviews, and applicable healthcare privacy obligations. This page is a product disclosure, not a substitute for a jurisdiction-specific privacy notice or legal review.</p>
    </article>
  );
}
