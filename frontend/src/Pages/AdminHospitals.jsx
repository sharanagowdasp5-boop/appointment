import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";

const pageSize = 12;
const bedFields = [
  ["totalBeds", "Total beds"],
  ["occupiedBeds", "Occupied beds"],
  ["icuTotalBeds", "ICU total beds"],
  ["icuOccupiedBeds", "ICU occupied beds"],
  ["emergencyTotalBeds", "Emergency total beds"],
  ["emergencyOccupiedBeds", "Emergency occupied beds"],
];
const emptyBeds = Object.fromEntries(bedFields.map(([key]) => [key, ""]));
const emptyHospital = {
  name: "",
  ownership: "",
  hospitalType: "general",
  description: "",
  phone: "",
  emergencyPhone: "",
  email: "",
  workingHours: "",
  line1: "",
  line2: "",
  city: "",
  region: "",
  postalCode: "",
  country: "",
  facilities: "",
  services: "",
  hasEmergencyDepartment: false,
  contactDetailsVerified: false,
  isActive: true,
};

function hospitalId(value) {
  return String(value?._id || value || "");
}

function parseList(value) {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function bedFormValues(inventory) {
  return Object.fromEntries(bedFields.map(([key]) => [
    key,
    inventory?.[key] == null ? "" : String(inventory[key]),
  ]));
}

function validateImage(file, label) {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    return `Choose a JPEG, PNG, or WebP ${label}.`;
  }
  if (file.size > 5 * 1024 * 1024) return `${label} must be 5 MB or smaller.`;
  return "";
}

function bedAvailability(inventory, totalKey, occupiedKey) {
  if (!inventory || !Number.isFinite(inventory[totalKey]) || !Number.isFinite(inventory[occupiedKey])) return null;
  return Math.max(0, inventory[totalKey] - inventory[occupiedKey]);
}

export default function AdminHospitals() {
  const { user } = useApp();
  const canCreateOrDeactivate = ["staff_admin", "admin", "super_admin"].includes(user?.role);
  const [hospitals, setHospitals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [search, setSearch] = useState("");
  const [ownership, setOwnership] = useState("all");
  const [status, setStatus] = useState("all");
  const [verification, setVerification] = useState("all");
  const [sort, setSort] = useState("name:asc");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyHospital, setBusyHospital] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [currentHospital, setCurrentHospital] = useState(null);
  const [form, setForm] = useState(emptyHospital);
  const [beds, setBeds] = useState(emptyBeds);
  const [logoFile, setLogoFile] = useState(null);
  const [galleryFiles, setGalleryFiles] = useState([]);
  const [detailHospital, setDetailHospital] = useState(null);
  const formDialogRef = useRef(null);
  const detailDialogRef = useRef(null);

  const refresh = useCallback(async () => {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sortBy: sort.split(":")[0],
      sortOrder: sort.split(":")[1],
      status,
      verification,
      ownership,
    });
    if (search.trim()) params.set("search", search.trim());
    setLoading(true);
    setError("");
    try {
      const [hospitalData, departmentData] = await Promise.all([
        api(`/admin/hospitals?${params}`),
        api("/admin/departments"),
      ]);
      setHospitals(hospitalData.hospitals || []);
      setTotal(hospitalData.total || 0);
      setTotalPages(Math.max(1, hospitalData.totalPages || 1));
      setDepartments(departmentData.departments || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [ownership, page, search, sort, status, verification]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, search ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [refresh, search]);

  useEffect(() => {
    const dialog = formDialogRef.current;
    if (!dialog) return;
    if (formOpen && !dialog.open) dialog.showModal();
    else if (!formOpen && dialog.open) dialog.close();
  }, [formOpen]);

  useEffect(() => {
    const dialog = detailDialogRef.current;
    if (!dialog) return;
    if (detailHospital && !dialog.open) dialog.showModal();
    else if (!detailHospital && dialog.open) dialog.close();
  }, [detailHospital]);

  const resetForm = () => {
    setForm(emptyHospital);
    setBeds(emptyBeds);
    setCurrentHospital(null);
    setLogoFile(null);
    setGalleryFiles([]);
  };

  const openCreateForm = () => {
    resetForm();
    setError("");
    setNotice("");
    setFormOpen(true);
  };

  const openEditForm = (hospital) => {
    const address = hospital.address || {};
    setCurrentHospital(hospital);
    setForm({
      name: hospital.name || "",
      ownership: hospital.ownership || "",
      hospitalType: hospital.hospitalType || "general",
      description: hospital.description || "",
      phone: hospital.phone || "",
      emergencyPhone: hospital.emergencyPhone || "",
      email: hospital.email || "",
      workingHours: hospital.workingHours || "",
      line1: address.line1 || "",
      line2: address.line2 || "",
      city: address.city || "",
      region: address.region || "",
      postalCode: address.postalCode || "",
      country: address.country || "",
      facilities: (hospital.facilities || []).join(", "),
      services: (hospital.services || []).join(", "),
      hasEmergencyDepartment: Boolean(hospital.hasEmergencyDepartment),
      contactDetailsVerified: Boolean(hospital.contactDetailsVerified),
      isActive: hospital.isActive !== false,
    });
    setBeds(bedFormValues(hospital.bedInventory));
    setLogoFile(null);
    setGalleryFiles([]);
    setError("");
    setNotice("");
    setDetailHospital(null);
    setFormOpen(true);
  };

  const validateBeds = () => {
    const values = bedFields.map(([key]) => beds[key].trim());
    if (values.every((value) => !value)) return { inventory: null };
    if (values.some((value) => !value || !/^\d+$/.test(value))) {
      return { error: "Enter all six bed counts as whole numbers, or leave all fields empty." };
    }
    const inventory = Object.fromEntries(bedFields.map(([key]) => [key, Number(beds[key])]));
    if (inventory.occupiedBeds > inventory.totalBeds
      || inventory.icuOccupiedBeds > inventory.icuTotalBeds
      || inventory.emergencyOccupiedBeds > inventory.emergencyTotalBeds) {
      return { error: "Occupied bed counts cannot exceed their total capacity." };
    }
    return { inventory };
  };

  const uploadImages = async (id) => {
    if (logoFile) {
      const upload = new FormData();
      upload.append("image", logoFile);
      await api(`/admin/hospitals/${id}/image`, { method: "POST", body: upload });
    }
    for (const file of galleryFiles) {
      const upload = new FormData();
      upload.append("image", file);
      await api(`/admin/hospitals/${id}/gallery`, { method: "POST", body: upload });
    }
  };

  const submitHospital = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    const inventory = validateBeds();
    if (inventory.error) {
      setError(inventory.error);
      return;
    }
    if (logoFile) {
      const imageError = validateImage(logoFile, "hospital logo");
      if (imageError) {
        setError(imageError);
        return;
      }
    }
    for (const file of galleryFiles) {
      const imageError = validateImage(file, "gallery image");
      if (imageError) {
        setError(imageError);
        return;
      }
    }
    if ((currentHospital?.images?.length || 0) + galleryFiles.length > 12) {
      setError("A hospital gallery can contain up to 12 images.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        ownership: form.ownership,
        hospitalType: form.hospitalType,
        description: form.description.trim(),
        phone: form.phone.trim(),
        emergencyPhone: form.emergencyPhone.trim(),
        email: form.email.trim(),
        workingHours: form.workingHours.trim(),
        address: {
          line1: form.line1.trim(),
          line2: form.line2.trim(),
          city: form.city.trim(),
          region: form.region.trim(),
          postalCode: form.postalCode.trim(),
          country: form.country.trim(),
        },
        facilities: parseList(form.facilities),
        services: parseList(form.services),
        hasEmergencyDepartment: form.hasEmergencyDepartment,
      };
      if (canCreateOrDeactivate) {
        payload.contactDetailsVerified = form.contactDetailsVerified;
        if (currentHospital) payload.isActive = form.isActive;
      }
      const result = await api(
        currentHospital ? `/admin/hospitals/${currentHospital._id}` : "/admin/hospitals",
        { method: currentHospital ? "PATCH" : "POST", body: JSON.stringify(payload) },
      );
      const hospital = result.hospital;
      const failures = [];
      if (inventory.inventory) {
        try {
          await api(`/admin/hospitals/${hospital._id}/beds`, {
            method: "PATCH",
            body: JSON.stringify(inventory.inventory),
          });
        } catch (requestError) {
          failures.push(`Bed inventory: ${requestError.message}`);
        }
      }
      try {
        await uploadImages(hospital._id);
      } catch (requestError) {
        failures.push(`Images: ${requestError.message}`);
      }
      setFormOpen(false);
      resetForm();
      setNotice(currentHospital ? "Hospital details updated." : "Hospital added.");
      await refresh();
      if (failures.length) setError(`Hospital details were saved, but ${failures.join(" ")}`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const deactivateHospital = async (hospital) => {
    if (!window.confirm(`Deactivate ${hospital.name}? Existing appointment and audit history will be preserved.`)) return;
    setError("");
    setNotice("");
    setBusyHospital(hospital._id);
    try {
      await api(`/admin/hospitals/${hospital._id}`, { method: "DELETE" });
      setNotice(`${hospital.name} was deactivated.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyHospital("");
    }
  };

  const visibleDepartments = useMemo(() => {
    if (!detailHospital) return [];
    return departments.filter((department) => hospitalId(department.hospital) === hospitalId(detailHospital));
  }, [departments, detailHospital]);

  return (
    <div className="admin-hospitals-page">
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}

      <section className="staff-card hospital-listing-card">
        <div className="hospital-listing-heading">
          <div>
            <span className="portal-page-eyebrow">CARE LOCATIONS</span>
            <h2>{canCreateOrDeactivate ? "Hospital directory" : "Your hospital profile"}</h2>
            <p>{canCreateOrDeactivate
              ? "Create hospital profiles, publish verified details, and review bed capacity."
              : "Update the profile and bed capacity for your assigned hospital."}</p>
          </div>
          {canCreateOrDeactivate && <button type="button" className="button button-primary" onClick={openCreateForm}>Add hospital</button>}
        </div>

        <div className="hospital-listing-filters">
          <label className="hospital-listing-search">Search hospitals
            <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Name, city, phone, or email" />
          </label>
          <label>Ownership
            <select value={ownership} onChange={(event) => { setOwnership(event.target.value); setPage(1); }}>
              <option value="all">All ownership types</option>
              <option value="government">Government</option>
              <option value="private">Private</option>
            </select>
          </label>
          <label>Status
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
          <label>Verification
            <select value={verification} onChange={(event) => { setVerification(event.target.value); setPage(1); }}>
              <option value="all">All verification states</option>
              <option value="verified">Verified</option>
              <option value="unverified">Not verified</option>
            </select>
          </label>
          <label>Sort by
            <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
              <option value="name:asc">Name A–Z</option>
              <option value="name:desc">Name Z–A</option>
              <option value="createdAt:desc">Recently added</option>
              <option value="createdAt:asc">Oldest added</option>
              <option value="ownership:asc">Ownership</option>
            </select>
          </label>
        </div>

        <div className="hospital-listing-summary">
          <span>{loading ? "Loading hospitals…" : `${total} hospital${total === 1 ? "" : "s"}`}</span>
          {loading && <span className="hospital-listing-spinner" aria-hidden="true" />}
        </div>

        {loading ? (
          <div className="hospital-admin-skeleton-grid" aria-label="Loading hospitals">
            {[1, 2, 3].map((item) => <div className="hospital-admin-skeleton" key={item} />)}
          </div>
        ) : hospitals.length ? (
          <>
            <div className="hospital-admin-table-wrap">
              <table className="hospital-admin-table">
                <thead><tr><th>Hospital</th><th>Ownership</th><th>Verification</th><th>Beds available</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {hospitals.map((hospital) => {
                    const available = bedAvailability(hospital.bedInventory, "totalBeds", "occupiedBeds");
                    return <tr key={hospital._id}>
                      <td>
                        <div className="hospital-admin-identity">
                          {hospital.image
                            ? <img src={hospital.image} alt="" loading="lazy" />
                            : <span aria-hidden="true">{hospital.name?.slice(0, 1).toUpperCase() || "H"}</span>}
                          <div><strong>{hospital.name}</strong><small>{[hospital.address?.city, hospital.address?.region].filter(Boolean).join(", ") || "Location not listed"}</small></div>
                        </div>
                      </td>
                      <td>{hospital.ownership ? <span className="hospital-ownership-badge">{hospital.ownership}</span> : <span className="hospital-unset">Not specified</span>}</td>
                      <td><span className={`hospital-verification-badge ${hospital.contactDetailsVerified ? "verified" : "unverified"}`}>{hospital.contactDetailsVerified ? "Verified" : "Not verified"}</span></td>
                      <td>{available == null ? <span className="hospital-unset">Not configured</span> : <strong>{available}<small className="hospital-bed-total"> / {hospital.bedInventory.totalBeds}</small></strong>}</td>
                      <td><span className={`hospital-status-badge ${hospital.isActive === false ? "inactive" : "active"}`}>{hospital.isActive === false ? "Inactive" : "Active"}</span></td>
                      <td>
                        <div className="hospital-row-actions">
                          <button type="button" className="subtle-button" onClick={() => setDetailHospital(hospital)}>View</button>
                          <button type="button" className="subtle-button" onClick={() => openEditForm(hospital)}>Edit</button>
                          {canCreateOrDeactivate && hospital.isActive !== false && <button type="button" className="subtle-button hospital-delete-action" disabled={busyHospital === hospital._id} onClick={() => void deactivateHospital(hospital)}>{busyHospital === hospital._id ? "Deactivating…" : "Deactivate"}</button>}
                        </div>
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            <div className="hospital-listing-pagination">
              <span>Page {page} of {totalPages}</span>
              <div>
                <button type="button" className="subtle-button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
                <button type="button" className="subtle-button" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</button>
              </div>
            </div>
          </>
        ) : (
          <div className="hospital-listing-empty">
            <span aria-hidden="true">⌂</span>
            <strong>{search || ownership !== "all" || status !== "all" || verification !== "all" ? "No hospitals match these filters" : "No hospitals have been added"}</strong>
            <p>{search || ownership !== "all" || status !== "all" || verification !== "all" ? "Adjust the filters or clear your search." : "Add a hospital to begin managing care locations."}</p>
            <button type="button" className="button button-outline button-small" onClick={() => { setSearch(""); setOwnership("all"); setStatus("all"); setVerification("all"); setPage(1); }}>Clear filters</button>
          </div>
        )}
      </section>

      <dialog ref={formDialogRef} className="hospital-management-dialog" aria-labelledby="hospital-form-title" onClose={() => setFormOpen(false)}>
        <form className="hospital-management-form" onSubmit={submitHospital}>
          <div className="hospital-dialog-heading">
            <div><span className="portal-page-eyebrow">HOSPITAL PROFILE</span><h2 id="hospital-form-title">{currentHospital ? "Edit hospital" : "Add hospital"}</h2></div>
            <button type="button" className="hospital-dialog-close" aria-label="Close form" onClick={() => setFormOpen(false)}>×</button>
          </div>
          <div className="hospital-form-grid">
            <label>Hospital name <span aria-hidden="true">*</span><input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} minLength="2" maxLength="120" required /></label>
            <label>Ownership <span aria-hidden="true">*</span>
              <select value={form.ownership} onChange={(event) => setForm({ ...form, ownership: event.target.value })} required>
                <option value="">Select ownership</option><option value="government">Government</option><option value="private">Private</option>
              </select>
            </label>
            <label>Hospital type
              <select value={form.hospitalType} onChange={(event) => setForm({ ...form, hospitalType: event.target.value })}>
                <option value="general">General</option><option value="multispecialty">Multispecialty</option><option value="specialty">Specialty</option><option value="clinic">Clinic</option><option value="maternity">Maternity</option><option value="pediatric">Pediatric</option>
              </select>
            </label>
            <label>Public email<input type="email" maxLength="254" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
            <label>Phone<input type="tel" maxLength="30" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
            <label>Emergency phone<input type="tel" maxLength="30" value={form.emergencyPhone} onChange={(event) => setForm({ ...form, emergencyPhone: event.target.value })} /></label>
            <label>Working hours<input maxLength="200" value={form.workingHours} onChange={(event) => setForm({ ...form, workingHours: event.target.value })} placeholder="e.g. Monday-Friday, 9am-5pm" /></label>
            <label>Address line 1<input maxLength="120" value={form.line1} onChange={(event) => setForm({ ...form, line1: event.target.value })} /></label>
            <label>Address line 2<input maxLength="120" value={form.line2} onChange={(event) => setForm({ ...form, line2: event.target.value })} /></label>
            <label>City<input maxLength="80" value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} /></label>
            <label>State / region<input maxLength="80" value={form.region} onChange={(event) => setForm({ ...form, region: event.target.value })} /></label>
            <label>Postal code<input maxLength="20" value={form.postalCode} onChange={(event) => setForm({ ...form, postalCode: event.target.value })} /></label>
            <label>Country<input maxLength="80" value={form.country} onChange={(event) => setForm({ ...form, country: event.target.value })} /></label>
            <label className="hospital-form-wide">Description<textarea maxLength="1000" rows="3" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
            <label className="hospital-form-wide">Facilities <small>Separate items with commas.</small><input maxLength="3000" value={form.facilities} onChange={(event) => setForm({ ...form, facilities: event.target.value })} placeholder="Pharmacy, laboratory, parking" /></label>
            <label className="hospital-form-wide">Services <small>Separate items with commas.</small><input maxLength="3000" value={form.services} onChange={(event) => setForm({ ...form, services: event.target.value })} placeholder="Emergency, imaging, maternity" /></label>
            <label>Hospital logo / cover image
              <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setLogoFile(event.currentTarget.files?.[0] || null)} />
              <small>{logoFile?.name || (currentHospital?.image ? "Upload a replacement image" : "JPEG, PNG, or WebP; up to 5 MB")}</small>
            </label>
            <label>Gallery images
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setGalleryFiles(Array.from(event.currentTarget.files || []))} />
              <small>{galleryFiles.length ? `${galleryFiles.length} selected` : `${currentHospital?.images?.length || 0} existing image${currentHospital?.images?.length === 1 ? "" : "s"}; up to 12 total`}</small>
            </label>
            <label className="hospital-checkbox"><input type="checkbox" checked={form.hasEmergencyDepartment} onChange={(event) => setForm({ ...form, hasEmergencyDepartment: event.target.checked })} /><span>Emergency department</span></label>
            {canCreateOrDeactivate && <label className="hospital-checkbox"><input type="checkbox" checked={form.contactDetailsVerified} onChange={(event) => setForm({ ...form, contactDetailsVerified: event.target.checked })} /><span>Verified public contact details</span></label>}
            {currentHospital && canCreateOrDeactivate && <label className="hospital-checkbox"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} /><span>Hospital is active and visible to patients</span></label>}
          </div>
          <fieldset className="hospital-beds-editor">
            <legend>Hospital bed capacity <small>Available counts are calculated from total minus occupied.</small></legend>
            <div className="hospital-form-grid hospital-bed-grid">
              {bedFields.map(([key, label]) => <label key={key}>{label}<input type="number" min="0" max="100000" step="1" value={beds[key]} onChange={(event) => setBeds({ ...beds, [key]: event.target.value })} /></label>)}
            </div>
            {currentHospital?.bedInventory && <p className="hospital-bed-current">
              Current availability: {bedAvailability(currentHospital.bedInventory, "totalBeds", "occupiedBeds")} general · {bedAvailability(currentHospital.bedInventory, "icuTotalBeds", "icuOccupiedBeds")} ICU · {bedAvailability(currentHospital.bedInventory, "emergencyTotalBeds", "emergencyOccupiedBeds")} emergency.
            </p>}
          </fieldset>
          <div className="hospital-dialog-actions">
            <button type="button" className="button button-outline" disabled={saving} onClick={() => setFormOpen(false)}>Cancel</button>
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? "Saving…" : currentHospital ? "Save changes" : "Add hospital"}</button>
          </div>
        </form>
      </dialog>

      <dialog ref={detailDialogRef} className="hospital-management-dialog hospital-details-dialog" aria-labelledby="hospital-detail-title" onClose={() => setDetailHospital(null)}>
        {detailHospital && <div className="hospital-details-content">
          <div className="hospital-dialog-heading">
            <div><span className="portal-page-eyebrow">HOSPITAL DETAILS</span><h2 id="hospital-detail-title">{detailHospital.name}</h2></div>
            <button type="button" className="hospital-dialog-close" aria-label="Close hospital details" onClick={() => setDetailHospital(null)}>×</button>
          </div>
          {detailHospital.image && <img className="hospital-details-image" src={detailHospital.image} alt={`${detailHospital.name} logo`} />}
          <div className="hospital-detail-badges">
            <span className={`hospital-ownership-badge ${detailHospital.ownership || "unspecified"}`}>{detailHospital.ownership || "Ownership not specified"}</span>
            <span className={`hospital-verification-badge ${detailHospital.contactDetailsVerified ? "verified" : "unverified"}`}>{detailHospital.contactDetailsVerified ? "Verified" : "Not verified"}</span>
            <span className={`hospital-status-badge ${detailHospital.isActive === false ? "inactive" : "active"}`}>{detailHospital.isActive === false ? "Inactive" : "Active"}</span>
          </div>
          <dl className="hospital-detail-list">
            <div><dt>Address</dt><dd>{[detailHospital.address?.line1, detailHospital.address?.line2, detailHospital.address?.city, detailHospital.address?.region, detailHospital.address?.postalCode, detailHospital.address?.country].filter(Boolean).join(", ") || "Not provided"}</dd></div>
            <div><dt>Contact</dt><dd>{[detailHospital.phone, detailHospital.email, detailHospital.workingHours].filter(Boolean).join(" · ") || "Not provided"}</dd></div>
            <div><dt>Departments</dt><dd>{visibleDepartments.map((department) => department.name).join(", ") || "No departments configured"}</dd></div>
            <div><dt>Bed inventory</dt><dd>{detailHospital.bedInventory ? `${bedAvailability(detailHospital.bedInventory, "totalBeds", "occupiedBeds")} available of ${detailHospital.bedInventory.totalBeds}` : "Not configured"}</dd></div>
            <div><dt>Facilities</dt><dd>{detailHospital.facilities?.join(", ") || "Not listed"}</dd></div>
            <div><dt>Services</dt><dd>{detailHospital.services?.join(", ") || "Not listed"}</dd></div>
          </dl>
          {detailHospital.images?.length > 0 && <div className="hospital-gallery-preview">
            {detailHospital.images.map((image, index) => <img src={image} alt={`${detailHospital.name} gallery ${index + 1}`} key={image} loading="lazy" />)}
          </div>}
          <div className="hospital-dialog-actions">
            <Link className="button button-outline" to={`/admin/departments?hospitalId=${encodeURIComponent(detailHospital._id)}`}>Manage departments & doctors</Link>
            <button type="button" className="button button-primary" onClick={() => openEditForm(detailHospital)}>Edit hospital</button>
          </div>
        </div>}
      </dialog>
    </div>
  );
}
