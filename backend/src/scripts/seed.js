import "../config/load-env.js";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../config/database.js";
import { Department, Doctor, DoctorAvailability, Hospital, Specialization, User } from "../models/index.js";

if (process.env.NODE_ENV === "production") {
  throw new Error("Development seed data cannot be added when NODE_ENV is production. Use npm run seed:admin to provision an administrator.");
}

await connectDB();

try {
  const hospital = await Hospital.findOneAndUpdate(
    { name: "MediBook City Hospital" },
    { $setOnInsert: { name: "MediBook City Hospital", hospitalName: "MediBook City Hospital", hospitalType: "multi-speciality", ownership: "private", verificationStatus: "approved", contactDetailsVerified: true, isActive: true, address: { line1: "18 Wellness Avenue", city: "Bengaluru", region: "Karnataka", state: "Karnataka", country: "India" }, phone: "+91 80 5555 0100", timeZone: "Asia/Kolkata", description: "A multispecialty hospital focused on compassionate, coordinated care.", hasEmergencyDepartment: true, location: { latitude: 12.9716, longitude: 77.5946 } } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  const specialties = ["General physician", "Cardiologist", "Dermatologist", "Pediatrician", "Neurologist", "Gynecologist"];
  const initialDepartments = [
    ["Cardiology", "CARD", ["Cardiology", "Interventional Cardiology", "Electrophysiology"]],
    ["Neurology", "NEUR", ["Neurology", "Stroke Care", "Neurophysiology"]],
    ["Orthopedics", "ORTH", ["Orthopedics", "Sports Medicine", "Joint Replacement"]],
    ["Pediatrics", "PED", ["Pediatrics", "Neonatology", "Child Development"]],
    ["Dermatology", "DERM", ["Dermatology", "Cosmetic Dermatology", "Trichology"]],
    ["General Medicine", "GEN", ["General Medicine", "Internal Medicine", "Preventive Medicine"]],
    ["Gynecology", "GYNE", ["Gynecology", "Obstetrics", "Reproductive Health"]],
    ["ENT", "ENT", ["ENT", "Otorhinolaryngology", "Audiology"]],
    ["Oncology", "ONC", ["Oncology", "Medical Oncology", "Radiation Oncology"]],
    ["Urology", "URO", ["Urology", "Endourology", "Andrology"]],
  ];
  const departments = {};
  for (const [name, code, departmentSpecialties] of initialDepartments) {
    await Department.findOneAndUpdate(
      { hospital: hospital._id, name },
      { $setOnInsert: { hospital: hospital._id, name, departmentCode: code, description: `${name} services and consultations.`, specialties: departmentSpecialties, status: "active", isActive: true } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }
  for (const name of specialties) {
    await Specialization.findOneAndUpdate(
      { name },
      { $setOnInsert: { name, description: `${name} consultations and care.` } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    departments[name] = await Department.findOneAndUpdate(
      { hospital: hospital._id, name },
      { $setOnInsert: { hospital: hospital._id, name, description: `${name} services and consultations.` } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
  }

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const email = process.env.ADMIN_EMAIL.toLowerCase();
    const existing = await User.findOne({ email });
    if (!existing) {
      const password = process.env.ADMIN_PASSWORD;
      if (password.length < 16 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
        throw new Error("ADMIN_PASSWORD must be at least 16 characters and include uppercase, lowercase, a number, and a symbol.");
      }
      await User.create({ name: process.env.ADMIN_NAME || "MediBook Admin", email, role: "admin", passwordHash: await bcrypt.hash(password, 12) });
    }
  }

  const directory = [
    ["Dr. Richard James", "General physician", "MBBS, MD", "8 years", 700, "Patient-focused primary care, preventive health, and wellness consultations.", "photo-1612349317150-e413f6a5b16d"],
    ["Dr. Emily Larson", "Gynecologist", "MBBS, MS", "10 years", 950, "Women's health, preventive screenings, and compassionate consultations.", "photo-1559839734-2b71ea197ec2"],
    ["Dr. Sarah Patel", "Dermatologist", "MBBS, MD", "7 years", 800, "Medical dermatology and personalized skin-health consultations.", "photo-1594824476967-48c8b964273f"],
    ["Dr. Christopher Lee", "Pediatrician", "MBBS, DCH", "9 years", 750, "Child health, developmental checkups, and family-centered care.", "photo-1622253692010-333f2da6031d"],
    ["Dr. Jennifer Garcia", "Neurologist", "MBBS, DM", "12 years", 1100, "Neurology consultations and coordinated specialist care.", "photo-1582750433449-648ed127bb54"],
    ["Dr. Andrew Williams", "Cardiologist", "MBBS, MD, DM", "11 years", 1200, "Cardiology consultations and preventive heart-health support.", "photo-1612531386530-97286d97c2d2"],
  ];

  const doctors = [];
  for (const [name, speciality, degree, experience, fees, about, photo] of directory) {
    const email = `doctor.${name.split(" ")[1].toLowerCase()}@medibook.example`;
    let user;
    if (process.env.DOCTOR_PASSWORD) {
      user = await User.findOneAndUpdate(
        { email },
        { $setOnInsert: { name, email, role: "doctor", passwordHash: await bcrypt.hash(process.env.DOCTOR_PASSWORD, 12) } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
    }
    const doctor = await Doctor.findOneAndUpdate(
      { name },
      { $set: { name, speciality, degree, experience, fees, about, hospital: hospital._id, department: departments[speciality]._id, image: `https://images.unsplash.com/${photo}?auto=format&fit=crop&w=800&q=85`, ...(user ? { user: user._id } : {}) } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    doctors.push(doctor);
  }

  const slotTimes = ["09:00", "10:00", "11:00", "13:00", "14:00", "15:00"];
  for (const doctor of doctors) {
    for (let offset = 0; offset < 21; offset += 1) {
      const date = new Date();
      date.setUTCHours(0, 0, 0, 0);
      date.setUTCDate(date.getUTCDate() + offset);
      if (date.getUTCDay() === 0) continue;
      await DoctorAvailability.updateOne(
        { doctor: doctor._id, date },
        { $setOnInsert: { doctor: doctor._id, date, slots: slotTimes.map((startAt) => ({ startAt, isBooked: false })) } },
        { upsert: true },
      );
    }
  }

  console.log(`Seeded ${doctors.length} doctors, ${specialties.length} departments, and 21 days of availability.`);
} finally {
  await mongoose.disconnect();
}
