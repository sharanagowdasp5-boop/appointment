import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useApp } from "../contexts/AppContext";
import { api } from "../api/client";
import LogoMark from "../Components/LogoMark";
import heroCareTeam from "../assets/header_img.png";
import { getLoginDestination, isStaffRoleAllowedForPortal, normalizeUserRole, STAFF_LOGIN_OPTIONS } from "../services/roleRouting";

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

function formatLockRemaining(seconds) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes
    ? `${hours} hour${hours === 1 ? "" : "s"} ${remainingMinutes} minute${remainingMinutes === 1 ? "" : "s"}`
    : `${hours} hour${hours === 1 ? "" : "s"}`;
}

export default function Login() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMode = searchParams.get("mode");
  const [isRegister, setIsRegister] = useState(initialMode === "register" || initialMode === "staff-register");
  const [isStaffLogin, setIsStaffLogin] = useState(searchParams.get("mode") === "admin");
  const [isStaffRegistration, setIsStaffRegistration] = useState(initialMode === "staff-register");
  const [staffRegistrationRole, setStaffRegistrationRole] = useState("doctor");
  const [staffPortalRole, setStaffPortalRole] = useState("");
  const [shiftStartTime, setShiftStartTime] = useState("");
  const [phoneCountry, setPhoneCountry] = useState("IN");
  const [form, setForm] = useState({ role: initialMode === "staff-register" ? "doctor" : "patient", name: "", email: "", password: "", phone: "", age: "", gender: "", speciality: "", degree: "", experience: "", fees: "", licenseNumber: "" });
  const [error, setError] = useState(location.state?.sessionExpired ? "Your session expired. Please sign in again." : "");
  const [specializations, setSpecializations] = useState([]);
  const [specializationError, setSpecializationError] = useState("");
  const [doctorImageFile, setDoctorImageFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const { setUser } = useApp();
  const navigate = useNavigate();

  const toggleMode = () => {
    const nextIsRegister = !isRegister;
    setIsRegister(nextIsRegister);
    setIsStaffLogin(false);
    setIsStaffRegistration(false);
    setSearchParams(nextIsRegister ? { mode: "register" } : {});
    setError("");
    setShowPassword(false);
    setDoctorImageFile(null);
  };

  const selectPortal = (staffPortal) => {
    setIsStaffLogin(staffPortal);
    setIsRegister(false);
    setIsStaffRegistration(false);
    setSearchParams(staffPortal ? { mode: "admin" } : {});
    setError("");
    setShowPassword(false);
    setDoctorImageFile(null);
  };

  const showLoginForm = () => {
    setIsRegister(false);
    setIsStaffRegistration(false);
    setSearchParams(isStaffLogin ? { mode: "admin" } : {});
    setError("");
  };

  const startPatientRegistration = () => {
    setIsStaffLogin(false);
    setIsRegister(true);
    setIsStaffRegistration(false);
    setForm((current) => ({ ...current, role: "patient" }));
    setSearchParams({ mode: "register" });
    setError("");
    setShowPassword(false);
    setDoctorImageFile(null);
  };

  const startStaffRegistration = () => {
    setIsStaffLogin(false);
    setIsRegister(true);
    setIsStaffRegistration(true);
    setStaffRegistrationRole("doctor");
    setForm((current) => ({ ...current, role: "doctor" }));
    setSearchParams({ mode: "staff-register" });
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
        : {
          email: form.email,
          password: form.password,
          portalRole: isStaffLogin ? staffPortalRole : "patient",
          ...(isStaffLogin && staffPortalRole === "receptionist" ? { shiftStartTime } : {}),
        };
      let body = JSON.stringify(payload);
      if (isRegister && form.role === "doctor" && doctorImageFile) {
        const registration = new FormData();
        Object.entries(payload).forEach(([key, value]) => registration.append(key, value));
        registration.append("image", doctorImageFile);
        body = registration;
      }
      const { token, user } = await api(`/auth/${isRegister ? "register" : "login"}`, { method: "POST", body });
      const role = normalizeUserRole(user?.role);
      if (!role) {
        throw new Error("Your account has an unrecognized role. Contact an administrator.");
      }
      const authenticatedUser = { ...user, role };
      if (!isRegister && !isStaffRoleAllowedForPortal(role, isStaffLogin ? staffPortalRole : "patient")) {
        const roleLabel = role.replaceAll("_", " ");
        const portalLabel = isStaffLogin
          ? STAFF_LOGIN_OPTIONS.find((option) => option.value === staffPortalRole)?.label || "selected staff"
          : "Patient";
        throw new Error(`Your account is registered as ${roleLabel}; select the ${portalLabel} portal.`);
      }
      localStorage.setItem("medibook-token", token);
      localStorage.setItem("medibook-user", JSON.stringify(authenticatedUser));
      setUser(authenticatedUser);
      navigate(getLoginDestination(role, {
        requestedPath: location.state?.from,
        staffLogin: isStaffLogin,
      }), { replace: true, state: location.state?.fromState });
    } catch (requestError) {
      const retryAfterSeconds = requestError.status === 423
        ? Number(requestError.details?.retryAfterSeconds)
        : 0;
      const remaining = retryAfterSeconds > 0
        ? ` Try again in ${formatLockRemaining(retryAfterSeconds)}.`
        : "";
      setError(`${requestError.message}${remaining}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-portal">
      <header className="auth-public-header">
        <Link to="/" className="auth-public-brand" aria-label="MediBook home">
          <LogoMark className="auth-public-logo" />
          <span><strong>MediBook</strong><small>Your health, our priority</small></span>
        </Link>
        <nav className="auth-public-links" aria-label="Main navigation">
          <Link to="/">Home</Link>
          <Link to="/hospitals">Hospitals</Link>
          <Link to="/doctors">Doctors</Link>
          <Link to="/about">About</Link>
          <Link to="/contact">Contact</Link>
        </nav>
        <div className="auth-public-actions">
          <button type="button" className="button button-outline auth-register-link" onClick={startPatientRegistration}>Patient Register</button>
          <button type="button" className="button button-primary auth-header-login" onClick={showLoginForm}>Login</button>
        </div>
      </header>

      <section className={`auth-page auth-portal-page${isRegister ? " is-register" : ""}`}>
        <aside className="auth-aside auth-portal-hero">
          <div className="auth-hero-copy">
            <span className="eyebrow">YOUR HEALTH, OUR PRIORITY</span>
            <h2>Book your doctor<br />appointment <em>online</em></h2>
            <p>Multi-hospital care, made simple. Find the right doctor and stay on top of every visit.</p>
            <ul className="auth-hero-benefits">
              <li><span aria-hidden="true">✓</span> Find nearby hospitals</li>
              <li><span aria-hidden="true">✓</span> Book appointments easily</li>
              <li><span aria-hidden="true">✓</span> Track your queue live</li>
              <li><span aria-hidden="true">✓</span> Get appointment updates</li>
            </ul>
          </div>
          <img className="auth-hero-image" src={heroCareTeam} alt="MediBook doctors ready to help" />
          <div className="auth-hero-features">
            <div><span aria-hidden="true">▦</span><strong>Online booking</strong><small>Convenient access</small></div>
            <div><span aria-hidden="true">✓</span><strong>Secure & reliable</strong><small>Private by design</small></div>
            <div><span aria-hidden="true">♡</span><strong>Care support</strong><small>Here when you need us</small></div>
          </div>
        </aside>

        <div className="auth-form-side auth-portal-form-side">
          <div className="auth-form-wrap">
            <div className="auth-portal-heading">
              <h1>{isStaffRegistration ? "Hospital staff registration" : isRegister ? "Create your account" : "Welcome Back!"}</h1>
              <p>{isStaffRegistration ? "Choose your role to see the right way to join the care team." : isRegister ? "Register to book and manage your care." : "Login to access your account"}</p>
            </div>

            {!isRegister && <div className="auth-portal-tabs" role="group" aria-label="Choose a login portal">
              <button type="button" className={!isStaffLogin ? "active" : ""} aria-pressed={!isStaffLogin} onClick={() => selectPortal(false)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
                <span>Patient<br />Portal</span>
              </button>
              <button type="button" className={isStaffLogin ? "active" : ""} aria-pressed={isStaffLogin} onClick={() => selectPortal(true)}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21h18M5 21V7l7-4 7 4v14M9 10h.01M15 10h.01M9 14h.01M15 14h.01M10 21v-4h4v4" /></svg>
                <span>Hospital Staff<br />Portal</span>
              </button>
            </div>}

            {isStaffLogin && <div className="auth-staff-note">
              <strong>Staff and administrator sign-in</strong>
              <span>Choose your role to open the right workspace.</span>
              <button type="button" className="auth-inline-link" onClick={startStaffRegistration}>New staff? View registration options</button>
            </div>}

            {isStaffRegistration && <div className="auth-staff-register-options" role="group" aria-label="Choose a staff role">
              {[
                ["doctor", "Doctor", "Apply to join the care team"],
                ["receptionist", "Receptionist", "Account created by an administrator"],
                ["hospital_admin", "Hospital Admin", "Account created by a system administrator"],
              ].map(([role, label, description]) => <button
                type="button"
                key={role}
                className={staffRegistrationRole === role ? "active" : ""}
                aria-pressed={staffRegistrationRole === role}
                onClick={() => {
                  setStaffRegistrationRole(role);
                  setError("");
                }}
              >
                <strong>{label}</strong><small>{description}</small>
              </button>)}
            </div>}

            {isStaffRegistration && staffRegistrationRole !== "doctor" ? <div className="auth-staff-managed-note" role="status">
              <strong>{staffRegistrationRole === "receptionist" ? "Receptionist accounts are managed by your hospital." : "Hospital Admin accounts are managed by a system administrator."}</strong>
              <p>{staffRegistrationRole === "receptionist"
                ? "Ask your hospital administrator to create your account and assign you to the correct hospital."
                : "A system administrator must create your account and assign it to a hospital. Self-registration is not available for this role."}</p>
              <button type="button" className="button button-outline" onClick={() => selectPortal(true)}>Go to staff login</button>
            </div> : <form onSubmit={submit} className="auth-form">
              {isRegister && <>
                <label>Full name<input name="name" value={form.name} onChange={update} placeholder="e.g. Alex Morgan" autoComplete="name" minLength={2} maxLength={80} required /></label>
                <label>Mobile number
                  <span className="auth-phone-field">
                    <select aria-label="Country calling code" value={phoneCountry} onChange={(event) => setPhoneCountry(event.target.value)}>
                      {phoneCountries.map((country) => <option value={country.iso} key={country.iso}>{country.country} ({country.dialCode})</option>)}
                    </select>
                    <input name="phone" type="tel" inputMode="tel" value={form.phone} onChange={update} placeholder="Mobile number" autoComplete="tel-national" minLength={5} maxLength={22} required />
                  </span>
                </label>
                {form.role === "patient" ? <div className="manage-form-row">
                  <label>Age<input name="age" type="number" value={form.age} onChange={update} min="1" max="120" required /></label>
                  <label>Gender<select name="gender" value={form.gender} onChange={update} required><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer-not-to-say">Prefer not to say</option></select></label>
                </div> : <>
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
              {isStaffLogin && <>
                <label>Sign in as
                  <select value={staffPortalRole} onChange={(event) => {
                    const nextRole = event.target.value;
                    setStaffPortalRole(nextRole);
                    setError("");
                    if (nextRole !== "receptionist") setShiftStartTime("");
                  }} required>
                    <option value="" disabled>Choose your staff role</option>
                    {STAFF_LOGIN_OPTIONS.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
                  </select>
                </label>
                {staffPortalRole === "hospital_admin" && <p className="muted-copy">Manage your assigned hospital and its care teams.</p>}
                {staffPortalRole === "super_admin" && <p className="muted-copy">Manage the MediBook platform across all hospitals.</p>}
                {staffPortalRole === "receptionist" && <>
                  <label>Shift start time<input type="time" value={shiftStartTime} onChange={(event) => setShiftStartTime(event.target.value)} required /></label>
                  <p className="muted-copy">Your shift start time will be recorded with this sign-in.</p>
                </>}
              </>}
              <label>{isStaffLogin ? "Staff email address" : "Email address"}<input name="email" type="email" value={form.email} onChange={update} placeholder={isStaffLogin ? "you@hospital.com" : "you@example.com"} autoComplete="email" required /></label>
              <label>Password<div className="auth-password-field"><input name="password" type={showPassword ? "text" : "password"} value={form.password} onChange={update} placeholder="Enter your password" autoComplete={isRegister ? "new-password" : "current-password"} minLength={8} required /><button type="button" className="password-visibility-toggle" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((current) => !current)}>{showPassword ? "Hide" : "Show"}</button></div></label>
              {isStaffLogin && <p className="muted-copy">Use the work account provided by your hospital. Contact your administrator if you need access.</p>}
              {!isRegister && <p className="auth-forgot"><Link to="/contact">Forgot password? Contact support</Link></p>}
              {error && <p className="inline-error" role="alert">{error}</p>}
              <button type="submit" className="button button-primary auth-submit" disabled={loading} aria-busy={loading}>
                {loading ? <><span className="button-spinner" aria-hidden="true" />{isRegister ? "Creating account…" : "Signing in…"}</> : <>{isRegister ? (form.role === "doctor" ? "Submit for review" : "Create account") : "Login"} <span className="button-arrow" aria-hidden="true">→</span></>}
              </button>
            </form>}
            {isStaffRegistration ? <p className="auth-switch">Already have staff access? <button type="button" onClick={() => selectPortal(true)}>Staff login</button></p> : !isStaffLogin && <p className="auth-switch">{isRegister ? "Already have an account?" : "Don’t have an account?"} <button type="button" onClick={isRegister ? toggleMode : startPatientRegistration}>{isRegister ? "Login" : "Register as Patient"}</button></p>}
            <div className="auth-portal-trust"><span aria-hidden="true">✓</span> Secure access for patients and care teams</div>
          </div>
        </div>
      </section>
    </div>
  );
}
