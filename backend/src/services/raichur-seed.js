import bcrypt from "bcryptjs";
import {
  Department,
  Doctor,
  DoctorAvailability,
  Hospital,
  Nurse,
  Patient,
  Specialization,
  User,
} from "../models/index.js";

export const SAMPLE_PASSWORD_MESSAGE = "Password must be at least 12 characters and include uppercase, lowercase, a number, and a symbol.";

export function isValidSamplePassword(password) {
  return typeof password === "string"
    && password.length >= 12
    && password.length <= 128
    && /[a-z]/.test(password)
    && /[A-Z]/.test(password)
    && /\d/.test(password)
    && /[^A-Za-z0-9]/.test(password);
}

const DEPARTMENT_CATALOG = Object.freeze({
  "General Medicine": { code: "GEN", specialties: ["General Medicine", "Internal Medicine", "General physician"] },
  Cardiology: { code: "CARD", specialties: ["Cardiology", "Interventional Cardiology", "Cardiologist"] },
  Gynecology: { code: "GYNE", specialties: ["Gynecology", "Obstetrics", "Gynecologist"] },
  Orthopedics: { code: "ORTH", specialties: ["Orthopedics", "Joint Replacement", "Trauma Care"] },
  Pediatrics: { code: "PED", specialties: ["Pediatrics", "Neonatology", "Pediatrician"] },
  Neurology: { code: "NEUR", specialties: ["Neurology", "Stroke Care", "Neurologist"] },
  Dermatology: { code: "DERM", specialties: ["Dermatology", "Clinical Dermatology", "Dermatologist"] },
  ENT: { code: "ENT", specialties: ["ENT", "Otorhinolaryngology", "ENT Specialist"] },
});

export const RAICHUR_HOSPITALS = Object.freeze([
  {
    key: "navodaya",
    registrationNumber: "KA-RCR-NMCH-001",
    name: "Navodaya Medical College Hospital & Research Centre",
    shortName: "Navodaya Hospital",
    hospitalType: "teaching-hospital",
    ownership: "trust",
    establishedYear: 2001,
    description: "Multi-specialty teaching hospital and research centre serving Raichur and surrounding districts with 24/7 emergency, ICU, and inpatient care.",
    address: {
      line1: "Mantralayam Road, Navodaya Nagar",
      landmark: "Near Navodaya Education Trust Campus",
      city: "Raichur",
      district: "Raichur",
      region: "Karnataka",
      state: "Karnataka",
      pinCode: "584103",
      postalCode: "584103",
      country: "India",
    },
    phone: "+91 8532 223100",
    emergencyPhone: "+91 8532 223108",
    email: "info@navodaya.medibook.example",
    workingHours: "24/7 Emergency · OPD Mon–Sat 09:00–17:00",
    workingHoursSchedule: {
      openingTime: "09:00",
      closingTime: "17:00",
      emergencyAvailability: true,
      weeklyHolidays: ["Sunday"],
      is24x7: true,
    },
    location: { latitude: 16.212, longitude: 77.3596 },
    hasEmergencyDepartment: true,
    facilities: [
      "24/7 Emergency",
      "ICU",
      "NICU",
      "PICU",
      "Operation Theatre",
      "Pharmacy",
      "Laboratory",
      "MRI",
      "CT Scan",
      "X-Ray",
      "Blood Bank",
      "Ambulance",
      "Physiotherapy",
      "Cafeteria",
      "Parking",
      "Wheelchair Accessibility",
      "Inpatient Services",
      "Outpatient Services",
    ],
    services: ["OPD Services", "Inpatient Services", "Emergency Care", "Diagnostic Services", "Surgery & Procedures", "Maternal Care"],
    capacity: {
      totalBedCapacity: 1000,
      generalWardBeds: 680,
      semiPrivateRoomBeds: 120,
      privateRoomBeds: 80,
      icuBeds: 70,
      emergencyBeds: 50,
      operationTheatres: 14,
      rooms: 140,
      departments: 8,
      doctors: 4,
    },
  },
  {
    key: "rims",
    registrationNumber: "KA-RCR-RIMS-002",
    name: "Raichur Institute of Medical Sciences Teaching Hospital",
    shortName: "RIMS Raichur",
    hospitalType: "teaching-hospital",
    ownership: "government",
    establishedYear: 2007,
    description: "Public tertiary teaching hospital on Hyderabad Road providing accessible specialist consultations, diagnostics, and trauma care in Raichur.",
    address: {
      line1: "Hyderabad Road, RIMS Campus",
      landmark: "Opposite District Health Complex",
      city: "Raichur",
      district: "Raichur",
      region: "Karnataka",
      state: "Karnataka",
      pinCode: "584102",
      postalCode: "584102",
      country: "India",
    },
    phone: "+91 8532 238488",
    emergencyPhone: "+91 8532 238108",
    email: "info@rims.medibook.example",
    workingHours: "24/7 Emergency · OPD Mon–Sat 09:00–16:30",
    workingHoursSchedule: {
      openingTime: "09:00",
      closingTime: "16:30",
      emergencyAvailability: true,
      weeklyHolidays: ["Sunday"],
      is24x7: true,
    },
    location: { latitude: 16.2248, longitude: 77.3672 },
    hasEmergencyDepartment: true,
    facilities: [
      "24/7 Emergency",
      "ICU",
      "NICU",
      "Operation Theatre",
      "Pharmacy",
      "Laboratory",
      "CT Scan",
      "X-Ray",
      "Blood Bank",
      "Ambulance",
      "Parking",
      "Wheelchair Accessibility",
      "Inpatient Services",
      "Outpatient Services",
    ],
    services: ["OPD Services", "Inpatient Services", "Emergency Care", "Diagnostic Services", "Child Care"],
    capacity: {
      totalBedCapacity: 650,
      generalWardBeds: 480,
      semiPrivateRoomBeds: 60,
      privateRoomBeds: 30,
      icuBeds: 45,
      emergencyBeds: 35,
      operationTheatres: 9,
      rooms: 90,
      departments: 8,
      doctors: 3,
    },
  },
  {
    key: "suraksha",
    registrationNumber: "KA-RCR-SMH-003",
    name: "Suraksha Multi-Speciality Hospital Raichur",
    shortName: "Suraksha Hospital",
    hospitalType: "multi-speciality",
    ownership: "private",
    establishedYear: 2014,
    description: "Modern multi-speciality care centre near Station Road offering cardiac, ENT, general medicine, and 24/7 emergency support.",
    address: {
      line1: "Station Road, Lingasugur Cross",
      landmark: "Near Central Bus Stand",
      city: "Raichur",
      district: "Raichur",
      region: "Karnataka",
      state: "Karnataka",
      pinCode: "584101",
      postalCode: "584101",
      country: "India",
    },
    phone: "+91 8532 229500",
    emergencyPhone: "+91 8532 229108",
    email: "info@suraksha.medibook.example",
    workingHours: "24/7 Emergency · OPD Mon–Sat 09:00–20:00",
    workingHoursSchedule: {
      openingTime: "09:00",
      closingTime: "20:00",
      emergencyAvailability: true,
      weeklyHolidays: ["Sunday"],
      is24x7: true,
    },
    location: { latitude: 16.2012, longitude: 77.3461 },
    hasEmergencyDepartment: true,
    facilities: [
      "24/7 Emergency",
      "ICU",
      "Operation Theatre",
      "Pharmacy",
      "Laboratory",
      "CT Scan",
      "X-Ray",
      "Ambulance",
      "Physiotherapy",
      "Cafeteria",
      "Parking",
      "Wheelchair Accessibility",
      "Inpatient Services",
      "Outpatient Services",
    ],
    services: ["OPD Services", "Inpatient Services", "Emergency Care", "Diagnostic Services", "Surgery & Procedures"],
    capacity: {
      totalBedCapacity: 180,
      generalWardBeds: 90,
      semiPrivateRoomBeds: 36,
      privateRoomBeds: 24,
      icuBeds: 18,
      emergencyBeds: 12,
      operationTheatres: 4,
      rooms: 55,
      departments: 8,
      doctors: 3,
    },
  },
]);

export const RAICHUR_DOCTORS = Object.freeze([
  { name: "Dr. Rajeshwari Patil", email: "dr.rajeshwari@navodaya.medibook.example", phone: "+91 90000 20001", hospitalKey: "navodaya", department: "General Medicine", speciality: "General physician", degree: "MBBS, MD", experience: "12 years", fees: 400, licenseNumber: "KMC-RCR-1001", image: "/doctor-assets/doc1.png", about: "Senior general physician focused on primary care, chronic disease management, and preventive health." },
  { name: "Dr. Mahesh Kulkarni", email: "dr.mahesh@navodaya.medibook.example", phone: "+91 90000 20002", hospitalKey: "navodaya", department: "Cardiology", speciality: "Cardiologist", degree: "MBBS, MD, DM", experience: "14 years", fees: 700, licenseNumber: "KMC-RCR-1002", image: "/doctor-assets/doc2.png", about: "Consultant cardiologist specializing in preventive cardiology, hypertension, and cardiac diagnostics." },
  { name: "Dr. Kavitha Reddy", email: "dr.kavitha@navodaya.medibook.example", phone: "+91 90000 20003", hospitalKey: "navodaya", department: "Gynecology", speciality: "Gynecologist", degree: "MBBS, MS", experience: "10 years", fees: 600, licenseNumber: "KMC-RCR-1003", image: "/doctor-assets/doc3.png", about: "Obstetrician and gynecologist delivering maternal care, antenatal checkups, and women's health support." },
  { name: "Dr. Basavaraj Gowda", email: "dr.basavaraj@navodaya.medibook.example", phone: "+91 90000 20004", hospitalKey: "navodaya", department: "Orthopedics", speciality: "Orthopedics", degree: "MBBS, MS (Ortho)", experience: "11 years", fees: 550, licenseNumber: "KMC-RCR-1004", image: "/doctor-assets/doc4.png", about: "Orthopedic specialist handling fracture management, joint pain, and sports injury rehabilitation." },
  { name: "Dr. Sneha Deshmukh", email: "dr.sneha@rims.medibook.example", phone: "+91 90000 20005", hospitalKey: "rims", department: "Pediatrics", speciality: "Pediatrician", degree: "MBBS, MD (Ped)", experience: "9 years", fees: 300, licenseNumber: "KMC-RCR-1005", image: "/doctor-assets/doc5.png", about: "Pediatrician dedicated to newborn wellness, immunization guidance, and childhood developmental care." },
  { name: "Dr. Siddharth Naik", email: "dr.siddharth@rims.medibook.example", phone: "+91 90000 20006", hospitalKey: "rims", department: "Neurology", speciality: "Neurologist", degree: "MBBS, MD, DM", experience: "13 years", fees: 650, licenseNumber: "KMC-RCR-1006", image: "/doctor-assets/doc6.png", about: "Neurologist managing migraine, epilepsy, stroke recovery, and neuromuscular evaluations." },
  { name: "Dr. Ananya Joshi", email: "dr.ananya@rims.medibook.example", phone: "+91 90000 20007", hospitalKey: "rims", department: "Dermatology", speciality: "Dermatologist", degree: "MBBS, MD (Derm)", experience: "8 years", fees: 450, licenseNumber: "KMC-RCR-1007", image: "/doctor-assets/doc7.png", about: "Clinical dermatologist treating allergies, eczema, and preventive skin and hair health." },
  { name: "Dr. Venkatesh Rao", email: "dr.venkatesh@suraksha.medibook.example", phone: "+91 90000 20008", hospitalKey: "suraksha", department: "ENT", speciality: "ENT Specialist", degree: "MBBS, MS (ENT)", experience: "10 years", fees: 500, licenseNumber: "KMC-RCR-1008", image: "/doctor-assets/doc8.png", about: "ENT surgeon treating sinus, hearing, throat, and allergic airway conditions." },
  { name: "Dr. Priya Hiremath", email: "dr.priya@suraksha.medibook.example", phone: "+91 90000 20009", hospitalKey: "suraksha", department: "General Medicine", speciality: "General physician", degree: "MBBS, MD", experience: "7 years", fees: 400, licenseNumber: "KMC-RCR-1009", image: "/doctor-assets/doc9.png", about: "Internal medicine specialist focusing on diabetes care, fevers, and routine health checkups." },
  { name: "Dr. Praveen Shetty", email: "dr.praveen@suraksha.medibook.example", phone: "+91 90000 20010", hospitalKey: "suraksha", department: "Cardiology", speciality: "Cardiologist", degree: "MBBS, MD, DM", experience: "15 years", fees: 800, licenseNumber: "KMC-RCR-1010", image: "/doctor-assets/doc10.png", about: "Senior interventional cardiologist providing cardiac risk screening and acute heart care." },
]);

export const RAICHUR_NURSES = Object.freeze([
  { name: "Nurse Lakshmi Devi", email: "nurse.lakshmi@navodaya.medibook.example", phone: "+91 90000 30001", hospitalKey: "navodaya", department: "General Medicine", ward: "General Ward A", shift: "Day Shift" },
  { name: "Nurse Savitha Kumari", email: "nurse.savitha@navodaya.medibook.example", phone: "+91 90000 30002", hospitalKey: "navodaya", department: "Cardiology", ward: "Cardiac ICU", shift: "Night Shift" },
  { name: "Nurse Meenakshi Biradar", email: "nurse.meenakshi@rims.medibook.example", phone: "+91 90000 30003", hospitalKey: "rims", department: "Pediatrics", ward: "Pediatric Ward", shift: "Day Shift" },
  { name: "Nurse Jyothi Pawar", email: "nurse.jyothi@rims.medibook.example", phone: "+91 90000 30004", hospitalKey: "rims", department: "Neurology", ward: "Neuro ICU", shift: "Night Shift" },
  { name: "Nurse Rekha Chavan", email: "nurse.rekha@suraksha.medibook.example", phone: "+91 90000 30005", hospitalKey: "suraksha", department: "General Medicine", ward: "General Ward B", shift: "Day Shift" },
  { name: "Nurse Roopa Nadagouda", email: "nurse.roopa@suraksha.medibook.example", phone: "+91 90000 30006", hospitalKey: "suraksha", department: "Cardiology", ward: "Emergency ICU", shift: "Night Shift" },
]);

export const RAICHUR_RECEPTIONISTS = Object.freeze([
  { name: "Kiran Kumar", email: "reception.navodaya@medibook.example", phone: "+91 90000 40001", hospitalKey: "navodaya" },
  { name: "Deepa Angadi", email: "reception.rims@medibook.example", phone: "+91 90000 40002", hospitalKey: "rims" },
  { name: "Santosh Malipatil", email: "reception.suraksha@medibook.example", phone: "+91 90000 40003", hospitalKey: "suraksha" },
]);

export const RAICHUR_PATIENTS = Object.freeze([
  { name: "Aarav Sharan", email: "patient01@medibook.example", phone: "+91 90000 50001", age: 28, gender: "male", bloodGroup: "O+", area: "Navodaya Nagar", pinCode: "584103" },
  { name: "Bhavya Kulkarni", email: "patient02@medibook.example", phone: "+91 90000 50002", age: 32, gender: "female", bloodGroup: "A+", area: "Station Road", pinCode: "584101" },
  { name: "Chetan Patil", email: "patient03@medibook.example", phone: "+91 90000 50003", age: 45, gender: "male", bloodGroup: "B+", area: "Nijalingappa Colony", pinCode: "584101" },
  { name: "Divya Reddy", email: "patient04@medibook.example", phone: "+91 90000 50004", age: 24, gender: "female", bloodGroup: "AB+", area: "Azad Nagar", pinCode: "584101" },
  { name: "Eshwar Naik", email: "patient05@medibook.example", phone: "+91 90000 50005", age: 56, gender: "male", bloodGroup: "O-", area: "Hyderabad Road", pinCode: "584102" },
  { name: "Farhana Begum", email: "patient06@medibook.example", phone: "+91 90000 50006", age: 38, gender: "female", bloodGroup: "A+", area: "Beroon Quilla", pinCode: "584101" },
  { name: "Ganesh Gowda", email: "patient07@medibook.example", phone: "+91 90000 50007", age: 41, gender: "male", bloodGroup: "B-", area: "Lingasugur Road", pinCode: "584101" },
  { name: "Harshitha Rao", email: "patient08@medibook.example", phone: "+91 90000 50008", age: 29, gender: "female", bloodGroup: "O+", area: "Jawahar Nagar", pinCode: "584101" },
  { name: "Imran Pasha", email: "patient09@medibook.example", phone: "+91 90000 50009", age: 35, gender: "male", bloodGroup: "B+", area: "Ashapur Road", pinCode: "584103" },
  { name: "Janaki Hiremath", email: "patient10@medibook.example", phone: "+91 90000 50010", age: 62, gender: "female", bloodGroup: "A-", area: "Mantralayam Road", pinCode: "584103" },
]);

const DEFAULT_SLOT_TIMES = Object.freeze(["09:00", "10:00", "11:00", "14:00", "15:00", "16:00"]);

async function ensureSeedUser({ name, email, phone, role, hospitalId = null, initialPassword, bcryptRounds }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    if (existing.role !== role) {
      throw new Error(`Account ${normalizedEmail} already exists with role "${existing.role}"; refusing to change it to "${role}".`);
    }
    return { user: existing, created: false };
  }
  const passwordHash = await bcrypt.hash(initialPassword, bcryptRounds);
  const user = await User.create({
    name,
    email: normalizedEmail,
    phone,
    role,
    hospital: hospitalId,
    passwordHash,
    isActive: true,
    accountStatus: "active",
    activatedAt: new Date(),
  });
  return { user, created: true };
}

export async function seedRaichurSampleNetwork({ initialPassword, availabilityDays = 14, bcryptRounds = 12 } = {}) {
  if (!isValidSamplePassword(initialPassword)) {
    throw new Error(SAMPLE_PASSWORD_MESSAGE);
  }

  const summary = {
    hospitals: { created: 0, existing: 0 },
    doctors: { created: 0, existing: 0 },
    nurses: { created: 0, existing: 0 },
    receptionists: { created: 0, existing: 0 },
    patients: { created: 0, existing: 0 },
    availabilityDaysEnsured: 0,
  };

  const hospitalByKey = new Map();
  const departmentsByHospitalKey = new Map();
  const hospitalList = [];

  for (const spec of RAICHUR_HOSPITALS) {
    let hospital = await Hospital.findOne({ registrationNumber: spec.registrationNumber });
    let status = "existing";
    if (!hospital) {
      hospital = await Hospital.create({
        name: spec.name,
        hospitalName: spec.name,
        shortName: spec.shortName,
        registrationNumber: spec.registrationNumber,
        hospitalType: spec.hospitalType,
        ownership: spec.ownership,
        establishedYear: spec.establishedYear,
        description: spec.description,
        address: spec.address,
        phone: spec.phone,
        emergencyPhone: spec.emergencyPhone,
        email: spec.email,
        contact: {
          officialPhone: spec.phone,
          officialEmail: spec.email,
          emergencyContactNumber: spec.emergencyPhone,
        },
        workingHours: spec.workingHours,
        workingHoursSchedule: spec.workingHoursSchedule,
        location: spec.location,
        hasEmergencyDepartment: spec.hasEmergencyDepartment,
        facilities: spec.facilities,
        services: spec.services,
        capacity: spec.capacity,
        timeZone: "Asia/Kolkata",
        verificationStatus: "approved",
        approvedAt: new Date(),
        contactDetailsVerified: true,
        isActive: true,
      });
      summary.hospitals.created += 1;
      status = "created";
    } else {
      summary.hospitals.existing += 1;
    }

    hospitalByKey.set(spec.key, hospital);
    hospitalList.push({
      id: hospital._id.toString(),
      name: hospital.name,
      shortName: spec.shortName,
      registrationNumber: spec.registrationNumber,
      city: spec.address.city,
      status,
    });

    const deptMap = new Map();
    for (const [deptName, meta] of Object.entries(DEPARTMENT_CATALOG)) {
      const department = await Department.findOneAndUpdate(
        { hospital: hospital._id, name: deptName },
        {
          $setOnInsert: {
            hospital: hospital._id,
            name: deptName,
            normalizedName: deptName.toLowerCase(),
            departmentCode: meta.code,
            description: `${deptName} consultations and inpatient services at ${spec.shortName}.`,
            specialties: meta.specialties,
            status: "active",
            isActive: true,
          },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      deptMap.set(deptName, department);
    }
    departmentsByHospitalKey.set(spec.key, deptMap);
  }

  const uniqueSpecialities = [...new Set(RAICHUR_DOCTORS.map((doc) => doc.speciality))];
  for (const speciality of uniqueSpecialities) {
    await Specialization.findOneAndUpdate(
      { name: speciality },
      { $setOnInsert: { name: speciality, description: `${speciality} consultations and specialist care.`, isActive: true } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }

  const accounts = [];
  const seededDoctors = [];

  for (const spec of RAICHUR_DOCTORS) {
    const hospital = hospitalByKey.get(spec.hospitalKey);
    const department = departmentsByHospitalKey.get(spec.hospitalKey).get(spec.department);
    const { user, created } = await ensureSeedUser({
      name: spec.name,
      email: spec.email,
      phone: spec.phone,
      role: "doctor",
      hospitalId: hospital._id,
      initialPassword,
      bcryptRounds,
    });

    let doctor = await Doctor.findOne({ $or: [{ user: user._id }, { licenseNumber: spec.licenseNumber }] });
    let profileCreated = false;
    if (!doctor) {
      doctor = await Doctor.create({
        user: user._id,
        name: spec.name,
        phone: spec.phone,
        licenseNumber: spec.licenseNumber,
        image: spec.image,
        speciality: spec.speciality,
        specialties: [spec.speciality, spec.department],
        department: department._id,
        hospital: hospital._id,
        degree: spec.degree,
        experience: spec.experience,
        about: spec.about,
        fees: spec.fees,
        consultationFee: spec.fees,
        approvalStatus: "approved",
        isActive: true,
      });
      profileCreated = true;
    }

    if (created || profileCreated) summary.doctors.created += 1;
    else summary.doctors.existing += 1;
    seededDoctors.push(doctor);
    accounts.push({
      role: "doctor",
      name: spec.name,
      email: spec.email,
      hospital: hospital.shortName || hospital.name,
      detail: spec.speciality,
      status: created ? "created" : "existing",
    });
  }

  for (const doctor of seededDoctors) {
    for (let offset = 0; offset < availabilityDays; offset += 1) {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() + offset);
      if (date.getUTCDay() === 0) continue;
      await DoctorAvailability.updateOne(
        { doctor: doctor._id, date },
        { $setOnInsert: { doctor: doctor._id, date, slots: DEFAULT_SLOT_TIMES.map((startAt) => ({ startAt, isBooked: false })) } },
        { upsert: true },
      );
      summary.availabilityDaysEnsured += 1;
    }
  }

  for (const spec of RAICHUR_NURSES) {
    const hospital = hospitalByKey.get(spec.hospitalKey);
    const department = departmentsByHospitalKey.get(spec.hospitalKey).get(spec.department);
    const { user, created } = await ensureSeedUser({
      name: spec.name,
      email: spec.email,
      phone: spec.phone,
      role: "nurse",
      hospitalId: hospital._id,
      initialPassword,
      bcryptRounds,
    });

    const existingNurse = await Nurse.findOne({ user: user._id });
    if (!existingNurse) {
      await Nurse.create({
        user: user._id,
        name: spec.name,
        hospital: hospital._id,
        department: department._id,
        ward: spec.ward,
        shift: spec.shift,
        phone: spec.phone,
        availabilityStatus: "available",
        isActive: true,
      });
    }

    if (created || !existingNurse) summary.nurses.created += 1;
    else summary.nurses.existing += 1;
    accounts.push({
      role: "nurse",
      name: spec.name,
      email: spec.email,
      hospital: hospital.shortName || hospital.name,
      detail: `${spec.ward} · ${spec.shift}`,
      status: created ? "created" : "existing",
    });
  }

  for (const spec of RAICHUR_RECEPTIONISTS) {
    const hospital = hospitalByKey.get(spec.hospitalKey);
    const { created } = await ensureSeedUser({
      name: spec.name,
      email: spec.email,
      phone: spec.phone,
      role: "receptionist",
      hospitalId: hospital._id,
      initialPassword,
      bcryptRounds,
    });

    if (created) summary.receptionists.created += 1;
    else summary.receptionists.existing += 1;
    accounts.push({
      role: "receptionist",
      name: spec.name,
      email: spec.email,
      hospital: hospital.shortName || hospital.name,
      detail: "Front Desk (requires Shift Start Time on login)",
      status: created ? "created" : "existing",
    });
  }

  for (const spec of RAICHUR_PATIENTS) {
    const { user, created } = await ensureSeedUser({
      name: spec.name,
      email: spec.email,
      phone: spec.phone,
      role: "patient",
      initialPassword,
      bcryptRounds,
    });

    const existingPatient = await Patient.findOne({ user: user._id });
    if (!existingPatient) {
      await Patient.create({
        user: user._id,
        phone: spec.phone,
        age: spec.age,
        gender: spec.gender,
        bloodGroup: spec.bloodGroup,
        address: {
          line1: spec.area,
          city: "Raichur",
          region: "Karnataka",
          postalCode: spec.pinCode,
          country: "India",
        },
      });
    }

    if (created || !existingPatient) summary.patients.created += 1;
    else summary.patients.existing += 1;
    accounts.push({
      role: "patient",
      name: spec.name,
      email: spec.email,
      hospital: "—",
      detail: `${spec.age} yrs · ${spec.gender} · ${spec.bloodGroup}`,
      status: created ? "created" : "existing",
    });
  }

  return { summary, hospitals: hospitalList, accounts };
}
