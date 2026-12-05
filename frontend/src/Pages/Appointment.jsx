import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useApp } from "../Context/AppContext";
import { api, hospitalDate } from "../lib/api";
import { approximateTravelMinutes, directionsUrl, distanceInKilometers, getBrowserLocation } from "../lib/geo";
import DoctorImage from "../Components/DoctorImage";
const LocationMap = lazy(() => import("../Components/LocationMap.jsx"));

function getDays(timeZone) {
  return Array.from({ length: 7 }, (_, index) => hospitalDate(index, timeZone));
}

export default function Appointment() {
  const { docId } = useParams();
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const { user } = useApp();
  const [timeZone, setTimeZone] = useState("Asia/Kolkata");
  const days = useMemo(() => getDays(timeZone), [timeZone]);
  const [doctor, setDoctor] = useState(null);
  const [availability, setAvailability] = useState([]);
  const [date, setDate] = useState(hospitalDate());
  const [slot, setSlot] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [patientLocation, setPatientLocation] = useState(routeLocation.state?.patientLocation || null);
  const [sharingLocation, setSharingLocation] = useState(false);
  const selectedAvailability = availability.find((item) => item.date?.slice(0, 10) === date);

  useEffect(() => {
    setPatientLocation(routeLocation.state?.patientLocation || null);
  }, [docId, routeLocation.state]);

  useEffect(() => {
    let active = true;
    const loadBookingDetails = async () => {
      try {
        const doctorData = await api(`/doctors/${encodeURIComponent(docId)}`);
        if (!active) return;
        const zone = doctorData.doctor?.hospital?.timeZone || "Asia/Kolkata";
        const doctorDays = getDays(zone);
        setDoctor(doctorData.doctor);
        setTimeZone(zone);
        setDate(doctorDays[0]);
        const availabilityData = await api(`/doctors/${encodeURIComponent(docId)}/availability?from=${doctorDays[0]}&to=${doctorDays[6]}`);
        if (!active) return;
        setAvailability(availabilityData.availability || []);
      } catch (requestError) {
        if (active) setError(requestError.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadBookingDetails();
    return () => { active = false; };
  }, [docId]);

  const bookAppointment = async () => {
    if (!user) {
      navigate("/login", { state: { from: `/appointment/${docId}` } });
      return;
    }
    if (!slot) return;
    setSaving(true);
    setError("");
    try {
      await api("/appointments", { method: "POST", body: JSON.stringify({ doctorId: docId, date, slot }) });
      navigate("/my-appointment", { state: { booked: true } });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  };

  const shareLocation = async () => {
    setError("");
    setSharingLocation(true);
    try {
      setPatientLocation(await getBrowserLocation());
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSharingLocation(false);
    }
  };

  if (loading) return <div className="loading-line page-loading">Checking the doctor’s schedule…</div>;
  if (error && !doctor) return <div className="error-state" role="alert"><strong>We couldn’t open this doctor’s profile.</strong><p>{error}</p><button className="button button-outline" onClick={() => navigate("/doctors")}>Back to doctors</button></div>;
  if (!doctor) return null;

  const hospitalLocation = doctor.hospital?.location;
  const hasHospitalLocation = Number.isFinite(hospitalLocation?.latitude) && Number.isFinite(hospitalLocation?.longitude);
  const doctorDistance = patientLocation && hasHospitalLocation
    ? distanceInKilometers(patientLocation, hospitalLocation)
    : null;
  const mapCoordinates = hasHospitalLocation
    ? [
      ...(patientLocation ? [[patientLocation.latitude, patientLocation.longitude]] : []),
      [hospitalLocation.latitude, hospitalLocation.longitude],
    ]
    : [];

  return (
    <div className="booking-page">
      <button className="back-link" onClick={() => navigate("/doctors")}><span className="back-arrow" aria-hidden="true">←</span><span>Back to doctors</span></button>
      <div className="booking-layout">
        <section className="doctor-profile-card">
          <div className="profile-image"><DoctorImage src={doctor.image} name={doctor.name} alt={`${doctor.name} profile photo`} /><span className="availability-tag"><i /> Verified clinician</span></div>
          <div className="profile-copy">
            <div className="profile-title"><div><span className="eyebrow">{doctor.speciality}</span><h1>{doctor.name}</h1></div><span className="verified-badge">✓ Verified</span></div>
            <p className="profile-credentials">{doctor.degree || "Board-certified specialist"} <span>·</span> {doctor.experience || "Experienced clinician"}</p>
            <p className="profile-about">{doctor.about || "Providing thoughtful, evidence-based care with a focus on your individual needs."}</p>
            <div className="profile-facts"><span><b>{doctor.rating > 0 ? `★ ${doctor.rating}` : "New clinician"}</b>{doctor.rating > 0 ? " patient rating" : ""}</span><span>◷ {doctor.experience || "Experienced"}</span><span>⌖ {doctor.hospital?.name || "MediBook Health"}</span></div>
            <div className="profile-fee"><span>Consultation fee</span><strong>₹{doctor.fees ?? 750}</strong></div>
          </div>
        </section>
        <section className="staff-card booking-location-card">
          <div className="staff-section-heading"><div><h2>Hospital location</h2><p>{doctor.hospital?.name || "Hospital location"}{doctor.hospital?.address?.city ? ` · ${doctor.hospital.address.city}` : ""}</p></div></div>
          {hasHospitalLocation ? <>
            <Suspense fallback={<div className="loading-line">Loading map…</div>}>
              <LocationMap
                className="booking-location-map"
                center={mapCoordinates[0]}
                zoom={patientLocation ? 8 : 14}
                currentLocation={patientLocation}
                fitBounds={Boolean(patientLocation)}
                markers={[{
                  id: doctor.hospital?._id || doctor._id,
                  position: [hospitalLocation.latitude, hospitalLocation.longitude],
                  title: doctor.hospital?.name || "Hospital",
                }]}
              />
            </Suspense>
            <div className="booking-location-actions">
              {doctorDistance !== null
                ? <span>{doctorDistance.toFixed(1)} km straight-line · about {approximateTravelMinutes(doctorDistance)} min at 30 km/h; traffic not included</span>
                : <button className="subtle-button" type="button" disabled={sharingLocation} onClick={shareLocation}>{sharingLocation ? "Finding you…" : "Share location to estimate distance"}</button>}
              <a className="subtle-button" href={directionsUrl(hospitalLocation, patientLocation)} target="_blank" rel="noreferrer">Directions</a>
            </div>
          </> : <p className="muted-copy">Hospital coordinates have not been configured. You can still book using the available appointment schedule.</p>}
          <p className="map-privacy-note">Map tiles are provided by OpenStreetMap. Distance is straight-line; travel time is a rough estimate, not live routing.</p>
        </section>
        <section className="booking-card">
          <div className="booking-heading"><div><span className="eyebrow">BOOK A VISIT</span><h2>Choose a time</h2></div><span className="secure-label"><span /> Secure booking</span></div>
          <p className="booking-caption">Available appointments over the next 7 days</p>
          <div className="date-picker" role="group" aria-label="Choose appointment date">
            {days.map((day) => {
              const isAvailable = availability.some((entry) => entry.date?.slice(0, 10) === day && entry.slots?.some((item) => !item.isBooked));
              const current = new Date(`${day}T12:00:00.000Z`);
              return <button key={day} disabled={!isAvailable} className={`date-option${date === day ? " selected" : ""}`} onClick={() => { setDate(day); setSlot(""); }}><small>{current.toLocaleDateString("en", { weekday: "short", timeZone })}</small><strong>{current.toLocaleDateString("en", { day: "numeric", timeZone })}</strong><small>{current.toLocaleDateString("en", { month: "short", timeZone })}</small></button>;
            })}
          </div>
          <div className="slots-heading"><strong>Available times</strong><span>Hospital local time</span></div>
          <div className="time-slots" role="group" aria-label="Choose appointment time">
            {(selectedAvailability?.slots || []).filter((item) => !item.isBooked).map((item) => <button key={item.startAt} className={`time-slot${slot === item.startAt ? " selected" : ""}`} onClick={() => setSlot(item.startAt)}>{item.startAt}</button>)}
            {!selectedAvailability?.slots?.some((item) => !item.isBooked) && <p className="no-slots">No openings on this date. Please choose another day.</p>}
          </div>
          {error && <p className="inline-error" role="alert">{error}</p>}
          <div className="booking-summary"><span><span className="summary-check">✓</span> Request confirmation before payment</span><strong>₹{doctor.fees ?? 750}</strong></div>
          <button className="button button-primary book-button" disabled={!slot || saving} onClick={bookAppointment}>{saving ? "Confirming your visit…" : user ? "Confirm appointment" : "Sign in to book"} <span className="button-arrow" aria-hidden="true">→</span></button>
          <p className="booking-terms">By booking, you agree to our appointment and cancellation policies.</p>
        </section>
      </div>
    </div>
  );
}
