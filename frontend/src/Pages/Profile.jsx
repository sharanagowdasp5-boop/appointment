import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";
import DoctorImage from "../Components/DoctorImage";

const emptyFamilyForm = { name: "", relationship: "", dateOfBirth: "", gender: "", phone: "" };

export default function Profile() {
  const { user, setUser, signOut } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [doctor, setDoctor] = useState(null);
  const [familyMembers, setFamilyMembers] = useState([]);
  const [familyForm, setFamilyForm] = useState(emptyFamilyForm);
  const [familyLoading, setFamilyLoading] = useState(false);
  const [savingFamilyMember, setSavingFamilyMember] = useState(false);
  const [familyError, setFamilyError] = useState("");
  const [medicalRecords, setMedicalRecords] = useState([]);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [recordsError, setRecordsError] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", age: "", gender: "", speciality: "", degree: "", experience: "", fees: "", about: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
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

  useEffect(() => {
    if (user?.role !== "patient") return undefined;
    let active = true;
    setFamilyLoading(true);
    setRecordsLoading(true);
    const loadPatientResources = async () => {
      const [familyResult, recordsResult] = await Promise.allSettled([
        api("/family"),
        api("/medical-records"),
      ]);
      if (!active) return;
      if (familyResult.status === "fulfilled") {
        setFamilyMembers(familyResult.value.members || []);
        setFamilyError("");
      } else {
        setFamilyError(familyResult.reason.message);
      }
      if (recordsResult.status === "fulfilled") {
        setMedicalRecords(recordsResult.value.records || []);
        setRecordsError("");
      } else {
        setRecordsError(recordsResult.reason.message);
      }
      setFamilyLoading(false);
      setRecordsLoading(false);
    };
    loadPatientResources();
    return () => { active = false; };
  }, [user?.role]);

  useEffect(() => {
    if (loading || !location.hash) return undefined;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loading, location.hash]);

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  const updateFamilyForm = (event) => setFamilyForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  const addFamilyMember = async (event) => {
    event.preventDefault();
    setFamilyError("");
    setSavingFamilyMember(true);
    const payload = {
      name: familyForm.name,
      relationship: familyForm.relationship,
      ...(familyForm.dateOfBirth ? { dateOfBirth: familyForm.dateOfBirth } : {}),
      ...(familyForm.gender ? { gender: familyForm.gender } : {}),
      ...(familyForm.phone ? { phone: familyForm.phone } : {}),
    };
    try {
      const { member } = await api("/family", { method: "POST", body: JSON.stringify(payload) });
      setFamilyMembers((current) => [...current, member].sort((first, second) => first.name.localeCompare(second.name)));
      setFamilyForm(emptyFamilyForm);
      setNotice("Family member added to your care profile.");
    } catch (requestError) {
      setFamilyError(requestError.message);
    } finally {
      setSavingFamilyMember(false);
    }
  };

  const removeFamilyMember = async (member) => {
    if (!window.confirm(`Remove ${member.name} from your care profile?`)) return;
    setFamilyError("");
    try {
      await api(`/family/${member._id}`, { method: "DELETE" });
      setFamilyMembers((current) => current.filter((item) => item._id !== member._id));
      setNotice("Family member removed from your care profile.");
    } catch (requestError) {
      setFamilyError(requestError.message);
    }
  };

  const uploadProfileImage = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP profile image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Profile images must be 5 MB or smaller.");
      return;
    }

    setError("");
    setNotice("");
    setUploadingImage(true);
    try {
      const upload = new FormData();
      upload.append("image", file);
      const result = await api("/doctors/me/image", { method: "POST", body: upload });
      setDoctor(result.doctor);
      setNotice("Your doctor profile image was updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUploadingImage(false);
    }
  };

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

  const logout = () => {
    signOut();
    navigate("/", { replace: true });
  };

  if (loading) return <div className="loading-line page-loading">Loading your profile…</div>;
  return (
    <div className="profile-page staff-page">
      <div className="page-intro"><span className="eyebrow">ACCOUNT SETTINGS</span><h1>Your profile</h1><p>Keep your account and contact details up to date.</p></div>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status"><span>✓</span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
      {doctor?.approvalStatus === "pending" && <div className="profile-review-note" role="status">Your doctor profile is awaiting hospital review. It will appear in the directory after approval.</div>}
      {doctor?.approvalStatus === "rejected" && <div className="inline-error error-banner" role="alert">Your doctor registration was not approved. Contact the hospital administrator for details.</div>}
      <section className="profile-overview-card" aria-label="Account overview">
        <div className="profile-overview-avatar">
          {user?.role === "doctor"
            ? <DoctorImage src={doctor?.image} name={form.name || user?.name} alt={`${form.name || user?.name || "Doctor"} profile`} className="profile-overview-photo" />
            : <span aria-hidden="true">{(form.name || user?.name || "U").trim().slice(0, 1).toUpperCase()}</span>}
        </div>
        <div className="profile-overview-copy">
          <span className="profile-overview-label">ACCOUNT OVERVIEW</span>
          <h2>{form.name || user?.name || "Your account"}</h2>
          <p>{user?.email || "Email address not available"}</p>
        </div>
        <div className="profile-overview-actions">
          <span className="profile-role-chip">{user?.role?.replaceAll("_", " ") || "Member"}</span>
          <a className="profile-edit-link" href="#profile-details">Edit details <span aria-hidden="true">↓</span></a>
        </div>
      </section>
      <section className="staff-card profile-card" id="profile-details">
        <form className="manage-form profile-form" onSubmit={save}>
          <div className="staff-section-heading"><div><h2>Personal information</h2><p>{user?.role === "doctor" ? "Changes to clinical qualifications are sent back for review." : "These details are kept with your private account."}</p></div><span className="status-pill">{user?.role}</span></div>
          <div className="profile-fields-grid">
            <label>Full name<input name="name" value={form.name} onChange={update} minLength="2" maxLength="80" required /></label>
            <label>Email address<input type="email" value={user?.email || ""} readOnly /></label>
            <label>Phone number<input name="phone" type="tel" value={form.phone} onChange={update} minLength="7" maxLength="30" required /></label>
            {user?.role === "patient" && <>
              <label>Age<input name="age" type="number" value={form.age} onChange={update} min="1" max="120" required /></label>
              <label>Gender<select name="gender" value={form.gender} onChange={update} required><option value="">Select</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer-not-to-say">Prefer not to say</option></select></label>
            </>}
            {user?.role === "doctor" && <>
              <div className="profile-review-note"><strong>Registration status:</strong> {doctor?.approvalStatus || "approved"}{doctor?.licenseNumber && <span> · License on file: {doctor.licenseNumber}</span>}</div>
              <div className="doctor-profile-image-setting">
                <DoctorImage src={doctor?.image} name={doctor?.name} alt={`${doctor?.name || "Doctor"} profile`} className="doctor-profile-photo" />
                <label>Profile picture
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={uploadProfileImage} disabled={uploadingImage} />
                  <small>JPEG, PNG, or WebP · maximum 5 MB. Upload only an image you’re authorized to use.</small>
                </label>
                {uploadingImage && <span className="muted-copy" role="status">Uploading image…</span>}
              </div>
              <label>Medical specialization<input name="speciality" value={form.speciality} onChange={update} minLength="2" maxLength="100" required /></label>
              <label>Qualification<input name="degree" value={form.degree} onChange={update} maxLength="120" required /></label>
              <label>Experience<input name="experience" value={form.experience} onChange={update} maxLength="80" required /></label>
              <label>Consultation fee (INR)<input name="fees" type="number" value={form.fees} onChange={update} min="0" max="100000" required /></label>
              <label className="profile-field-wide">About your practice<textarea name="about" value={form.about} onChange={update} maxLength="2000" rows="4" /></label>
            </>}
          </div>
          <button type="submit" className="button button-primary button-small profile-save-button" disabled={saving}>{saving ? "Saving profile…" : "Save changes"}</button>
        </form>
      </section>
      <section className="staff-card profile-security-card" id="account-settings" aria-labelledby="account-access-heading">
        <div><h2 id="account-access-heading">Account access</h2><p>Log out to end your session on this device.</p></div>
        <button type="button" className="button button-outline button-small profile-logout-button" onClick={logout}>Log out</button>
      </section>
      {user?.role === "patient" && <>
        <div className="profile-resources-grid">
          <section className="staff-card profile-family-card">
            <div className="staff-section-heading"><div><h2>Family care profiles</h2><p>Save contact details for people you help care for. These profiles remain separate from your account and records.</p></div><span className="appointment-count">{familyMembers.length} profiles</span></div>
            {familyError && <p className="inline-error" role="alert">{familyError}</p>}
            {familyLoading ? <p className="muted-copy">Loading family profiles…</p> : familyMembers.length > 0 && <div className="family-member-list">
              {familyMembers.map((member) => <div className="family-member-row" key={member._id}>
                <span className="family-member-avatar" aria-hidden="true">{member.name.slice(0, 1).toUpperCase()}</span>
                <span className="family-member-copy"><strong>{member.name}</strong><small>{member.relationship}{member.dateOfBirth ? ` · Born ${new Date(member.dateOfBirth).toLocaleDateString()}` : ""}{member.phone ? ` · ${member.phone}` : ""}</small></span>
                <button type="button" className="subtle-button" onClick={() => removeFamilyMember(member)}>Remove</button>
              </div>)}
            </div>}
            {!familyLoading && !familyMembers.length && <p className="muted-copy">No family profiles yet. Add one below when you manage care for someone else.</p>}
            <form className="manage-form family-member-form" onSubmit={addFamilyMember}>
              <strong>Add a family profile</strong>
              <div className="manage-form-row">
                <label>Full name<input name="name" value={familyForm.name} onChange={updateFamilyForm} minLength="2" maxLength="80" autoComplete="off" required /></label>
                <label>Relationship<input name="relationship" value={familyForm.relationship} onChange={updateFamilyForm} minLength="2" maxLength="40" placeholder="e.g. Parent" required /></label>
                <label>Date of birth (optional)<input name="dateOfBirth" type="date" max={new Date().toISOString().slice(0, 10)} value={familyForm.dateOfBirth} onChange={updateFamilyForm} /></label>
                <label>Gender (optional)<select name="gender" value={familyForm.gender} onChange={updateFamilyForm}><option value="">Not specified</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option><option value="prefer-not-to-say">Prefer not to say</option></select></label>
                <label>Phone (optional)<input name="phone" type="tel" value={familyForm.phone} onChange={updateFamilyForm} maxLength="30" /></label>
              </div>
              <button type="submit" className="button button-outline button-small" disabled={savingFamilyMember}>{savingFamilyMember ? "Adding profile…" : "Add family profile"}</button>
            </form>
          </section>
          <section className="staff-card medical-records-card" id="medical-records">
            <div className="staff-section-heading"><div><h2>Medical records</h2><p>Private records shared with your account by your care team.</p></div><span className="appointment-count">{medicalRecords.length} records</span></div>
            <p className="record-privacy-note">Record details are loaded only for your signed-in patient account. Contact your care team if something looks incorrect.</p>
            {recordsError && <p className="inline-error" role="alert">Medical records could not be loaded: {recordsError}</p>}
            {recordsLoading ? <p className="muted-copy">Loading your medical records…</p> : medicalRecords.length ? <div className="medical-record-list">
              {medicalRecords.map((record) => <details className="medical-record-item" key={record.id}>
                <summary><span><strong>{record.title}</strong><small>{record.recordType.replace("-", " ")} · {new Date(record.createdAt).toLocaleDateString()}</small></span><span className="record-open-label">View record</span></summary>
                <p>{record.content}</p>
              </details>)}
            </div> : !recordsError && <p className="muted-copy">Your care team has not added any medical records yet.</p>}
          </section>
        </div>
      </>}
    </div>
  );
}
