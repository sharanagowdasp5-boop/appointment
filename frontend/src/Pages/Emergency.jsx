import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";
import { approximateTravelMinutes, directionsUrl, distanceInKilometers, getBrowserLocation } from "../services/geo";

const LocationMap = lazy(() => import("../components/LocationMap.jsx"));

export default function Emergency() {
  const { user } = useApp();
  const [hospitals, setHospitals] = useState([]);
  const [requests, setRequests] = useState([]);
  const [location, setLocation] = useState(null);
  const [hospitalsLoading, setHospitalsLoading] = useState(true);
  const [requestsError, setRequestsError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [sharingLocation, setSharingLocation] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const nearbyHospitals = useMemo(() => hospitals.map((hospital) => {
    const coordinates = hospital.location;
    const hasCoordinates = Number.isFinite(coordinates?.latitude) && Number.isFinite(coordinates?.longitude);
    const distance = location && hasCoordinates ? distanceInKilometers(location, coordinates) : null;
    return { ...hospital, distance, hasCoordinates };
  }).sort((first, second) => {
    if (first.distance !== null && second.distance !== null) return first.distance - second.distance;
    if (first.distance !== null) return -1;
    if (second.distance !== null) return 1;
    return first.name.localeCompare(second.name);
  }), [hospitals, location]);
  const mappedHospitals = nearbyHospitals.filter((hospital) => hospital.hasCoordinates);
  const mapCenter = location
    ? [location.latitude, location.longitude]
    : mappedHospitals.length
      ? [mappedHospitals[0].location.latitude, mappedHospitals[0].location.longitude]
      : null;

  useEffect(() => {
    let active = true;
    api("/emergency/hospitals")
      .then(({ hospitals: items }) => { if (active) setHospitals(items || []); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setHospitalsLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user) {
      setRequests([]);
      setRequestsError("");
      return undefined;
    }
    let active = true;
    api("/emergency/requests/me")
      .then(({ requests: items }) => { if (active) { setRequests(items || []); setRequestsError(""); } })
      .catch((requestError) => { if (active) setRequestsError(requestError.message); });
    return () => { active = false; };
  }, [user?.id]);

  const shareLocation = async () => {
    setError("");
    setSharingLocation(true);
    try {
      setLocation(await getBrowserLocation());
    } catch (requestError) {
      setError(`${requestError.message} You can still call emergency services directly.`);
    } finally {
      setSharingLocation(false);
    }
  };

  const submitRequest = async (type) => {
    if (!user) {
      setError("Please sign in before requesting emergency assistance.");
      return;
    }
    if (!location) {
      setError("Share your location with the browser before submitting an emergency request.");
      return;
    }
    setRequesting(true);
    setError("");
    setNotice("");
    try {
      const { emergencyRequest } = await api("/emergency/requests", { method: "POST", body: JSON.stringify({ type, ...location, patientName: user.name, phone: user.phone }) });
      setRequests((current) => [emergencyRequest, ...current]);
      setNotice("Emergency request submitted. No ambulance dispatch is claimed until a provider confirms it.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setRequesting(false);
    }
  };

  return (
    <div className="staff-page">
      <div className="page-intro emergency-intro">
        <span className="eyebrow">EMERGENCY ASSISTANCE</span>
        <h1>Get urgent help</h1>
        <p>If there is immediate danger, call your local emergency number now.</p>
      </div>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      {notice && <div className="success-banner" role="status">✓ {notice}</div>}
      <div className="emergency-actions">
        <button className="emergency-sos" disabled={requesting} onClick={() => submitRequest("sos")}>SOS</button>
        <button className="button button-primary" disabled={sharingLocation} onClick={shareLocation}>{sharingLocation ? "Finding your location…" : location ? "Update my location" : "Share current location"}</button>
        <button className="button button-outline" disabled={requesting || !location || !user} onClick={() => submitRequest("ambulance")}>{requesting ? "Sending request…" : "Request assistance"}</button>
      </div>
      {location && <p className="muted-copy">Location ready: {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</p>}
      <section className="staff-card">
        <div className="staff-section-heading"><div><h2>Nearest emergency departments</h2><p>Distances are straight-line estimates, not live road directions.</p></div>{location && <span className="appointment-count">Sorted by distance</span>}</div>
        {mapCenter && <Suspense fallback={<div className="loading-line">Loading emergency map…</div>}>
          <LocationMap
            className="patient-map emergency-map"
            center={mapCenter}
            currentLocation={location}
            fitBounds={Boolean(location && mappedHospitals.length)}
            markers={mappedHospitals.map((hospital) => ({
              id: hospital._id,
              position: [hospital.location.latitude, hospital.location.longitude],
              title: hospital.name,
              details: hospital.address?.city || hospital.address?.line1 || "Emergency department",
              distance: hospital.distance === null ? "" : `${hospital.distance.toFixed(1)} km straight-line`,
              directions: directionsUrl(hospital.location, location),
            }))}
          />
        </Suspense>}
        {hospitalsLoading && <p className="loading-line">Finding emergency departments…</p>}
        {nearbyHospitals.map((hospital) => (
          <div className="staff-row" key={hospital._id}>
            <span><strong>{hospital.name}</strong><small>{hospital.address?.city || hospital.address?.line1 || "Address not published"}{hospital.distance !== null ? ` · ${hospital.distance.toFixed(1)} km straight-line · about ${approximateTravelMinutes(hospital.distance)} min at 30 km/h` : ""}</small></span>
            <span className="emergency-hospital-actions">{hospital.emergencyPhone && <a className="subtle-button" href={`tel:${hospital.emergencyPhone}`}>Call emergency contact</a>}{hospital.hasCoordinates && <a className="subtle-button" href={directionsUrl(hospital.location, location)} target="_blank" rel="noreferrer">Directions</a>}</span>
          </div>
        ))}
        {!hospitalsLoading && !hospitals.length && !error && <p className="muted-copy">No emergency facilities are configured yet.</p>}
        {!hospitalsLoading && hospitals.length > 0 && !mappedHospitals.length && <p className="muted-copy">Hospital coordinates are not available yet. Contact details remain listed where provided.</p>}
      </section>
      {user && requestsError && <p className="inline-error" role="alert">Your emergency request history could not be loaded: {requestsError}</p>}
      {user && (
        <section className="staff-card">
          <div className="staff-section-heading"><div><h2>My emergency requests</h2><p>Requests are not dispatch confirmations; wait for a provider response.</p></div></div>
          {requests.map((request) => <div className="staff-row" key={request._id}><span><strong>{request.type}</strong><small>{new Date(request.createdAt).toLocaleString()}</small></span><span className={`status-pill status-${request.status}`}>{request.status}</span></div>)}
          {!requests.length && !requestsError && <p className="muted-copy">You haven’t submitted an emergency request.</p>}
        </section>
      )}
    </div>
  );
}
