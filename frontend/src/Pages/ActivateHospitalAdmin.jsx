import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";
import { getRoleDashboard } from "../services/roleRouting";

export default function ActivateHospitalAdmin() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const navigate = useNavigate();
  const { setUser } = useApp();

  const [invitation, setInvitation] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  useEffect(() => {
    if (!token) {
      setLoading(false);
      setError("Activation token is missing from the link.");
      return undefined;
    }
    let active = true;
    setLoading(true);
    setError("");
    api(`/auth/hospital-admin-invite?token=${encodeURIComponent(token)}`)
      .then((result) => {
        if (!active) return;
        setInvitation(result.invitation);
        setName(result.invitation.name || "");
        setPhone(result.invitation.phone || "");
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [token]);

  const handleActivate = async (event) => {
    event.preventDefault();
    setError("");
    if (password.length < 12) {
      setError("Password must be at least 12 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await api("/auth/activate-hospital-admin", {
        method: "POST",
        body: JSON.stringify({
          token,
          name: name.trim(),
          phone: phone.trim(),
          password,
        }),
      });
      localStorage.setItem("medibook-token", result.token);
      localStorage.setItem("medibook-user", JSON.stringify(result.user));
      setUser(result.user);
      navigate(getRoleDashboard(result.user.role), { replace: true });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="activate-admin-page">
      <div className="activate-admin-card">
        <span className="portal-page-eyebrow">MEDIBOOK HOSPITAL PORTAL</span>
        <h1>Activate Hospital Admin Account</h1>

        {loading ? (
          <div className="loading-line">Verifying your hospital invitation…</div>
        ) : error && !invitation ? (
          <div className="activate-admin-error-box">
            <div className="inline-error error-banner" role="alert">{error}</div>
            <p>Contact your MediBook Super Admin to request a new Hospital Admin activation invitation.</p>
            <Link className="button button-outline" to="/login">Go to Sign In</Link>
          </div>
        ) : (
          <form className="activate-admin-form" onSubmit={handleActivate}>
            {invitation?.hospital && (
              <div className="activate-hospital-summary">
                <strong>{invitation.hospital.name}</strong>
                <span>{[invitation.hospital.shortName, invitation.hospital.city].filter(Boolean).join(" · ")}</span>
                <small>Invited Email: {invitation.email}</small>
              </div>
            )}

            {error && <div className="inline-error error-banner" role="alert">{error}</div>}

            <label>
              <span>Full Name <abbr title="Required">*</abbr></span>
              <input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={80} required />
            </label>

            <label>
              <span>Phone Number</span>
              <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} />
            </label>

            <label>
              <span>Create Password <abbr title="Required">*</abbr></span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={12}
                placeholder="Minimum 12 characters"
                required
              />
            </label>

            <label>
              <span>Confirm Password <abbr title="Required">*</abbr></span>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={12}
                placeholder="Re-enter password"
                required
              />
            </label>

            <button type="submit" className="button button-primary" disabled={submitting}>
              {submitting ? "Activating Account…" : "Activate Account & Sign In"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
