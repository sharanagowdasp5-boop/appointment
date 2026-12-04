import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useApp } from "../Context/AppContext";

export default function Profile() {
  const { user, setUser } = useApp();
  const [doctor, setDoctor] = useState(null);
  const [form, setForm] = useState({ name: "", phone: "", age: "", gender: "", speciality: "", degree: "", experience: "", fees: "", about: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    const loadProfile = async () => {
      try {
        const [profile, doctorData] = await Promise.all([
          api("/auth/profile"),
          user?.role === "doctor" ? api("/doctors/me") : Promise.resolve(null),
        ]);
        if (!active) return;
        const clinician = doctorData?.doctor || null;
        const details = profile.patient || null;
        setDoctor(clinician);
        setForm({
          name: profile.user.name || "",
          phone: clinician?.phone || details?.phone || profile.user.phone || "",
          age: details?.age ?? "",
          gender: details?.gender || "",
          speciality: clinician?.speciality || "",
          degree: clinician?.degree || "",
          experience: clinician?.experience || "",
          fees: clinician?.fees ?? "",
          about: clinician?.about || "",
        });
        setUser(profile.user);
      } catch (requestError) {
        if (active) setError(requestError.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadProfile();
    return () => { active = false; };
  }, [user?.role, setUser]);

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const account = { name: form.name, phone: form.phone };
      if (user?.role === "patient") {
        account.age = Number(form.age);
        account.gender = form.gender;
      }
      const result = await api("/auth/me", { method: "PATCH", body: JSON.stringify(account) });
      setUser(result.user);
      if (user?.role === "doctor") {
        const updated = await api("/doctors/me", {
          method: "PATCH",
          body: JSON.stringify({
            phone: form.phone,
            speciality: form.speciality,
            degree: form.degree,
            experience: form.experience,
            fees: Number(form.fees),
            about: form.about,
          }),
        });
        setDoctor(updated.doctor);
      }
      setNotice(user?.role === "doctor" && doctor?.approvalStatus === "approved"
        ? "Profile saved. Changes to your credentials may require administrator re-approval."
        : "Your profile has been updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="loading-line page-loading">Loading your profile…</div>;
  return (
    <div className="profile-page staff-page">
      <div className="page-intro"><span className="eyebrow">ACCOUNT SETTINGS</span><h1>Your profile</h1><p>Keep your account and contact details up to date.</p></div>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status"><span>✓</span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
      {doctor?.approvalStatus === "pending" && <div className="profile-review-note" role="status">Your doctor profile is awaiting hospital review. It will appear in the directory after approval.</div>}
      {doctor?.approvalStatus === "rejected" && <div className="inline-error error-banner" role="alert">Your doctor registration was not approved. Contact the hospital administrator for details.</div>}
      <section className="staff-card profile-card">
        <form className="manage-form profile-form" onSubmit={save}>
          <div className="staff-section-heading"><div><h2>Personal information</h2><p>{user?.role === "doctor" ? "Changes to clinical qualifications are sent back for review." : "These details are kept with your private account."}</p></div><span className="status-pill">{user?.role}</span></div>
          <label>Full name<input name="name" value={form.name} onChange={update} minLength="2" maxLength="80" required /></label>
          <label>Email address<input value={user?.email || ""} readOnly /></label>
          <label>Phone number<input name="phone" type="tel" value={form.phone} onChange={update} minLength="7" maxLength="30" required /></label>
          {user?.role === "patient" && <>
            <div className="manage-form-row">
              <label>Age<input name="age" type="number" value={form.age} onChange={update} min="1" max="120" required /></label>
              <label>Gender<select name="gender" value={form.gender} onChange={update} required><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer-not-to-say">Prefer not to say</option></select></label>
            </div>
          </>}
          {user?.role === "doctor" && <>
            <div className="profile-review-note"><strong>Registration status:</strong> {doctor?.approvalStatus || "approved"}{doctor?.licenseNumber && <span> · License on file: {doctor.licenseNumber}</span>}</div>
            <label>Medical specialization<input name="speciality" value={form.speciality} onChange={update} minLength="2" maxLength="100" required /></label>
            <div className="manage-form-row">
              <label>Qualification<input name="degree" value={form.degree} onChange={update} maxLength="120" required /></label>
              <label>Experience<input name="experience" value={form.experience} onChange={update} maxLength="80" required /></label>
            </div>
            <label>Consultation fee (INR)<input name="fees" type="number" value={form.fees} onChange={update} min="0" max="100000" required /></label>
            <label>About your practice<textarea name="about" value={form.about} onChange={update} maxLength="2000" rows="4" /></label>
          </>}
          <button type="submit" className="button button-primary button-small" disabled={saving}>{saving ? "Saving profile…" : "Save changes"}</button>
        </form>
      </section>
    </div>
  );
}
