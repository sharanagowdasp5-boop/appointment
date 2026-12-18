import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, formatDate } from "../api/client";
import { approximateTravelMinutes, directionsUrl, distanceInKilometers, getBrowserLocation } from "../services/geo";
import DoctorImage from "./DoctorImage";

const emergencyPattern = /\b(chest pain|chest pressure|can't breathe|cannot breathe|difficulty breathing|shortness of breath|unconscious|not responding|stroke|face droop|slurred speech|sudden weakness|severe bleeding|bleeding heavily|choking|throat swelling|anaphylaxis|seizure)\b/i;
const LocationMap = lazy(() => import("./LocationMap.jsx"));

export default function PatientCareHub() {
  const navigate = useNavigate();
  const [location, setLocation] = useState(null);
  const [hospitals, setHospitals] = useState([]);
  const [specializations, setSpecializations] = useState([]);
  const [speciality, setSpeciality] = useState("");
  const [recommendations, setRecommendations] = useState([]);
  const [symptoms, setSymptoms] = useState("");
  const [loadingHospitals, setLoadingHospitals] = useState(true);
  const [loadingRecommendations, setLoadingRecommendations] = useState(false);
  const [requestingLocation, setRequestingLocation] = useState(false);
  const [trackingLocation, setTrackingLocation] = useState(false);
  const [sendingSos, setSendingSos] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    api("/hospitals")
      .then(({ hospitals: items }) => { if (active) setHospitals(items || []); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoadingHospitals(false); });
    api("/specializations")
      .then(({ specializations: items }) => { if (active) setSpecializations(items || []); })
      .catch((requestError) => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!trackingLocation) return undefined;
    if (!navigator.geolocation) {
      setError("Location services are not available in this browser.");
      setTrackingLocation(false);
      return undefined;
    }
    const watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const nextLocation = { latitude: coords.latitude, longitude: coords.longitude };
        setLocation((currentLocation) => {
          const movedKm = currentLocation ? distanceInKilometers(currentLocation, nextLocation) : null;
          return movedKm === null || movedKm >= 0.25 ? nextLocation : currentLocation;
        });
      },
      () => {
        setError("Live location stopped because the browser could not update your position.");
        setTrackingLocation(false);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [trackingLocation]);

  useEffect(() => {
    if (!location) return undefined;
    let active = true;
    setLoadingRecommendations(true);
    const params = new URLSearchParams({
      latitude: String(location.latitude),
      longitude: String(location.longitude),
      ...(speciality ? { speciality } : {}),
    });
    api(`/doctors/recommendations/nearby?${params.toString()}`)
      .then(({ recommendations: items }) => { if (active) setRecommendations(items || []); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoadingRecommendations(false); });
    return () => { active = false; };
  }, [location, speciality]);

  const mappedHospitals = useMemo(() => hospitals
    .filter((hospital) => Number.isFinite(hospital.location?.latitude) && Number.isFinite(hospital.location?.longitude))
    .map((hospital) => ({
      ...hospital,
      distanceKm: location ? distanceInKilometers(location, hospital.location) : null,
    }))
    .sort((left, right) => (left.distanceKm ?? Infinity) - (right.distanceKm ?? Infinity)), [hospitals, location]);
  const emergencyHospitals = mappedHospitals.filter((hospital) => hospital.hasEmergencyDepartment);
  const mapCenter = location
    ? [location.latitude, location.longitude]
    : mappedHospitals[0]
      ? [mappedHospitals[0].location.latitude, mappedHospitals[0].location.longitude]
      : null;
  const hasEmergencyIndicators = emergencyPattern.test(symptoms);

  const shareLocation = async () => {
    setError("");
    setNotice("");
    setRequestingLocation(true);
    try {
      setLocation(await getBrowserLocation());
      setTrackingLocation(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRequestingLocation(false);
    }
  };

  const sendSos = async () => {
    setError("");
    setNotice("");
    setSendingSos(true);
    try {
      const currentLocation = location || await getBrowserLocation();
      setLocation(currentLocation);
      await api("/emergency/requests", {
        method: "POST",
        body: JSON.stringify({
          type: "sos",
          latitude: currentLocation.latitude,
          longitude: currentLocation.longitude,
        }),
      });
      setNotice("SOS request sent to the hospital team. This does not dispatch an ambulance; call local emergency services for immediate help.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSendingSos(false);
    }
  };

  return (
    <section className="patient-care-hub" aria-label="Nearby care and emergency assistance">
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">{notice}</div>}
      <div className="care-hub-grid">
        <section className="staff-card live-map-card">
          <div className="staff-section-heading">
            <div><h2>Nearby hospitals & clinics</h2><p>Map locations use the coordinates configured for active hospitals.</p></div>
            <button type="button" className="button button-outline button-small" disabled={requestingLocation} onClick={trackingLocation ? () => setTrackingLocation(false) : shareLocation}>
              {requestingLocation ? "Finding you…" : trackingLocation ? "Stop live location" : location ? "Resume live location" : "Share my location"}
            </button>
          </div>
          <p className="map-privacy-note">Your browser asks before sharing GPS. Live updates continue until you stop them or leave this page. Nearby matching uses your shared location; OpenStreetMap provides map tiles, and Google Maps receives the destination when you open directions.</p>
          {mapCenter ? (
            <Suspense fallback={<div className="loading-line">Loading map…</div>}>
              <LocationMap
                className="patient-map"
                center={mapCenter}
                zoom={location ? 12 : 5}
                currentLocation={location}
                markers={mappedHospitals.map((hospital) => ({
                  id: hospital._id,
                  position: [hospital.location.latitude, hospital.location.longitude],
                  title: hospital.name,
                  details: hospital.address?.city,
                  distance: hospital.distanceKm !== null ? `${hospital.distanceKm.toFixed(1)} km away` : "",
                  color: hospital.hasEmergencyDepartment ? "#dc2626" : "#168477",
                  radius: hospital.hasEmergencyDepartment ? 8 : 6,
                  phone: hospital.emergencyPhone,
                  phoneVerified: hospital.contactDetailsVerified,
                  directions: directionsUrl(hospital.location, location),
                }))}
              />
            </Suspense>
          ) : loadingHospitals ? <div className="loading-line">Loading hospital locations…</div> : <p className="muted-copy">No hospital locations are configured yet. An administrator can add coordinates in hospital settings.</p>}
          <div className="nearby-hospital-list">
            {mappedHospitals.slice(0, 5).map((hospital) => <div className="nearby-hospital-row" key={hospital._id}>
              <span className="nearby-hospital-copy"><strong>{hospital.name}</strong><small>{hospital.address?.city || "Hospital"}{hospital.hasEmergencyDepartment ? " · Emergency department" : ""}</small></span>
              {hospital.distanceKm !== null && <span className="status-pill">{hospital.distanceKm.toFixed(1)} km</span>}
              {hospital.hasEmergencyDepartment && hospital.emergencyPhone && hospital.contactDetailsVerified && <a className="subtle-button" href={`tel:${hospital.emergencyPhone}`}>Call</a>}
              <a className="subtle-button" href={directionsUrl(hospital.location, location)} target="_blank" rel="noreferrer">Directions</a>
            </div>)}
          </div>
        </section>

        <section className="staff-card emergency-assistance-card">
          <div className="staff-section-heading"><div><h2>Emergency assistance</h2><p>If you may be in immediate danger, call your local emergency number now. Do not wait for this tool.</p></div></div>
          <label className="symptom-input-label" htmlFor="emergency-symptoms">Describe what is happening (optional)</label>
          <textarea id="emergency-symptoms" rows="3" maxLength="1000" value={symptoms} onChange={(event) => setSymptoms(event.target.value)} placeholder="This text stays in your browser and is not sent or saved." />
          {hasEmergencyIndicators ? (
            <div className="emergency-red-flag" role="alert"><strong>Possible emergency warning signs detected.</strong><p>This is not a diagnosis. Call local emergency services now and follow the dispatcher’s instructions. Do not wait for an AI assessment.</p></div>
          ) : <p className="muted-copy">This safety check uses local warning-sign rules only. It cannot diagnose, assess all emergencies, or rule out danger. If you are unsure, seek urgent help.</p>}
          <div className="emergency-sos-actions">
            <button type="button" className="emergency-sos" disabled={sendingSos} onClick={sendSos}>{sendingSos ? "Sending…" : "SOS"}</button>
            <span>Not an ambulance dispatch. The request notifies the hospital team.</span>
          </div>
          {!!emergencyHospitals.length && <div className="emergency-contacts">
            <strong>Nearby emergency departments</strong>
            {emergencyHospitals.slice(0, 3).map((hospital) => <div className="emergency-contact-row" key={hospital._id}>
              <span className="emergency-contact-copy"><strong>{hospital.name}</strong><small>{hospital.distanceKm !== null ? `${hospital.distanceKm.toFixed(1)} km · approximate` : hospital.address?.city || "Hospital"}</small></span>
              {hospital.emergencyPhone && hospital.contactDetailsVerified
                ? <a className="subtle-button" href={`tel:${hospital.emergencyPhone}`}>Call</a>
                : <span className="muted-copy">Phone unavailable</span>}
              <a className="subtle-button" href={directionsUrl(hospital.location, location)} target="_blank" rel="noreferrer">Directions</a>
            </div>)}
          </div>}
        </section>
      </div>

      <section className="staff-card doctor-recommendation-card">
        <div className="staff-section-heading">
          <div><h2>Nearby doctor matches</h2><p>Ranked from real approved doctors, hospital coordinates, and open appointment slots.</p></div>
          <label className="recommendation-specialty">Specialty
            <select value={speciality} onChange={(event) => setSpeciality(event.target.value)} disabled={!specializations.length}>
              <option value="">All specialties</option>
              {specializations.map((item) => <option value={item.name} key={item._id}>{item.name}</option>)}
            </select>
          </label>
        </div>
        {!location && <p className="muted-copy">Share your location above to find nearby doctors with actual available slots.</p>}
        {loadingRecommendations ? <div className="loading-line">Finding nearby doctors with open appointments…</div> : null}
        {location && !loadingRecommendations && recommendations.length > 0 && <div className="recommendation-list">
          {recommendations.map((doctor) => <article className="recommendation-row" key={doctor._id}>
            <DoctorImage src={doctor.image} name={doctor.name} alt="" />
            <div className="recommendation-copy"><strong>{doctor.name}</strong><span>{doctor.speciality} · {doctor.hospital?.name || "Hospital"}</span><small>{doctor.experience || "Experience not listed"} · {doctor.rating > 0 ? `★ ${doctor.rating.toFixed(1)}` : "No ratings yet"}</small>
              <small>{doctor.distanceKm.toFixed(1)} km straight-line · about {approximateTravelMinutes(doctor.distanceKm)} min at 30 km/h, traffic not included</small>
              <small>{doctor.availableSlots.slice(0, 3).map((slot) => `${formatDate(slot.date)} ${slot.startAt}`).join(" · ")}</small>
            </div>
            <button className="button button-primary button-small" type="button" onClick={() => navigate(`/appointment/${doctor._id}`, { state: { patientLocation: location } })}>Book appointment</button>
          </article>)}
        </div>}
        {location && !loadingRecommendations && !recommendations.length && <p className="muted-copy">No approved doctors with mapped hospitals and open appointments were found nearby.</p>}
        <p className="recommendation-disclaimer">Matches use specialty, distance, availability, and recorded ratings; they are not medical advice. Travel time is a rough estimate, not live routing.</p>
      </section>
    </section>
  );
}
