import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  ShieldCheck,
  Star,
} from "lucide-react";
import { useApp } from "../contexts/AppContext";
import { api, hospitalDate } from "../api/client";
import { formatDoctorExperience } from "../services/formatDoctorExperience";
import { approximateTravelMinutes, directionsUrl, distanceInKilometers, getBrowserLocation, reverseGeocodeOpenStreetMap, searchOpenStreetMap } from "../services/geo";
import DoctorImage from "../Components/DoctorImage";
import GuestBookingPanel from "../Components/GuestBookingPanel";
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
  const { docId: routeDocId } = useParams();
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const { user } = useApp();

  const [bookingOptions, setBookingOptions] = useState({ hospitals: [], departments: [], doctors: [] });
  const [selectedHospitalId, setSelectedHospitalId] = useState("");
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("");
  const [activeDocId, setActiveDocId] = useState(routeDocId || routeLocation.state?.booking?.doctorId || "");

  const [timeZone, setTimeZone] = useState("Asia/Kolkata");
  const days = useMemo(() => getDays(timeZone), [timeZone]);
  const [doctor, setDoctor] = useState(null);
  const [availability, setAvailability] = useState([]);
  const [date, setDate] = useState(routeLocation.state?.booking?.date || hospitalDate());
  const [slot, setSlot] = useState(routeLocation.state?.booking?.slot || "");
  const [reasonForVisit, setReasonForVisit] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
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

  useEffect(() => {
    if (routeDocId) setActiveDocId(routeDocId);
  }, [routeDocId]);

  useEffect(() => {
    let active = true;
    api("/schedules/booking-options")
      .then((data) => {
        if (!active) return;
        const hospitals = data.hospitals || [];
        const departments = data.departments || [];
        const doctors = data.doctors || [];
        setBookingOptions({ hospitals, departments, doctors });
        if (!routeDocId && !activeDocId) {
          const firstDoc = doctors[0];
          if (firstDoc) {
            setSelectedHospitalId(firstDoc.hospital?._id || firstDoc.hospital || "");
            setSelectedDepartmentId(firstDoc.department?._id || firstDoc.department || "");
            setActiveDocId(firstDoc._id);
          } else {
            setLoading(false);
          }
        }
      })
      .catch(() => {
        if (active && !routeDocId) setLoading(false);
      });
    return () => { active = false; };
  }, [routeDocId]);

  const filteredDepartments = useMemo(() => {
    if (!selectedHospitalId) return bookingOptions.departments;
    return bookingOptions.departments.filter((d) => (d.hospital?._id || d.hospital) === selectedHospitalId);
  }, [bookingOptions.departments, selectedHospitalId]);

  const filteredDoctors = useMemo(() => {
    return bookingOptions.doctors.filter((doc) => {
      const hId = doc.hospital?._id || doc.hospital;
      const dId = doc.department?._id || doc.department;
      if (selectedHospitalId && hId !== selectedHospitalId) return false;
      if (selectedDepartmentId && dId !== selectedDepartmentId) return false;
      return true;
    });
  }, [bookingOptions.doctors, selectedHospitalId, selectedDepartmentId]);

  const selectedAvailability = useMemo(
    () => availability.find((item) => (item.dateStr || item.date?.slice?.(0, 10)) === date),
    [availability, date],
  );

  const selectedSlotObj = useMemo(
    () => (selectedAvailability?.slots || []).find((item) => item.startAt === slot) || null,
    [selectedAvailability, slot],
  );

  const displayFee = selectedSlotObj?.consultationFee ?? doctor?.consultationFee ?? doctor?.fees ?? 750;

  const refreshAvailability = useCallback(async (update) => {
    if (!activeDocId) return;
    if (update && update.doctorId !== activeDocId) return;
    const fromStr = date < days[0] ? date : days[0];
    const toStr = date > days[6] ? date : days[6];
    try {
      const result = await api(`/schedules/slots?doctorId=${encodeURIComponent(activeDocId)}&from=${fromStr}&to=${toStr}`);
      setAvailability(result.availability || []);
    } catch {
      try {
        const fallback = await api(`/doctors/${encodeURIComponent(activeDocId)}/availability?from=${days[0]}&to=${days[6]}`);
        setAvailability(fallback.availability || []);
      } catch (requestError) {
        setError(requestError.message);
      }
    }
  }, [activeDocId, date, days]);

  useAppointmentUpdates(undefined, refreshAvailability);

  useEffect(() => {
    setSelectedLocation(routeLocation.state?.patientLocation || null);
    setLocationConsent(false);
  }, [activeDocId, routeLocation.state]);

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
    if (!activeDocId) {
      setDoctor(null);
      setAvailability([]);
      return undefined;
    }
    let active = true;
    setLoadingSlots(true);
    const loadBookingDetails = async () => {
      try {
        const doctorData = await api(`/doctors/${encodeURIComponent(activeDocId)}`);
        if (!active) return;
        const loadedDoctor = doctorData.doctor;
        const zone = loadedDoctor?.hospital?.timeZone || "Asia/Kolkata";
        const doctorDays = getDays(zone);
        setDoctor(loadedDoctor);
        setTimeZone(zone);
        if (loadedDoctor?.hospital?._id) setSelectedHospitalId(loadedDoctor.hospital._id);
        if (loadedDoctor?.department?._id) setSelectedDepartmentId(loadedDoctor.department._id);

        const requestedBooking = routeLocation.state?.booking;
        const requestedDate = requestedBooking?.date && requestedBooking.date >= doctorDays[0]
          ? requestedBooking.date
          : doctorDays[0];
        setDate(requestedDate);
        setSlot(requestedBooking?.date ? requestedBooking.slot || "" : "");

        const fromStr = requestedDate < doctorDays[0] ? requestedDate : doctorDays[0];
        const toStr = requestedDate > doctorDays[6] ? requestedDate : doctorDays[6];
        const availabilityData = await api(`/schedules/slots?doctorId=${encodeURIComponent(activeDocId)}&from=${fromStr}&to=${toStr}`);
        if (!active) return;
        setAvailability(availabilityData.availability || []);
        setError("");
      } catch (requestError) {
        if (active) setError(requestError.message);
      } finally {
        if (active) {
          setLoading(false);
          setLoadingSlots(false);
        }
      }
    };
    loadBookingDetails();
    return () => { active = false; };
  }, [activeDocId, routeLocation.state]);

  const handleDateChange = async (nextDate) => {
    setDate(nextDate);
    setSlot("");
    if (!activeDocId || !nextDate) return;
    const alreadyLoaded = availability.some((item) => (item.dateStr || item.date?.slice?.(0, 10)) === nextDate);
    if (alreadyLoaded) return;
    setLoadingSlots(true);
    try {
      const data = await api(`/schedules/slots?doctorId=${encodeURIComponent(activeDocId)}&date=${encodeURIComponent(nextDate)}`);
      const nextDays = data.availability || [];
      setAvailability((current) => {
        const existingMap = new Map(current.map((d) => [d.dateStr || d.date?.slice?.(0, 10), d]));
        for (const d of nextDays) existingMap.set(d.dateStr || d.date?.slice?.(0, 10), d);
        return [...existingMap.values()];
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingSlots(false);
    }
  };

  const handleHospitalSelect = (hospitalId) => {
    setSelectedHospitalId(hospitalId);
    const nextDepts = bookingOptions.departments.filter((d) => !hospitalId || (d.hospital?._id || d.hospital) === hospitalId);
    const nextDeptId = nextDepts[0]?._id || "";
    setSelectedDepartmentId(nextDeptId);
    const nextDocs = bookingOptions.doctors.filter((doc) => {
      const hId = doc.hospital?._id || doc.hospital;
      const dId = doc.department?._id || doc.department;
      return (!hospitalId || hId === hospitalId) && (!nextDeptId || dId === nextDeptId);
    });
    const nextDocId = nextDocs[0]?._id || "";
    setActiveDocId(nextDocId);
    setSlot("");
    if (nextDocId && routeDocId) navigate(`/appointment/${nextDocId}`, { replace: true });
  };

  const handleDepartmentSelect = (departmentId) => {
    setSelectedDepartmentId(departmentId);
    const nextDocs = bookingOptions.doctors.filter((doc) => {
      const hId = doc.hospital?._id || doc.hospital;
      const dId = doc.department?._id || doc.department;
      return (!selectedHospitalId || hId === selectedHospitalId) && (!departmentId || dId === departmentId);
    });
    const nextDocId = nextDocs[0]?._id || "";
    setActiveDocId(nextDocId);
    setSlot("");
    if (nextDocId && routeDocId) navigate(`/appointment/${nextDocId}`, { replace: true });
  };

  const handleDoctorSelect = (nextDocId) => {
    setActiveDocId(nextDocId);
    setSlot("");
    if (nextDocId && routeDocId) navigate(`/appointment/${nextDocId}`, { replace: true });
  };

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
    if (!activeDocId) return;
    if (user?.role !== "patient") {
      navigate("/login", { state: { from: `/appointment/${activeDocId}`, fromState: { booking: { doctorId: activeDocId, date, slot } } } });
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
          doctorId: activeDocId,
          ...(selectedSlotObj?.scheduleId ? { scheduleId: selectedSlotObj.scheduleId } : {}),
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
      await refreshAvailability();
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

  if (loading && activeDocId && !doctor) return <div className="loading-line page-loading">Checking the doctor’s schedule…</div>;

  const hospitalLocation = doctor?.hospital?.location;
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
      <button type="button" className="back-link inline-flex items-center gap-2" onClick={() => navigate("/doctors")}>
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        <span>Back to doctors</span>
      </button>

      {bookingOptions.hospitals.length > 0 && (
        <section className="sched-guided-selector" aria-label="Select hospital, department, and doctor">
          <div className="sched-guided-header">
            <span className="eyebrow">APPOINTMENT BOOKING</span>
            <h2>1. Select Hospital, Department &amp; Doctor</h2>
          </div>
          <div className="sched-guided-grid">
            <label>
              Hospital
              <select value={selectedHospitalId} onChange={(e) => handleHospitalSelect(e.target.value)}>
                <option value="">All hospitals</option>
                {bookingOptions.hospitals.map((h) => (
                  <option key={h._id} value={h._id}>{h.name}{h.address?.city ? ` (${h.address.city})` : ""}</option>
                ))}
              </select>
            </label>
            <label>
              Department
              <select value={selectedDepartmentId} onChange={(e) => handleDepartmentSelect(e.target.value)}>
                <option value="">All departments</option>
                {filteredDepartments.map((d) => (
                  <option key={d._id} value={d._id}>{d.name}</option>
                ))}
              </select>
            </label>
            <label>
              Doctor
              <select value={activeDocId} onChange={(e) => handleDoctorSelect(e.target.value)}>
                <option value="">Select a doctor</option>
                {filteredDoctors.map((doc) => (
                  <option key={doc._id} value={doc._id}>{doc.name} — {doc.speciality}</option>
                ))}
              </select>
            </label>
          </div>
        </section>
      )}

      {!doctor ? (
        <div className="empty-state">
          <strong>Select a doctor above to view available time slots</strong>
          <p>Choose a hospital, department, and clinician to inspect live schedules and book an appointment.</p>
          <button type="button" className="button button-outline" onClick={() => navigate("/doctors")}>Browse doctor directory</button>
        </div>
      ) : (
        <div className="booking-layout">
          <section className="doctor-profile-card">
            <div className="profile-image"><DoctorImage src={doctor.image} name={doctor.name} alt={`${doctor.name} profile photo`} /><span className="availability-tag"><i /> Verified clinician</span></div>
            <div className="profile-copy">
              <div className="profile-title"><div><span className="eyebrow">{doctor.department?.name ? `${doctor.department.name} · ${doctor.speciality}` : doctor.speciality}</span><h1>{doctor.name}</h1></div><span className="verified-badge inline-flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Verified</span></div>
              <p className="profile-credentials">{doctor.degree || "Board-certified specialist"} <span>·</span> {formatDoctorExperience(doctor.experience)}</p>
              <p className="profile-about">{doctor.about || "Providing thoughtful, evidence-based care with a focus on your individual needs."}</p>
              <div className="profile-facts">
                <span className="inline-flex items-center gap-1.5">
                  <Star className="h-3.5 w-3.5 text-amber-500 fill-current" aria-hidden="true" />
                  <b>{doctor.rating > 0 ? doctor.rating : "New clinician"}</b>{doctor.rating > 0 ? " patient rating" : ""}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  {formatDoctorExperience(doctor.experience)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  {doctor.hospital?.name || "MediBook Health"}
                </span>
              </div>
              <div className="profile-fee"><span>Consultation fee</span><strong className="tabular-nums">₹{displayFee}</strong></div>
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
            <div className="booking-heading"><div><span className="eyebrow">2. SELECT DATE &amp; SLOT</span><h2>Choose a time</h2></div><span className="secure-label"><span /> Secure booking</span></div>
            <div className="sched-booking-date-bar">
              <p className="booking-caption">Select from upcoming 7 days or pick a specific appointment date</p>
              <label className="sched-date-picker-inline">
                Pick date
                <input
                  type="date"
                  min={days[0]}
                  value={date}
                  onChange={(e) => e.target.value && handleDateChange(e.target.value)}
                />
              </label>
            </div>
            <div className="date-picker" role="group" aria-label="Choose appointment date">
              {days.map((day) => {
                const entry = availability.find((item) => (item.dateStr || item.date?.slice?.(0, 10)) === day);
                const isAvailable = Boolean(entry && !entry.isBlocked && entry.slots?.some((item) => !item.isBooked));
                const current = new Date(`${day}T12:00:00.000Z`);
                return (
                  <button
                    type="button"
                    key={day}
                    disabled={!isAvailable}
                    className={`date-option${date === day ? " selected" : ""}`}
                    onClick={() => { setDate(day); setSlot(""); }}
                  >
                    <small>{current.toLocaleDateString("en", { weekday: "short", timeZone })}</small>
                    <strong>{current.toLocaleDateString("en", { day: "numeric", timeZone })}</strong>
                    <small>{current.toLocaleDateString("en", { month: "short", timeZone })}</small>
                  </button>
                );
              })}
            </div>
            <div className="slots-heading"><strong>Available times</strong><span>Hospital local time ({timeZone})</span></div>
            {loadingSlots ? (
              <div className="loading-line">Checking live slot availability…</div>
            ) : selectedAvailability?.isBlocked ? (
              <div className="sched-blocked-notice" role="status">
                <strong>Unavailable on {date}</strong>
                <p>{selectedAvailability.blockReason || "Doctor or hospital is unavailable on this date."}</p>
              </div>
            ) : (
              <div className="time-slots" role="group" aria-label="Choose appointment time">
                {(selectedAvailability?.slots || []).map((item) => {
                  const unavailable = Boolean(item.isBooked);
                  return (
                    <button
                      type="button"
                      key={item.startAt}
                      disabled={unavailable}
                      title={unavailable ? `Unavailable (${item.status || "booked"})` : `${item.startAt}${item.endTime ? `–${item.endTime}` : ""}`}
                      className={`time-slot${slot === item.startAt ? " selected" : ""}${unavailable ? " sched-slot-unavailable" : ""}`}
                      onClick={() => !unavailable && setSlot(item.startAt)}
                    >
                      <span className="tabular-nums">{item.startAt}</span>
                      {unavailable && <small className="sched-slot-tag">{item.status === "leave" ? "Leave" : item.status === "holiday" ? "Holiday" : item.status === "past" ? "Past" : "Booked"}</small>}
                    </button>
                  );
                })}
                {(!selectedAvailability?.slots?.length || !selectedAvailability.slots.some((item) => !item.isBooked)) && (
                  <p className="no-slots">No open slots on this date. Please choose another day.</p>
                )}
              </div>
            )}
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
              <div className="booking-form-section rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/60 sm:p-5">
                <div className="mb-3">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">Payment &amp; Checkout</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">Payment is recorded only after verified checkout or authorized reception collection.</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                    paymentMethod === "razorpay"
                      ? "border-blue-600 bg-blue-50/80 ring-2 ring-blue-600/15 dark:border-blue-500 dark:bg-blue-950/50"
                      : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                  } ${!paymentMethods.razorpay ? "opacity-60 cursor-not-allowed" : ""}`}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="razorpay"
                      className="mt-1"
                      checked={paymentMethod === "razorpay"}
                      disabled={!paymentMethods.razorpay}
                      onChange={() => setPaymentMethod("razorpay")}
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                        <CreditCard className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                        <span>Online · Razorpay</span>
                      </span>
                      <small className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">
                        {paymentMethods.razorpay ? "UPI, cards, net banking & wallets." : "Contact hospital to enable online checkout."}
                      </small>
                    </span>
                  </label>

                  <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
                    paymentMethod === "cash-at-hospital"
                      ? "border-blue-600 bg-blue-50/80 ring-2 ring-blue-600/15 dark:border-blue-500 dark:bg-blue-950/50"
                      : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                  } ${!paymentMethods.cashAtHospital ? "opacity-60 cursor-not-allowed" : ""}`}>
                    <input
                      type="radio"
                      name="paymentMethod"
                      value="cash-at-hospital"
                      className="mt-1"
                      checked={paymentMethod === "cash-at-hospital"}
                      disabled={!paymentMethods.cashAtHospital}
                      onChange={() => setPaymentMethod("cash-at-hospital")}
                    />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                        <Banknote className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>Cash at Hospital</span>
                      </span>
                      <small className="mt-0.5 block text-xs text-slate-600 dark:text-slate-400">
                        Confirm slot now and pay fee at hospital reception upon arrival.
                      </small>
                    </span>
                  </label>
                </div>

                <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>Doctor consultation ({slot || "Select a slot above"})</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">₹{displayFee}</span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>Selected payment mode</span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {paymentMethod === "cash-at-hospital" ? "Pay at hospital desk" : "Pay online after confirmation"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-sm font-bold text-slate-900 dark:border-slate-800 dark:text-white">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                      <span>Total Consultation Fee</span>
                    </span>
                    <span className="text-lg tabular-nums">₹{displayFee}</span>
                  </div>
                </div>
              </div>

              {bookingProfileError && <p className="inline-error" role="alert">{bookingProfileError}</p>}
              {error && <p className="inline-error" role="alert">{error}</p>}
              {alternativeSlots.length > 0 && <div className="doctor-alternative-slots"><strong>Suggested open times</strong>{alternativeSlots.map((item) => <button type="button" key={`${item.date}-${item.slot}`} onClick={() => { handleDateChange(item.date); setSlot(item.slot); setAlternativeSlots([]); }}>{item.date} · {item.slot}</button>)}</div>}
              <button
                type="submit"
                className="button button-primary book-button min-h-[48px] w-full text-sm font-semibold"
                disabled={!slot || saving || !paymentMethods[paymentMethod === "razorpay" ? "razorpay" : "cashAtHospital"]}
              >
                <span>{saving ? "Confirming your visit…" : slot ? `Confirm appointment · ${date} at ${slot}` : "Select a time slot to confirm"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <p className="booking-terms">By booking, you agree to our appointment and cancellation policies. Location sharing is optional and limited to this visit.</p>
            </form> : (
              <div className="space-y-4">
                <div className="booking-sign-in">
                  <p>{user ? "Please use a patient account to book a registered appointment." : "Sign in for saved records, or book below as a Guest in 30 seconds with Mobile OTP."}</p>
                  <button type="button" className="button button-primary book-button min-h-[46px]" disabled={!slot} onClick={() => user ? setError("Only patient accounts can book appointments.") : navigate("/login", { state: { from: `/appointment/${activeDocId}`, fromState: { booking: { doctorId: activeDocId, date, slot } } } })}>
                    <span>{user ? "Patient account required" : "Sign in to book"}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                {!user && (
                  <GuestBookingPanel
                    doctorId={activeDocId}
                    doctorName={doctor.name}
                    hospitalName={doctor.hospital?.name || "MediBook Care Hospital"}
                    selectedDate={date}
                    selectedSlot={slot}
                  />
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
