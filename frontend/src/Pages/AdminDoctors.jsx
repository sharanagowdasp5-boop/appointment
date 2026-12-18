import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";

const emptyDoctor = {
  name: "", email: "", password: "", phone: "", degree: "",
  experience: "", hospital: "", department: "", speciality: "",
  fees: "", availability: "", about: "", isActive: true,
};

export default function AdminDoctors() {
  const [searchParams] = useSearchParams();
  const [doctors, setDoctors] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [form, setForm] = useState(emptyDoctor);
  const [editingId, setEditingId] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = async () => {
    setLoading(true);
    try {
      const [doctorData, hospitalData, departmentData] = await Promise.all([
        api("/admin/doctors"), api("/admin/hospitals"), api("/admin/departments"),
      ]);
      setDoctors(doctorData.doctors || []);
      setHospitals(hospitalData.hospitals || []);
      setDepartments(departmentData.departments || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    setSearch(searchParams.get("search") || "");
  }, [searchParams]);

  const filteredDepartments = useMemo(
    () => departments.filter((department) => !form.hospital || String(department.hospital?._id || department.hospital) === String(form.hospital)),
    [departments, form.hospital],
  );

  const selectedDepartment = useMemo(
    () => departments.find((department) => String(department._id) === String(form.department)),
    [departments, form.department],
  );

  const visibleDoctors = useMemo(() => {
    const query = search.trim().toLowerCase();
    return doctors.filter((doctor) => {
      const matchesSearch = !query || `${doctor.name} ${doctor.speciality} ${doctor.degree || ""} ${doctor.email || ""}`.toLowerCase().includes(query);
      const departmentId = String(doctor.department?._id || doctor.department || "");
      const matchesDepartment = departmentFilter === "all" || departmentId === departmentFilter;
      const matchesStatus = statusFilter === "all" || (statusFilter === "active" ? doctor.isActive !== false : doctor.isActive === false);
      return matchesSearch && matchesDepartment && matchesStatus;
    });
  }, [doctors, search, departmentFilter, statusFilter]);

  const reset = () => {
    setForm(emptyDoctor);
    setEditingId("");
    setImageFile(null);
  };

  const editDoctor = (doctor) => {
    setEditingId(doctor._id);
    setForm({
      name: doctor.name || "", email: doctor.email || doctor.user?.email || "",
      password: "", phone: doctor.phone || "", degree: doctor.degree || "",
      experience: doctor.experience || "", hospital: String(doctor.hospital?._id || doctor.hospital || ""),
      department: String(doctor.department?._id || doctor.department || ""),
      speciality: doctor.speciality || "", fees: String(doctor.fees ?? doctor.consultationFee ?? ""),
      availability: typeof doctor.availability === "object" ? JSON.stringify(doctor.availability) : doctor.availability || "",
      about: doctor.about || "", isActive: doctor.isActive !== false,
    });
    setError("");
    setNotice("");
  };

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      let availability = {};
      if (form.availability.trim()) {
        try { availability = JSON.parse(form.availability); }
        catch { throw new Error("Availability must be valid JSON, for example {\"days\":[\"Monday\"]}."); }
      }
      const payload = {
        name: form.name.trim(), speciality: form.speciality.trim(), degree: form.degree.trim(),
        experience: form.experience.trim(), phone: form.phone.trim(), about: form.about.trim(),
        fees: Number(form.fees), consultationFee: Number(form.fees), hospital: form.hospital,
        department: form.department || undefined, availability,
        isActive: form.isActive,
      };
      if (!editingId) {
        if (form.email) payload.email = form.email.trim().toLowerCase();
        if (form.password) payload.password = form.password;
      }
      const result = await api(editingId ? `/admin/doctors/${editingId}` : "/admin/doctors", {
        method: editingId ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      let saved = result.doctor;
      if (imageFile) {
        const upload = new FormData();
        upload.append("image", imageFile);
        const imageResult = await api(`/admin/doctors/${saved._id}/image`, { method: "POST", body: upload });
        saved = imageResult.doctor;
      }
      setNotice(editingId ? "Doctor updated." : "Doctor added.");
      reset();
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteDoctor = async (doctor) => {
    if (!window.confirm(`Delete ${doctor.name}? Active appointments must be reassigned or completed first.`)) return;
    setError("");
    setNotice("");
    try {
      await api(`/admin/doctors/${doctor._id}`, { method: "DELETE" });
      setNotice("Doctor deleted.");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  if (loading) return <div className="loading-line page-loading">Preparing doctor directory…</div>;

  return (
    <div className="admin-module-page">
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}
      <form className="manage-form department-editor" onSubmit={submit}>
        <strong>{editingId ? "Edit doctor" : "Add a doctor"}</strong>
        <div className="manage-form-row">
          <label>Doctor name<input required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>Email<input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
        </div>
        {!editingId && <div className="manage-form-row"><label>Temporary password<input type="password" minLength="12" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label><label>Phone<input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label></div>}
        <div className="manage-form-row">
          <label>Hospital<select required value={form.hospital} onChange={(event) => setForm({ ...form, hospital: event.target.value, department: "", speciality: "" })}><option value="">Select hospital</option>{hospitals.filter((hospital) => hospital.isActive !== false).map((hospital) => <option key={hospital._id} value={hospital._id}>{hospital.name}</option>)}</select></label>
          <label>Department<select required value={form.department} onChange={(event) => setForm({ ...form, department: event.target.value, speciality: "" })}><option value="">Select department</option>{filteredDepartments.map((department) => <option key={department._id} value={department._id}>{department.name}</option>)}</select></label>
        </div>
        <div className="manage-form-row">
          <label>Specialty<select required value={form.speciality} onChange={(event) => setForm({ ...form, speciality: event.target.value })}><option value="">Select specialty</option>{(selectedDepartment?.specialties?.length ? selectedDepartment.specialties : [selectedDepartment?.name].filter(Boolean)).map((speciality) => <option key={speciality} value={speciality}>{speciality}</option>)}</select></label>
          <label>Consultation fee (INR)<input type="number" min="0" required value={form.fees} onChange={(event) => setForm({ ...form, fees: event.target.value })} /></label>
        </div>
        <div className="manage-form-row"><label>Qualification<input value={form.degree} onChange={(event) => setForm({ ...form, degree: event.target.value })} /></label><label>Experience<input value={form.experience} onChange={(event) => setForm({ ...form, experience: event.target.value })} /></label></div>
        <label>Availability JSON<textarea rows="3" value={form.availability} onChange={(event) => setForm({ ...form, availability: event.target.value })} placeholder={'{"days":["Monday","Tuesday"],"start":"09:00","end":"17:00"}'} /></label>
        <label>Profile image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setImageFile(event.target.files?.[0] || null)} /></label>
        <label className="contact-verification-toggle"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} /><span>Doctor account is active</span></label>
        <div className="department-editor-actions"><button className="button button-primary button-small" disabled={saving}>{saving ? "Saving…" : editingId ? "Save doctor" : "Add doctor"}</button>{editingId && <button type="button" className="subtle-button" onClick={reset}>Cancel edit</button>}</div>
      </form>

      <div className="department-directory-tools">
        <label>Search doctors<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, specialty, qualification, or email" /></label>
        <label>Department<select value={departmentFilter} onChange={(event) => setDepartmentFilter(event.target.value)}><option value="all">All departments</option>{departments.map((department) => <option key={department._id} value={department._id}>{department.name}</option>)}</select></label>
        <label>Status<select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></label>
      </div>

      <div className="department-card-list">
        {visibleDoctors.map((doctor) => (
          <article className="department-card" key={doctor._id}>
            {doctor.image ? <img className="department-card-image" src={doctor.image} alt="" /> : <span className="department-card-image department-card-image-placeholder">{doctor.name.slice(0, 1)}</span>}
            <div className="department-card-content">
              <div className="department-card-heading"><div><h4>{doctor.name}</h4><small>{doctor.department?.name || "No department"} · {doctor.speciality}</small></div><span className={`department-status ${doctor.isActive === false ? "is-offline" : "is-active"}`}>{doctor.isActive === false ? "Inactive" : "Active"}</span></div>
              <p>{doctor.degree || "Qualification not listed"} · {doctor.experience || "Experience not listed"}</p>
              <div className="department-card-stats"><span><strong>₹{doctor.consultationFee ?? doctor.fees ?? 0}</strong> fee</span><span><strong>{doctor.hospital?.name || "Hospital"}</strong></span></div>
              <div className="department-card-actions"><button type="button" className="subtle-button" onClick={() => editDoctor(doctor)}>Edit</button><button type="button" className="subtle-button department-delete-button" onClick={() => deleteDoctor(doctor)}>Delete</button></div>
            </div>
          </article>
        ))}
        {!visibleDoctors.length && <p className="muted-copy department-empty-state">No doctors match these filters.</p>}
      </div>
    </div>
  );
}
