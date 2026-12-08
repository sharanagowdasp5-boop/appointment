import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";
import { isAdminRole } from "../services/roleRouting";

const emptyFilters = {
  search: "",
  hospital: "",
  department: "",
  ward: "",
  floor: "",
  bedType: "",
  status: "",
};

const statusLabels = {
  available: "Available",
  occupied: "Occupied",
  reserved: "Reserved",
  cleaning: "Cleaning",
  maintenance: "Maintenance",
  blocked: "Blocked",
};

const typeLabels = {
  general: "General",
  icu: "ICU",
  emergency: "Emergency",
  maternity: "Maternity",
  pediatric: "Pediatric",
  isolation: "Isolation",
  other: "Other",
};

function referenceId(value) {
  return String(value?._id || value || "");
}

function BedModal({ bed, hospitals, departments, rooms, saving, error, onClose, onSave }) {
  const isEditing = Boolean(bed);
  const initialHospital = referenceId(bed?.hospital) || hospitals[0]?._id || "";
  const [values, setValues] = useState({
    hospital: initialHospital,
    department: referenceId(bed?.department),
    room: referenceId(bed?.room),
    bedNumber: bed?.bedNumber || "",
    ward: bed?.ward || "",
    floor: bed?.floor || "",
    bedType: bed?.bedType || "general",
    status: bed?.status || "available",
  });
  const closeButton = useRef(null);
  const departmentsForHospital = departments.filter((item) => referenceId(item.hospital) === values.hospital);
  const roomsForHospital = rooms.filter((item) => referenceId(item.hospital) === values.hospital);
  const statusOptions = ["available", "reserved", "cleaning", "maintenance", "blocked"];

  useEffect(() => {
    closeButton.current?.focus();
    const closeOnEscape = (event) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, saving]);

  const submit = (event) => {
    event.preventDefault();
    const selectedRoom = roomsForHospital.find((room) => referenceId(room) === values.room);
    const mappedBedType = {
      general_ward: "general",
      semi_private: "semi_private",
      private_room: "private",
      deluxe_room: "private",
      icu_room: "icu",
      maternity_room: "maternity",
      pediatric_room: "pediatric",
    }[selectedRoom?.roomType];
    const payload = {
      bedNumber: values.bedNumber.trim(),
      ward: values.ward.trim(),
      floor: values.floor.trim(),
      bedType: mappedBedType || values.bedType,
      ...(values.department ? { department: values.department } : {}),
      ...(isEditing ? { room: values.room || null } : values.room ? { room: values.room } : {}),
      ...(bed?.status !== "occupied" ? { status: values.status } : {}),
      ...(!isEditing ? { hospital: values.hospital } : {}),
    };
    onSave(payload);
  };

  return (
    <div className="bed-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section className="bed-modal" role="dialog" aria-modal="true" aria-labelledby="bed-modal-title">
        <div className="bed-modal-heading">
          <div><span className="bed-eyebrow">{isEditing ? "INVENTORY DETAILS" : "NEW INVENTORY"}</span><h2 id="bed-modal-title">{isEditing ? "Edit bed" : "Add bed"}</h2></div>
          <button ref={closeButton} className="bed-icon-button" type="button" onClick={onClose} disabled={saving} aria-label="Close dialog">×</button>
        </div>
        {error && <p className="bed-inline-error" role="alert">{error}</p>}
        <form className="bed-form" onSubmit={submit}>
          <label>Hospital
            <select required disabled={isEditing || saving} value={values.hospital} onChange={(event) => setValues((current) => ({ ...current, hospital: event.target.value, department: "", room: "" }))}>
              <option value="">Select hospital</option>
              {isEditing && !hospitals.some((item) => item._id === values.hospital) && <option value={values.hospital}>{bed.hospital?.name || "Inactive hospital"} · unavailable for new beds</option>}
              {hospitals.map((item) => <option value={item._id} key={item._id}>{item.name}</option>)}
            </select>
          </label>
          <label>Department
            <select disabled={saving} value={values.department} onChange={(event) => setValues((current) => ({ ...current, department: event.target.value }))}>
              <option value="">Not assigned</option>
              {departmentsForHospital.map((item) => <option value={item._id} key={item._id}>{item.name}</option>)}
            </select>
          </label>
          <label>Room
            <select disabled={saving} value={values.room} onChange={(event) => {
              const roomId = event.target.value;
              const room = roomsForHospital.find((item) => referenceId(item) === roomId);
              const bedType = {
                general_ward: "general",
                semi_private: "semi_private",
                private_room: "private",
                deluxe_room: "private",
                icu_room: "icu",
                maternity_room: "maternity",
                pediatric_room: "pediatric",
              }[room?.roomType];
              setValues((current) => ({ ...current, room: roomId, ...(bedType ? { bedType } : {}) }));
            }}>
              <option value="">Not assigned to a room</option>
              {roomsForHospital.map((item) => <option value={referenceId(item)} key={referenceId(item)}>{item.roomNumber} · {item.roomType.replaceAll("_", " ")} · Floor {item.floor}</option>)}
            </select>
          </label>
          <div className="bed-form-grid">
            <label>Bed number<input required maxLength="40" disabled={saving} value={values.bedNumber} onChange={(event) => setValues((current) => ({ ...current, bedNumber: event.target.value }))} /></label>
            <label>Bed type
              <select disabled={saving} value={values.bedType} onChange={(event) => setValues((current) => ({ ...current, bedType: event.target.value }))}>
                {Object.entries(typeLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
              </select>
            </label>
            <label>Ward<input required maxLength="80" disabled={saving} value={values.ward} onChange={(event) => setValues((current) => ({ ...current, ward: event.target.value }))} /></label>
            <label>Floor<input required maxLength="40" disabled={saving} value={values.floor} onChange={(event) => setValues((current) => ({ ...current, floor: event.target.value }))} /></label>
          </div>
          <label>Status
            <select disabled={saving || bed?.status === "occupied"} value={values.status} onChange={(event) => setValues((current) => ({ ...current, status: event.target.value }))}>
              {bed?.status === "occupied" && <option value="occupied">Occupied · discharge to release</option>}
              {statusOptions.map((status) => <option value={status} key={status}>{statusLabels[status]}</option>)}
            </select>
          </label>
          {bed?.status === "occupied" && <p className="bed-form-hint">Use Discharge to make an occupied bed available.</p>}
          <div className="bed-modal-actions">
            <button type="button" className="bed-button bed-button-secondary" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="bed-button bed-button-primary" disabled={saving}>{saving ? "Saving…" : isEditing ? "Save changes" : "Add bed"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function ActionModal({ action, busy, onClose, onConfirm }) {
  const assigning = action.type === "assign";
  return (
    <div className="bed-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="bed-modal bed-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="bed-action-title">
        <div className="bed-modal-heading">
          <div><span className="bed-eyebrow">BED {assigning ? "ASSIGNMENT" : "DISCHARGE"}</span><h2 id="bed-action-title">{assigning ? "Assign this bed?" : "Discharge this bed?"}</h2></div>
          <button className="bed-icon-button" type="button" onClick={onClose} disabled={busy} aria-label="Close dialog">×</button>
        </div>
        <p>{assigning
          ? `${action.bed.bedNumber} will be marked occupied at ${action.bed.hospital?.name || "this hospital"}. Patient details are not stored in bed inventory.`
          : `${action.bed.bedNumber} will be marked available at ${action.bed.hospital?.name || "this hospital"}.`}</p>
        <div className="bed-modal-actions">
          <button type="button" className="bed-button bed-button-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="bed-button bed-button-primary" onClick={onConfirm} disabled={busy}>{busy ? "Updating…" : assigning ? "Confirm assignment" : "Confirm discharge"}</button>
        </div>
      </section>
    </div>
  );
}

export default function BedManagement() {
  const { user } = useApp();
  const canManageBeds = isAdminRole(user?.role);
  const [options, setOptions] = useState({ hospitals: [], departments: [], rooms: [], wards: [], floors: [], bedTypes: [], statuses: [] });
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [snapshot, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [syncState, setSyncState] = useState("syncing");
  const [saving, setSaving] = useState(false);
  const [busyBedId, setBusyBedId] = useState("");
  const [error, setError] = useState("");
  const [optionsError, setOptionsError] = useState("");
  const [modalError, setModalError] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState(null);
  const [pendingAction, setPendingAction] = useState(null);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => { if (value) params.set(key, value); });
    params.set("page", String(page));
    params.set("pageSize", "50");
    return params.toString();
  }, [filters, page]);

  const loadOptions = useCallback(async () => {
    try {
      setOptions(await api("/beds/options"));
      setOptionsError("");
    } catch (requestError) {
      setOptionsError(requestError.message);
    }
  }, []);

  const loadBeds = useCallback(async () => {
    setLoading(true);
    setSyncState("syncing");
    try {
      setSnapshot(await api(`/beds?${queryString}`));
      setError("");
      setSyncState("live");
    } catch (requestError) {
      setError(requestError.message);
      setSyncState("error");
    } finally {
      setLoading(false);
    }
  }, [queryString]);

  useEffect(() => { loadOptions(); }, [loadOptions]);
  useEffect(() => { loadBeds(); }, [loadBeds]);
  useEffect(() => {
    const interval = window.setInterval(() => { loadBeds(); }, 30000);
    return () => window.clearInterval(interval);
  }, [loadBeds]);

  const updateFilter = (key, value) => {
    setFilters((current) => ({ ...current, [key]: value, ...(key === "hospital" ? { department: "" } : {}) }));
    setPage(1);
  };

  const resetFilters = () => {
    setFilters(emptyFilters);
    setPage(1);
  };

  const saveBed = async (payload) => {
    setSaving(true);
    setModalError("");
    try {
      const editing = modal?.mode === "edit";
      const path = editing ? `/beds/${modal.bed._id}` : "/beds";
      await api(path, { method: editing ? "PATCH" : "POST", body: JSON.stringify(payload) });
      setNotice(editing ? "Bed details updated." : "Bed added to inventory.");
      setModal(null);
      await Promise.all([loadBeds(), loadOptions()]);
    } catch (requestError) {
      setModalError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const performAction = async () => {
    const action = pendingAction;
    if (!action) return;
    setBusyBedId(action.bed._id);
    setError("");
    try {
      await api(`/beds/${action.bed._id}/${action.type}`, { method: "POST" });
      setNotice(action.type === "assign" ? "Bed marked occupied." : "Bed discharged and available.");
      setPendingAction(null);
      await loadBeds();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyBedId("");
    }
  };

  const clearNotice = () => setNotice("");
  const selectedHospital = filters.hospital;
  const visibleDepartments = options.departments.filter((department) => !selectedHospital || referenceId(department.hospital) === selectedHospital);
  const hasFilters = Object.values(filters).some(Boolean);
  const total = snapshot?.summary.totalBeds || 0;
  const occupancy = total ? Math.round(snapshot.summary.occupiedBeds / total * 100) : 0;

  return (
    <main className="bed-management-page">
      <header className="bed-page-header">
        <div>
          <span className="bed-eyebrow">HOSPITAL OPERATIONS</span>
          <h1>Smart Bed Availability</h1>
          <p>Manage individual beds, review live status, and keep each hospital’s inventory current.</p>
        </div>
        <div className="bed-header-actions">
          <span className={`bed-live-indicator bed-sync-${syncState}`} role="status"><i /> {syncState === "live" ? "Live inventory" : syncState === "error" ? "Connection issue" : "Syncing inventory"} <small>{snapshot?.generatedAt ? `· Updated ${new Date(snapshot.generatedAt).toLocaleTimeString()}` : ""}</small></span>
          <button type="button" className="bed-button bed-button-secondary" onClick={() => { loadBeds(); loadOptions(); }} disabled={loading}>Refresh</button>
          {canManageBeds && <button type="button" className="bed-button bed-button-primary" onClick={() => { setModalError(""); setModal({ mode: "create" }); }}>+ Add bed</button>}
        </div>
      </header>

      {error && <div className="bed-inline-error bed-page-alert" role="alert">{error}<button type="button" onClick={loadBeds}>Retry</button></div>}
      {optionsError && <div className="bed-inline-error bed-page-alert" role="alert">Filter options could not be loaded: {optionsError}<button type="button" onClick={loadOptions}>Retry options</button></div>}
      {notice && <div className="bed-notice" role="status">{notice}<button type="button" onClick={clearNotice} aria-label="Dismiss message">×</button></div>}

      <section className="bed-summary-grid" aria-label="Bed inventory summary">
        {[
          ["Total beds", snapshot?.summary.totalBeds, "total"],
          ["Available", snapshot?.summary.availableBeds, "available"],
          ["Occupied", snapshot?.summary.occupiedBeds, "occupied"],
          ["Reserved", snapshot?.summary.reservedBeds, "reserved"],
        ].map(([label, value, tone]) => (
          <article className={`bed-summary-card bed-summary-${tone}`} key={label}>
            <span>{label}</span>
            <strong>{loading && !snapshot ? "—" : (value ?? 0).toLocaleString("en-IN")}</strong>
            <small>{tone === "total" ? "Matching inventory" : `Status: ${label.toLowerCase()}`}</small>
          </article>
        ))}
      </section>

      <section className="bed-overview-card" aria-label="Bed availability overview">
        <div className="bed-overview-heading">
          <div><h2>Availability overview</h2><p>Summary reflects the selected filters and current bed records.</p></div>
          <span className="bed-occupancy-label">{occupancy}% occupied</span>
        </div>
        <div className="bed-occupancy-track" role="progressbar" aria-label="Filtered bed occupancy" aria-valuemin="0" aria-valuemax="100" aria-valuenow={occupancy}><span style={{ width: `${occupancy}%` }} /></div>
        <div className="bed-overview-footer">
          <span><i className="bed-legend-available" />Available <strong>{snapshot?.summary.availableBeds ?? "—"}</strong></span>
          <span><i className="bed-legend-occupied" />Occupied <strong>{snapshot?.summary.occupiedBeds ?? "—"}</strong></span>
          <span><i className="bed-legend-reserved" />Reserved <strong>{snapshot?.summary.reservedBeds ?? "—"}</strong></span>
          {canManageBeds && <Link to="/admin#admin-beds">View hospital totals <span aria-hidden="true">→</span></Link>}
        </div>
      </section>

      <section className="bed-inventory-panel">
        <div className="bed-inventory-heading">
          <div><h2>Bed inventory</h2><p>Search and filter live bed records. Assignment and discharge actions are audit logged.</p></div>
          {snapshot && <span className="bed-result-count">{snapshot.total.toLocaleString("en-IN")} beds</span>}
        </div>
        <div className="bed-filter-grid">
          <label className="bed-search-field">Search
            <input type="search" value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} placeholder="Bed number, ward, or floor" />
          </label>
          <label>Hospital
            <select value={filters.hospital} onChange={(event) => updateFilter("hospital", event.target.value)}>
              <option value="">All hospitals</option>
              {options.hospitals.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </label>
          <label>Department
            <select value={filters.department} onChange={(event) => updateFilter("department", event.target.value)}>
              <option value="">All departments</option>
              {visibleDepartments.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>
          </label>
          <label>Ward
            <select value={filters.ward} onChange={(event) => updateFilter("ward", event.target.value)}>
              <option value="">All wards</option>
              {options.wards.map((ward) => <option key={ward} value={ward}>{ward}</option>)}
            </select>
          </label>
          <label>Floor
            <select value={filters.floor} onChange={(event) => updateFilter("floor", event.target.value)}>
              <option value="">All floors</option>
              {options.floors.map((floor) => <option key={floor} value={floor}>{floor}</option>)}
            </select>
          </label>
          <label>Bed type
            <select value={filters.bedType} onChange={(event) => updateFilter("bedType", event.target.value)}>
              <option value="">All types</option>
              {options.bedTypes.map((type) => <option key={type} value={type}>{typeLabels[type] || type}</option>)}
            </select>
          </label>
          <label>Status
            <select value={filters.status} onChange={(event) => updateFilter("status", event.target.value)}>
              <option value="">All statuses</option>
              {options.statuses.map((status) => <option key={status} value={status}>{statusLabels[status] || status}</option>)}
            </select>
          </label>
          <button type="button" className="bed-clear-filters" onClick={resetFilters} disabled={!Object.values(filters).some(Boolean)}>Clear filters</button>
        </div>
        <div className="bed-table-wrap">
          <table className="bed-table">
            <thead><tr><th>Bed</th><th>Hospital / department</th><th>Ward / floor</th><th>Type</th><th>Status</th><th>Last updated</th><th>Actions</th></tr></thead>
            <tbody>
              {snapshot?.beds.map((bed) => (
                <tr key={bed._id}>
                  <td><strong>{bed.bedNumber}</strong></td>
                  <td><span>{bed.hospital?.name || "Hospital"}</span><small>{bed.department?.name || "Department not assigned"}</small></td>
                  <td><span>{bed.ward}</span><small>Floor {bed.floor}</small>{bed.room && <small>Room {bed.room.roomNumber}</small>}</td>
                  <td>{typeLabels[bed.bedType] || bed.bedType}</td>
                  <td><span className={`bed-status-badge bed-status-${bed.status}`}><i />{statusLabels[bed.status] || bed.status}</span></td>
                  <td>{bed.statusUpdatedAt ? new Date(bed.statusUpdatedAt).toLocaleString() : "—"}</td>
                  <td><div className="bed-row-actions">
                    {canManageBeds && <button type="button" className="bed-table-action" onClick={() => { setModalError(""); setModal({ mode: "edit", bed }); }}>Edit</button>}
                    {!bed.admissionBooking && ["available", "reserved"].includes(bed.status) && <button type="button" className="bed-table-action bed-action-assign" disabled={Boolean(busyBedId)} onClick={() => setPendingAction({ type: "assign", bed })}>Assign</button>}
                    {!bed.admissionBooking && bed.status === "occupied" && <button type="button" className="bed-table-action bed-action-discharge" disabled={Boolean(busyBedId)} onClick={() => setPendingAction({ type: "discharge", bed })}>Discharge</button>}
                    {bed.admissionBooking && <span className="bed-table-action">Admission workflow</span>}
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loading && !snapshot?.beds.length && <div className="bed-empty-state">
            <span className="bed-empty-icon" aria-hidden="true">▦</span>
            <h3>{hasFilters ? "No beds match these filters" : "No individual beds recorded yet"}</h3>
            <p>{hasFilters ? "Adjust or clear the filters to see matching inventory." : "Add real bed records to start tracking availability. Existing hospital-level totals are preserved separately."}</p>
            {hasFilters ? <button type="button" className="bed-button bed-button-secondary" onClick={resetFilters}>Clear filters</button> : canManageBeds && <button type="button" className="bed-button bed-button-primary" onClick={() => { setModalError(""); setModal({ mode: "create" }); }}>Add first bed</button>}
          </div>}
          {loading && <div className="bed-table-loading" role="status">Loading bed inventory…</div>}
        </div>
        {snapshot?.totalPages > 1 && <div className="bed-pagination">
          <span>Page {snapshot.page} of {snapshot.totalPages}</span>
          <div><button type="button" className="bed-button bed-button-secondary" disabled={page <= 1 || loading} onClick={() => setPage((current) => current - 1)}>Previous</button><button type="button" className="bed-button bed-button-secondary" disabled={page >= snapshot.totalPages || loading} onClick={() => setPage((current) => current + 1)}>Next</button></div>
        </div>}
      </section>

      <p className="bed-data-footnote">Individual bed records are maintained separately from existing hospital-level bed totals. Receptionists can view, assign, and discharge beds at their assigned hospital; administrators can manage bed details and status.</p>

      {modal && <BedModal
        key={modal.mode === "edit" ? modal.bed._id : "new-bed"}
        bed={modal.mode === "edit" ? modal.bed : null}
        hospitals={options.hospitals}
        departments={options.departments}
        rooms={options.rooms}
        saving={saving}
        error={modalError}
        onClose={() => { if (!saving) setModal(null); }}
        onSave={saveBed}
      />}
      {pendingAction && <ActionModal
        action={pendingAction}
        busy={busyBedId === pendingAction.bed._id}
        onClose={() => { if (!busyBedId) setPendingAction(null); }}
        onConfirm={performAction}
      />}
    </main>
  );
}
