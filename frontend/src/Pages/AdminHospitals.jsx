import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";
import {
  HOSPITAL_OWNERSHIP_LABELS,
  HOSPITAL_OWNERSHIP_OPTIONS,
  HOSPITAL_TYPE_LABELS,
  HOSPITAL_TYPE_OPTIONS,
  HOSPITAL_VERIFICATION_STATUSES,
  HOSPITAL_VERIFICATION_STATUS_LABELS,
} from "../constants/hospitals";

const pageSize = 12;

export default function AdminHospitals() {
  const navigate = useNavigate();
  const { user } = useApp();
  const isSuperAdmin = ["staff_admin", "admin", "super_admin"].includes(user?.role);

  const [hospitals, setHospitals] = useState([]);
  const [search, setSearch] = useState("");
  const [ownership, setOwnership] = useState("all");
  const [hospitalType, setHospitalType] = useState("all");
  const [verificationStatus, setVerificationStatus] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("createdAt:desc");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busyHospital, setBusyHospital] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    const [sortBy, sortOrder] = sort.split(":");
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(pageSize),
      sortBy,
      sortOrder,
      status,
      verificationStatus,
      ownership,
      hospitalType,
    });
    if (search.trim()) params.set("search", search.trim());

    setLoading(true);
    setError("");
    try {
      const hospitalData = await api(`/admin/hospitals?${params}`);
      setHospitals(hospitalData.hospitals || []);
      setTotal(hospitalData.total || 0);
      setTotalPages(Math.max(1, hospitalData.totalPages || 1));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [hospitalType, ownership, page, search, sort, status, verificationStatus]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, search ? 250 : 0);
    return () => window.clearTimeout(timer);
  }, [refresh, search]);

  const deactivateHospital = async (hospital) => {
    const title = hospital.hospitalName || hospital.name;
    if (!window.confirm(`Deactivate ${title}? Existing appointment and audit history will be preserved.`)) return;
    setError("");
    setNotice("");
    setBusyHospital(hospital._id);
    try {
      await api(`/admin/hospitals/${hospital._id}`, { method: "DELETE" });
      setNotice(`${title} was deactivated.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyHospital("");
    }
  };

  const hasFilters = Boolean(
    search
    || ownership !== "all"
    || hospitalType !== "all"
    || verificationStatus !== "all"
    || status !== "all",
  );

  return (
    <div className="admin-hospitals-page">
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && (
        <div className="success-banner" role="status">
          <span>✓</span>
          {notice}
          <button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification">×</button>
        </div>
      )}

      <section className="staff-card hospital-listing-card">
        <div className="hospital-listing-heading">
          <div>
            <span className="portal-page-eyebrow">HOSPITAL REGISTRATION & DIRECTORY</span>
            <h2>{isSuperAdmin ? "Hospital registrations & directory" : "Your hospital profile"}</h2>
            <p>{isSuperAdmin
              ? "Register hospitals, verify compliance documents, approve facilities, and invite Hospital Admins."
              : "Review your assigned hospital registration profile and operational overview."}</p>
          </div>
          {isSuperAdmin && (
            <button
              type="button"
              className="button button-primary"
              onClick={() => navigate("/admin/hospitals/new")}
            >
              + Add Hospital
            </button>
          )}
        </div>

        <div className="hospital-listing-filters">
          <label className="hospital-listing-search">Search hospitals
            <input
              value={search}
              onChange={(event) => { setSearch(event.target.value); setPage(1); }}
              placeholder="Name, registration #, city, phone, or email"
            />
          </label>
          <label>Verification status
            <select value={verificationStatus} onChange={(event) => { setVerificationStatus(event.target.value); setPage(1); }}>
              <option value="all">All registration states</option>
              {HOSPITAL_VERIFICATION_STATUSES.map((state) => (
                <option key={state.value} value={state.value}>{state.label}</option>
              ))}
            </select>
          </label>
          <label>Hospital type
            <select value={hospitalType} onChange={(event) => { setHospitalType(event.target.value); setPage(1); }}>
              <option value="all">All types</option>
              {HOSPITAL_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label>Ownership
            <select value={ownership} onChange={(event) => { setOwnership(event.target.value); setPage(1); }}>
              <option value="all">All ownership types</option>
              {HOSPITAL_OWNERSHIP_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label>Platform status
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </label>
          <label>Sort by
            <select value={sort} onChange={(event) => { setSort(event.target.value); setPage(1); }}>
              <option value="createdAt:desc">Recently updated</option>
              <option value="createdAt:asc">Oldest first</option>
              <option value="name:asc">Name A–Z</option>
              <option value="name:desc">Name Z–A</option>
              <option value="ownership:asc">Ownership</option>
            </select>
          </label>
        </div>

        <div className="hospital-listing-summary">
          <span className="tabular-nums">{loading ? "Loading hospitals…" : `${total} hospital${total === 1 ? "" : "s"}`}</span>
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
                <thead>
                  <tr>
                    <th>Hospital</th>
                    <th>Type & Ownership</th>
                    <th>Verification Status</th>
                    <th>Registered Beds</th>
                    <th>Platform</th>
                    <th><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {hospitals.map((hospital) => {
                    const regStatus = hospital.verificationStatus || (hospital.isActive === false ? "suspended" : "approved");
                    const displayName = hospital.hospitalName || hospital.name;
                    const logoUrl = hospital.logo || hospital.image;
                    const regBeds = hospital.capacity?.totalBedCapacity;
                    return (
                      <tr key={hospital._id}>
                        <td>
                          <div className="hospital-admin-identity">
                            {logoUrl
                              ? <img src={logoUrl} alt="" loading="lazy" />
                              : <span aria-hidden="true">{displayName?.slice(0, 1).toUpperCase() || "H"}</span>}
                            <div>
                              <strong>
                                <Link className="hospital-name-link" to={`/admin/hospitals/${hospital._id}`}>
                                  {displayName}
                                </Link>
                              </strong>
                              <small>
                                {[
                                  hospital.registrationNumber ? `Reg #${hospital.registrationNumber}` : null,
                                  [hospital.address?.city, hospital.address?.state || hospital.address?.region].filter(Boolean).join(", ") || "Location not listed",
                                ].filter(Boolean).join(" · ")}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="hospital-type-cell">
                            <span>{HOSPITAL_TYPE_LABELS[hospital.hospitalType] || hospital.hospitalType || "General"}</span>
                            <small>{HOSPITAL_OWNERSHIP_LABELS[hospital.ownership] || hospital.ownership || "—"}</small>
                          </div>
                        </td>
                        <td>
                          <span className={`reg-status-badge status-${regStatus}`}>
                            {HOSPITAL_VERIFICATION_STATUS_LABELS[regStatus] || regStatus}
                          </span>
                        </td>
                        <td className="tabular-nums">
                          {Number.isFinite(regBeds) && regBeds > 0 ? (
                            <strong>{regBeds} beds</strong>
                          ) : (
                            <span className="hospital-unset">Not set</span>
                          )}
                        </td>
                        <td>
                          <span className={`hospital-status-badge ${hospital.isActive === false ? "inactive" : "active"}`}>
                            {hospital.isActive === false ? "Inactive" : "Active"}
                          </span>
                        </td>
                        <td>
                          <div className="hospital-row-actions">
                            <Link className="subtle-button" to={`/admin/hospitals/${hospital._id}`}>
                              Details
                            </Link>
                            {isSuperAdmin && (
                              <Link className="subtle-button" to={`/admin/hospitals/${hospital._id}/edit`}>
                                Edit
                              </Link>
                            )}
                            {isSuperAdmin && hospital.isActive !== false && (
                              <button
                                type="button"
                                className="subtle-button hospital-delete-action"
                                disabled={busyHospital === hospital._id}
                                onClick={() => void deactivateHospital(hospital)}
                              >
                                {busyHospital === hospital._id ? "Deactivating…" : "Deactivate"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="hospital-listing-pagination">
              <span className="tabular-nums">Page {page} of {totalPages}</span>
              <div>
                <button type="button" className="subtle-button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
                <button type="button" className="subtle-button" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</button>
              </div>
            </div>
          </>
        ) : (
          <div className="hospital-listing-empty">
            <span aria-hidden="true">⌂</span>
            <strong>{hasFilters ? "No hospitals match these filters" : "No hospitals have been added"}</strong>
            <p>{hasFilters ? "Adjust the filters or clear your search." : "Register a hospital to start onboarding and verification."}</p>
            {hasFilters ? (
              <button
                type="button"
                className="button button-outline button-small"
                onClick={() => {
                  setSearch("");
                  setOwnership("all");
                  setHospitalType("all");
                  setVerificationStatus("all");
                  setStatus("all");
                  setPage(1);
                }}
              >
                Clear filters
              </button>
            ) : isSuperAdmin && (
              <button
                type="button"
                className="button button-primary button-small"
                onClick={() => navigate("/admin/hospitals/new")}
              >
                + Add Hospital
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
