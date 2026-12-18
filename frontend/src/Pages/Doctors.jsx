import { useEffect, useMemo, useState } from "react";
import { m as motion } from "framer-motion";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { formatDoctorExperience } from "../services/formatDoctorExperience";
import { commonSpecialties } from "../services/specialties";
import DoctorImage from "../Components/DoctorImage";
import DoctorCardSkeleton from "../Components/DoctorCardSkeleton";

const hasFee = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));

const SPECIALTY_TO_DEPARTMENT = {
  "general physician": "General Medicine",
  gynecologist: "Gynecology & Obstetrics",
  dermatologist: "Dermatology",
  pediatrician: "Pediatrics",
  neurologist: "Neurology",
  gastroenterologist: "Gastroenterology",
  cardiologist: "Cardiology",
  orthopedist: "Orthopedics",
  ophthalmologist: "Ophthalmology",
  psychiatrist: "Psychiatry",
};

function specialtyToDepartmentName(speciality) {
  const value = String(speciality || "").trim();
  if (!value) return "";
  return SPECIALTY_TO_DEPARTMENT[value.toLowerCase()] || value;
}

function departmentMatchesSpeciality(departmentName, speciality) {
  const dept = String(departmentName || "").trim().toLowerCase();
  const spec = String(speciality || "").trim().toLowerCase();
  if (!dept || !spec) return false;
  if (dept === spec) return true;
  const mappedDept = specialtyToDepartmentName(spec).toLowerCase();
  if (mappedDept === dept || mappedDept.includes(dept) || dept.includes(mappedDept)) return true;
  const stem = spec.replace(/(ologist|iatrist|ician|ist)$/, "");
  return stem.length >= 4 && dept.includes(stem);
}

export default function Doctors() {
  const { speciality } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [specialities, setSpecialities] = useState(commonSpecialties);
  const [specialityError, setSpecialityError] = useState("");
  const [query, setQuery] = useState(searchParams.get("q") || "");
  const [selected, setSelected] = useState(speciality || "All specialties");
  const [selectedDepartment, setSelectedDepartment] = useState(searchParams.get("department") || "");
  const [selectedHospital, setSelectedHospital] = useState(searchParams.get("hospitalId") || "");
  const [selectedCity, setSelectedCity] = useState("");
  const [maximumFee, setMaximumFee] = useState("");
  const [minimumExperience, setMinimumExperience] = useState("");
  const [minimumRating, setMinimumRating] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const [sortBy, setSortBy] = useState("rating");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const nextSelection = speciality ? decodeURIComponent(speciality) : "All specialties";
    setSelected(nextSelection);
    if (speciality) setSpecialities((current) => [...new Set([...current, nextSelection])].sort());
  }, [speciality]);

  useEffect(() => {
    setQuery(searchParams.get("q") || "");
    setSelectedHospital(searchParams.get("hospitalId") || "");
    setSelectedDepartment(searchParams.get("department") || "");
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api(availableOnly ? "/doctors?available=true" : "/doctors")
      .then(({ doctors: results }) => {
        if (!active) return;
        setDoctors(results || []);
        setSpecialities((current) => [...new Set([...current, ...(results || []).map((doctor) => doctor.speciality).filter(Boolean)])].sort());
        setError("");
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [availableOnly]);

  useEffect(() => {
    let active = true;
    api("/specializations")
      .then(({ specializations: results }) => {
        if (!active) return;
        const names = (results || []).map((item) => item.name).filter(Boolean);
        setSpecialities((current) => [...new Set([...current, ...names])].sort());
        setSpecialityError("");
      })
      .catch((requestError) => { if (active) setSpecialityError(requestError.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    api("/departments")
      .then(({ departments: results }) => {
        if (active) setDepartments(results || []);
      })
      .catch(() => {
        if (active) setDepartments([]);
      });
    return () => { active = false; };
  }, []);

  const hospitalOptions = useMemo(() => [...new Map(doctors
    .filter((doctor) => doctor.hospital?._id && doctor.hospital?.name)
    .map((doctor) => [doctor.hospital._id, doctor.hospital.name])).entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((first, second) => first.name.localeCompare(second.name)), [doctors]);

  const cityOptions = useMemo(() => [...new Set(doctors.map((doctor) => doctor.hospital?.address?.city).filter(Boolean))].sort((first, second) => first.localeCompare(second)), [doctors]);

  const departmentOptions = useMemo(() => {
    const grouped = new Map();
    const addDepartment = (name, id) => {
      const cleanName = String(name || "").trim();
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      if (!grouped.has(key)) {
        grouped.set(key, { key, name: cleanName, ids: new Set() });
      }
      if (id) grouped.get(key).ids.add(String(id));
    };

    for (const department of departments) {
      const deptHospitalId = department.hospital?._id || department.hospital;
      if (selectedHospital && deptHospitalId && String(deptHospitalId) !== selectedHospital) continue;
      addDepartment(department.name, department._id);
    }

    for (const doctor of doctors) {
      if (selectedHospital && doctor.hospital?._id !== selectedHospital) continue;
      if (doctor.department?.name) {
        addDepartment(doctor.department.name, doctor.department._id);
      }
    }

    if (grouped.size === 0) {
      for (const spec of specialities) {
        addDepartment(specialtyToDepartmentName(spec));
      }
    }

    return [...grouped.values()]
      .map((entry) => ({
        key: entry.key,
        name: entry.name,
        ids: [...entry.ids],
      }))
      .sort((first, second) => first.name.localeCompare(second.name));
  }, [departments, doctors, selectedHospital, specialities]);

  const visibleDoctors = useMemo(() => {
    const activeDepartment = departmentOptions.find(
      (entry) => entry.key === selectedDepartment.toLowerCase() || entry.ids.includes(selectedDepartment),
    );

    return doctors.filter((doctor) => {
      const matchesSpeciality = selected === "All specialties" || doctor.speciality?.toLowerCase() === selected.toLowerCase();
      const matchesDepartment = !selectedDepartment || (
        (doctor.department?._id && activeDepartment?.ids.includes(String(doctor.department._id)))
        || (doctor.department?.name && doctor.department.name.toLowerCase() === (activeDepartment?.name || selectedDepartment).toLowerCase())
        || departmentMatchesSpeciality(activeDepartment?.name || selectedDepartment, doctor.speciality)
      );
      const terms = `${doctor.name} ${doctor.speciality} ${doctor.department?.name || ""} ${doctor.hospital?.name || ""} ${doctor.hospital?.address?.city || ""} ${doctor.hospital?.address?.region || ""}`.toLowerCase();
      const matchesHospital = !selectedHospital || doctor.hospital?._id === selectedHospital;
      const matchesCity = !selectedCity || doctor.hospital?.address?.city?.toLowerCase() === selectedCity.toLowerCase();
      const fee = Number(doctor.fees);
      const matchesFee = !maximumFee || (hasFee(doctor.fees) && fee <= Number(maximumFee));
      const experience = Number.parseFloat(String(doctor.experience || "").match(/\d+(\.\d+)?/)?.[0] || "0");
      const matchesExperience = !minimumExperience || experience >= Number(minimumExperience);
      const matchesRating = !minimumRating || (Number(doctor.rating) || 0) >= Number(minimumRating);
      return matchesSpeciality && matchesDepartment && matchesHospital && matchesCity && matchesFee && matchesExperience && matchesRating && terms.includes(query.trim().toLowerCase());
    }).sort((first, second) => {
      if (sortBy === "fee-asc" || sortBy === "fee-desc") {
        const firstHasFee = hasFee(first.fees);
        const secondHasFee = hasFee(second.fees);
        if (firstHasFee !== secondHasFee) return firstHasFee ? -1 : 1;
        const firstFee = Number(first.fees);
        const secondFee = Number(second.fees);
        return (sortBy === "fee-asc" ? firstFee - secondFee : secondFee - firstFee) || first.name.localeCompare(second.name);
      }
      if (sortBy === "name") return first.name.localeCompare(second.name);
      return (Number(second.rating) || 0) - (Number(first.rating) || 0) || first.name.localeCompare(second.name);
    });
  }, [doctors, departmentOptions, selected, selectedDepartment, query, selectedHospital, selectedCity, maximumFee, minimumExperience, minimumRating, sortBy]);

  const chooseSpecialty = (value) => {
    setSelected(value);
    if (value === "All specialties") navigate("/doctors");
    else navigate(`/doctors/${encodeURIComponent(value)}`);
  };

  const updateQuery = (value) => {
    setQuery(value);
    const params = new URLSearchParams(searchParams);
    if (value) params.set("q", value);
    else params.delete("q");
    setSearchParams(params, { replace: true });
  };

  const updateDepartment = (value) => {
    setSelectedDepartment(value);
    const params = new URLSearchParams(searchParams);
    if (value) params.set("department", value);
    else params.delete("department");
    setSearchParams(params, { replace: true });
  };

  const clearExtraFilters = () => {
    setSelectedDepartment("");
    setSelectedHospital("");
    setSelectedCity("");
    setMaximumFee("");
    setMinimumExperience("");
    setMinimumRating("");
    setAvailableOnly(false);
    setSearchParams(query ? { q: query } : {}, { replace: true });
  };

  return (
    <div className="directory-page">
      <div className="page-intro"><span className="eyebrow">YOUR CARE TEAM</span><h1>Find the right doctor</h1><p>Browse experienced specialists and book a time that works for you.</p></div>
      <div className="directory-tools">
        <div className="directory-search"><span aria-hidden="true">⌕</span><input value={query} onChange={(event) => updateQuery(event.target.value)} aria-label="Search doctors by name, specialty, or hospital" placeholder="Doctor, specialty, or hospital" />{query && <button className="directory-search-clear" type="button" onClick={() => updateQuery("")} aria-label="Clear search">×</button>}</div>
        <label className="select-wrap"><span className="sr-only">Filter by specialty</span><select value={selected} onChange={(event) => chooseSpecialty(event.target.value)}><option>All specialties</option>{specialities.map((item) => <option key={item}>{item}</option>)}</select><span aria-hidden="true">⌄</span></label>
      </div>
      <div className="directory-filter-row">
        <label className="select-wrap">
          <span className="sr-only">Filter by department</span>
          <select aria-label="Filter by department" value={selectedDepartment} onChange={(event) => updateDepartment(event.target.value)}>
            <option value="">All departments</option>
            {departmentOptions.map((dept) => <option value={dept.key} key={dept.key}>{dept.name}</option>)}
          </select>
          <span aria-hidden="true">⌄</span>
        </label>
        <label className="select-wrap"><span className="sr-only">Filter by hospital</span><select aria-label="Filter by hospital" value={selectedHospital} onChange={(event) => setSelectedHospital(event.target.value)}><option value="">All hospitals</option>{hospitalOptions.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select><span aria-hidden="true">⌄</span></label>
        <label className="select-wrap"><span className="sr-only">Filter by city</span><select aria-label="Filter by city" value={selectedCity} onChange={(event) => setSelectedCity(event.target.value)}><option value="">All locations</option>{cityOptions.map((city) => <option value={city} key={city}>{city}</option>)}</select><span aria-hidden="true">⌄</span></label>
        <label className="directory-fee-filter">Maximum fee <span>₹</span><input type="number" min="0" step="100" value={maximumFee} onChange={(event) => setMaximumFee(event.target.value)} placeholder="Any fee" aria-label="Maximum consultation fee in rupees" /></label>
        <label className="select-wrap"><span className="sr-only">Minimum experience</span><select aria-label="Filter by minimum experience" value={minimumExperience} onChange={(event) => setMinimumExperience(event.target.value)}><option value="">Any experience</option><option value="1">1+ years</option><option value="5">5+ years</option><option value="10">10+ years</option><option value="15">15+ years</option></select><span aria-hidden="true">⌄</span></label>
        <label className="select-wrap"><span className="sr-only">Minimum rating</span><select aria-label="Filter by minimum rating" value={minimumRating} onChange={(event) => setMinimumRating(event.target.value)}><option value="">Any rating</option><option value="3">3+ stars</option><option value="4">4+ stars</option><option value="4.5">4.5+ stars</option></select><span aria-hidden="true">⌄</span></label>
        <label className="select-wrap"><span className="sr-only">Sort doctors</span><select aria-label="Sort doctors" value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="rating">Top rated</option><option value="fee-asc">Fee: low to high</option><option value="fee-desc">Fee: high to low</option><option value="name">Name: A to Z</option></select><span aria-hidden="true">⌄</span></label>
        <label className="directory-availability-filter">
          <input type="checkbox" checked={availableOnly} onChange={(event) => setAvailableOnly(event.target.checked)} />
          <span><strong>Availability</strong><small>Open appointments in the next 7 days</small></span>
        </label>
        {(selectedDepartment || selectedHospital || selectedCity || maximumFee || minimumExperience || minimumRating || availableOnly) && (
          <button type="button" className="text-link filter-clear-button" onClick={clearExtraFilters}>Clear extra filters</button>
        )}
      </div>
      <div className="specialty-filters" role="group" aria-label="Browse doctors by specialty">
        {["All specialties", ...specialities].map((item, index) => <button key={item} type="button" className={`specialty-chip${selected.toLowerCase() === item.toLowerCase() ? " active" : ""}`} style={{ animationDelay: `${index * 45}ms` }} aria-pressed={selected.toLowerCase() === item.toLowerCase()} onClick={() => chooseSpecialty(item)}>{item}</button>)}
      </div>
      {specialityError && !error && <p className="specialty-data-note" role="status">Live specialty options are unavailable. Showing common specialties instead. {specialityError}</p>}
      <div className="directory-meta"><strong>{visibleDoctors.length} specialist{visibleDoctors.length === 1 ? "" : "s"}</strong><span>Verified clinicians · Secure booking</span></div>
      {loading ? <DoctorCardSkeleton count={6} className="directory-grid" /> : error ? <div className="error-state" role="alert"><strong>We couldn’t load the doctor directory.</strong><p>{error}</p><button className="button button-outline" onClick={() => window.location.reload()}>Try again</button></div> : visibleDoctors.length ? (
        <div className="doctor-grid directory-grid">
          {visibleDoctors.map((doctor, index) => (
            <motion.button className="doctor-card" key={doctor._id} onClick={() => navigate(`/appointment/${doctor._id}`)} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: Math.min(index * 0.035, 0.25), ease: [0.16, 1, 0.3, 1] }} whileHover={{ y: -4 }} whileTap={{ scale: 0.985 }}>
              <div className="doctor-photo-wrap"><DoctorImage src={doctor.image} name={doctor.name} alt="" /><span className="availability-tag"><i /> Verified</span></div>
              <div className="doctor-card-content"><div className="doctor-name-row"><strong>{doctor.name}</strong>{doctor.rating > 0 && <span className="doctor-rating">★ {doctor.rating}</span>}</div><p>{doctor.speciality}</p><div className="doctor-experience"><span>Experience</span><strong>{formatDoctorExperience(doctor.experience)}</strong></div><div className="doctor-directory-credentials">{doctor.degree && <span>{doctor.degree}</span>}{hasFee(doctor.fees) && <span>₹{doctor.fees}</span>}</div><div className="doctor-card-foot"><span>{doctor.hospital?.name || doctor.hospital?.address?.city || "MediBook clinician"}</span><span className="card-arrow">Book appointment <span aria-hidden="true">→</span></span></div></div>
            </motion.button>
          ))}
        </div>
      ) : <div className="empty-state"><span className="empty-icon">⌕</span><strong>No doctors found</strong><p>Try a different name, department, or specialty. Our directory is updated regularly.</p><button className="text-link" onClick={() => { setQuery(""); clearExtraFilters(); chooseSpecialty("All specialties"); }}>Clear filters <span className="arrow-inline" aria-hidden="true">→</span></button></div>}
    </div>
  );
}
