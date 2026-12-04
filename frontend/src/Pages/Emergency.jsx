import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useApp } from "../Context/AppContext";

export default function Emergency() {
  const { user } = useApp();
  const [hospitals, setHospitals] = useState([]);
  const [requests, setRequests] = useState([]);
  const [location, setLocation] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    api("/emergency/hospitals").then(({ hospitals: items }) => setHospitals(items || [])).catch((requestError) => setError(requestError.message));
  }, []);

  useEffect(() => {
    if (!user) return;
    api("/emergency/requests/me").then(({ requests: items }) => setRequests(items || [])).catch(() => {});
  }, [user]);

  const shareLocation = () => {
    setError("");
    if (!navigator.geolocation) {
      setError("Location services are not available in this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setLocation({ latitude: coords.latitude, longitude: coords.longitude }),
      () => setError("Location permission was not granted. You can still call emergency services directly."),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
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
    try {
      await api("/emergency/requests", { method: "POST", body: JSON.stringify({ type, ...location, patientName: user.name, phone: user.phone }) });
      setNotice("Emergency request submitted. No ambulance dispatch is claimed until a provider confirms it.");
      const { requests: items } = await api("/emergency/requests/me");
      setRequests(items || []);
    } catch (requestError) {
      setError(requestError.message);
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
        <button className="emergency-sos" onClick={() => submitRequest("sos")}>SOS</button>
        <button className="button button-primary" onClick={shareLocation}>Share current location</button>
        <button className="button button-outline" onClick={() => submitRequest("ambulance")}>Request assistance</button>
      </div>
      {location && <p className="muted-copy">Location ready: {location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</p>}
      <section className="staff-card">
        <div className="staff-section-heading"><div><h2>Emergency departments</h2><p>Hospitals that have marked emergency facilities.</p></div></div>
        {hospitals.map((hospital) => (
          <div className="staff-row" key={hospital._id}>
            <span><strong>{hospital.name}</strong><small>{hospital.address?.city || hospital.address?.line1 || "Address not published"}</small></span>
            {hospital.location?.latitude && <a className="subtle-button" href={`https://www.google.com/maps/dir/?api=1&destination=${hospital.location.latitude},${hospital.location.longitude}`} target="_blank" rel="noreferrer">Directions</a>}
          </div>
        ))}
        {!hospitals.length && <p className="muted-copy">No emergency facilities are configured yet.</p>}
      </section>
      {!!requests.length && (
        <section className="staff-card">
          <h2>My emergency requests</h2>
          {requests.map((request) => <div className="staff-row" key={request._id}><strong>{request.type}</strong><span className={`status-pill status-${request.status}`}>{request.status}</span></div>)}
        </section>
      )}
    </div>
  );
}
