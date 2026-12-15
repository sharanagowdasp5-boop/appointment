import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";
import { isPlatformAdminRole } from "../services/roleRouting";

const roleLabels = {
  hospital_admin: "Hospital Admin",
  nurse: "Nurse",
};

function PermissionMatrix({ resources, actions, permissions, availablePermissions, onToggle, disabled = false }) {
  const allowed = availablePermissions ? new Set(availablePermissions) : null;
  const granted = new Set(permissions);
  return <div className="hospital-admin-table-wrap">
    <table className="hospital-admin-table admin-permissions-table">
      <thead><tr><th>Area</th>{actions.map((action) => <th key={action.key}>{action.label}</th>)}</tr></thead>
      <tbody>{resources.map((resource) => <tr key={resource.key}>
        <th scope="row">{resource.label}</th>
        {actions.map((action) => {
          const permission = `${resource.key}.${action.key}`;
          const isAllowed = !allowed || allowed.has(permission);
          return <td key={permission}>
            <input
              type="checkbox"
              aria-label={`${resource.label}: ${action.label}`}
              checked={granted.has(permission)}
              disabled={disabled || !isAllowed}
              onChange={() => onToggle(permission)}
            />
          </td>;
        })}
      </tr>)}</tbody>
    </table>
  </div>;
}

export default function AdminRolesPermissions() {
  const { user } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const isPlatformAdmin = isPlatformAdminRole(user?.role);
  const [resources, setResources] = useState([]);
  const [actions, setActions] = useState([]);
  const [roles, setRoles] = useState([]);
  const [selectedRole, setSelectedRole] = useState("hospital_admin");
  const [staff, setStaff] = useState([]);
  const [selectedStaffId, setSelectedStaffId] = useState(searchParams.get("user") || "");
  const [staffPermissions, setStaffPermissions] = useState([]);
  const [staffAvailablePermissions, setStaffAvailablePermissions] = useState([]);
  const [hasOverride, setHasOverride] = useState(false);
  const [permissions, setPermissions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const selectedPolicy = useMemo(() => roles.find((item) => item.role === selectedRole), [roles, selectedRole]);
  const selectedStaff = useMemo(() => staff.find((member) => member._id === selectedStaffId), [staff, selectedStaffId]);

  const loadRolePolicies = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await api("/admin/permission-policies");
      setResources(result.resources || []);
      setActions(result.actions || []);
      setRoles(result.roles || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const usersResult = await api("/admin/users");
      const users = (usersResult.users || []).filter((member) => member.role === "nurse");
      setStaff(users);
      setSelectedStaffId((current) => {
        const requested = searchParams.get("user") || current;
        return users.some((member) => member._id === requested) ? requested : users[0]?._id || "";
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    if (isPlatformAdmin) void loadRolePolicies();
    else void loadStaff();
  }, [isPlatformAdmin, loadRolePolicies, loadStaff]);

  useEffect(() => {
    if (selectedPolicy) setPermissions([...selectedPolicy.permissions]);
  }, [selectedPolicy]);

  useEffect(() => {
    if (isPlatformAdmin || !selectedStaffId) return;
    let active = true;
    setLoading(true);
    setError("");
    api(`/admin/users/${selectedStaffId}/permissions`)
      .then((result) => {
        if (!active) return;
        setResources(result.resources || []);
        setActions(result.actions || []);
        setStaffPermissions(result.permissions || []);
        setStaffAvailablePermissions(result.availablePermissions || []);
        setHasOverride(Boolean(result.hasOverride));
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isPlatformAdmin, selectedStaffId]);

  const togglePermission = (permission) => setPermissions((current) =>
    current.includes(permission) ? current.filter((value) => value !== permission) : [...current, permission],
  );
  const toggleStaffPermission = (permission) => setStaffPermissions((current) =>
    current.includes(permission) ? current.filter((value) => value !== permission) : [...current, permission],
  );

  const saveRolePolicy = async () => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await api(`/admin/permission-policies/${selectedRole}`, {
        method: "PUT",
        body: JSON.stringify({ permissions }),
      });
      setRoles((current) => current.map((item) => item.role === selectedRole
        ? { ...item, permissions: result.permissions, isCustomized: true, updatedAt: result.updatedAt }
        : item));
      setNotice(`${roleLabels[selectedRole]} permissions saved.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const saveStaffPermissions = async (reset = false) => {
    if (!selectedStaffId) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await api(`/admin/users/${selectedStaffId}/permissions`, {
        method: "PUT",
        body: JSON.stringify({ permissions: reset ? null : staffPermissions }),
      });
      setStaffPermissions(result.permissions || []);
      setHasOverride(result.hasOverride);
      setNotice(reset ? "Staff member now uses the role defaults." : "Staff permissions saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!isPlatformAdmin && selectedStaffId && searchParams.get("user") !== selectedStaffId) {
      setSearchParams({ user: selectedStaffId }, { replace: true });
    }
  }, [isPlatformAdmin, searchParams, selectedStaffId, setSearchParams]);

  return <div className="admin-module-page admin-permissions-page">
    <div className="admin-permissions-notice">
      <strong>Permissions are enforced by the backend.</strong>
      <span>{isPlatformAdmin
        ? "Configure Hospital Admin and Nurse defaults. Super Admin always retains platform-wide access."
        : "Manage only nurse permissions at your assigned hospital."}</span>
    </div>
    {error && <p className="inline-error" role="alert">{error}</p>}
    {notice && <p className="success-banner" role="status">{notice}</p>}
    {loading && <p className="loading-line">Loading permission settings…</p>}
    {!isPlatformAdmin && <>
      <section className="admin-overview-card">
        <div className="admin-overview-card-heading"><div><h2>Nurse permissions</h2><p>Hospital Admins can only adjust nurse accounts assigned to their hospital.</p></div></div>
        {!staff.length && !loading ? <p className="muted-copy">No nurse accounts are assigned to your hospital yet. Create nurses from the Hospital Staff page.</p> : <>
          <label>Staff member
            <select value={selectedStaffId} onChange={(event) => {
              setSelectedStaffId(event.target.value);
              setSearchParams(event.target.value ? { user: event.target.value } : {}, { replace: true });
            }}>
              {staff.map((member) => <option value={member._id} key={member._id}>{member.name} · {roleLabels[member.role] || member.role}</option>)}
            </select>
          </label>
          {selectedStaff && <p className="muted-copy">{selectedStaff.email} · {hasOverride ? "Custom permissions" : "Role defaults"}</p>}
          {resources.length > 0 && <PermissionMatrix
            resources={resources}
            actions={actions}
            permissions={staffPermissions}
            availablePermissions={staffAvailablePermissions}
            onToggle={toggleStaffPermission}
            disabled={loading || saving}
          />}
          <div className="admin-permissions-actions">
            <button type="button" className="button button-outline" disabled={saving || !hasOverride} onClick={() => void saveStaffPermissions(true)}>Reset to role defaults</button>
            <button type="button" className="button button-primary" disabled={saving || loading || !selectedStaffId} onClick={() => void saveStaffPermissions()}>{saving ? "Saving…" : "Save staff permissions"}</button>
          </div>
        </>}
      </section>
    </>}
    {isPlatformAdmin && <>
      <label>Role
        <select value={selectedRole} onChange={(event) => setSelectedRole(event.target.value)}>
          {roles.map((item) => <option value={item.role} key={item.role}>{roleLabels[item.role] || item.role}</option>)}
        </select>
      </label>
      {selectedPolicy && <p className="muted-copy">{selectedPolicy.isCustomized ? "Customized role policy" : "Built-in default policy"}{selectedPolicy.updatedAt ? ` · Last updated ${new Date(selectedPolicy.updatedAt).toLocaleString()}` : ""}</p>}
      {resources.length > 0 && <PermissionMatrix
        resources={resources}
        actions={actions}
        permissions={permissions}
        availablePermissions={selectedPolicy.availablePermissions}
        onToggle={togglePermission}
        disabled={loading || saving}
      />}
      <div className="admin-permissions-actions">
        <button type="button" className="button button-primary" disabled={saving || loading || !selectedPolicy} onClick={() => void saveRolePolicy()}>{saving ? "Saving…" : "Save role permissions"}</button>
      </div>
    </>}
  </div>;
}
