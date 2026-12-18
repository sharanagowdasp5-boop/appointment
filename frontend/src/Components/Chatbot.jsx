import { useRef, useState } from "react";
import { AnimatePresence, m } from "framer-motion";
import { api } from "../api/client";

export default function Chatbot() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState([{ role: "assistant", text: "Hi, I’m your MediBook assistant. I can help you find a department or book an appointment. I can’t diagnose symptoms or recommend treatment." }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef(null);
  const sendingRef = useRef(false);

  const send = async (value = message) => {
    const text = value.trim();
    if (!text || sendingRef.current) return;
    sendingRef.current = true;
    setMessage("");
    setError("");
    setMessages((current) => [...current, { role: "user", text }]);
    setBusy(true);
    try {
      const { reply } = await api("/assistant/chat", { method: "POST", body: JSON.stringify({ message: text }) });
      if (typeof reply !== "string" || !reply.trim()) throw new Error("The assistant returned an empty response. Please try again.");
      setMessages((current) => [...current, { role: "assistant", text: reply }]);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));
    } catch (requestError) {
      setError(requestError.message);
      requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));
    } finally {
      sendingRef.current = false;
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
      <AnimatePresence>
        {open && <m.section
          className="assistant-panel"
          aria-label="MediBook AI assistant"
          aria-busy={busy}
          initial={{ opacity: 0, y: 16, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.96 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        >
          <div className="assistant-header"><span className="assistant-avatar">✦</span><div><strong>MediBook assistant</strong><small><i /> Here to help with booking</small></div><button type="button" onClick={() => setOpen(false)} aria-label="Close assistant">×</button></div>
          <div className="assistant-messages" aria-live="polite">
            {messages.map((item, index) => (
              <m.p
                key={`${item.role}-${index}`}
                className={`chat-message ${item.role}`}
                initial={{ opacity: 0, y: 8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              >
                {item.text}
              </m.p>
            ))}
            {busy && <p className="chat-message assistant typing" role="status">Finding the right information…</p>}
            {error && <p className="chat-error" role="alert">{error}</p>}
            <div ref={endRef} />
          </div>
          <div className="assistant-suggestions"><button type="button" disabled={busy} onClick={() => send("Which departments can I book?")}>Explore departments</button><button type="button" disabled={busy} onClick={() => send("How do I book an appointment?")}>How to book</button></div>
          <form className="assistant-input" onSubmit={(event) => { event.preventDefault(); void send(); }}><input value={message} onChange={(event) => setMessage(event.target.value)} maxLength={1200} disabled={busy} placeholder="Ask about booking…" aria-label="Message the assistant" /><button type="button" className="voice-button" onClick={listen} disabled={busy} aria-label="Use voice input">◖</button><button type="submit" disabled={!message.trim() || busy} aria-label="Send message">↑</button></form>
          <small className="assistant-disclaimer">For appointment help only — not medical advice.</small>
        </m.section>}
      </AnimatePresence>
      <m.button
        type="button"
        className={`assistant-launcher${open ? " opened" : ""}`}
        onClick={() => setOpen(!open)}
        aria-label={open ? "Close MediBook assistant" : "Open MediBook assistant"}
        aria-expanded={open}
        whileHover={{ scale: 1.04 }}
        whileTap={{ scale: 0.95 }}
        transition={{ duration: 0.16 }}
      >
        {open ? "×" : <><span>✦</span><i>Ask Medi</i></>}
      </m.button>
    </div>
  );
}
