import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useApp } from "../Context/AppContext";
import { api } from "../lib/api";
import LogoMark from "../Components/LogoMark";

export default function Login() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [isRegister, setIsRegister] = useState(searchParams.get("mode") === "register");
  const [form, setForm] = useState({ role: "patient", name: "", email: "", password: "", phone: "", age: "", gender: "", speciality: "", degree: "", experience: "", fees: "", licenseNumber: "" });
  const [error, setError] = useState("");
  const [specializations, setSpecializations] = useState([]);
  const [specializationError, setSpecializationError] = useState("");
  const [loading, setLoading] = useState(false);
  const { setUser } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const toggleMode = () => {
    const nextIsRegister = !isRegister;
    setIsRegister(nextIsRegister);
    setSearchParams(nextIsRegister ? { mode: "register" } : {});
    setError("");
  };

  useEffect(() => {
    if (!isRegister || form.role !== "doctor") return undefined;
    let active = true;
    api("/specializations")
      .then(({ specializations: items }) => {
        if (active) {
          setSpecializations(items || []);
          setSpecializationError("");
        }
      })
      .catch((requestError) => { if (active) setSpecializationError(requestError.message); });
    return () => { active = false; };
  }, [isRegister, form.role]);

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload = isRegister
        ? {
          role: form.role,
          name: form.name,
          email: form.email,
          password: form.password,
          phone: form.phone,
          ...(form.role === "patient"
            ? { age: form.age, gender: form.gender }
            : {
              speciality: form.speciality,
              degree: form.degree,
              experience: form.experience,
              fees: form.fees,
              licenseNumber: form.licenseNumber,
            }),
        }
        : { email: form.email, password: form.password };
      const { token, user } = await api(`/auth/${isRegister ? "register" : "login"}`, { method: "POST", body: JSON.stringify(payload) });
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
          <div className="auth-brand">
            <LogoMark className="auth-brand-mark" />
            <span className="brand-name">medibook<span>care</span></span>
          </div>
          <span className="eyebrow">{isRegister ? "GET STARTED" : "WELCOME BACK"}</span>
          <h1>{isRegister ? "Create your account" : "Sign in to MediBook"}</h1>
          <p className="auth-subtitle">{isRegister ? "Patients can book immediately. Doctor registrations are reviewed by the hospital." : "Your care journey is right where you left it."}</p>
          <form onSubmit={submit} className="auth-form">
            {isRegister && <>
              <label>Register as<select name="role" value={form.role} onChange={update}><option value="patient">Patient</option><option value="doctor">Doctor</option></select></label>
              <label>Full name<input name="name" value={form.name} onChange={update} placeholder="e.g. Alex Morgan" autoComplete="name" minLength={2} maxLength={80} required /></label>
              <label>Phone number<input name="phone" type="tel" value={form.phone} onChange={update} placeholder="+1 555 0100" autoComplete="tel" minLength={7} maxLength={30} required /></label>
              {form.role === "patient" ? <>
                <div className="manage-form-row">
                  <label>Age<input name="age" type="number" value={form.age} onChange={update} min="1" max="120" required /></label>
                  <label>Gender<select name="gender" value={form.gender} onChange={update} required><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer-not-to-say">Prefer not to say</option></select></label>
                </div>
              </> : <>
                <label>Medical specialization<input name="speciality" list="doctor-specialties" value={form.speciality} onChange={update} placeholder="e.g. Cardiology" minLength={2} maxLength={100} required /><datalist id="doctor-specialties">{specializations.map((item) => <option value={item.name} key={item._id} />)}</datalist></label>
                {specializationError && <p className="muted-copy" role="status">Specialty suggestions could not be loaded: {specializationError} You can still enter your specialization.</p>}
                <div className="manage-form-row">
                  <label>Qualification<input name="degree" value={form.degree} onChange={update} placeholder="e.g. MBBS, MD" minLength={2} maxLength={120} required /></label>
                  <label>Experience<input name="experience" value={form.experience} onChange={update} placeholder="e.g. 8 years" maxLength={80} required /></label>
                </div>
                <div className="manage-form-row">
                  <label>Consultation fee (INR)<input name="fees" type="number" value={form.fees} onChange={update} min="0" max="100000" required /></label>
                  <label>Medical license number<input name="licenseNumber" value={form.licenseNumber} onChange={update} minLength={3} maxLength={80} required /></label>
                </div>
                <p className="muted-copy">Your license details are only visible to hospital administrators during verification.</p>
              </>}
            </>}
            <label>Email address<input name="email" type="email" value={form.email} onChange={update} placeholder="you@example.com" autoComplete="email" required /></label>
            <label>Password<input name="password" type="password" value={form.password} onChange={update} placeholder="At least 8 characters" autoComplete={isRegister ? "new-password" : "current-password"} minLength={8} required /></label>
            {error && <p className="inline-error" role="alert">{error}</p>}
            <button type="submit" className="button button-primary auth-submit" disabled={loading} aria-busy={loading}>
              {loading ? <><span className="button-spinner" aria-hidden="true" />{isRegister ? "Creating account…" : "Signing in…"}</> : <>{isRegister ? (form.role === "doctor" ? "Submit for review" : "Create account") : "Sign in"} <span>→</span></>}
            </button>
          </form>
          <p className="auth-switch">{isRegister ? "Already have an account?" : "New to MediBook?"} <button type="button" onClick={toggleMode}> {isRegister ? "Sign in" : "Create an account"}</button></p>
          <p className="auth-privacy">Use a secure connection and avoid sharing medical details in the assistant.</p>
          <Link className="back-link auth-back" to="/">← <span>Back to home</span></Link>
        </div>
      </div>
    </div>
  );
}
