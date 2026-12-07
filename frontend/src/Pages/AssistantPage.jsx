import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";

export default function AssistantPage() {
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);

  const send = async (value = message) => {
    const text = value.trim();
    if (!text || busy) return;
    setMessage("");
    setError("");
    setMessages((current) => [...current, { role: "user", text }]);
    setBusy(true);
    try {
      const { reply } = await api("/assistant/chat", { method: "POST", body: JSON.stringify({ message: text }) });
      setMessages((current) => [...current, { role: "assistant", text: reply }]);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="patient-assistant-page">
      <header className="patient-page-heading">
        <span className="patient-eyebrow">MÉDIBOOK CARE GUIDE</span>
        <h1>How can we help?</h1>
        <p>Ask about finding doctors, hospitals, departments, or using appointment features.</p>
      </header>
      <div className="patient-assistant-disclaimer" role="note"><strong>Not medical advice</strong><span>This assistant cannot diagnose, triage, or recommend treatment. Do not share symptoms or sensitive medical details. If this may be an emergency, contact local emergency services now.</span></div>
      <section className="patient-assistant-card" aria-label="Appointment information assistant">
        <div className="patient-assistant-welcome"><span>✦</span><div><strong>MediBook assistant</strong><p>I can help you navigate appointment and hospital information. I can’t provide health advice.</p></div></div>
        <div className="patient-assistant-suggestions">
          {["How do I book an appointment?", "Which hospitals are listed?", "How can I reschedule a visit?"].map((item) => <button type="button" key={item} disabled={busy} onClick={() => void send(item)}>{item}<span aria-hidden="true">→</span></button>)}
        </div>
        <div className="patient-assistant-thread" aria-live="polite">
          {messages.map((item, index) => <p key={`${item.role}-${index}`} className={`patient-assistant-message ${item.role}`}>{item.text}</p>)}
          {busy && <p className="patient-assistant-message assistant typing">Looking up care information…</p>}
          {error && <p className="inline-error" role="alert">{error}</p>}
          <div ref={endRef} />
        </div>
        <form className="patient-assistant-form" onSubmit={(event) => { event.preventDefault(); void send(); }}>
          <input value={message} onChange={(event) => setMessage(event.target.value)} maxLength={1200} placeholder="Ask about appointments or hospitals…" aria-label="Ask the MediBook assistant" />
          <button type="submit" className="button button-primary button-small" disabled={!message.trim() || busy}>{busy ? "Sending…" : "Send"}</button>
        </form>
        <small className="patient-assistant-privacy">Your message is sent to the configured AI provider to answer care-navigation questions. Avoid including personal or medical details.</small>
      </section>
      <Link to="/doctors" className="patient-assistant-fallback">Prefer browsing? Find doctors <span aria-hidden="true">→</span></Link>
    </div>
  );
}
