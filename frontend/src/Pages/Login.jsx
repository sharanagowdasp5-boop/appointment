import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  EyeOff,
  Info,
  ShieldCheck,
  Stethoscope,
  User,
  UserCog,
} from "lucide-react";
import { useApp } from "../contexts/AppContext";
import { api } from "../api/client";
import LogoMark from "../Components/LogoMark";
import ThemeToggleButton from "../Components/ThemeToggleButton";
import heroClinicalTeam from "../assets/images/hero_clinical_team_1797413029177.jpg";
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

const STAFF_ROLE_DETAILS = {
  doctor: {
    title: "Doctor",
    subtitle: "Queue, ambient notes & prescriptions",
    requirements: "Verified work email and password. New doctors can apply under Staff Registration with their medical license number.",
    icon: Stethoscope,
  },
  nurse: {
    title: "Nurse",
    subtitle: "Vitals, nurse calls & ward beds",
    requirements: "Hospital-assigned nursing email and password. Contact your hospital administrator to provision ward credentials.",
    icon: Activity,
  },
  receptionist: {
    title: "Receptionist",
    subtitle: "Front-desk check-in & cash collection",
    requirements: "Hospital desk email, password, and your Shift Start Time (recorded with each check-in session).",
    icon: ClipboardCheck,
  },
  hospital_admin: {
    title: "Hospital Admin",
    subtitle: "Staff approvals, beds & schedules",
    requirements: "Hospital administrator credentials assigned by the platform super admin for your facility.",
    icon: Building2,
  },
  super_admin: {
    title: "Super Admin",
    subtitle: "Network governance & hospitals",
    requirements: "System-level super administrator credentials.",
    icon: UserCog,
  },
};

function formatLockRemaining(seconds) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes
    ? `${hours} hour${hours === 1 ? "" : "s"} ${remainingMinutes} minute${remainingMinutes === 1 ? "" : "s"}`
    : `${hours} hour${hours === 1 ? "" : "s"}`;
}

const STRONG_ADMIN_PASSWORD_MESSAGE = "Password must be at least 16 characters and include uppercase, lowercase, a number, and a symbol.";

function isStrongAdminPassword(password) {
  return typeof password === "string"
    && password.length >= 16
    && password.length <= 128
    && /[a-z]/.test(password)
    && /[A-Z]/.test(password)
    && /\d/.test(password)
    && /[^A-Za-z0-9]/.test(password);
}

const inputBaseClass = "mt-1.5 w-full min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500";
const labelBaseClass = "block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300";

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
  const [form, setForm] = useState({
    role: initialMode === "staff-register" ? "doctor" : "patient",
    name: "",
    email: "",
    password: "",
    phone: "",
    age: "",
    gender: "",
    speciality: "",
    degree: "",
    experience: "",
    fees: "",
    licenseNumber: "",
  });
  const [error, setError] = useState(location.state?.sessionExpired ? "Your session expired. Please sign in again." : "");
  const [specializations, setSpecializations] = useState([]);
  const [specializationError, setSpecializationError] = useState("");
  const [doctorImageFile, setDoctorImageFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [canBootstrapAdmin, setCanBootstrapAdmin] = useState(false);
  const [preferAdminSignIn, setPreferAdminSignIn] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");
  const { setUser } = useApp();
  const navigate = useNavigate();
  const isAdminBootstrap = !isRegister && isStaffLogin && staffPortalRole === "super_admin" && canBootstrapAdmin && !preferAdminSignIn;

  const toggleMode = () => {
    const nextIsRegister = !isRegister;
    setIsRegister(nextIsRegister);
    setIsStaffLogin(false);
    setIsStaffRegistration(false);
    setPreferAdminSignIn(false);
    setConfirmPassword("");
    setSearchParams(nextIsRegister ? { mode: "register" } : {});
    setError("");
    setShowPassword(false);
    setDoctorImageFile(null);
  };

  const selectPortal = (staffPortal) => {
    setIsStaffLogin(staffPortal);
    setIsRegister(false);
    setIsStaffRegistration(false);
    setPreferAdminSignIn(false);
    setConfirmPassword("");
    setSearchParams(staffPortal ? { mode: "admin" } : {});
    setError("");
    setShowPassword(false);
    setDoctorImageFile(null);
  };

  const showLoginForm = () => {
    setIsRegister(false);
    setIsStaffRegistration(false);
    setPreferAdminSignIn(false);
    setConfirmPassword("");
    setSearchParams(isStaffLogin ? { mode: "admin" } : {});
    setError("");
  };

  const startPatientRegistration = () => {
    setIsStaffLogin(false);
    setIsRegister(true);
    setIsStaffRegistration(false);
    setPreferAdminSignIn(false);
    setConfirmPassword("");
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
    setPreferAdminSignIn(false);
    setConfirmPassword("");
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

  useEffect(() => {
    if (!isStaffLogin || isRegister) return undefined;
    let active = true;
    api("/auth/admin-setup-status")
      .then((data) => {
        if (active) setCanBootstrapAdmin(Boolean(data?.canBootstrap));
      })
      .catch(() => {
        if (active) setCanBootstrapAdmin(false);
      });
    return () => { active = false; };
  }, [isStaffLogin, isRegister]);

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
    if (!isRegister && isStaffLogin && !staffPortalRole) {
      setError("Select your staff role (Doctor, Nurse, Receptionist, or Admin) to continue.");
      return;
    }
    if (isAdminBootstrap) {
      if (form.name.trim().length < 2) {
        setError("Enter a full name of at least 2 characters.");
        return;
      }
      if (!isStrongAdminPassword(form.password)) {
        setError(STRONG_ADMIN_PASSWORD_MESSAGE);
        return;
      }
      if (form.password !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }
    setError("");
    setLoading(true);
    try {
      let endpoint = `/auth/${isRegister ? "register" : "login"}`;
      let body;
      if (isAdminBootstrap) {
        endpoint = "/auth/admin-setup";
        body = JSON.stringify({
          name: form.name.trim(),
          email: form.email,
          password: form.password,
        });
      } else {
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
        body = JSON.stringify(payload);
        if (isRegister && form.role === "doctor" && doctorImageFile) {
          const registration = new FormData();
          Object.entries(payload).forEach(([key, value]) => registration.append(key, value));
          registration.append("image", doctorImageFile);
          body = registration;
        }
      }
      const { token, user } = await api(endpoint, { method: "POST", body });
      const role = normalizeUserRole(user?.role);
      if (!role) {
        throw new Error("Your account has an unrecognized role. Contact an administrator.");
      }
      const authenticatedUser = { ...user, role };
      if (!isRegister && !isAdminBootstrap && !isStaffRoleAllowedForPortal(role, isStaffLogin ? staffPortalRole : "patient")) {
        const roleLabel = role.replaceAll("_", " ");
        const portalLabel = isStaffLogin
          ? STAFF_LOGIN_OPTIONS.find((option) => option.value === staffPortalRole)?.label || "selected staff"
          : "Patient";
        throw new Error(`Your account is registered as ${roleLabel}; select the ${portalLabel} portal.`);
      }
      if (isAdminBootstrap) {
        setCanBootstrapAdmin(false);
        setConfirmPassword("");
      }
      try {
        localStorage.setItem("medibook-token", token);
        localStorage.setItem("medibook-user", JSON.stringify(authenticatedUser));
      } catch {
        // Ignore storage access restrictions in embedded previews
      }
      setUser(authenticatedUser);
      navigate(getLoginDestination(role, {
        requestedPath: location.state?.from,
        staffLogin: isStaffLogin,
      }), { replace: true, state: location.state?.fromState });
    } catch (requestError) {
      if (isAdminBootstrap && requestError.status === 403) {
        setCanBootstrapAdmin(false);
        setPreferAdminSignIn(true);
        setConfirmPassword("");
        setError("Initial Super Admin setup has already been completed. Sign in with your existing credentials.");
        return;
      }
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

  const selectedStaffInfo = staffPortalRole ? STAFF_ROLE_DETAILS[staffPortalRole] : null;

  const portalGuidance = (() => {
    if (isStaffRegistration) {
      if (staffRegistrationRole === "doctor") {
        return {
          title: "What you need to apply as a doctor",
          items: [
            "Full name, work email, mobile number with country code, and 8+ character password",
            "Medical specialization, degree (e.g., MBBS, MD), experience, and INR consultation fee",
            "Valid Medical License Number (verified by your hospital administrator before activation)",
          ],
        };
      }
      return {
        title: "Managed hospital provisioning",
        items: [
          "Receptionist and Hospital Admin accounts cannot be self-registered for patient safety.",
          "Your Hospital Admin or Super Admin creates your work account and assigns your facility.",
        ],
      };
    }
    if (isRegister) {
      return {
        title: "What you need for a patient account",
        items: [
          "Full name, mobile number, age, and gender for appointment check-ins",
          "Valid email address and an 8+ character password",
          "Booking a single visit? You can also use Guest Mobile OTP without creating an account.",
        ],
      };
    }
    if (isStaffLogin) {
      if (isAdminBootstrap) {
        return {
          title: "First-time Super Admin setup",
          items: [
            "No Super Admin account exists in this database yet. Create the initial account below.",
            STRONG_ADMIN_PASSWORD_MESSAGE,
            "This one-time setup locks permanently as soon as the first Super Admin account is created.",
          ],
        };
      }
      return {
        title: selectedStaffInfo ? `${selectedStaffInfo.title} sign-in checklist` : "What hospital staff need to sign in",
        items: selectedStaffInfo
          ? [selectedStaffInfo.requirements]
          : [
            "Select your staff role below (Doctor, Nurse, Receptionist, Hospital Admin, or Super Admin)",
            "Enter your hospital-assigned email address and password",
            "Receptionists must also enter their Shift Start Time",
          ],
      };
    }
    return {
      title: "Patient sign-in checklist",
      items: [
        "Your registered patient email address and password",
        "No account yet? Create one in 30 seconds or book directly with Guest Mobile OTP.",
      ],
    };
  })();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Link to="/" className="inline-flex items-center gap-2.5 text-slate-900 dark:text-white no-underline shrink-0" aria-label="MediBook home">
              <LogoMark className="h-9 w-9 shrink-0" />
              <span className="font-bold tracking-tight text-base whitespace-nowrap">MediBook Care</span>
            </Link>
            <Link
              to="/"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/guest-booking"
              className="hidden md:inline-flex items-center rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 whitespace-nowrap"
            >
              Guest OTP Pass
            </Link>
            <ThemeToggleButton />
            {isRegister ? (
              <button
                type="button"
                onClick={showLoginForm}
                className="inline-flex min-h-[38px] items-center justify-center rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
              >
                Sign in
              </button>
            ) : (
              <button
                type="button"
                onClick={startPatientRegistration}
                className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-300 whitespace-nowrap"
              >
                Create patient account
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-10">
        <div className="grid overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-12">
          <aside className="relative hidden flex-col justify-between overflow-hidden bg-slate-900 p-8 text-white lg:col-span-5 lg:flex xl:p-10">
            <img
              src={heroClinicalTeam}
              alt="MediBook clinical care team"
              className="absolute inset-0 h-full w-full object-cover opacity-35"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-slate-950/85 via-slate-900/80 to-blue-950/92" />

            <div className="relative z-10 space-y-6">
              <span className="inline-block text-[11px] font-bold uppercase tracking-[0.14em] text-blue-300">
                MEDIFLOW CLINICAL NETWORK
              </span>
              <h2 className="text-3xl font-bold leading-tight tracking-tight text-white">
                Connected care for patients and hospital teams.
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                Sign in to book appointments, access verified prescriptions, monitor live clinic queues, or step into your clinical station.
              </p>

              <ul className="space-y-3 pt-2 text-sm text-slate-100">
                {[
                  "Book specialists & check real-time slot availability",
                  "Track queue position and QR hospital check-in",
                  "Dedicated clinical workspaces for Doctors & Nurses",
                  "Role-verified access protecting every medical record",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative z-10 mt-10 grid grid-cols-2 gap-3 border-t border-white/15 pt-6 text-xs text-slate-300">
              <div>
                <strong className="block text-sm font-semibold text-white">Guest OTP Option</strong>
                <span>Book visits without an account</span>
              </div>
              <div>
                <strong className="block text-sm font-semibold text-white">Audit-Protected</strong>
                <span>Strict role & facility isolation</span>
              </div>
            </div>
          </aside>

          <section className="p-5 sm:p-8 lg:col-span-7 lg:p-10">
            <div className="mx-auto max-w-xl">
              <div className="mb-6">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white sm:text-3xl">
                  {isStaffRegistration
                    ? "Hospital staff registration"
                    : isRegister
                      ? "Create your patient account"
                      : isStaffLogin
                        ? "Hospital staff sign in"
                        : "Welcome back"}
                </h1>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                  {isStaffRegistration
                    ? "Select your role to submit a doctor application or check account provisioning."
                    : isRegister
                      ? "Register once to manage appointments, receipts, and medical records."
                      : isStaffLogin
                        ? "Choose your clinical or administrative role below to enter your workspace."
                        : "Sign in to your patient account or switch to the hospital staff portal."}
                </p>
              </div>

              {!isRegister ? (
                <div className="mb-5 grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5 dark:border-slate-800 dark:bg-slate-950" role="group" aria-label="Choose a login portal">
                  <button
                    type="button"
                    aria-pressed={!isStaffLogin}
                    onClick={() => selectPortal(false)}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition whitespace-nowrap ${
                      !isStaffLogin
                        ? "bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-300"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    }`}
                  >
                    <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Patient Portal</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={isStaffLogin}
                    onClick={() => selectPortal(true)}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition whitespace-nowrap ${
                      isStaffLogin
                        ? "bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-300"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    }`}
                  >
                    <Building2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Hospital Staff</span>
                  </button>
                </div>
              ) : (
                <div className="mb-5 grid grid-cols-2 gap-2.5 rounded-2xl border border-slate-200 bg-slate-100/80 p-1.5 dark:border-slate-800 dark:bg-slate-950" role="group" aria-label="Choose registration type">
                  <button
                    type="button"
                    aria-pressed={!isStaffRegistration}
                    onClick={startPatientRegistration}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition whitespace-nowrap ${
                      !isStaffRegistration
                        ? "bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-300"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    }`}
                  >
                    <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Patient Sign Up</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={isStaffRegistration}
                    onClick={startStaffRegistration}
                    className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition whitespace-nowrap ${
                      isStaffRegistration
                        ? "bg-white text-blue-700 shadow-xs dark:bg-slate-800 dark:text-blue-300"
                        : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                    }`}
                  >
                    <Stethoscope className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Doctor / Staff</span>
                  </button>
                </div>
              )}

              <div className="mb-6 rounded-2xl border border-blue-200/80 bg-blue-50/70 p-4 dark:border-blue-900/60 dark:bg-blue-950/35">
                <div className="flex items-start gap-2.5">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <div className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                    <strong className="block text-sm font-semibold text-slate-900 dark:text-white">{portalGuidance.title}</strong>
                    <ul className="mt-1.5 space-y-1">
                      {portalGuidance.items.map((item) => (
                        <li key={item} className="flex items-start gap-1.5">
                          <span className="mt-1.5 h-1 w-1 rounded-full bg-blue-500 shrink-0" aria-hidden="true" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                    {!isRegister && !isStaffLogin && (
                      <Link to="/guest-booking" className="mt-2 inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-300">
                        <span>Book without an account via Guest OTP</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    )}
                    {!isRegister && isStaffLogin && (
                      <button type="button" onClick={startStaffRegistration} className="mt-2 inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline dark:text-blue-300">
                        <span>New doctor? Apply or view staff registration rules</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {isStaffRegistration && (
                <div className="mb-5 grid gap-2.5 sm:grid-cols-3" role="group" aria-label="Choose a staff role">
                  {[
                    ["doctor", "Doctor", "Apply with medical license"],
                    ["receptionist", "Receptionist", "Provisioned by hospital"],
                    ["hospital_admin", "Hospital Admin", "Provisioned by system"],
                  ].map(([role, label, description]) => (
                    <button
                      type="button"
                      key={role}
                      aria-pressed={staffRegistrationRole === role}
                      onClick={() => {
                        setStaffRegistrationRole(role);
                        setError("");
                      }}
                      className={`rounded-xl border p-3 text-left transition ${
                        staffRegistrationRole === role
                          ? "border-blue-600 bg-blue-50/80 ring-2 ring-blue-600/15 dark:border-blue-500 dark:bg-blue-950/40"
                          : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950"
                      }`}
                    >
                      <strong className="block text-sm font-semibold text-slate-900 dark:text-white">{label}</strong>
                      <small className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">{description}</small>
                    </button>
                  ))}
                </div>
              )}

              {isStaffRegistration && staffRegistrationRole !== "doctor" ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-950" role="status">
                  <strong className="block text-base font-semibold text-slate-900 dark:text-white">
                    {staffRegistrationRole === "receptionist"
                      ? "Receptionist accounts are managed by your hospital."
                      : "Hospital Admin accounts are managed by a system administrator."}
                  </strong>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                    {staffRegistrationRole === "receptionist"
                      ? "Ask your hospital administrator to create your account and assign you to the correct hospital facility."
                      : "A system administrator must create your account and assign it to a hospital. Self-registration is disabled for this role."}
                  </p>
                  <button
                    type="button"
                    onClick={() => selectPortal(true)}
                    className="mt-4 inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap"
                  >
                    <span>Go to Hospital Staff sign in</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <form onSubmit={submit} className="space-y-4">
                  {isStaffLogin && !isRegister && (
                    <div className="space-y-2.5">
                      <span className={labelBaseClass}>Select your staff role *</span>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {STAFF_LOGIN_OPTIONS.map((option) => {
                          const detail = STAFF_ROLE_DETAILS[option.value] || { title: option.label, subtitle: "Hospital workspace", icon: Building2 };
                          const RoleIcon = detail.icon;
                          const selected = staffPortalRole === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => {
                                setStaffPortalRole(option.value);
                                setPreferAdminSignIn(false);
                                setConfirmPassword("");
                                setError("");
                                if (option.value !== "receptionist") setShiftStartTime("");
                              }}
                              className={`flex items-start gap-3 rounded-xl border p-3 text-left transition ${
                                selected
                                  ? "border-blue-600 bg-blue-50/80 ring-2 ring-blue-600/15 dark:border-blue-500 dark:bg-blue-950/50"
                                  : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-950 dark:hover:border-slate-600"
                              }`}
                            >
                              <span className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                selected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                              }`}>
                                <RoleIcon className="h-4 w-4" aria-hidden="true" />
                              </span>
                              <span className="min-w-0">
                                <strong className="block text-sm font-semibold text-slate-900 dark:text-white">{option.label}</strong>
                                <small className="block text-xs text-slate-500 dark:text-slate-400 leading-snug">
                                  {option.value === "super_admin" && canBootstrapAdmin ? "First-time setup available" : detail.subtitle}
                                </small>
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {staffPortalRole === "receptionist" && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 dark:border-amber-900/50 dark:bg-amber-950/30">
                          <label className={labelBaseClass}>
                            <span className="inline-flex items-center gap-1.5">
                              <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                              Shift start time *
                            </span>
                            <input
                              type="time"
                              value={shiftStartTime}
                              onChange={(event) => setShiftStartTime(event.target.value)}
                              className={inputBaseClass}
                              required
                            />
                          </label>
                          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">
                            Recorded with this front-desk sign-in for reception shift handoff.
                          </p>
                        </div>
                      )}

                      {isAdminBootstrap && (
                        <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 dark:border-blue-900/50 dark:bg-blue-950/35">
                          <div className="flex items-start gap-2.5">
                            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                            <div className="text-xs leading-relaxed text-slate-700 dark:text-slate-200">
                              <strong className="block text-sm font-semibold text-slate-900 dark:text-white">
                                Create the first Super Admin account
                              </strong>
                              <p className="mt-1">
                                No Super Admin exists yet in the connected database. Enter your details below to create the initial administrator account. This setup closes permanently after completion.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setPreferAdminSignIn(true);
                                  setConfirmPassword("");
                                  setError("");
                                }}
                                className="mt-2 font-semibold text-blue-700 hover:underline dark:text-blue-300"
                              >
                                Already have an account? Sign in instead
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {isAdminBootstrap && (
                    <label className={labelBaseClass}>
                      Full name
                      <input
                        name="name"
                        value={form.name}
                        onChange={update}
                        placeholder="e.g. MediBook Administrator"
                        autoComplete="name"
                        minLength={2}
                        maxLength={80}
                        className={inputBaseClass}
                        required
                      />
                    </label>
                  )}

                  {isRegister && (
                    <>
                      <label className={labelBaseClass}>
                        Full name
                        <input name="name" value={form.name} onChange={update} placeholder="e.g. Alex Morgan" autoComplete="name" minLength={2} maxLength={80} className={inputBaseClass} required />
                      </label>

                      <label className={labelBaseClass}>
                        Mobile number
                        <span className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-[170px_1fr]">
                          <select
                            aria-label="Country calling code"
                            value={phoneCountry}
                            onChange={(event) => setPhoneCountry(event.target.value)}
                            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          >
                            {phoneCountries.map((country) => (
                              <option value={country.iso} key={country.iso}>{country.country} ({country.dialCode})</option>
                            ))}
                          </select>
                          <input
                            name="phone"
                            type="tel"
                            inputMode="tel"
                            value={form.phone}
                            onChange={update}
                            placeholder="Mobile number"
                            autoComplete="tel-national"
                            minLength={5}
                            maxLength={22}
                            className="min-h-[44px] rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                            required
                          />
                        </span>
                      </label>

                      {form.role === "patient" ? (
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                          <label className={labelBaseClass}>
                            Age
                            <input name="age" type="number" value={form.age} onChange={update} min="1" max="120" className={inputBaseClass} required />
                          </label>
                          <label className={labelBaseClass}>
                            Gender
                            <select name="gender" value={form.gender} onChange={update} className={inputBaseClass} required>
                              <option value="">Select</option>
                              <option value="female">Female</option>
                              <option value="male">Male</option>
                              <option value="other">Other</option>
                              <option value="prefer-not-to-say">Prefer not to say</option>
                            </select>
                          </label>
                        </div>
                      ) : (
                        <>
                          <label className={labelBaseClass}>
                            Medical specialization
                            <input
                              name="speciality"
                              list="doctor-specialties"
                              value={form.speciality}
                              onChange={update}
                              placeholder="e.g. Cardiology"
                              minLength={2}
                              maxLength={100}
                              className={inputBaseClass}
                              required
                            />
                            <datalist id="doctor-specialties">
                              {specializations.map((item) => <option value={item.name} key={item._id} />)}
                            </datalist>
                          </label>
                          {specializationError && (
                            <p className="text-xs text-slate-500 dark:text-slate-400" role="status">
                              Specialty suggestions could not be loaded: {specializationError} You can still type your specialty.
                            </p>
                          )}
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <label className={labelBaseClass}>
                              Qualification
                              <input name="degree" value={form.degree} onChange={update} placeholder="e.g. MBBS, MD" minLength={2} maxLength={120} className={inputBaseClass} required />
                            </label>
                            <label className={labelBaseClass}>
                              Experience
                              <input name="experience" value={form.experience} onChange={update} placeholder="e.g. 8 years" maxLength={80} className={inputBaseClass} required />
                            </label>
                          </div>
                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <label className={labelBaseClass}>
                              Consultation fee (INR)
                              <input name="fees" type="number" value={form.fees} onChange={update} min="0" max="100000" className={inputBaseClass} required />
                            </label>
                            <label className={labelBaseClass}>
                              Medical license number
                              <input name="licenseNumber" value={form.licenseNumber} onChange={update} minLength={3} maxLength={80} className={inputBaseClass} required />
                            </label>
                          </div>
                          <label className={labelBaseClass}>
                            Profile photo (optional)
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              onChange={updateDoctorImage}
                              className="mt-1.5 block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100 dark:text-slate-300 dark:file:bg-blue-950 dark:file:text-blue-300"
                            />
                            <small className="mt-1 block text-xs font-normal normal-case tracking-normal text-slate-500 dark:text-slate-400">
                              {doctorImageFile ? doctorImageFile.name : "JPEG, PNG, or WebP · maximum 5 MB. You can also add one later."}
                            </small>
                          </label>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            License details are reviewed strictly by hospital administrators during verification.
                          </p>
                        </>
                      )}
                    </>
                  )}

                  <label className={labelBaseClass}>
                    {isStaffLogin ? "Staff email address" : "Email address"}
                    <input
                      name="email"
                      type="email"
                      value={form.email}
                      onChange={update}
                      placeholder={isStaffLogin ? "you@hospital.com" : "you@example.com"}
                      autoComplete="email"
                      className={inputBaseClass}
                      required
                    />
                  </label>

                  <label className={labelBaseClass}>
                    Password
                    <div className="relative mt-1.5">
                      <input
                        name="password"
                        type={showPassword ? "text" : "password"}
                        value={form.password}
                        onChange={update}
                        placeholder={isAdminBootstrap ? "Create a strong password (16+ characters)" : "Enter your password (8+ characters)"}
                        autoComplete={isRegister || isAdminBootstrap ? "new-password" : "current-password"}
                        minLength={isAdminBootstrap ? 16 : 8}
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 bg-white py-2.5 pl-3.5 pr-16 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/15 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:placeholder:text-slate-500"
                        required
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        aria-pressed={showPassword}
                        onClick={() => setShowPassword((current) => !current)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {showPassword ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                        <span>{showPassword ? "Hide" : "Show"}</span>
                      </button>
                    </div>
                  </label>

                  {isAdminBootstrap && (
                    <>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {STRONG_ADMIN_PASSWORD_MESSAGE}
                      </p>
                      <label className={labelBaseClass}>
                        Confirm password
                        <input
                          name="confirmPassword"
                          type={showPassword ? "text" : "password"}
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          placeholder="Re-enter your password"
                          autoComplete="new-password"
                          minLength={16}
                          className={inputBaseClass}
                          required
                        />
                      </label>
                    </>
                  )}

                  {!isRegister && !isAdminBootstrap && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      {preferAdminSignIn && canBootstrapAdmin && staffPortalRole === "super_admin" ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPreferAdminSignIn(false);
                            setError("");
                          }}
                          className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                        >
                          No Super Admin yet? Open first-time setup
                        </button>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          {isStaffLogin ? "Need staff access? Contact your administrator." : "Forgot your password?"}
                        </span>
                      )}
                      <Link to="/contact" className="font-semibold text-blue-600 hover:underline dark:text-blue-400 whitespace-nowrap">
                        Contact support
                      </Link>
                    </div>
                  )}

                  {error && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200" role="alert">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loading}
                    aria-busy={loading}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
                  >
                    {loading ? (
                      <>
                        <span className="button-spinner" aria-hidden="true" />
                        <span>{isAdminBootstrap ? "Creating Super Admin…" : isRegister ? "Creating account…" : "Signing in…"}</span>
                      </>
                    ) : (
                      <>
                        <span>{isAdminBootstrap ? "Create Super Admin account" : isRegister ? (form.role === "doctor" ? "Submit for review" : "Create account") : "Sign in"}</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </form>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
                {isStaffRegistration ? (
                  <span>
                    Already have staff credentials?{" "}
                    <button type="button" onClick={() => selectPortal(true)} className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
                      Staff sign in
                    </button>
                  </span>
                ) : !isStaffLogin ? (
                  <span>
                    {isRegister ? "Already have an account?" : "New to MediBook?"}{" "}
                    <button type="button" onClick={isRegister ? toggleMode : startPatientRegistration} className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
                      {isRegister ? "Sign in" : "Register as Patient"}
                    </button>
                  </span>
                ) : (
                  <span>
                    Booking a personal visit?{" "}
                    <button type="button" onClick={() => selectPortal(false)} className="font-semibold text-blue-600 hover:underline dark:text-blue-400">
                      Switch to Patient Portal
                    </button>
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Encrypted session</span>
                </span>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
