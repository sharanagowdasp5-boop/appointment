import { useEffect, useMemo, useState } from "react";
import { api } from "../api/client";

const emptyDepartment = {
  name: "",
  departmentCode: "",
  description: "",
  specialties: [],
  hospital: "",
  assignedDoctors: [],
};

function hospitalIdOf(value) {
  return String(value?._id || value || "");
}

function sortedDepartments(items) {
  return [...items].sort((first, second) => first.name.localeCompare(second.name));
}

export default function DepartmentManagement({ user, hospitals, departments, doctors, setDepartments, onRefresh, initialHospitalFilter = "" }) {
  const [form, setForm] = useState(emptyDepartment);
  const [editingId, setEditingId] = useState("");
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [search, setSearch] = useState("");
  const [hospitalFilter, setHospitalFilter] = useState(initialHospitalFilter);
  const [statusFilter, setStatusFilter] = useState("all");
  const [doctorSearch, setDoctorSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyDepartmentId, setBusyDepartmentId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!imageFile) return undefined;
    const previewUrl = URL.createObjectURL(imageFile);
    setImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [imageFile]);

  useEffect(() => {
    setHospitalFilter(initialHospitalFilter);
  }, [initialHospitalFilter]);

  const editingDepartment = departments.find((department) => department._id === editingId);
  const userHospitalId = hospitalIdOf(user?.hospital);
  const hospitalOptions = user?.role === "hospital_admin"
    ? hospitals.filter((hospital) => hospitalIdOf(hospital) === userHospitalId)
    : hospitals;
  const hasActiveHospital = hospitalOptions.some((hospital) => hospital.isActive !== false);
  const selectedHospitalId = editingDepartment ? hospitalIdOf(editingDepartment.hospital) : form.hospital;
  const availableDoctors = useMemo(
    () => doctors.filter((doctor) => hospitalIdOf(doctor.hospital) === selectedHospitalId),
    [doctors, selectedHospitalId],
  );
  const filteredDoctors = useMemo(() => {
    const query = doctorSearch.trim().toLowerCase();
    return availableDoctors.filter((doctor) => !query || `${doctor.name || ""} ${doctor.speciality || ""}`.toLowerCase().includes(query));
  }, [availableDoctors, doctorSearch]);
  const visibleDepartments = useMemo(() => {
    const query = search.trim().toLowerCase();
    return departments.filter((department) => {
      const hospitalId = hospitalIdOf(department.hospital);
      const matchesSearch = !query
        || `${department.name} ${department.departmentCode || ""} ${department.description || ""} ${department.hospital?.name || ""}`.toLowerCase().includes(query);
      const matchesHospital = !hospitalFilter || hospitalId === hospitalFilter;
      const matchesStatus = statusFilter === "all"
        || (statusFilter === "active" ? department.isActive !== false : department.isActive === false);
      return matchesSearch && matchesHospital && matchesStatus;
    });
  }, [departments, hospitalFilter, search, statusFilter]);

  const resetForm = () => {
    setForm(emptyDepartment);
    setEditingId("");
    setImageFile(null);
    setImagePreview("");
  };

  const selectImage = (event) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG, or WebP department image.");
      setImageFile(null);
      setImagePreview(editingDepartment?.image || "");
      event.currentTarget.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Department images must be 5 MB or smaller.");
      setImageFile(null);
      setImagePreview(editingDepartment?.image || "");
      event.currentTarget.value = "";
      return;
    }
    setError("");
    setImageFile(file);
  };

  const editDepartment = (department) => {
    setForm({
      name: department.name,
      departmentCode: department.departmentCode || "",
      description: department.description || "",
      specialties: department.specialties || [],
      hospital: hospitalIdOf(department.hospital),
      assignedDoctors: (department.assignedDoctors || []).map((doctor) => String(doctor._id || doctor)),
    });
    setEditingId(department._id);
    setImageFile(null);
    setImagePreview(department.image || "");
    setError("");
    setNotice("");
  };

  const submitDepartment = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setSaving(true);
    let imageUploadError;
    try {
      const payload = {
        name: form.name.trim(),
        departmentCode: form.departmentCode.trim(),
        description: form.description.trim(),
        specialties: form.specialties,
        status: editingDepartment?.status || (form.name ? undefined : "active"),
        assignedDoctors: form.assignedDoctors,
        ...(!editingId ? { hospital: form.hospital } : {}),
      };
      const result = await api(
        editingId ? `/admin/departments/${editingId}` : "/admin/departments",
        { method: editingId ? "PATCH" : "POST", body: JSON.stringify(payload) },
      );
      let department = result.department;
      setDepartments((current) => sortedDepartments([
        department,
        ...current.filter((item) => item._id !== department._id),
      ]));
      if (imageFile) {
        try {
          const upload = new FormData();
          upload.append("image", imageFile);
          const imageResult = await api(`/admin/departments/${department._id}/image`, { method: "POST", body: upload });
          department = imageResult.department;
          setDepartments((current) => sortedDepartments([
            department,
            ...current.filter((item) => item._id !== department._id),
          ]));
        } catch (requestError) {
          imageUploadError = requestError;
        }
      }
      resetForm();
      await onRefresh();
      setNotice(editingId ? "Department updated." : "Department added.");
      if (imageUploadError) {
        setNotice("Department saved, but its image could not be uploaded.");
        setError(imageUploadError.message);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const setDepartmentStatus = async (department) => {
    const isActive = department.isActive === false;
    setError("");
    setNotice("");
    setBusyDepartmentId(department._id);
    try {
      const { department: updated } = await api(`/admin/departments/${department._id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive }),
      });
      setDepartments((current) => sortedDepartments(current.map((item) => item._id === updated._id ? updated : item)));
      setNotice(`${department.name} is now ${isActive ? "active" : "inactive"}.`);
      await onRefresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyDepartmentId("");
    }
  };

  const deleteDepartment = async (department) => {
    const confirmed = window.confirm(
      `Delete ${department.name}? Departments with assigned doctors, beds, or appointments cannot be deleted.`,
    );
    if (!confirmed) return;
    setError("");
    setNotice("");
    setBusyDepartmentId(department._id);
    try {
      await api(`/admin/departments/${department._id}`, { method: "DELETE" });
      setDepartments((current) => current.filter((item) => item._id !== department._id));
      setNotice(`${department.name} deleted.`);
      await onRefresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyDepartmentId("");
    }
  };

  const toggleAssignedDoctor = (doctorId) => {
    setForm((current) => ({
      ...current,
      assignedDoctors: current.assignedDoctors.includes(doctorId)
        ? current.assignedDoctors.filter((id) => id !== doctorId)
        : [...current.assignedDoctors, doctorId],
    }));
  };

  return (
    <section className="department-management-module" aria-labelledby="department-management-title">
      <div className="staff-section-heading">
        <div><h3 id="department-management-title">Hospital department management</h3><p>Create departments, assign clinicians, and track their activity.</p></div>
        <span className="appointment-count">{departments.length} departments</span>
      </div>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}
      <form className="manage-form department-editor" onSubmit={submitDepartment}>
        <strong>{editingId ? "Edit department" : "Add a department"}</strong>
        <div className="manage-form-row">
          <label>Department name
            <input value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} minLength="2" maxLength="100" required />
          </label>
          <label>Department code (optional)
            <input value={form.departmentCode} onChange={(event) => setForm((current) => ({ ...current, departmentCode: event.target.value }))} maxLength="30" />
          </label>
        </div>
        {!editingId
          ? <label>Hospital
            <select value={form.hospital} onChange={(event) => setForm((current) => ({ ...current, hospital: event.target.value, assignedDoctors: [] }))} required>
              <option value="">Select a hospital</option>
              {hospitalOptions.filter((hospital) => hospital.isActive !== false).map((hospital) => <option value={hospital._id} key={hospital._id}>{hospital.name}</option>)}
            </select>
          </label>
          : <p className="department-hospital-label">Hospital: <strong>{editingDepartment?.hospital?.name || hospitals.find((hospital) => hospital._id === form.hospital)?.name || "Assigned hospital"}</strong></p>}
        <label>Description
          <textarea value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} maxLength="1000" rows="3" />
        </label>
        <label>Specialties
          <input value={(form.specialties || []).join(", ")} onChange={(event) => setForm((current) => ({ ...current, specialties: event.target.value.split(",").map((value) => value.trim()).filter(Boolean) }))} placeholder="Cardiology, Interventional Cardiology" />
        </label>
        <fieldset className="department-doctor-fieldset" disabled={!selectedHospitalId || saving}>
          <legend>Assign doctors ({form.assignedDoctors.length} selected)</legend>
          <div className="department-directory-tools">
            <label>Search doctors
              <input type="search" value={doctorSearch} onChange={(event) => setDoctorSearch(event.target.value)} placeholder="Name or specialty" />
            </label>
            <div className="department-editor-actions">
              <button type="button" className="subtle-button" onClick={() => setForm((current) => ({ ...current, assignedDoctors: [...new Set([...current.assignedDoctors, ...filteredDoctors.map((doctor) => String(doctor._id))])] }))} disabled={!filteredDoctors.length}>Select filtered</button>
              <button type="button" className="subtle-button" onClick={() => setForm((current) => ({ ...current, assignedDoctors: [] }))} disabled={!form.assignedDoctors.length}>Clear selection</button>
            </div>
          </div>
          {filteredDoctors.length
            ? <div className="department-doctor-options">
              {filteredDoctors.map((doctor) => (
                <label key={doctor._id}>
                  <input type="checkbox" checked={form.assignedDoctors.includes(String(doctor._id))} onChange={() => toggleAssignedDoctor(String(doctor._id))} />
                  <span>{doctor.name}<small>{doctor.speciality}</small></span>
                </label>
              ))}
            </div>
            : <p className="muted-copy">{!selectedHospitalId ? "Select a hospital to choose doctors." : doctorSearch.trim() ? "No doctors match this search." : "No doctors are registered at this hospital yet."}</p>}
          <small>A doctor is assigned to one department at a time; selecting them here moves their current assignment.</small>
        </fieldset>
        <label>Department image (optional)
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={selectImage} disabled={saving} />
          <small>{imageFile ? imageFile.name : "JPEG, PNG, or WebP · maximum 5 MB"}</small>
        </label>
        {imagePreview && <div className="department-image-preview">
          <img src={imagePreview} alt="Department image preview" />
          <span>{imageFile ? "Preview before saving" : "Current department image"}</span>
        </div>}
        <div className="department-editor-actions">
          <button className="button button-primary button-small" disabled={saving || (!editingId && !hasActiveHospital)}>
            {saving ? "Saving…" : editingId ? "Save changes" : "Add department"}
          </button>
          {editingId && <button className="subtle-button" type="button" onClick={resetForm} disabled={saving}>Cancel edit</button>}
        </div>
      </form>
      <div className="department-directory-tools">
        <label>Search departments
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Name, code, hospital, or description" />
        </label>
        <label>Hospital
          <select value={hospitalFilter} onChange={(event) => setHospitalFilter(event.target.value)}>
            <option value="">All hospitals</option>
            {hospitalOptions.map((hospital) => <option value={hospital._id} key={hospital._id}>{hospital.name}</option>)}
          </select>
        </label>
        <label>Status
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
        </label>
      </div>
      <div className="department-card-list" aria-label="Hospital departments">
        {visibleDepartments.length
          ? visibleDepartments.map((department) => (
            <article className="department-card" key={department._id}>
              {department.image
                ? <img className="department-card-image" src={department.image} alt="" />
                : <span className="department-card-image department-card-image-placeholder" aria-hidden="true">{department.name.slice(0, 1).toUpperCase()}</span>}
              <div className="department-card-content">
                <div className="department-card-heading">
                  <div><h4>{department.name}</h4><small>{department.departmentCode || "No code"} · {department.hospital?.name || "Hospital not assigned"}</small></div>
                  <span className={`department-status ${department.isActive === false ? "is-offline" : "is-active"}`}>{department.isActive === false ? "Inactive" : "Active"}</span>
                </div>
                <p>{department.description || "No department description added."}</p>
                <div className="department-card-stats">
                  <span><strong>{department.doctorCount ?? department.assignedDoctors?.length ?? 0}</strong> doctors</span>
                  <span><strong>{department.appointmentCount ?? 0}</strong> appointments</span>
                </div>
                {department.assignedDoctors?.length > 0 && <small className="department-assigned-doctors">
                  {department.assignedDoctors.map((doctor) => doctor.name).filter(Boolean).join(", ")}
                </small>}
                <div className="department-card-actions">
                  <button className="subtle-button" type="button" onClick={() => editDepartment(department)} disabled={Boolean(busyDepartmentId)}>Edit</button>
                  <button className="subtle-button" type="button" onClick={() => setDepartmentStatus(department)} disabled={busyDepartmentId === department._id}>
                    {busyDepartmentId === department._id ? "Updating…" : department.isActive === false ? "Activate" : "Deactivate"}
                  </button>
                  <button className="subtle-button department-delete-button" type="button" onClick={() => deleteDepartment(department)} disabled={Boolean(busyDepartmentId)}>
                    {busyDepartmentId === department._id ? "Working…" : "Delete"}
                  </button>
                </div>
              </div>
            </article>
          ))
          : <p className="muted-copy department-empty-state">{departments.length ? "No departments match these filters." : "No departments have been added yet."}</p>}
      </div>
    </section>
  );
}
