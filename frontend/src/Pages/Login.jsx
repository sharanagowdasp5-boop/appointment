import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useApp } from "../Context/AppContext";
import { api } from "../lib/api";

export default function Login() {
  const [isRegister, setIsRegister] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { setUser } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const { token, user } = await api(`/auth/${isRegister ? "register" : "login"}`, { method: "POST", body: JSON.stringify(form) });
      localStorage.setItem("medibook-token", token);
      localStorage.setItem("medibook-user", JSON.stringify(user));
      setUser(user);
      navigate(location.state?.from || (user.role === "patient" ? "/my-appointment" : "/dashboard"), { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-aside"><div className="auth-aside-art"><span>✦</span><div className="auth-art-cross">+</div><i>Care made<br />personal.</i></div><div><span className="eyebrow">WELCOME TO MEDIBOOK</span><h2>Your health,<br />all in one place.</h2><p>Book trusted care and keep your appointments organized with a patient-first experience.</p></div><div className="auth-quote"><span>“</span><p>It’s never been easier to find the care I need.</p><small>— MediBook patient</small></div></div>
      <div className="auth-form-side">
        <div className="auth-form-wrap">
          <div className="auth-mobile-brand"><span className="brand-mark">m<span>+</span></span><span className="brand-name">medibook<span>care</span></span></div>
          <span className="eyebrow">{isRegister ? "GET STARTED" : "WELCOME BACK"}</span>
          <h1>{isRegister ? "Create a patient account" : "Sign in to MediBook"}</h1>
          <p className="auth-subtitle">{isRegister ? "Patient signup is open. Doctor and admin accounts are managed by the clinic." : "Your care journey is right where you left it."}</p>
          <form onSubmit={submit} className="auth-form">
            {isRegister && <label>Full name<input name="name" value={form.name} onChange={update} placeholder="e.g. Alex Morgan" autoComplete="name" minLength={2} maxLength={80} required /></label>}
            <label>Email address<input name="email" type="email" value={form.email} onChange={update} placeholder="you@example.com" autoComplete="email" required /></label>
            <label>Password<input name="password" type="password" value={form.password} onChange={update} placeholder="At least 8 characters" autoComplete={isRegister ? "new-password" : "current-password"} minLength={8} required /></label>
            {error && <p className="inline-error" role="alert">{error}</p>}
            <button type="submit" className="button button-primary auth-submit" disabled={loading} aria-busy={loading}>
              {loading ? <><span className="button-spinner" aria-hidden="true" />{isRegister ? "Creating account…" : "Signing in…"}</> : <>{isRegister ? "Create account" : "Sign in"} <span>→</span></>}
            </button>
          </form>
          <p className="auth-switch">{isRegister ? "Already have an account?" : "New to MediBook?"} <button onClick={() => { setIsRegister(!isRegister); setError(""); }}> {isRegister ? "Sign in" : "Create an account"}</button></p>
          <p className="auth-privacy">Use a secure connection and avoid sharing medical details in the assistant.</p>
          <Link className="back-link auth-back" to="/">← <span>Back to home</span></Link>
        </div>
      </div>
    </div>
  );
}
