import { useRef, useState } from "react";
import { api } from "../api/client";

export default function Chatbot() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([{ role: "assistant", text: "Hi, I’m your MediBook assistant. I can help you find a department or book an appointment. I can’t diagnose symptoms or recommend treatment." }]);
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

  const listen = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Voice input isn’t available in this browser. You can type your request instead.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.onresult = (event) => {
      const heard = event.results[0][0].transcript;
      setMessage(heard);
      send(heard);
    };
    recognition.onerror = () => setError("We couldn’t hear that clearly. Please try again or type your request.");
    recognition.start();
  };

  return (
    <div className="assistant-widget">
      {open && <section className="assistant-panel" aria-label="MediBook AI assistant">
        <div className="assistant-header"><span className="assistant-avatar">✦</span><div><strong>MediBook assistant</strong><small><i /> Here to help with booking</small></div><button onClick={() => setOpen(false)} aria-label="Close assistant">×</button></div>
        <div className="assistant-messages" aria-live="polite">
          {messages.map((item, index) => <p key={`${item.role}-${index}`} className={`chat-message ${item.role}`}>{item.text}</p>)}
          {busy && <p className="chat-message assistant typing">Finding the right information…</p>}
          {error && <p className="chat-error" role="alert">{error}</p>}
          <div ref={endRef} />
        </div>
        <div className="assistant-suggestions"><button onClick={() => send("Which departments can I book?")}>Explore departments</button><button onClick={() => send("How do I book an appointment?")}>How to book</button></div>
        <form className="assistant-input" onSubmit={(event) => { event.preventDefault(); send(); }}><input value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Ask about booking…" aria-label="Message the assistant" /><button type="button" className="voice-button" onClick={listen} aria-label="Use voice input">◖</button><button type="submit" disabled={!message.trim() || busy} aria-label="Send message">↑</button></form>
        <small className="assistant-disclaimer">For appointment help only — not medical advice.</small>
      </section>}
      <button className={`assistant-launcher${open ? " opened" : ""}`} onClick={() => setOpen(!open)} aria-label={open ? "Close MediBook assistant" : "Open MediBook assistant"}>{open ? "×" : <><span>✦</span><i>Ask Medi</i></>}</button>
    </div>
  );
}
