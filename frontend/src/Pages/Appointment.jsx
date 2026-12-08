import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useApp } from "../contexts/AppContext";
import { api, hospitalDate } from "../api/client";
import { formatDoctorExperience } from "../services/formatDoctorExperience";
import { approximateTravelMinutes, directionsUrl, distanceInKilometers, getBrowserLocation, reverseGeocodeOpenStreetMap, searchOpenStreetMap } from "../services/geo";
import DoctorImage from "../Components/DoctorImage";
import useAppointmentUpdates from "../hooks/useAppointmentUpdates";
const LocationMap = lazy(() => import("../Components/LocationMap.jsx"));

function getDays(timeZone) {
  return Array.from({ length: 7 }, (_, index) => hospitalDate(index, timeZone));
}

const emptyAddress = {
  fullName: "",
  phone: "",
  addressType: "home",
  houseNumber: "",
  street: "",
  locality: "",
  city: "",
  state: "",
  postalCode: "",
  country: "India",
  landmark: "",
};

export default function Appointment() {
  const { docId } = useParams();
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const { user } = useApp();
  const [timeZone, setTimeZone] = useState("Asia/Kolkata");
  const days = useMemo(() => getDays(timeZone), [timeZone]);
  const [doctor, setDoctor] = useState(null);
  const [availability, setAvailability] = useState([]);
  const [date, setDate] = useState(routeLocation.state?.booking?.date || hospitalDate());
  const [slot, setSlot] = useState(routeLocation.state?.booking?.slot || "");
  const [reasonForVisit, setReasonForVisit] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [alternativeSlots, setAlternativeSlots] = useState([]);
  const [sharingLocation, setSharingLocation] = useState(false);
  const [patientProfile, setPatientProfile] = useState({ name: "", phone: "", email: "", age: "" });
  const [whatsappConsent, setWhatsappConsent] = useState(false);
  const [savedAddresses, setSavedAddresses] = useState([]);
  const [addressDraft, setAddressDraft] = useState(emptyAddress);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [saveAddress, setSaveAddress] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressNotice, setAddressNotice] = useState("");
  const [locationConsent, setLocationConsent] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [selectedLocationLabel, setSelectedLocationLabel] = useState("");
  const [addressSearch, setAddressSearch] = useState("");
  const [addressResults, setAddressResults] = useState([]);
  const [searchingAddresses, setSearchingAddresses] = useState(false);
  const [lookingUpAddress, setLookingUpAddress] = useState(false);
  const [paymentMethods, setPaymentMethods] = useState({ razorpay: false, cashAtHospital: true });
  const [paymentMethod, setPaymentMethod] = useState("cash-at-hospital");
  const [bookingProfileError, setBookingProfileError] = useState("");
  const selectedAvailability = availability.find((item) => item.date?.slice(0, 10) === date);
  const refreshAvailability = useCallback(async (update) => {
    if (update && update.doctorId !== docId) return;
    try {
      const result = await api(`/doctors/${encodeURIComponent(docId)}/availability?from=${days[0]}&to=${days[6]}`);
      setAvailability(result.availability || []);
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [days, docId]);
  useAppointmentUpdates(undefined, refreshAvailability);

  useEffect(() => {
    setSelectedLocation(routeLocation.state?.patientLocation || null);
    setLocationConsent(false);
  }, [docId, routeLocation.state]);

  useEffect(() => {
    if (user?.role !== "patient") return undefined;
    let active = true;
    api("/patients/me/addresses")
      .then(({ profile, addresses: saved }) => {
        if (!active) return;
        const addresses = saved || [];
        setPatientProfile({
          name: profile?.name || "",
          phone: profile?.phone || "",
          email: profile?.email || "",
          age: profile?.age ? String(profile.age) : "",
        });
        setSavedAddresses(addresses);
        const defaultAddress = addresses.find((address) => address.isDefault) || addresses[0];
        if (defaultAddress) {
          setSelectedAddressId(String(defaultAddress._id));
          setAddressDraft({ ...emptyAddress, ...defaultAddress, landmark: defaultAddress.landmark || "" });
          setSelectedLocation(defaultAddress.location || null);
        } else {
          setAddressDraft((current) => ({
            ...current,
            fullName: profile?.name || "",
            phone: profile?.phone || "",
          }));
        }
        setBookingProfileError("");
      })
      .catch((requestError) => {
        if (active) setBookingProfileError(requestError.message);
      });
    return () => { active = false; };
  }, [user?.role]);

  useEffect(() => {
    if (user?.role !== "patient") return undefined;
    let active = true;
    api("/payments/options")
      .then(({ methods }) => {
        if (!active) return;
        const available = { razorpay: Boolean(methods?.razorpay), cashAtHospital: Boolean(methods?.cashAtHospital) };
        setPaymentMethods(available);
        setPaymentMethod(available.razorpay ? "razorpay" : "cash-at-hospital");
      })
      .catch((requestError) => {
        if (active) {
          setPaymentMethods({ razorpay: false, cashAtHospital: false });
          setBookingProfileError(requestError.message);
        }
      });
    return () => { active = false; };
  }, [user?.role]);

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
        const requestedBooking = routeLocation.state?.booking;
        const requestedDate = doctorDays.includes(requestedBooking?.date) ? requestedBooking.date : doctorDays[0];
        setDate(requestedDate);
        setSlot(doctorDays.includes(requestedBooking?.date) ? requestedBooking.slot || "" : "");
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
  }, [docId, routeLocation.state]);

  const selectAddress = (addressId) => {
    setSelectedAddressId(addressId);
    if (!addressId) {
      setAddressDraft({ ...emptyAddress, fullName: patientProfile.name, phone: patientProfile.phone });
      setSelectedLocation(null);
      setSelectedLocationLabel("");
      setLocationConsent(false);
      setSaveAddress(false);
      return;
    }
    const address = savedAddresses.find((item) => String(item._id) === addressId);
    if (!address) return;
    setAddressDraft({ ...emptyAddress, ...address, landmark: address.landmark || "" });
    setSelectedLocation(address.location || null);
    setSelectedLocationLabel("");
    setLocationConsent(false);
    setSaveAddress(false);
  };

  const searchAddresses = async (event) => {
    event.preventDefault();
    setError("");
    setSearchingAddresses(true);
    try {
      setAddressResults(await searchOpenStreetMap(addressSearch));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSearchingAddresses(false);
    }
  };

  const lookupSelectedLocation = async () => {
    if (!selectedLocation) return;
    setError("");
    setLookingUpAddress(true);
    try {
      setSelectedLocationLabel(await reverseGeocodeOpenStreetMap(selectedLocation));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLookingUpAddress(false);
    }
  };

  const chooseLocation = (location, label = "") => {
    setSelectedLocation(location);
    setSelectedLocationLabel(label);
    setLocationConsent(false);
  };

  const addressPayload = (address = addressDraft) => ({
    fullName: address.fullName.trim(),
    phone: address.phone.trim(),
    addressType: address.addressType,
    houseNumber: address.houseNumber.trim(),
    street: address.street.trim(),
    locality: address.locality.trim(),
    city: address.city.trim(),
    state: address.state.trim(),
    postalCode: address.postalCode.trim(),
    country: address.country.trim(),
    ...(address.landmark?.trim() ? { landmark: address.landmark.trim() } : {}),
  });

  const updateSavedAddress = async () => {
    if (!selectedAddressId || selectedAddressId === "legacy") return;
    setError("");
    setAddressNotice("");
    setSavingAddress(true);
    try {
      const { addresses } = await api(`/patients/me/addresses/${encodeURIComponent(selectedAddressId)}`, {
        method: "PATCH",
        body: JSON.stringify(addressPayload()),
      });
      setSavedAddresses(addresses || []);
      setAddressNotice("Saved address updated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingAddress(false);
    }
  };

  const deleteSavedAddress = async () => {
    if (!selectedAddressId || selectedAddressId === "legacy") return;
    if (!window.confirm("Delete this saved address?")) return;
    setError("");
    setAddressNotice("");
    setSavingAddress(true);
    try {
      const { addresses } = await api(`/patients/me/addresses/${encodeURIComponent(selectedAddressId)}`, { method: "DELETE" });
      setSavedAddresses(addresses || []);
      setAddressNotice("Saved address deleted.");
      const nextAddress = addresses?.find((address) => address.isDefault) || addresses?.[0];
      if (nextAddress) selectAddress(String(nextAddress._id));
      else selectAddress("");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingAddress(false);
    }
  };

  const bookAppointment = async (event) => {
    event.preventDefault();
    if (user?.role !== "patient") {
      navigate("/login", { state: { from: `/appointment/${docId}`, fromState: { booking: { date, slot } } } });
      return;
    }
    if (!slot) return;
    if (!paymentMethods[paymentMethod === "razorpay" ? "razorpay" : "cashAtHospital"]) {
      setError("The selected payment method is currently unavailable. Please contact the hospital.");
      return;
    }
    setSaving(true);
    setError("");
    setAlternativeSlots([]);
    try {
      const address = {
        houseNumber: addressDraft.houseNumber.trim(),
        street: addressDraft.street.trim(),
        locality: addressDraft.locality.trim(),
        city: addressDraft.city.trim(),
        state: addressDraft.state.trim(),
        postalCode: addressDraft.postalCode.trim(),
        country: addressDraft.country.trim(),
        ...(addressDraft.landmark?.trim() ? { landmark: addressDraft.landmark.trim() } : {}),
      };
      const patientDetails = {
        fullName: addressDraft.fullName.trim(),
        phone: addressDraft.phone.trim(),
        whatsappConsent,
        email: patientProfile.email.trim(),
        age: Number(patientProfile.age),
        addressType: addressDraft.addressType,
        address,
        locationConsent,
        ...(locationConsent && selectedLocation ? { location: selectedLocation } : {}),
      };
      const savedId = savedAddresses.some((item) => String(item._id) === selectedAddressId);
      if (saveAddress && !savedId) {
        const addressResult = await api("/patients/me/addresses", {
          method: "POST",
          body: JSON.stringify({
            ...addressPayload(),
            isDefault: savedAddresses.length === 0,
          }),
        });
        setSavedAddresses(addressResult.addresses || []);
      }
      const { appointment, whatsappDelivery } = await api("/appointments", {
        method: "POST",
        body: JSON.stringify({
          doctorId: docId,
          date,
          slot,
          reasonForVisit: reasonForVisit.trim() || undefined,
          paymentMethod,
          patientDetails,
        }),
      });
      navigate("/my-appointment", { state: { booked: true, paymentMethod, bookingConfirmation: appointment, whatsappDelivery } });
    } catch (requestError) {
      setError(requestError.message);
      setAlternativeSlots(requestError.details?.alternatives || []);
    } finally {
      setSaving(false);
    }
  };

  const shareLocation = async () => {
    setError("");
    setSharingLocation(true);
    try {
      chooseLocation(await getBrowserLocation(), "Current location (reverse-geocode to confirm the address)");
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
  const doctorDistance = selectedLocation && hasHospitalLocation
    ? distanceInKilometers(selectedLocation, hospitalLocation)
    : null;
  const mapCoordinates = hasHospitalLocation
    ? [
      ...(selectedLocation ? [[selectedLocation.latitude, selectedLocation.longitude]] : []),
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
            <p className="profile-credentials">{doctor.degree || "Board-certified specialist"} <span>·</span> {formatDoctorExperience(doctor.experience)}</p>
            <p className="profile-about">{doctor.about || "Providing thoughtful, evidence-based care with a focus on your individual needs."}</p>
            <div className="profile-facts"><span><b>{doctor.rating > 0 ? `★ ${doctor.rating}` : "New clinician"}</b>{doctor.rating > 0 ? " patient rating" : ""}</span><span>◷ {formatDoctorExperience(doctor.experience)}</span><span>⌖ {doctor.hospital?.name || "MediBook Health"}</span></div>
            <div className="profile-fee"><span>Consultation fee</span><strong>₹{doctor.fees ?? 750}</strong></div>
          </div>
        </section>
        <section className="staff-card booking-location-card">
          <div className="staff-section-heading"><div><h2>Hospital location</h2><p>{doctor.hospital?.name || "Hospital location"}{doctor.hospital?.address?.city ? ` · ${doctor.hospital.address.city}` : ""}</p></div></div>
          {hasHospitalLocation ? <>
            <Suspense fallback={<div className="loading-line">Loading map…</div>}>
              <LocationMap
                className="booking-location-map"
                center={selectedLocation ? [selectedLocation.latitude, selectedLocation.longitude] : mapCoordinates[0]}
                zoom={selectedLocation ? 8 : 14}
                selectedLocation={selectedLocation}
                onLocationSelect={user?.role === "patient" ? chooseLocation : undefined}
                fitBounds={Boolean(selectedLocation)}
                markers={[{
                  id: doctor.hospital?._id || doctor._id,
                  position: [hospitalLocation.latitude, hospitalLocation.longitude],
                  title: doctor.hospital?.name || "Hospital",
                }]}
              />
            </Suspense>
            <div className="booking-location-actions">
              <span>{doctorDistance !== null ? `${doctorDistance.toFixed(1)} km straight-line · about ${approximateTravelMinutes(doctorDistance)} min at 30 km/h; traffic not included` : "Select or search a location to estimate distance."}</span>
              <a className="subtle-button" href={directionsUrl(hospitalLocation, selectedLocation)} target="_blank" rel="noreferrer">Directions</a>
            </div>
          </> : <p className="muted-copy">Hospital coordinates have not been configured. You can still book using the available appointment schedule.</p>}
          {user?.role === "patient" && <div className="appointment-location-tools">
            <form className="appointment-location-search" onSubmit={searchAddresses}>
              <label>Search an address or place<input value={addressSearch} onChange={(event) => setAddressSearch(event.target.value)} minLength="3" maxLength="160" placeholder="Street, neighborhood, or city" /></label>
              <button type="submit" className="button button-outline button-small" disabled={searchingAddresses}>{searchingAddresses ? "Searching…" : "Search map"}</button>
            </form>
            <button className="subtle-button" type="button" disabled={sharingLocation} onClick={shareLocation}>{sharingLocation ? "Finding you…" : "Use my current location"}</button>
            {addressResults.length > 0 && <div className="appointment-location-results" aria-label="Address search results">
              {addressResults.map((result) => <button type="button" key={`${result.latitude}-${result.longitude}`} onClick={() => chooseLocation(result, result.label)}>{result.label}</button>)}
            </div>}
            {selectedLocation && <div className="appointment-selected-location">
              <span><strong>Selected pin</strong>{selectedLocationLabel || `${selectedLocation.latitude.toFixed(5)}, ${selectedLocation.longitude.toFixed(5)}`}</span>
              <button type="button" className="subtle-button" disabled={lookingUpAddress} onClick={lookupSelectedLocation}>{lookingUpAddress ? "Looking up…" : "Find address"}</button>
              <button type="button" className="subtle-button" onClick={() => chooseLocation(null)}>Clear pin</button>
            </div>}
          </div>}
          <p className="map-privacy-note">Map tiles are provided by OpenStreetMap. Distance is straight-line; travel time is a rough estimate, not live routing.</p>
        </section>
        <section className="booking-card">
          <div className="booking-heading"><div><span className="eyebrow">BOOK A VISIT</span><h2>Choose a time</h2></div><span className="secure-label"><span /> Secure booking</span></div>
          <p className="booking-caption">Available appointments over the next 7 days</p>
          <div className="date-picker" role="group" aria-label="Choose appointment date">
            {days.map((day) => {
              const isAvailable = availability.some((entry) => entry.date?.slice(0, 10) === day && entry.slots?.some((item) => !item.isBooked));
              const current = new Date(`${day}T12:00:00.000Z`);
              return <button type="button" key={day} disabled={!isAvailable} className={`date-option${date === day ? " selected" : ""}`} onClick={() => { setDate(day); setSlot(""); }}><small>{current.toLocaleDateString("en", { weekday: "short", timeZone })}</small><strong>{current.toLocaleDateString("en", { day: "numeric", timeZone })}</strong><small>{current.toLocaleDateString("en", { month: "short", timeZone })}</small></button>;
            })}
          </div>
          <div className="slots-heading"><strong>Available times</strong><span>Hospital local time</span></div>
          <div className="time-slots" role="group" aria-label="Choose appointment time">
            {(selectedAvailability?.slots || []).filter((item) => !item.isBooked).map((item) => <button type="button" key={item.startAt} className={`time-slot${slot === item.startAt ? " selected" : ""}`} onClick={() => setSlot(item.startAt)}>{item.startAt}</button>)}
            {!selectedAvailability?.slots?.some((item) => !item.isBooked) && <p className="no-slots">No openings on this date. Please choose another day.</p>}
          </div>
          {user?.role === "patient" ? <form className="booking-form" onSubmit={bookAppointment}>
            <label className="booking-reason-field">Reason for visit <span>(optional)</span><textarea value={reasonForVisit} onChange={(event) => setReasonForVisit(event.target.value)} maxLength="1000" rows="3" placeholder="A brief note to help your doctor prepare" /></label>
            <div className="booking-form-section">
              <div><h3>Patient information</h3><p>Used for this appointment and shared only with the care team.</p></div>
              <div className="booking-form-grid">
                <label>Full name<input value={addressDraft.fullName} onChange={(event) => setAddressDraft({ ...addressDraft, fullName: event.target.value })} autoComplete="name" minLength="2" maxLength="80" required /></label>
                <label>Mobile number<input type="tel" value={addressDraft.phone} onChange={(event) => setAddressDraft({ ...addressDraft, phone: event.target.value })} autoComplete="tel" minLength="7" maxLength="30" pattern={whatsappConsent ? "\\+[1-9]\\d{7,14}" : undefined} title="For WhatsApp delivery, use international format such as +919876543210." placeholder="+919876543210" required /></label>
                <label>Email address<input type="email" value={patientProfile.email} readOnly required /></label>
                <label>Age<input type="number" value={patientProfile.age} onChange={(event) => setPatientProfile({ ...patientProfile, age: event.target.value })} min="1" max="120" required /></label>
              </div>
              <label className="booking-consent booking-whatsapp-consent"><input type="checkbox" checked={whatsappConsent} onChange={(event) => setWhatsappConsent(event.target.checked)} />Send my booking slip to this number on WhatsApp. Use international phone format (for example, +919876543210).</label>
            </div>
            <div className="booking-form-section">
              <div className="booking-address-heading"><div><h3>Appointment address</h3><p>Select a saved address or enter where the care team can reach you.</p></div>{savedAddresses.length > 0 && <label className="booking-saved-address-select">Saved addresses<select value={selectedAddressId} onChange={(event) => selectAddress(event.target.value)}><option value="">Enter a new address</option>{savedAddresses.map((address) => <option value={address._id} key={address._id}>{address.addressType} · {address.city}{address.isDefault ? " · Default" : ""}</option>)}</select></label>}</div>
              <div className="booking-form-grid">
                <label>Address type<select value={addressDraft.addressType} onChange={(event) => setAddressDraft({ ...addressDraft, addressType: event.target.value })}><option value="home">Home</option><option value="work">Work</option><option value="other">Other</option></select></label>
                <label>House / flat number<input value={addressDraft.houseNumber} onChange={(event) => setAddressDraft({ ...addressDraft, houseNumber: event.target.value })} autoComplete="address-line1" maxLength="80" required /></label>
                <label>Street<input value={addressDraft.street} onChange={(event) => setAddressDraft({ ...addressDraft, street: event.target.value })} autoComplete="address-line2" maxLength="120" required /></label>
                <label>Area / locality<input value={addressDraft.locality} onChange={(event) => setAddressDraft({ ...addressDraft, locality: event.target.value })} maxLength="100" required /></label>
                <label>City<input value={addressDraft.city} onChange={(event) => setAddressDraft({ ...addressDraft, city: event.target.value })} autoComplete="address-level2" maxLength="80" required /></label>
                <label>State<input value={addressDraft.state} onChange={(event) => setAddressDraft({ ...addressDraft, state: event.target.value })} autoComplete="address-level1" maxLength="80" required /></label>
                <label>PIN code<input value={addressDraft.postalCode} onChange={(event) => setAddressDraft({ ...addressDraft, postalCode: event.target.value })} autoComplete="postal-code" minLength="3" maxLength="20" required /></label>
                <label>Country<input value={addressDraft.country} onChange={(event) => setAddressDraft({ ...addressDraft, country: event.target.value })} autoComplete="country-name" maxLength="80" required /></label>
                <label className="booking-form-wide">Landmark (optional)<input value={addressDraft.landmark} onChange={(event) => setAddressDraft({ ...addressDraft, landmark: event.target.value })} maxLength="120" /></label>
              </div>
              <div className="booking-address-actions">
                {!selectedAddressId && <label className="booking-consent"><input type="checkbox" checked={saveAddress} onChange={(event) => setSaveAddress(event.target.checked)} />Save this address to my account</label>}
                {selectedAddressId && selectedAddressId !== "legacy" && <><button type="button" className="subtle-button" disabled={savingAddress} onClick={updateSavedAddress}>{savingAddress ? "Saving…" : "Save address changes"}</button><button type="button" className="subtle-button booking-delete-address" disabled={savingAddress} onClick={deleteSavedAddress}>Delete address</button></>}
              </div>
              {addressNotice && <p className="booking-address-notice" role="status">{addressNotice}</p>}
            </div>
            <label className="booking-consent booking-location-consent"><input type="checkbox" checked={locationConsent} disabled={!selectedLocation} onChange={(event) => setLocationConsent(event.target.checked)} />I agree to share the selected map pin with the hospital for this appointment only.</label>
            <p className="booking-location-coordinates">{selectedLocation ? `Pin: ${selectedLocation.latitude.toFixed(5)}, ${selectedLocation.longitude.toFixed(5)}${selectedLocationLabel ? ` · ${selectedLocationLabel}` : ""}` : "No pin selected. The address above will be used."}</p>
            <div className="booking-form-section">
              <div><h3>Payment method</h3><p>Payment is recorded only after verified checkout or authorized reception collection.</p></div>
              <div className="booking-payment-options">
                <label className={`booking-payment-option${paymentMethod === "razorpay" ? " selected" : ""}`}>
                  <input type="radio" name="paymentMethod" value="razorpay" checked={paymentMethod === "razorpay"} disabled={!paymentMethods.razorpay} onChange={() => setPaymentMethod("razorpay")} />
                  <span><strong>Online payment · Razorpay</strong><small>{paymentMethods.razorpay ? "UPI, cards, net banking, and supported wallets." : "Contact the hospital to enable online payments."}</small></span>
                </label>
                <label className={`booking-payment-option${paymentMethod === "cash-at-hospital" ? " selected" : ""}`}>
                  <input type="radio" name="paymentMethod" value="cash-at-hospital" checked={paymentMethod === "cash-at-hospital"} disabled={!paymentMethods.cashAtHospital} onChange={() => setPaymentMethod("cash-at-hospital")} />
                  <span><strong>Cash at Hospital</strong><small>Book your appointment now and pay the consultation fee at the hospital reception when you arrive.</small></span>
                </label>
              </div>
            </div>
            {bookingProfileError && <p className="inline-error" role="alert">{bookingProfileError}</p>}
            {error && <p className="inline-error" role="alert">{error}</p>}
            {alternativeSlots.length > 0 && <div className="doctor-alternative-slots"><strong>Suggested open times</strong>{alternativeSlots.map((item) => <button type="button" key={`${item.date}-${item.slot}`} onClick={() => { setDate(item.date); setSlot(item.slot); setAlternativeSlots([]); }}>{item.date} · {item.slot}</button>)}</div>}
            <div className="booking-summary"><span><span className="summary-check">✓</span>{paymentMethod === "cash-at-hospital" ? "Cash due at hospital reception" : "Request confirmation before online payment"}</span><strong>₹{doctor.fees ?? 750}</strong></div>
            <button type="submit" className="button button-primary book-button" disabled={!slot || saving || !paymentMethods[paymentMethod === "razorpay" ? "razorpay" : "cashAtHospital"]}>{saving ? "Confirming your visit…" : "Confirm appointment"} <span className="button-arrow" aria-hidden="true">→</span></button>
            <p className="booking-terms">By booking, you agree to our appointment and cancellation policies. Location sharing is optional and limited to this visit.</p>
          </form> : <div className="booking-sign-in">
            <p>{user ? "Please use a patient account to book an appointment." : "Sign in as a patient to add your details and confirm this appointment."}</p>
            <button type="button" className="button button-primary book-button" disabled={!slot} onClick={() => user ? setError("Only patient accounts can book appointments.") : navigate("/login", { state: { from: `/appointment/${docId}`, fromState: { booking: { date, slot } } } })}>{user ? "Patient account required" : "Sign in to book"} <span className="button-arrow" aria-hidden="true">→</span></button>
          </div>}
        </section>
      </div>
    </div>
  );
}
