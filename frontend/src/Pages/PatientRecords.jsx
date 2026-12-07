import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { formatPrescriptionContent, parsePrescriptionContent } from "../services/medicalRecords";

const recordTypes = ["all", "prescription", "medical-history", "allergy", "medication", "treatment", "surgery", "lab-result", "scan-report", "discharge-summary", "document", "other", "note"];
const entryTypes = ["medical-history", "allergy", "medication", "treatment", "surgery", "lab-result", "scan-report", "discharge-summary"];
const fileCategories = ["document", "prescription", "medical-history", "lab-result", "scan-report", "allergy", "medication", "treatment", "surgery", "discharge-summary", "other"];
const labels = {
  "medical-history": "Medical history",
  "lab-result": "Lab report",
  "scan-report": "Scan report",
  "discharge-summary": "Discharge summary",
};

function recordCategory(record) {
  return record.recordType === "document" ? record.category || "document" : record.recordType;
}

function labelFor(value) {
  return labels[value] || String(value || "record").replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function getDoctorId(record) {
  return String(record.doctor?.id || record.doctor?._id || record.doctor || "");
}

export default function PatientRecords() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const uploadInput = useRef(null);
  const requestedType = searchParams.get("type") || (location.pathname === "/prescriptions" ? "prescription" : "all");
  const [records, setRecords] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [type, setType] = useState(recordTypes.includes(requestedType) ? requestedType : "all");
  const [search, setSearch] = useState("");
  const [doctorFilter, setDoctorFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [uploadForm, setUploadForm] = useState({ title: "", category: "document", description: "", recordDate: new Date().toISOString().slice(0, 10) });
  const [entryForm, setEntryForm] = useState({ recordType: "medical-history", title: "", content: "", recordDate: new Date().toISOString().slice(0, 10) });
  const [addingEntry, setAddingEntry] = useState(false);
  const [showEntryForm, setShowEntryForm] = useState(false);
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [shareSelections, setShareSelections] = useState({});
  const [busyAction, setBusyAction] = useState("");
  const [preview, setPreview] = useState(null);
  const [printRecord, setPrintRecord] = useState(null);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [recordResponse, doctorResponse] = await Promise.all([
        api("/medical-records"),
        api("/medical-records/share-options"),
      ]);
      setRecords(recordResponse.records || []);
      setDoctors(doctorResponse.doctors || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadRecords(); }, [loadRecords]);
  useEffect(() => {
    setType(recordTypes.includes(requestedType) ? requestedType : "all");
  }, [requestedType]);

  useEffect(() => {
    if (!printRecord) return undefined;
    const finishPrint = () => setPrintRecord(null);
    document.body.classList.add("patient-prescription-print");
    window.addEventListener("afterprint", finishPrint, { once: true });
    const timer = window.setTimeout(() => window.print(), 100);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", finishPrint);
      document.body.classList.remove("patient-prescription-print");
    };
  }, [printRecord]);

  const doctorOptions = useMemo(() => {
    const byId = new Map();
    records.forEach((record) => {
      if (record.doctor?.name) byId.set(getDoctorId(record), record.doctor);
    });
    return [...byId.entries()].filter(([id]) => id).map(([id, doctor]) => ({ id, name: doctor.name, speciality: doctor.speciality }));
  }, [records]);

  const visibleRecords = useMemo(() => records.filter((record) => {
    const category = recordCategory(record);
    const recordDoctor = getDoctorId(record);
    const recordDate = new Date(record.recordDate || record.createdAt);
    const dateKey = Number.isNaN(recordDate.valueOf()) ? "" : recordDate.toISOString().slice(0, 10);
    const matchesType = type === "all" || category === type;
    const matchesDoctor = !doctorFilter || recordDoctor === doctorFilter;
    const matchesDates = (!fromDate || dateKey >= fromDate) && (!toDate || dateKey <= toDate);
    const doctorName = record.doctor?.name || "";
    const haystack = `${record.title} ${record.recordType} ${category} ${record.content} ${doctorName}`.toLowerCase();
    return matchesType && matchesDoctor && matchesDates && haystack.includes(search.trim().toLowerCase());
  }), [doctorFilter, fromDate, records, search, toDate, type]);

  const changeType = (value) => {
    setType(value);
    if (value === "all" && location.pathname === "/prescriptions") {
      navigate("/medical-records", { replace: true });
      return;
    }
    setSearchParams(value === "all" ? {} : { type: value }, { replace: true });
  };

  const uploadReport = async (event) => {
    event.preventDefault();
    if (!selectedFile) {
      setActionError("Choose a PDF, JPEG, or PNG file.");
      return;
    }
    if (selectedFile.size > 5 * 1024 * 1024) {
      setActionError("Choose a file smaller than 5 MB.");
      return;
    }
    setUploading(true);
    setActionError("");
    setNotice("");
    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("title", uploadForm.title || selectedFile.name);
    formData.append("category", uploadForm.category);
    formData.append("description", uploadForm.description);
    formData.append("recordDate", uploadForm.recordDate);
    try {
      await api("/medical-records/upload", { method: "POST", body: formData });
      setSelectedFile(null);
      setUploadForm({ title: "", category: "document", description: "", recordDate: new Date().toISOString().slice(0, 10) });
      if (uploadInput.current) uploadInput.current.value = "";
      setShowUploadForm(false);
      setNotice("Your private file was uploaded securely.");
      await loadRecords();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setUploading(false);
    }
  };

  const addHistoryEntry = async (event) => {
    event.preventDefault();
    setAddingEntry(true);
    setActionError("");
    setNotice("");
    try {
      await api("/medical-records", {
        method: "POST",
        body: JSON.stringify(entryForm),
      });
      setEntryForm({ recordType: "medical-history", title: "", content: "", recordDate: new Date().toISOString().slice(0, 10) });
      setShowEntryForm(false);
      setNotice("Your health-history entry was saved securely.");
      await loadRecords();
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setAddingEntry(false);
    }
  };

  const getFileUrl = async (record, mode) => {
    setActionError("");
    setBusyAction(`${mode}:${record.id}`);
    try {
      const patientId = record.patient?._id || record.patient;
      const query = record.patient ? `?patientId=${encodeURIComponent(patientId)}` : "";
      const result = await api(`/medical-records/${record.id}/${mode}${query}`);
      if (mode === "preview") setPreview({ title: record.title, url: result.previewUrl });
      else window.location.assign(result.downloadUrl);
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusyAction("");
    }
  };

  const deleteFile = async (record) => {
    if (!window.confirm(`Delete "${record.title}" from your private files? This cannot be undone.`)) return;
    setBusyAction(`delete:${record.id}`);
    setActionError("");
    setNotice("");
    try {
      await api(`/medical-records/${record.id}`, { method: "DELETE" });
      setRecords((current) => current.filter((item) => item.id !== record.id));
      setNotice("The file you uploaded was deleted.");
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusyAction("");
    }
  };

  const updateSharing = async (record, doctorId, consent) => {
    if (!doctorId) return;
    setBusyAction(`share:${record.id}:${doctorId}`);
    setActionError("");
    setNotice("");
    try {
      await api(`/medical-records/${record.id}/share`, {
        method: "PATCH",
        body: JSON.stringify({ doctorId, consent }),
      });
      setRecords((current) => current.map((item) => {
        if (item.id !== record.id) return item;
        const sharedWith = new Set((item.sharedWith || []).map(String));
        if (consent) sharedWith.add(String(doctorId));
        else sharedWith.delete(String(doctorId));
        return { ...item, sharedWith: [...sharedWith] };
      }));
      setShareSelections((current) => ({ ...current, [record.id]: "" }));
      setNotice(consent ? "Access granted to the selected doctor." : "The selected doctor’s access was revoked.");
    } catch (requestError) {
      setActionError(requestError.message);
    } finally {
      setBusyAction("");
    }
  };

  const hasFilters = search || type !== "all" || doctorFilter || fromDate || toDate;

  return (
    <div className="patient-records-page">
      <header className="patient-page-heading">
        <span className="patient-eyebrow">PRIVATE CARE INFORMATION</span>
        <h1>{type === "prescription" ? "My prescriptions" : "Medical records"}</h1>
        <p>Review prescriptions and care-team records, organize your history, and control which doctors can access items you share.</p>
      </header>

      <div className="patient-record-actions">
        <button className="button button-outline button-small" type="button" onClick={() => { setShowEntryForm((current) => !current); setShowUploadForm(false); }}>
          {showEntryForm ? "Close health history" : "Add health history"}
        </button>
        {type !== "prescription" && <button className="button button-primary button-small" type="button" onClick={() => { setShowUploadForm((current) => !current); setShowEntryForm(false); }}>
          {showUploadForm ? "Close upload" : "Upload private file"}
        </button>}
      </div>

      {showEntryForm && <form className="patient-record-form" onSubmit={addHistoryEntry}>
        <div className="patient-record-form-heading"><strong>Add personal health history</strong><small>These details are marked as patient-reported and are not a diagnosis.</small></div>
        <div className="patient-record-form-grid">
          <label>Category<select value={entryForm.recordType} onChange={(event) => setEntryForm({ ...entryForm, recordType: event.target.value })}>{entryTypes.map((item) => <option value={item} key={item}>{labelFor(item)}</option>)}</select></label>
          <label>Record date<input type="date" value={entryForm.recordDate} onChange={(event) => setEntryForm({ ...entryForm, recordDate: event.target.value })} required /></label>
          <label className="patient-record-form-wide">Title<input value={entryForm.title} onChange={(event) => setEntryForm({ ...entryForm, title: event.target.value })} minLength="2" maxLength="160" required /></label>
          <label className="patient-record-form-wide">Details<textarea value={entryForm.content} onChange={(event) => setEntryForm({ ...entryForm, content: event.target.value })} maxLength="10000" rows="3" required /></label>
        </div>
        <button className="button button-primary button-small" disabled={addingEntry}>{addingEntry ? "Saving securely…" : "Save history"}</button>
      </form>}

      {showUploadForm && <form className="patient-record-form patient-report-upload" onSubmit={uploadReport}>
        <div className="patient-record-form-heading"><strong>Upload a private medical file</strong><small>PDF, JPEG, or PNG · up to 5 MB · encrypted metadata and authenticated private storage</small></div>
        <div className="patient-record-form-grid">
          <label>Title<input value={uploadForm.title} onChange={(event) => setUploadForm({ ...uploadForm, title: event.target.value })} maxLength="160" placeholder={selectedFile?.name || "e.g. Blood test results"} /></label>
          <label>Category<select value={uploadForm.category} onChange={(event) => setUploadForm({ ...uploadForm, category: event.target.value })}>{fileCategories.map((item) => <option value={item} key={item}>{labelFor(item)}</option>)}</select></label>
          <label>Document date<input type="date" value={uploadForm.recordDate} onChange={(event) => setUploadForm({ ...uploadForm, recordDate: event.target.value })} required /></label>
          <label className="patient-record-form-wide">Description (optional)<textarea value={uploadForm.description} onChange={(event) => setUploadForm({ ...uploadForm, description: event.target.value })} maxLength="10000" rows="2" /></label>
          <label className="patient-record-form-wide">File<input ref={uploadInput} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" aria-label="Choose a medical file" onChange={(event) => { setSelectedFile(event.target.files?.[0] || null); setActionError(""); }} required /></label>
        </div>
        <button className="button button-primary button-small" type="submit" disabled={uploading || !selectedFile}>{uploading ? "Uploading securely…" : "Upload file"}</button>
      </form>}

      {actionError && <div className="inline-error error-banner" role="alert">{actionError}</div>}
      {notice && <div className="patient-record-notice" role="status">{notice}</div>}

      <div className="patient-record-toolbar">
        <label className="patient-directory-search"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search title, details, or doctor" aria-label="Search medical records" /></label>
        <label className="patient-filter-select"><span className="sr-only">Filter record type</span><select value={type} onChange={(event) => changeType(event.target.value)}>{recordTypes.map((item) => <option key={item} value={item}>{item === "all" ? "All categories" : labelFor(item)}</option>)}</select></label>
        <label className="patient-filter-select"><span className="sr-only">Filter by doctor</span><select value={doctorFilter} onChange={(event) => setDoctorFilter(event.target.value)}><option value="">All doctors</option>{doctorOptions.map((doctor) => <option value={doctor.id} key={doctor.id}>{doctor.name}</option>)}</select></label>
        <label className="patient-record-date-filter">From<input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} aria-label="Records from date" /></label>
        <label className="patient-record-date-filter">To<input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} aria-label="Records through date" /></label>
      </div>

      {error && <div className="inline-error error-banner" role="alert">{error}<button className="text-link" type="button" onClick={() => void loadRecords()}>Retry</button></div>}
      <p className="patient-record-count">{loading ? "Loading records…" : `${visibleRecords.length} record${visibleRecords.length === 1 ? "" : "s"}`}</p>
      {loading ? <div className="patient-record-skeletons"><i /><i /><i /></div> : visibleRecords.length ? (
        <div className="patient-record-list">
          {visibleRecords.map((record) => {
            const category = recordCategory(record);
            const sharedWith = (record.sharedWith || []).map(String);
            const prescription = record.recordType === "prescription" ? parsePrescriptionContent(record.content) : null;
            const doctor = record.doctor?.name ? record.doctor : null;
            const canDelete = record.recordType === "document" && record.createdByPatient;
            return <details className="patient-record-card" key={record.id}>
              <summary><span className={`patient-record-icon record-${record.recordType}`}>{record.recordType === "prescription" ? "℞" : "▤"}</span><span className="patient-record-title"><strong>{record.title}</strong><small>{labelFor(category)} · {new Date(record.recordDate || record.createdAt).toLocaleDateString()}{doctor ? ` · ${doctor.name}` : ""}</small></span><span className="patient-record-open">View details <b aria-hidden="true">⌄</b></span></summary>
              <div className="patient-record-content">
                {record.recordType === "prescription" && doctor && <p className="patient-record-doctor">Prescribed by {doctor.name}{doctor.speciality ? ` · ${doctor.speciality}` : ""}</p>}
                {prescription ? <div className="patient-prescription-details">
                  {prescription.diagnosis && <p><strong>Diagnosis</strong>{prescription.diagnosis}</p>}
                  <div className="patient-prescription-medicines">{(prescription.medicines || []).map((medicine, index) => <article key={`${medicine.name}-${index}`}><strong>{medicine.name}</strong><span>{medicine.dosage} · {medicine.frequency} · {medicine.duration}</span></article>)}</div>
                  {prescription.instructions && <p><strong>Instructions</strong>{prescription.instructions}</p>}
                </div> : <p>{record.content}</p>}
                {record.file && <div className="patient-record-file-actions">
                  {["pdf", "jpg", "jpeg", "png"].includes(String(record.file.format).toLowerCase()) && <button className="text-link" type="button" disabled={busyAction === `preview:${record.id}`} onClick={() => void getFileUrl(record, "preview")}>{busyAction === `preview:${record.id}` ? "Preparing preview…" : "Preview private file"}</button>}
                  <button className="text-link" type="button" disabled={busyAction === `download:${record.id}`} onClick={() => void getFileUrl(record, "download")}>{busyAction === `download:${record.id}` ? "Preparing download…" : "Download private file ↓"}</button>
                  {canDelete && <button className="text-link patient-record-delete" type="button" disabled={busyAction === `delete:${record.id}`} onClick={() => void deleteFile(record)}>{busyAction === `delete:${record.id}` ? "Deleting…" : "Delete file"}</button>}
                </div>}
                {record.recordType === "prescription" && <button className="text-link" type="button" onClick={() => setPrintRecord(record)}>Print / save prescription as PDF</button>}
                {doctor && record.recordType !== "prescription" && <span className="patient-record-doctor">Care-team author: {doctor.name}{doctor.speciality ? ` · ${doctor.speciality}` : ""}</span>}
                <section className="patient-record-sharing" aria-label={`Sharing settings for ${record.title}`}>
                  <strong>Doctor access</strong>
                  <p>Only doctors you select can see this record. You can revoke access at any time.</p>
                  {sharedWith.map((sharedDoctorId) => {
                    const sharedDoctor = doctors.find((item) => item.id === sharedDoctorId);
                    return <div className="patient-record-share-row" key={sharedDoctorId}><span>{sharedDoctor?.name || "Doctor"}{sharedDoctor?.speciality ? ` · ${sharedDoctor.speciality}` : ""}</span><button className="text-link" type="button" disabled={busyAction === `share:${record.id}:${sharedDoctorId}`} onClick={() => void updateSharing(record, sharedDoctorId, false)}>Revoke access</button></div>;
                  })}
                  {doctors.length > 0 ? <div className="patient-record-share-controls">
                    <select aria-label={`Choose a doctor to share ${record.title}`} value={shareSelections[record.id] || ""} onChange={(event) => setShareSelections((current) => ({ ...current, [record.id]: event.target.value }))}>
                      <option value="">Select a treating doctor</option>
                      {doctors.filter((item) => !sharedWith.includes(item.id)).map((item) => <option value={item.id} key={item.id}>{item.name} · {item.speciality}</option>)}
                    </select>
                    <button className="button button-outline button-small" type="button" disabled={!shareSelections[record.id] || busyAction.startsWith(`share:${record.id}:`)} onClick={() => void updateSharing(record, shareSelections[record.id], true)}>Share record</button>
                  </div> : <small>No active treating doctors are available to share with.</small>}
                </section>
                {record.appointment && <Link to="/my-appointment">View related appointment <span aria-hidden="true">→</span></Link>}
              </div>
            </details>;
          })}
        </div>
      ) : <div className="patient-empty-state"><span>▤</span><strong>{hasFilters ? "No matching records" : "No medical records yet"}</strong><p>{hasFilters ? "Try changing the search or filters." : "Prescriptions, patient history, and reports added by you or your care team will appear here."}</p>{hasFilters && <button className="text-link" type="button" onClick={() => { setSearch(""); setDoctorFilter(""); setFromDate(""); setToDate(""); changeType("all"); }}>Clear filters</button>}</div>}

      <p className="patient-privacy-note">Your record contents are private. Sharing is optional and limited to a treating doctor you choose. This page is not a substitute for medical advice.</p>

      {preview && <div className="patient-record-preview-modal" role="dialog" aria-modal="true" aria-label={`Preview ${preview.title}`}>
        <div className="patient-record-preview-dialog">
          <div className="patient-record-preview-heading"><strong>{preview.title}</strong><button type="button" className="button button-outline button-small" onClick={() => setPreview(null)}>Close preview</button></div>
          <iframe title={`Private file preview: ${preview.title}`} src={preview.url} referrerPolicy="no-referrer" />
          <small>This authenticated preview link expires shortly. Close this window when finished.</small>
        </div>
      </div>}

      {printRecord && <article className="patient-prescription-print-sheet">
        <span className="patient-eyebrow">MEDIBOOK · SECURE PRESCRIPTION</span>
        <h1>{printRecord.doctor?.name || "Prescription"}</h1>
        {printRecord.doctor?.speciality && <p>{printRecord.doctor.speciality}</p>}
        <hr />
        <h2>{printRecord.title}</h2>
        <p>Prescription date: {new Date(printRecord.recordDate || printRecord.createdAt).toLocaleDateString()}</p>
        <pre>{formatPrescriptionContent(printRecord.content)}</pre>
        <small>Generated from your secure MediBook record. Follow your clinician’s instructions.</small>
      </article>}
    </div>
  );
}
