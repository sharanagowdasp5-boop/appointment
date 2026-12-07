import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useApp } from "../Context/AppContext";
import { api } from "../lib/api";
import LogoMark from "../Components/LogoMark";

const ADMIN_ROLES = ["staff_admin", "admin", "super_admin", "hospital_admin", "receptionist"];
const phoneCountries = [
  { country: "Argentina", iso: "AR", dialCode: "+54" },
  { country: "Australia", iso: "AU", dialCode: "+61" },
  { country: "Austria", iso: "AT", dialCode: "+43" },
  { country: "Bangladesh", iso: "BD", dialCode: "+880" },
  { country: "Belgium", iso: "BE", dialCode: "+32" },
  { country: "Brazil", iso: "BR", dialCode: "+55" },
  { country: "Canada", iso: "CA", dialCode: "+1" },
  { country: "China", iso: "CN", dialCode: "+86" },
  { country: "Denmark", iso: "DK", dialCode: "+45" },
  { country: "Egypt", iso: "EG", dialCode: "+20" },
  { country: "Finland", iso: "FI", dialCode: "+358" },
  { country: "France", iso: "FR", dialCode: "+33" },
  { country: "Germany", iso: "DE", dialCode: "+49" },
  { country: "Greece", iso: "GR", dialCode: "+30" },
  { country: "Hong Kong", iso: "HK", dialCode: "+852" },
  { country: "India", iso: "IN", dialCode: "+91" },
  { country: "Indonesia", iso: "ID", dialCode: "+62" },
  { country: "Ireland", iso: "IE", dialCode: "+353" },
  { country: "Israel", iso: "IL", dialCode: "+972" },
  { country: "Italy", iso: "IT", dialCode: "+39" },
  { country: "Japan", iso: "JP", dialCode: "+81" },
  { country: "Kenya", iso: "KE", dialCode: "+254" },
  { country: "Malaysia", iso: "MY", dialCode: "+60" },
  { country: "Mexico", iso: "MX", dialCode: "+52" },
  { country: "Nepal", iso: "NP", dialCode: "+977" },
  { country: "Netherlands", iso: "NL", dialCode: "+31" },
  { country: "New Zealand", iso: "NZ", dialCode: "+64" },
  { country: "Nigeria", iso: "NG", dialCode: "+234" },
  { country: "Norway", iso: "NO", dialCode: "+47" },
  { country: "Pakistan", iso: "PK", dialCode: "+92" },
  { country: "Philippines", iso: "PH", dialCode: "+63" },
  { country: "Poland", iso: "PL", dialCode: "+48" },
  { country: "Portugal", iso: "PT", dialCode: "+351" },
  { country: "Qatar", iso: "QA", dialCode: "+974" },
  { country: "Russia", iso: "RU", dialCode: "+7" },
  { country: "Saudi Arabia", iso: "SA", dialCode: "+966" },
  { country: "Singapore", iso: "SG", dialCode: "+65" },
  { country: "South Africa", iso: "ZA", dialCode: "+27" },
  { country: "South Korea", iso: "KR", dialCode: "+82" },
  { country: "Spain", iso: "ES", dialCode: "+34" },
  { country: "Sri Lanka", iso: "LK", dialCode: "+94" },
  { country: "Sweden", iso: "SE", dialCode: "+46" },
  { country: "Switzerland", iso: "CH", dialCode: "+41" },
  { country: "Taiwan", iso: "TW", dialCode: "+886" },
  { country: "Thailand", iso: "TH", dialCode: "+66" },
  { country: "Turkey", iso: "TR", dialCode: "+90" },
  { country: "Ukraine", iso: "UA", dialCode: "+380" },
  { country: "United Arab Emirates", iso: "AE", dialCode: "+971" },
  { country: "United Kingdom", iso: "GB", dialCode: "+44" },
  { country: "United States", iso: "US", dialCode: "+1" },
  { country: "Vietnam", iso: "VN", dialCode: "+84" },
];

export default function Login() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [isRegister, setIsRegister] = useState(searchParams.get("mode") === "register");
  const [isAdminLogin, setIsAdminLogin] = useState(searchParams.get("mode") === "admin");
  const [phoneCountry, setPhoneCountry] = useState("IN");
  const [form, setForm] = useState({ role: "patient", name: "", email: "", password: "", phone: "", age: "", gender: "", speciality: "", degree: "", experience: "", fees: "", licenseNumber: "" });
  const [error, setError] = useState(location.state?.sessionExpired ? "Your session expired. Please sign in again." : "");
  const [specializations, setSpecializations] = useState([]);
  const [specializationError, setSpecializationError] = useState("");
  const [doctorImageFile, setDoctorImageFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { setUser } = useApp();
  const navigate = useNavigate();
  const logoVariant = isAdminLogin ? "admin" : isRegister ? form.role : "brand";
  const logoLabel = isAdminLogin ? "admin portal" : isRegister ? `${form.role} portal` : "care";

  const toggleMode = () => {
    const nextIsRegister = !isRegister;
    setIsRegister(nextIsRegister);
    setIsAdminLogin(false);
    setSearchParams(nextIsRegister ? { mode: "register" } : {});
    setError("");
    setShowPassword(false);
    setDoctorImageFile(null);
  };

  const toggleAdminLogin = () => {
    const nextIsAdminLogin = !isAdminLogin;
    setIsAdminLogin(nextIsAdminLogin);
    setIsRegister(false);
    setSearchParams(nextIsAdminLogin ? { mode: "admin" } : {});
    setError("");
    setShowPassword(false);
    setDoctorImageFile(null);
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

  const update = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
    if (event.target.name === "role") setDoctorImageFile(null);
  };
  const updateDoctorImage = (event) => {
    const file = event.currentTarget.files?.[0] || null;
    if (file && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      event.currentTarget.value = "";
      setError("Choose a JPEG, PNG, or WebP profile image.");
      setDoctorImageFile(null);
      return;
    }
    if (file && file.size > 5 * 1024 * 1024) {
      event.currentTarget.value = "";
      setError("Profile images must be 5 MB or smaller.");
      setDoctorImageFile(null);
      return;
    }
    setError("");
    setDoctorImageFile(file);
  };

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
          phone: `${phoneCountries.find((country) => country.iso === phoneCountry)?.dialCode || "+91"} ${form.phone.trim()}`,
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
      let body = JSON.stringify(payload);
      if (isRegister && form.role === "doctor" && doctorImageFile) {
        const registration = new FormData();
        Object.entries(payload).forEach(([key, value]) => registration.append(key, value));
        registration.append("image", doctorImageFile);
        body = registration;
      }
      const { token, user } = await api(`/auth/${isRegister ? "register" : "login"}`, { method: "POST", body });
      if (!isRegister && isAdminLogin && !ADMIN_ROLES.includes(user.role)) {
        throw new Error("This account does not have administrator access.");
      }
      localStorage.setItem("medibook-token", token);
      localStorage.setItem("medibook-user", JSON.stringify(user));
      setUser(user);
      navigate(
        isAdminLogin ? "/admin" : location.state?.from || (ADMIN_ROLES.includes(user.role) ? "/admin" : user.role === "patient" ? "/patient" : "/dashboard"),
        { replace: true, state: location.state?.fromState },
      );
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-aside"><div className="auth-aside-art"><span>✦</span><div className="auth-art-cross">+</div><i>Care made<br />personal.</i></div><div><span className="eyebrow">WELCOME TO MEDIBOOK</span><h2>Your health,<br />all in one place.</h2><p>Book trusted care and keep your appointments organized with a patient-first experience.</p></div><div className="auth-quote"><span aria-hidden="true">✓</span><p>One place for your care journey.</p><small>Appointments · records · care updates</small></div></div>
      <div className="auth-form-side">
        <div className="auth-form-wrap">
          <div className="auth-brand">
            <LogoMark className="auth-brand-mark" variant={logoVariant} />
            <span className="brand-name">medibook<span>{logoLabel}</span></span>
          </div>
          <span className="eyebrow">{isRegister ? "GET STARTED" : isAdminLogin ? "HOSPITAL OPERATIONS" : "WELCOME BACK"}</span>
          <h1>{isRegister ? "Create your account" : isAdminLogin ? "Admin sign in" : "Sign in to MediBook"}</h1>
          <p className="auth-subtitle">{isRegister ? "Patients can book immediately. Doctor registrations are reviewed by the hospital." : isAdminLogin ? "Sign in with your administrator account to manage hospital operations." : "Your care journey is right where you left it."}</p>
          <form onSubmit={submit} className="auth-form">
            {isRegister && <>
              <label>Register as<select name="role" value={form.role} onChange={update}><option value="patient">Patient</option><option value="doctor">Doctor</option></select></label>
              <label>Full name<input name="name" value={form.name} onChange={update} placeholder="e.g. Alex Morgan" autoComplete="name" minLength={2} maxLength={80} required /></label>
              <label>Mobile number
                <span className="auth-phone-field">
                  <select aria-label="Country calling code" value={phoneCountry} onChange={(event) => setPhoneCountry(event.target.value)}>
                    {phoneCountries.map((country) => <option value={country.iso} key={country.iso}>{country.country} ({country.dialCode})</option>)}
                  </select>
                  <input name="phone" type="tel" inputMode="tel" value={form.phone} onChange={update} placeholder="Mobile number" autoComplete="tel-national" minLength={5} maxLength={22} required />
                </span>
              </label>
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
                <label>Profile photo (optional)<input type="file" accept="image/jpeg,image/png,image/webp" onChange={updateDoctorImage} /><small className="auth-upload-help">{doctorImageFile ? doctorImageFile.name : "JPEG, PNG, or WebP · maximum 5 MB. You can also add one later from your profile."}</small></label>
                <p className="muted-copy">Your license details are only visible to hospital administrators during verification.</p>
              </>}
            </>}
            <label>{isAdminLogin ? "Administrator email address" : "Email address"}<input name="email" type="email" value={form.email} onChange={update} placeholder={isAdminLogin ? "Enter the configured admin email" : "you@example.com"} autoComplete="email" required /></label>
            <label>Password<div className="auth-password-field"><input name="password" type={showPassword ? "text" : "password"} value={form.password} onChange={update} placeholder="At least 8 characters" autoComplete={isRegister ? "new-password" : "current-password"} minLength={8} required /><button type="button" className="password-visibility-toggle" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((current) => !current)}>{showPassword ? "Hide" : "Show"}</button></div></label>
            {isAdminLogin && <p className="muted-copy">Use the administrator email and password provided by your hospital. Contact your system administrator if you need access.</p>}
            {error && <p className="inline-error" role="alert">{error}</p>}
            <button type="submit" className="button button-primary auth-submit" disabled={loading} aria-busy={loading}>
              {loading ? <><span className="button-spinner" aria-hidden="true" />{isRegister ? "Creating account…" : "Signing in…"}</> : <>{isRegister ? (form.role === "doctor" ? "Submit for review" : "Create account") : "Sign in"} <span className="button-arrow" aria-hidden="true">→</span></>}
            </button>
          </form>
          {!isAdminLogin && <p className="auth-switch">{isRegister ? "Already have an account?" : "New to MediBook?"} <button type="button" onClick={toggleMode}> {isRegister ? "Sign in" : "Create an account"}</button></p>}
          {!isRegister && <p className="auth-switch">{isAdminLogin ? "Patient or clinician?" : "Hospital administrator?"} <button type="button" onClick={toggleAdminLogin}>{isAdminLogin ? "Standard sign in" : "Admin sign in"}</button></p>}
          <p className="auth-privacy">Use a secure connection and avoid sharing medical details in the assistant.</p>
          <Link className="back-link auth-back" to="/"><span className="back-arrow" aria-hidden="true">←</span><span>Back to home</span></Link>
        </div>
      </div>
    </div>
  );
}
