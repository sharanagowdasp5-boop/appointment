import { useEffect, useState } from "react";
import { api } from "../api/client";

const pageSize = 25;

function formatTime(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export default function AdminAuditLogs() {
  const [logs, setLogs] = useState([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [action, setAction] = useState("");
  const [filter, setFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (filter) params.set("action", filter);
    setLoading(true);
    setError("");
    api(`/admin/audit-logs?${params}`)
      .then((result) => {
        if (!active) return;
        setLogs(result.logs || []);
        setTotalPages(Math.max(1, result.totalPages || 1));
      })
      .catch((requestError) => {
        if (active) setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [filter, page]);

  return (
    <div className="admin-module-page admin-audit-page">
      <p className="muted-copy">Platform-wide administrative activity. Patient clinical record contents are never included in this log view.</p>
      <form className="hospital-admin-search" onSubmit={(event) => {
        event.preventDefault();
        setPage(1);
        setFilter(action.trim());
      }}>
        <label>
          <span className="sr-only">Filter audit events by action</span>
          <input value={action} onChange={(event) => setAction(event.target.value)} placeholder="Filter by action, e.g. hospital.updated" />
        </label>
        <button className="button button-outline button-small" type="submit">Filter</button>
      </form>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {loading ? <div className="loading-line page-loading">Loading audit logs…</div> : logs.length ? <>
        <div className="hospital-admin-table-wrap">
          <table className="hospital-admin-table">
            <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Resource</th></tr></thead>
            <tbody>{logs.map((entry) => <tr key={entry.id}>
              <td>{formatTime(entry.createdAt)}</td>
              <td>{entry.actor?.name || "Former account"}<small className="audit-actor-email">{entry.actor?.email || entry.actor?.role || "—"}</small></td>
              <td><code>{entry.action}</code></td>
              <td>{entry.resourceType}{entry.resourceId ? <small className="audit-actor-email">{entry.resourceId}</small> : ""}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="hospital-admin-pagination">
          <button className="subtle-button" type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</button>
          <span>Page {page} of {totalPages}</span>
          <button className="subtle-button" type="button" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)}>Next</button>
        </div>
      </> : <p className="muted-copy">No audit activity matches this filter.</p>}
    </div>
  );
}
