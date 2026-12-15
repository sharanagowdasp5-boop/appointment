import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { api, API_ORIGIN, downloadFile } from "../api/client";
import { useApp } from "../contexts/AppContext";
import { isPlatformAdminRole } from "../services/roleRouting";
import {
  formatBytes,
  HOSPITAL_DOCUMENT_SLOTS,
  HOSPITAL_FACILITIES,
  HOSPITAL_OWNERSHIP_LABELS,
  HOSPITAL_TYPE_LABELS,
  HOSPITAL_VERIFICATION_STATUS_LABELS,
} from "../constants/hospitals";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "basic", label: "Basic Information" },
  { id: "contact", label: "Address & Contact" },
  { id: "departments", label: "Departments" },
  { id: "doctors", label: "Doctors" },
  { id: "capacity", label: "Bed & Room Capacity" },
  { id: "facilities", label: "Facilities" },
  { id: "documents", label: "Documents" },
  { id: "admins", label: "Hospital Admins" },
  { id: "activity", label: "Activity History" },
];

const ACTION_LABELS = {
  "hospital.created": "Registration created",
  "hospital.updated": "Registration details updated",
  "hospital.logo_updated": "Hospital logo updated",
  "hospital.cover_updated": "Cover image updated",
  "hospital.document_uploaded": "Verification document uploaded",
  "hospital.document_accessed": "Verification document viewed/downloaded",
  "hospital.document_deleted": "Verification document removed",
  "hospital.submitted_for_verification": "Submitted for verification",
  "hospital.approved": "Registration approved",
  "hospital.rejected": "Registration rejected",
  "hospital.suspended": "Hospital suspended",
  "hospital.activated": "Hospital activated",
  "hospital_admin.invited": "Hospital Admin invited",
  "hospital_admin.invite_resent": "Hospital Admin invite resent",
  "hospital_admin.activated": "Hospital Admin activated account",
};

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function AdminHospitalDetails() {
  const { hospitalId } = useParams();
  const location = useLocation();
  const { user } = useApp();
  const isSuperAdmin = isPlatformAdminRole(user?.role);

  const [activeTab, setActiveTab] = useState("overview");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(() => location.state?.notice || "");

  const [decisionModal, setDecisionModal] = useState(null); // { mode: 'reject' | 'suspend', reason: '' }
  const [previewModal, setPreviewModal] = useState(null);
  const [uploadingSlot, setUploadingSlot] = useState("");

  const [inviteForm, setInviteForm] = useState({ name: "", email: "", phone: "" });
  const [inviting, setInviting] = useState(false);
  const [latestActivationLink, setLatestActivationLink] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  const visibleTabs = useMemo(
    () => (isSuperAdmin ? TABS : TABS.filter((tab) => tab.id !== "documents")),
    [isSuperAdmin],
  );

  const fetchDetails = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await api(`/admin/hospitals/${encodeURIComponent(hospitalId)}`);
      setData(response);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [hospitalId]);

  useEffect(() => {
    void fetchDetails();
  }, [fetchDetails]);

  useEffect(() => () => {
    if (previewModal?.url) URL.revokeObjectURL(previewModal.url);
  }, [previewModal]);

  const hospital = data?.hospital || null;
  const verificationStatus = hospital?.verificationStatus || (hospital?.isActive === false ? "suspended" : "approved");

  const runWorkflowAction = async (endpoint, body = null, successMessage = "") => {
    setError("");
    setNotice("");
    setBusyAction(endpoint);
    try {
      await api(`/admin/hospitals/${hospitalId}/${endpoint}`, {
        method: "POST",
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      setDecisionModal(null);
      if (successMessage) setNotice(successMessage);
      await fetchDetails();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyAction("");
    }
  };

  const handleUploadDocument = async (slot, event) => {
    const files = Array.from(event.currentTarget.files || []);
    event.currentTarget.value = "";
    if (!files.length) return;
    setError("");
    setNotice("");
    for (const file of files) {
      if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
        setError("Only PDF, JPG, and PNG files are allowed.");
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setError("Documents must be 10 MB or smaller.");
        return;
      }
    }

    setUploadingSlot(slot.docType);
    try {
      for (const file of files) {
        const upload = new FormData();
        upload.append("docType", slot.docType);
        upload.append("title", slot.label);
        upload.append("document", file);
        await api(`/admin/hospitals/${hospitalId}/documents`, { method: "POST", body: upload });
      }
      setNotice(`${slot.label} uploaded securely.`);
      await fetchDetails();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setUploadingSlot("");
    }
  };

  const handleDeleteDocument = async (docId) => {
    setError("");
    setNotice("");
    try {
      await api(`/admin/hospitals/${hospitalId}/documents/${docId}`, { method: "DELETE" });
      setNotice("Document deleted.");
      await fetchDetails();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const openDocumentPreview = async (doc) => {
    setError("");
    try {
      const token = localStorage.getItem("medibook-token");
      const response = await fetch(`${API_ORIGIN}/api/admin/hospitals/${hospitalId}/documents/${doc._id}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!response.ok) throw new Error("Unable to load document preview.");
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      setPreviewModal({
        title: doc.title || doc.originalName,
        originalName: doc.originalName,
        mimeType: doc.mimeType,
        url,
      });
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const closePreview = () => {
    if (previewModal?.url) URL.revokeObjectURL(previewModal.url);
    setPreviewModal(null);
  };

  const handleInviteAdmin = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    setCopiedLink(false);
    setInviting(true);
    try {
      const payload = {
        name: inviteForm.name.trim(),
        email: inviteForm.email.trim(),
        ...(inviteForm.phone.trim() ? { phone: inviteForm.phone.trim() } : {}),
      };
      const result = await api(`/admin/hospitals/${hospitalId}/invite-admin`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setInviteForm({ name: "", email: "", phone: "" });
      const fullLink = `${window.location.origin}${result.activationPath}`;
      setLatestActivationLink(fullLink);
      setNotice(`Hospital Admin invitation created for ${result.admin.email}.`);
      await fetchDetails();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setInviting(false);
    }
  };

  const handleResendInvite = async (adminUserId) => {
    setError("");
    setNotice("");
    setCopiedLink(false);
    try {
      const result = await api(`/admin/hospitals/${hospitalId}/admins/${adminUserId}/resend-invite`, {
        method: "POST",
      });
      const fullLink = `${window.location.origin}${result.activationPath}`;
      setLatestActivationLink(fullLink);
      setNotice(`Fresh activation link generated for ${result.admin.email}.`);
      await fetchDetails();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const copyActivationLink = async () => {
    if (!latestActivationLink) return;
    try {
      await navigator.clipboard.writeText(latestActivationLink);
      setCopiedLink(true);
    } catch {
      setCopiedLink(false);
    }
  };

  if (loading) {
    return <div className="loading-line page-loading">Loading hospital registration profile…</div>;
  }

  if (!hospital) {
    return (
      <div className="hospital-details-shell">
        {error && <div className="inline-error error-banner" role="alert">{error}</div>}
        <div className="staff-card">
          <h2>Hospital Not Found</h2>
          <p>This hospital record could not be loaded or you do not have permission to view it.</p>
          <Link className="button button-primary" to="/admin/hospitals">Back to Hospital Directory</Link>
        </div>
      </div>
    );
  }

  const address = hospital.address || {};
  const contact = hospital.contact || {};
  const capacity = hospital.capacity || {};
  const schedule = hospital.workingHoursSchedule || {};
  const bedSummary = data?.bedSummary || {};
  const departments = data?.departments || [];
  const doctors = data?.doctors || [];
  const rooms = data?.rooms || [];
  const hospitalAdmins = data?.hospitalAdmins || [];
  const activityHistory = data?.activityHistory || [];

  const fullAddress = [
    address.line1,
    address.line2,
    address.landmark,
    address.city,
    address.district,
    address.state || address.region,
    address.pinCode || address.postalCode,
    address.country,
  ].filter(Boolean).join(", ");

  return (
    <div className="hospital-details-shell">
      <div className="hospital-details-breadcrumb-bar">
        <Link className="hospital-reg-back" to="/admin/hospitals">← Back to Hospital Directory</Link>
      </div>

      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && (
        <div className="success-banner" role="status">
          <span>✓</span>
          {notice}
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification">×</button>
        </div>
      )}

      <header className="hospital-hero-card">
        {hospital.coverImage && (
          <div className="hospital-hero-cover">
            <img src={hospital.coverImage} alt={`${hospital.hospitalName || hospital.name} cover`} />
          </div>
        )}
        <div className="hospital-hero-main">
          <div className="hospital-hero-identity">
            <div className="hospital-hero-logo">
              {(hospital.logo || hospital.image) ? (
                <img src={hospital.logo || hospital.image} alt={`${hospital.hospitalName || hospital.name} logo`} />
              ) : (
                <span>{(hospital.shortName || hospital.name || "H").slice(0, 2).toUpperCase()}</span>
              )}
            </div>
            <div>
              <div className="hospital-hero-meta-row">
                <span className={`reg-status-badge status-${verificationStatus}`}>
                  {HOSPITAL_VERIFICATION_STATUS_LABELS[verificationStatus] || verificationStatus}
                </span>
                <span className={`hospital-status-badge ${hospital.isActive ? "active" : "inactive"}`}>
                  {hospital.isActive ? "Platform Active" : "Platform Inactive"}
                </span>
                {hospital.registrationNumber && (
                  <span className="hospital-reg-code tabular-nums">Reg #{hospital.registrationNumber}</span>
                )}
              </div>
              <h1>{hospital.hospitalName || hospital.name}</h1>
              <p>
                {[
                  hospital.shortName,
                  HOSPITAL_TYPE_LABELS[hospital.hospitalType] || hospital.hospitalType,
                  HOSPITAL_OWNERSHIP_LABELS[hospital.ownership] || hospital.ownership,
                  [address.city, address.state || address.region].filter(Boolean).join(", "),
                ].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>

          <div className="hospital-hero-actions">
            {isSuperAdmin && (
              <Link className="button button-outline button-small" to={`/admin/hospitals/${hospital._id}/edit`}>
                Edit Registration
              </Link>
            )}
            {isSuperAdmin && ["draft", "rejected"].includes(verificationStatus) && (
              <button
                type="button"
                className="button button-outline button-small"
                disabled={Boolean(busyAction)}
                onClick={() => void runWorkflowAction("submit", null, "Hospital submitted for verification.")}
              >
                {busyAction === "submit" ? "Submitting…" : "Submit for Verification"}
              </button>
            )}
            {isSuperAdmin && ["pending_verification", "draft", "rejected"].includes(verificationStatus) && (
              <button
                type="button"
                className="button button-primary button-small"
                disabled={Boolean(busyAction)}
                onClick={() => void runWorkflowAction("approve", {}, "Hospital approved and activated on MediBook.")}
              >
                {busyAction === "approve" ? "Approving…" : "Approve"}
              </button>
            )}
            {isSuperAdmin && ["pending_verification", "draft", "approved"].includes(verificationStatus) && (
              <button
                type="button"
                className="button button-outline button-small hospital-action-danger"
                disabled={Boolean(busyAction)}
                onClick={() => setDecisionModal({ mode: "reject", reason: "" })}
              >
                Reject
              </button>
            )}
            {isSuperAdmin && verificationStatus === "approved" && (
              <button
                type="button"
                className="button button-outline button-small hospital-action-warning"
                disabled={Boolean(busyAction)}
                onClick={() => setDecisionModal({ mode: "suspend", reason: "" })}
              >
                Suspend
              </button>
            )}
            {isSuperAdmin && (verificationStatus === "suspended" || (verificationStatus === "approved" && !hospital.isActive)) && (
              <button
                type="button"
                className="button button-primary button-small"
                disabled={Boolean(busyAction)}
                onClick={() => void runWorkflowAction("activate", null, "Hospital activated on MediBook.")}
              >
                {busyAction === "activate" ? "Activating…" : "Activate"}
              </button>
            )}
          </div>
        </div>

        {verificationStatus === "rejected" && hospital.rejectionReason && (
          <div className="hospital-status-callout callout-rejected" role="note">
            <strong>Rejection Reason:</strong> {hospital.rejectionReason}
          </div>
        )}
        {verificationStatus === "suspended" && hospital.suspensionReason && (
          <div className="hospital-status-callout callout-suspended" role="note">
            <strong>Suspension Reason:</strong> {hospital.suspensionReason}
          </div>
        )}
      </header>

      <nav className="hospital-details-tabs" aria-label="Hospital details sections">
        {visibleTabs.map((tab) => (
          <button
            type="button"
            key={tab.id}
            className={`hospital-details-tab${activeTab === tab.id ? " active" : ""}`}
            onClick={() => setActiveTab(tab.id)}
            aria-current={activeTab === tab.id ? "page" : undefined}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {activeTab === "overview" && (
        <section className="hospital-tab-panel">
          <div className="hospital-kpi-row">
            <div className="hospital-kpi-card">
              <span>Registered Bed Capacity</span>
              <strong className="tabular-nums">{capacity.totalBedCapacity ?? 0}</strong>
              <small>Licensed capacity (Registration)</small>
            </div>
            <div className="hospital-kpi-card">
              <span>Live Available Beds</span>
              <strong className="tabular-nums">{bedSummary.availableBeds ?? 0}</strong>
              <small className="tabular-nums">Out of {bedSummary.totalBeds ?? 0} tracked in Bed Management</small>
            </div>
            <div className="hospital-kpi-card">
              <span>Departments & Doctors</span>
              <strong className="tabular-nums">{departments.length} / {doctors.length}</strong>
              <small>Active departments / linked doctors</small>
            </div>
            <div className="hospital-kpi-card">
              <span>Verification Documents</span>
              <strong className="tabular-nums">{isSuperAdmin ? (hospital.documents?.length || 0) : "Restricted"}</strong>
              <small>{isSuperAdmin ? "Private compliance records" : "Super Admin view only"}</small>
            </div>
          </div>

          <div className="hospital-overview-grid">
            <div className="staff-card">
              <h3>About Facility</h3>
              <p className="hospital-overview-description">
                {hospital.description || "No description has been provided for this hospital yet."}
              </p>
              <dl className="hospital-detail-kv">
                <div><dt>Registration Number</dt><dd className="tabular-nums">{hospital.registrationNumber || "Not set"}</dd></div>
                <div><dt>Established Year</dt><dd className="tabular-nums">{hospital.establishedYear || "Not listed"}</dd></div>
                <div><dt>Working Hours</dt><dd>{hospital.workingHours || "Not configured"}</dd></div>
                <div><dt>Emergency Department</dt><dd>{schedule.emergencyAvailability || hospital.hasEmergencyDepartment ? "24/7 Emergency Active" : "Not configured"}</dd></div>
              </dl>
            </div>

            <div className="staff-card">
              <h3>Workflow & Compliance Timeline</h3>
              <dl className="hospital-detail-kv">
                <div><dt>Current Status</dt><dd>{HOSPITAL_VERIFICATION_STATUS_LABELS[verificationStatus] || verificationStatus}</dd></div>
                <div><dt>Created At</dt><dd>{formatDate(hospital.createdAt)}</dd></div>
                <div><dt>Submitted For Review</dt><dd>{formatDate(hospital.submittedAt)}</dd></div>
                <div><dt>Approved At</dt><dd>{formatDate(hospital.approvedAt)}</dd></div>
                <div><dt>Hospital Admins</dt><dd className="tabular-nums">{hospitalAdmins.length} account(s)</dd></div>
              </dl>
              {isSuperAdmin && verificationStatus === "approved" && hospitalAdmins.length === 0 && (
                <div className="hospital-next-step-banner">
                  <strong>Next Step: Invite Hospital Admin</strong>
                  <p>This hospital is approved. Switch to the Hospital Admins tab to send an activation invite.</p>
                  <button type="button" className="button button-primary button-small" onClick={() => setActiveTab("admins")}>
                    Invite Hospital Admin
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {activeTab === "basic" && (
        <section className="hospital-tab-panel">
          <div className="staff-card">
            <h3>Basic Hospital Information</h3>
            <dl className="hospital-detail-kv-grid">
              <div><dt>Hospital Full Name</dt><dd>{hospital.hospitalName || hospital.name}</dd></div>
              <div><dt>Hospital Short Name</dt><dd>{hospital.shortName || "—"}</dd></div>
              <div><dt>Hospital Type</dt><dd>{HOSPITAL_TYPE_LABELS[hospital.hospitalType] || hospital.hospitalType || "—"}</dd></div>
              <div><dt>Hospital Ownership</dt><dd>{HOSPITAL_OWNERSHIP_LABELS[hospital.ownership] || hospital.ownership || "—"}</dd></div>
              <div><dt>Registration Number</dt><dd className="tabular-nums">{hospital.registrationNumber || "—"}</dd></div>
              <div><dt>Established Year</dt><dd className="tabular-nums">{hospital.establishedYear || "—"}</dd></div>
              <div className="kv-wide"><dt>Description</dt><dd>{hospital.description || "—"}</dd></div>
            </dl>
            <div className="hospital-media-pair">
              <div className="hospital-media-card">
                <span>Hospital Logo</span>
                {(hospital.logo || hospital.image) ? (
                  <img src={hospital.logo || hospital.image} alt="Hospital logo" />
                ) : (
                  <div className="hospital-media-placeholder">No logo uploaded</div>
                )}
              </div>
              <div className="hospital-media-card cover">
                <span>Hospital Cover Image</span>
                {hospital.coverImage ? (
                  <img src={hospital.coverImage} alt="Hospital cover" />
                ) : (
                  <div className="hospital-media-placeholder">No cover image uploaded</div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {activeTab === "contact" && (
        <section className="hospital-tab-panel">
          <div className="hospital-overview-grid">
            <div className="staff-card">
              <h3>Hospital Address</h3>
              <dl className="hospital-detail-kv">
                <div><dt>Full Address</dt><dd>{fullAddress || "Not provided"}</dd></div>
                <div><dt>Landmark</dt><dd>{address.landmark || "—"}</dd></div>
                <div><dt>City / District</dt><dd>{[address.city, address.district].filter(Boolean).join(" / ") || "—"}</dd></div>
                <div><dt>State / PIN Code</dt><dd>{[address.state || address.region, address.pinCode || address.postalCode].filter(Boolean).join(" — ") || "—"}</dd></div>
                <div><dt>Country</dt><dd>{address.country || "—"}</dd></div>
                <div>
                  <dt>Google Maps Location</dt>
                  <dd>
                    {address.googleMapsLocation ? (
                      <a href={address.googleMapsLocation} target="_blank" rel="noreferrer" className="hospital-external-link">
                        Open Maps Pin ↗
                      </a>
                    ) : "—"}
                  </dd>
                </div>
                {Number.isFinite(hospital.location?.latitude) && (
                  <div>
                    <dt>Coordinates</dt>
                    <dd className="tabular-nums">{hospital.location.latitude}, {hospital.location.longitude}</dd>
                  </div>
                )}
              </dl>
            </div>

            <div className="staff-card">
              <h3>Contact Information</h3>
              <dl className="hospital-detail-kv">
                <div><dt>Official Phone</dt><dd className="tabular-nums">{contact.officialPhone || hospital.phone || "—"}</dd></div>
                <div><dt>Alternative Phone</dt><dd className="tabular-nums">{contact.alternativePhone || "—"}</dd></div>
                <div><dt>Official Email</dt><dd>{contact.officialEmail || hospital.email || "—"}</dd></div>
                <div>
                  <dt>Website URL</dt>
                  <dd>
                    {contact.websiteUrl ? (
                      <a href={contact.websiteUrl} target="_blank" rel="noreferrer" className="hospital-external-link">
                        {contact.websiteUrl} ↗
                      </a>
                    ) : "—"}
                  </dd>
                </div>
                <div><dt>Emergency Contact</dt><dd className="tabular-nums">{contact.emergencyContactNumber || hospital.emergencyPhone || "—"}</dd></div>
                <div><dt>Fax Number</dt><dd className="tabular-nums">{contact.faxNumber || "—"}</dd></div>
              </dl>
            </div>
          </div>
        </section>
      )}

      {activeTab === "departments" && (
        <section className="hospital-tab-panel">
          <div className="staff-card">
            <div className="hospital-tab-header">
              <div>
                <h3>Departments ({departments.length})</h3>
                <p>Clinical departments linked to this hospital in MediBook.</p>
              </div>
              <Link className="button button-outline button-small" to={`/admin/departments?hospitalId=${encodeURIComponent(hospital._id)}`}>
                Manage Departments
              </Link>
            </div>
            {departments.length ? (
              <div className="hospital-admin-table-wrap">
                <table className="hospital-admin-table">
                  <thead><tr><th>Department</th><th>Description</th><th>Status</th></tr></thead>
                  <tbody>
                    {departments.map((dept) => (
                      <tr key={dept._id}>
                        <td><strong>{dept.name}</strong></td>
                        <td>{dept.description || "—"}</td>
                        <td><span className={`hospital-status-badge ${dept.isActive !== false ? "active" : "inactive"}`}>{dept.isActive !== false ? "Active" : "Inactive"}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="hospital-empty-copy">No departments have been added for this hospital yet.</p>
            )}
          </div>
        </section>
      )}

      {activeTab === "doctors" && (
        <section className="hospital-tab-panel">
          <div className="staff-card">
            <div className="hospital-tab-header">
              <div>
                <h3>Doctors ({doctors.length})</h3>
                <p>Clinicians registered under this hospital.</p>
              </div>
              <Link className="button button-outline button-small" to="/admin/doctors">Manage Doctors</Link>
            </div>
            {doctors.length ? (
              <div className="hospital-admin-table-wrap">
                <table className="hospital-admin-table">
                  <thead><tr><th>Doctor</th><th>Speciality</th><th>Department</th><th>Approval</th><th>Active</th></tr></thead>
                  <tbody>
                    {doctors.map((doc) => (
                      <tr key={doc._id}>
                        <td><strong>{doc.name}</strong><small className="hospital-subtext">{doc.degree || ""}</small></td>
                        <td>{doc.speciality || "—"}</td>
                        <td>{doc.department?.name || "—"}</td>
                        <td><span className={`hospital-verification-badge ${doc.approvalStatus === "approved" ? "verified" : "unverified"}`}>{doc.approvalStatus || "pending"}</span></td>
                        <td><span className={`hospital-status-badge ${doc.isActive ? "active" : "inactive"}`}>{doc.isActive ? "Active" : "Inactive"}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="hospital-empty-copy">No doctors are assigned to this hospital yet.</p>
            )}
          </div>
        </section>
      )}

      {activeTab === "capacity" && (
        <section className="hospital-tab-panel">
          <div className="hospital-reg-info-callout" role="note">
            <strong>Live Availability Tracked Independently in Bed Management</strong>
            <p>Registered infrastructure counts below reflect licensed capacity from registration. Actual live bed occupancy, cleaning, maintenance, and availability are managed separately in Bed Management and Room Management.</p>
          </div>
          <div className="hospital-overview-grid">
            <div className="staff-card">
              <h3>Registered Hospital Capacity</h3>
              <dl className="hospital-detail-kv-grid tabular-nums">
                <div><dt>Total Bed Capacity</dt><dd>{capacity.totalBedCapacity ?? 0}</dd></div>
                <div><dt>General Ward Beds</dt><dd>{capacity.generalWardBeds ?? 0}</dd></div>
                <div><dt>Private Room Beds</dt><dd>{capacity.privateRoomBeds ?? 0}</dd></div>
                <div><dt>Semi-Private Room Beds</dt><dd>{capacity.semiPrivateRoomBeds ?? 0}</dd></div>
                <div><dt>ICU Beds</dt><dd>{capacity.icuBeds ?? 0}</dd></div>
                <div><dt>Emergency Beds</dt><dd>{capacity.emergencyBeds ?? 0}</dd></div>
                <div><dt>Operation Theatres</dt><dd>{capacity.operationTheatres ?? 0}</dd></div>
                <div><dt>Rooms</dt><dd>{capacity.rooms ?? 0}</dd></div>
                <div><dt>Departments</dt><dd>{capacity.departments ?? 0}</dd></div>
                <div><dt>Doctors</dt><dd>{capacity.doctors ?? 0}</dd></div>
              </dl>
            </div>

            <div className="staff-card">
              <div className="hospital-tab-header">
                <div>
                  <h3>Live Bed & Room Inventory</h3>
                  <p>Real-time operational inventory from Bed Management.</p>
                </div>
                <Link className="button button-outline button-small" to="/admin/beds">Open Bed Management</Link>
              </div>
              <dl className="hospital-detail-kv-grid tabular-nums">
                <div><dt>Tracked Beds</dt><dd>{bedSummary.totalBeds ?? 0}</dd></div>
                <div><dt>Available Now</dt><dd>{bedSummary.availableBeds ?? 0}</dd></div>
                <div><dt>Occupied</dt><dd>{bedSummary.occupiedBeds ?? 0}</dd></div>
                <div><dt>Reserved</dt><dd>{bedSummary.reservedBeds ?? 0}</dd></div>
                <div><dt>Cleaning / Maint.</dt><dd>{(bedSummary.cleaningBeds ?? 0) + (bedSummary.maintenanceBeds ?? 0)}</dd></div>
                <div><dt>Active Rooms</dt><dd>{bedSummary.activeRoomsCount ?? 0} / {rooms.length}</dd></div>
              </dl>
            </div>
          </div>
        </section>
      )}

      {activeTab === "facilities" && (
        <section className="hospital-tab-panel">
          <div className="staff-card">
            <h3>Facilities & Working Hours</h3>
            <div className="hospital-facilities-badge-grid">
              {HOSPITAL_FACILITIES.map((facility) => {
                const available = (hospital.facilities || []).includes(facility);
                return (
                  <div key={facility} className={`hospital-facility-status-item${available ? " available" : ""}`}>
                    <span className="facility-dot" aria-hidden="true">{available ? "✓" : "—"}</span>
                    <span>{facility}</span>
                  </div>
                );
              })}
            </div>
            <div className="hospital-working-hours-panel">
              <h4>Working Hours & Emergency Coverage</h4>
              <dl className="hospital-detail-kv">
                <div><dt>24/7 Service</dt><dd>{schedule.is24x7 ? "Enabled (24/7 Continuous)" : "Scheduled Hours"}</dd></div>
                {!schedule.is24x7 && (
                  <div><dt>Operating Hours</dt><dd className="tabular-nums">{schedule.openingTime || "—"} – {schedule.closingTime || "—"}</dd></div>
                )}
                <div><dt>Emergency Availability</dt><dd>{schedule.emergencyAvailability || hospital.hasEmergencyDepartment ? "24/7 Emergency Services" : "Not configured"}</dd></div>
                <div><dt>Weekly Holidays</dt><dd>{schedule.weeklyHolidays?.length ? schedule.weeklyHolidays.join(", ") : "Open all week"}</dd></div>
              </dl>
            </div>
          </div>
        </section>
      )}

      {activeTab === "documents" && isSuperAdmin && (
        <section className="hospital-tab-panel">
          <div className="staff-card">
            <div className="hospital-tab-header">
              <div>
                <h3>Protected Hospital Documents</h3>
                <p>Verification certificates are stored in isolated private storage and served only via authenticated Super Admin requests.</p>
              </div>
            </div>
            <div className="hospital-doc-slots">
              {HOSPITAL_DOCUMENT_SLOTS.map((slot) => {
                const docs = (hospital.documents || []).filter((doc) => doc.docType === slot.docType);
                const busy = uploadingSlot === slot.docType;
                return (
                  <div key={slot.docType} className="hospital-doc-slot">
                    <div className="hospital-doc-slot-head">
                      <div>
                        <h4>{slot.label}</h4>
                        <p>{slot.description}</p>
                      </div>
                      <label className="button button-outline button-small hospital-doc-upload-btn">
                        {busy ? "Uploading…" : "Upload PDF/JPG/PNG"}
                        <input
                          type="file"
                          accept=".pdf,application/pdf,image/jpeg,image/png"
                          multiple={slot.multiple}
                          disabled={busy}
                          onChange={(e) => void handleUploadDocument(slot, e)}
                        />
                      </label>
                    </div>
                    {docs.length > 0 ? (
                      <ul className="hospital-doc-file-list">
                        {docs.map((doc) => (
                          <li key={doc._id} className="hospital-doc-file-item">
                            <div className="hospital-doc-file-meta">
                              <span className="hospital-doc-kind">{doc.mimeType === "application/pdf" ? "PDF" : "IMG"}</span>
                              <div>
                                <strong>{doc.originalName}</strong>
                                <small className="tabular-nums">{formatBytes(doc.bytes)} · Uploaded {formatDate(doc.uploadedAt)}</small>
                              </div>
                            </div>
                            <div className="hospital-doc-file-actions">
                              <button type="button" className="subtle-button" onClick={() => void openDocumentPreview(doc)}>Preview</button>
                              <button
                                type="button"
                                className="subtle-button"
                                onClick={() => void downloadFile(`/admin/hospitals/${hospitalId}/documents/${doc._id}?download=1`, doc.originalName)}
                              >
                                Download
                              </button>
                              <button type="button" className="subtle-button hospital-delete-action" onClick={() => void handleDeleteDocument(doc._id)}>
                                Remove
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="hospital-empty-doc-note">No file uploaded for this slot yet.</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {activeTab === "admins" && (
        <section className="hospital-tab-panel">
          <div className="hospital-overview-grid">
            <div className="staff-card">
              <h3>Assigned Hospital Admins ({hospitalAdmins.length})</h3>
              {hospitalAdmins.length ? (
                <div className="hospital-admin-table-wrap">
                  <table className="hospital-admin-table">
                    <thead><tr><th>Name</th><th>Email</th><th>Status</th><th>Invited / Activated</th>{isSuperAdmin && <th />}</tr></thead>
                    <tbody>
                      {hospitalAdmins.map((admin) => (
                        <tr key={admin._id}>
                          <td><strong>{admin.name}</strong><small className="hospital-subtext tabular-nums">{admin.phone || "—"}</small></td>
                          <td>{admin.email}</td>
                          <td>
                            <span className={`hospital-status-badge ${admin.accountStatus === "active" && admin.isActive ? "active" : "inactive"}`}>
                              {admin.accountStatus === "active" && admin.isActive ? "Active" : "Pending Activation"}
                            </span>
                          </td>
                          <td className="tabular-nums">{admin.activatedAt ? `Active ${formatDate(admin.activatedAt)}` : `Invited ${formatDate(admin.invitedAt)}`}</td>
                          {isSuperAdmin && (
                            <td>
                              {admin.accountStatus !== "active" && (
                                <button type="button" className="subtle-button" onClick={() => void handleResendInvite(admin._id)}>
                                  Resend Invite
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="hospital-empty-copy">No Hospital Admin accounts have been created for this hospital yet.</p>
              )}
            </div>

            {isSuperAdmin && (
              <div className="staff-card">
                <h3>Invite Hospital Admin</h3>
                {verificationStatus !== "approved" ? (
                  <div className="hospital-reg-info-callout">
                    <strong>Approval Required Before Invitation</strong>
                    <p>Approve this hospital registration first before creating or inviting a Hospital Admin account.</p>
                  </div>
                ) : (
                  <form className="hospital-invite-form" onSubmit={handleInviteAdmin}>
                    <p className="hospital-invite-help">
                      Send an activation invitation so the appointed Hospital Admin can set a password and activate this hospital portal.
                    </p>
                    <label>
                      <span>Admin Full Name <abbr title="Required">*</abbr></span>
                      <input
                        value={inviteForm.name}
                        onChange={(e) => setInviteForm({ ...inviteForm, name: e.target.value })}
                        placeholder="e.g. Dr. Kavita Rao"
                        minLength={2}
                        maxLength={80}
                        required
                      />
                    </label>
                    <label>
                      <span>Official Email Address <abbr title="Required">*</abbr></span>
                      <input
                        type="email"
                        value={inviteForm.email}
                        onChange={(e) => setInviteForm({ ...inviteForm, email: e.target.value })}
                        placeholder="kavita.rao@hospital.org"
                        required
                      />
                    </label>
                    <label>
                      <span>Phone Number (Optional)</span>
                      <input
                        type="tel"
                        value={inviteForm.phone}
                        onChange={(e) => setInviteForm({ ...inviteForm, phone: e.target.value })}
                        placeholder="+91 98450 11223"
                      />
                    </label>
                    <button type="submit" className="button button-primary" disabled={inviting}>
                      {inviting ? "Creating Invite…" : "Create Activation Invitation"}
                    </button>
                  </form>
                )}

                {latestActivationLink && (
                  <div className="hospital-activation-link-box" role="status">
                    <strong>Hospital Admin Activation Link</strong>
                    <p>Share this one-time activation link with the invited Hospital Admin (valid for 72 hours):</p>
                    <div className="hospital-activation-link-row">
                      <input type="text" readOnly value={latestActivationLink} aria-label="Activation link" />
                      <button type="button" className="button button-outline button-small" onClick={() => void copyActivationLink()}>
                        {copiedLink ? "Copied ✓" : "Copy"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {activeTab === "activity" && (
        <section className="hospital-tab-panel">
          <div className="staff-card">
            <h3>Activity & Audit History ({activityHistory.length})</h3>
            {activityHistory.length ? (
              <ul className="hospital-activity-list">
                {activityHistory.map((item) => (
                  <li key={item.id} className="hospital-activity-item">
                    <div className="hospital-activity-dot" aria-hidden="true" />
                    <div className="hospital-activity-content">
                      <div className="hospital-activity-head">
                        <strong>{ACTION_LABELS[item.action] || item.action}</strong>
                        <span className="tabular-nums">{formatDate(item.createdAt)}</span>
                      </div>
                      <small>
                        {item.actor ? `${item.actor.name} (${item.actor.role})` : "System"}
                        {item.metadata?.reason ? ` · Reason: ${item.metadata.reason}` : ""}
                        {item.metadata?.invitedEmail ? ` · Invited: ${item.metadata.invitedEmail}` : ""}
                        {item.metadata?.title ? ` · Document: ${item.metadata.title}` : ""}
                      </small>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hospital-empty-copy">No audit events recorded for this hospital yet.</p>
            )}
          </div>
        </section>
      )}

      {decisionModal && (
        <div className="hospital-doc-preview-backdrop" role="dialog" aria-modal="true" aria-labelledby="decision-modal-title">
          <div className="hospital-decision-modal">
            <div className="hospital-doc-preview-head">
              <div>
                <h3 id="decision-modal-title">
                  {decisionModal.mode === "reject" ? "Reject Hospital Registration" : "Suspend Hospital"}
                </h3>
                <small>{hospital.hospitalName || hospital.name}</small>
              </div>
              <button type="button" className="hospital-dialog-close" onClick={() => setDecisionModal(null)} aria-label="Close modal">×</button>
            </div>
            <form
              className="hospital-decision-form"
              onSubmit={(e) => {
                e.preventDefault();
                if (!decisionModal.reason.trim() || decisionModal.reason.trim().length < 3) {
                  setError("Provide a reason of at least 3 characters.");
                  return;
                }
                void runWorkflowAction(
                  decisionModal.mode,
                  { reason: decisionModal.reason.trim() },
                  decisionModal.mode === "reject"
                    ? "Hospital registration rejected."
                    : "Hospital suspended.",
                );
              }}
            >
              <label>
                <span>{decisionModal.mode === "reject" ? "Rejection Reason" : "Suspension Reason"} <abbr title="Required">*</abbr></span>
                <textarea
                  rows={4}
                  minLength={3}
                  maxLength={1000}
                  required
                  value={decisionModal.reason}
                  onChange={(e) => setDecisionModal({ ...decisionModal, reason: e.target.value })}
                  placeholder={decisionModal.mode === "reject"
                    ? "Explain what needs to be corrected before resubmission..."
                    : "Document why this hospital is temporarily suspended..."}
                />
              </label>
              <div className="hospital-decision-actions">
                <button type="button" className="button button-outline" onClick={() => setDecisionModal(null)}>Cancel</button>
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={Boolean(busyAction)}
                >
                  {busyAction ? "Processing…" : decisionModal.mode === "reject" ? "Confirm Rejection" : "Confirm Suspension"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {previewModal && (
        <div className="hospital-doc-preview-backdrop" role="dialog" aria-modal="true" aria-labelledby="detail-doc-preview-title">
          <div className="hospital-doc-preview-modal">
            <div className="hospital-doc-preview-head">
              <div>
                <h3 id="detail-doc-preview-title">{previewModal.title}</h3>
                <small>{previewModal.originalName}</small>
              </div>
              <button type="button" className="hospital-dialog-close" onClick={closePreview} aria-label="Close document preview">×</button>
            </div>
            <div className="hospital-doc-preview-body">
              {previewModal.mimeType === "application/pdf" ? (
                <iframe title={previewModal.title} src={previewModal.url} />
              ) : (
                <img src={previewModal.url} alt={previewModal.title} />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
