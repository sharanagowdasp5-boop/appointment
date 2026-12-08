import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";

const initialForm = { hospital: "", roomNumber: "", roomType: "general_ward", floor: "", facilities: "", pricePerDay: "", hasAC: false, status: "active" };
const roomLabels = {
  general_ward: "General Ward",
  semi_private: "Semi-Private",
  private_room: "Private Room",
  deluxe_room: "Deluxe Room",
  icu_room: "ICU",
  maternity_room: "Maternity",
  pediatric_room: "Pediatric",
};

const money = (value) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value || 0);

export default function RoomManagement() {
  const [hospitals, setHospitals] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [editing, setEditing] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [hospitalResult, roomResult] = await Promise.all([api("/admin/hospitals"), api("/admissions/rooms")]);
      setHospitals((hospitalResult.hospitals || []).filter((item) => item.isActive !== false));
      setRooms(roomResult.rooms || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const groupedRooms = useMemo(() => rooms.reduce((groups, room) => {
    const key = room.hospital?._id || room.hospital || "";
    groups[key] ||= [];
    groups[key].push(room);
    return groups;
  }, {}), [rooms]);

  const startEditing = (room) => {
    setEditing(room._id);
    setForm({
      hospital: room.hospital?._id || room.hospital || "",
      roomNumber: room.roomNumber,
      roomType: room.roomType,
      floor: room.floor,
      facilities: (room.facilities || []).join(", "),
      pricePerDay: String(room.pricePerDay),
      hasAC: Boolean(room.hasAC),
      status: room.status,
    });
    document.getElementById("room-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        ...(!editing ? { hospital: form.hospital } : {}),
        roomNumber: form.roomNumber.trim(),
        roomType: form.roomType,
        floor: form.floor.trim(),
        facilities: form.facilities.split(",").map((item) => item.trim()).filter(Boolean),
        pricePerDay: Number(form.pricePerDay),
        hasAC: form.hasAC,
        status: form.status,
      };
      await api(editing ? `/admissions/rooms/${editing}` : "/admissions/rooms", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      setNotice(editing ? "Room details updated." : "Room created. Add beds to this room from Bed Management.");
      setForm(initialForm);
      setEditing("");
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const uploadImage = async (room, event) => {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    const data = new FormData();
    data.append("image", file);
    setError("");
    try {
      await api(`/admissions/rooms/${room._id}/image`, { method: "POST", body: data });
      setNotice(`Image uploaded for room ${room.roomNumber}.`);
      await refresh();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      event.currentTarget.value = "";
    }
  };

  return <main className="admission-management-page">
    <header className="patient-admissions-heading"><div><span className="admission-eyebrow">HOSPITAL OPERATIONS</span><h1>Room management</h1><p>Configure room categories, facilities, daily rates, and images. Add individual beds from Bed Management.</p></div><button className="admission-button admission-button-light" type="button" onClick={() => void refresh()} disabled={loading}>Refresh</button></header>
    {error && <div className="admission-error" role="alert">{error}<button type="button" onClick={() => void refresh()}>Retry</button></div>}
    {notice && <div className="admission-notice" role="status">{notice}<button type="button" onClick={() => setNotice("")}>×</button></div>}
    <section className="admission-staff-card" id="room-form">
      <h2>{editing ? "Edit room" : "Add a room"}</h2>
      <form className="admission-form-grid" onSubmit={save}>
        <label>Hospital<select required disabled={Boolean(editing) || saving} value={form.hospital} onChange={(event) => setForm((current) => ({ ...current, hospital: event.target.value }))}><option value="">Select hospital</option>{hospitals.map((hospital) => <option value={hospital._id} key={hospital._id}>{hospital.name}</option>)}</select></label>
        <label>Room number<input required maxLength="40" value={form.roomNumber} onChange={(event) => setForm((current) => ({ ...current, roomNumber: event.target.value }))} /></label>
        <label>Room category<select value={form.roomType} onChange={(event) => setForm((current) => ({ ...current, roomType: event.target.value }))}>{Object.entries(roomLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Floor<input required maxLength="40" value={form.floor} onChange={(event) => setForm((current) => ({ ...current, floor: event.target.value }))} /></label>
        <label>Price per day (INR)<input required type="number" min="0" max="1000000" step="1" value={form.pricePerDay} onChange={(event) => setForm((current) => ({ ...current, pricePerDay: event.target.value }))} /></label>
        <label>Facilities (comma-separated)<input maxLength="500" value={form.facilities} onChange={(event) => setForm((current) => ({ ...current, facilities: event.target.value }))} placeholder="Private bathroom, Wi-Fi" /></label>
        <label>Room status<select value={form.status} onChange={(event) => setForm((current) => ({ ...current, status: event.target.value }))}><option value="active">Active</option><option value="maintenance">Maintenance</option><option value="inactive">Inactive</option></select></label>
        <label className="admission-checkbox"><input type="checkbox" checked={form.hasAC} onChange={(event) => setForm((current) => ({ ...current, hasAC: event.target.checked }))} /> Air conditioned</label>
        <div className="admission-staff-actions"><button className="admission-button admission-button-primary" disabled={saving || !hospitals.length}>{saving ? "Saving…" : editing ? "Save room" : "Create room"}</button>{editing && <button className="admission-button admission-button-light" type="button" onClick={() => { setEditing(""); setForm(initialForm); }}>Cancel edit</button>}<span>Room images can be uploaded from the room inventory below.</span></div>
      </form>
    </section>
    <section className="admission-staff-card">
      <div className="admission-staff-heading"><div><h2>Room inventory</h2><p>Room and bed counts update from current inventory.</p></div><span>{rooms.length} rooms</span></div>
      {loading ? <p className="admission-muted">Loading room inventory…</p> : rooms.length ? hospitals.map((hospital) => <div className="admission-room-group" key={hospital._id}>
        <h3>{hospital.name}</h3>
        <div className="admission-room-table">{(groupedRooms[hospital._id] || []).map((room) => <article className="admission-room-row" key={room._id}>
          {room.image ? <img src={room.image} alt="" /> : <span className="admission-room-image-placeholder">+</span>}
          <div className="admission-room-row-main"><strong>{room.roomNumber} · {roomLabels[room.roomType] || room.roomType}</strong><small>Floor {room.floor} · {money(room.pricePerDay)}/day · {room.hasAC ? "AC" : "Non-AC"} · {room.status}</small><small>{room.availableBeds} available · {room.occupiedBeds} occupied · {room.reservedBeds} reserved · {room.totalBeds} total beds</small><small>{room.facilities?.join(", ") || "No facilities listed"}</small></div>
          <label className="admission-upload-control">Upload image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => void uploadImage(room, event)} /></label>
          <button type="button" className="admission-button admission-button-light" onClick={() => startEditing(room)}>Edit</button>
        </article>)}</div>
      </div>) : <div className="admission-empty"><strong>No rooms have been added</strong><p>Create a room above, then attach beds to it from Bed Management so the capacity appears in the patient finder.</p></div>}
    </section>
  </main>;
}
