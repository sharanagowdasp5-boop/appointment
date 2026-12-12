const roles = [
  {
    name: "Super Admin",
    workspace: "Platform dashboard",
    access: "Manage hospitals, teams, appointments, reports, audit activity, and platform settings.",
    boundary: "Platform-wide",
  },
  {
    name: "Hospital Admin",
    workspace: "Assigned hospital",
    access: "Manage the assigned hospital’s profile, departments, doctors, receptionists, appointments, beds, rooms, and reports.",
    boundary: "One assigned hospital; no private clinical record contents",
  },
  {
    name: "Receptionist",
    workspace: "Reception desk",
    access: "Register patients, manage appointments and queues, check patients in, and collect authorized payments.",
    boundary: "Assigned hospital; front-desk data only",
  },
  {
    name: "Doctor",
    workspace: "Doctor workspace",
    access: "Manage personal availability, consultations, prescriptions, and patient records for assigned care relationships.",
    boundary: "Assigned appointments and patients",
  },
  {
    name: "Patient",
    workspace: "Patient dashboard",
    access: "Search care, manage appointments, and view personal records and payment history.",
    boundary: "Own account and records",
  },
];

export default function AdminRolesPermissions() {
  return (
    <div className="admin-module-page admin-permissions-page">
      <div className="admin-permissions-notice">
        <strong>Access is enforced by the backend.</strong>
        <span>This page explains the current role boundaries; it does not change permissions.</span>
      </div>
      <div className="hospital-admin-table-wrap">
        <table className="hospital-admin-table admin-permissions-table">
          <thead><tr><th>Role</th><th>Workspace</th><th>Allowed work</th><th>Data boundary</th></tr></thead>
          <tbody>{roles.map((role) => <tr key={role.name}>
            <th scope="row">{role.name}</th>
            <td>{role.workspace}</td>
            <td>{role.access}</td>
            <td>{role.boundary}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>
  );
}
