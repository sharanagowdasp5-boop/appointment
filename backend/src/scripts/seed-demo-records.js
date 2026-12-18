import "../config/load-env.js";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { connectDB } from "../config/database.js";
import { Department, Doctor, DoctorAvailability, Hospital, Patient, User } from "../models/index.js";

if (process.env.NODE_ENV === "production") {
  throw new Error("Demo records cannot be added when NODE_ENV is production.");
}

const specialities = [
  "Cardiology",
  "Dermatology",
  "Pediatrics",
  "Neurology",
  "Orthopedics",
  "Otolaryngology",
  "Gastroenterology",
  "Ophthalmology",
  "Psychiatry",
  "General Medicine",
];
const hospitalName = "MediBook Development Hospital";

await connectDB();

try {
  const hospital = await Hospital.findOneAndUpdate(
    { name: hospitalName },
    {
      $setOnInsert: {
        name: hospitalName,
        hospitalName,
        verificationStatus: "approved",
        address: { city: "Development" },
        timeZone: "Asia/Kolkata",
        contactDetailsVerified: false,
        isActive: true,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  const departments = await Promise.all(specialities.map((name) => Department.findOneAndUpdate(
    { hospital: hospital._id, name },
    { $setOnInsert: { hospital: hospital._id, name, description: `Development sample department for ${name}.` } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  )));

  let doctorsAdded = 0;
  const doctors = [];
  for (let index = 0; index < specialities.length; index += 1) {
    const number = String(index + 1).padStart(2, "0");
    const licenseNumber = `DEV-MEDIBOOK-${number}`;
    const imagePath = `/doctor-assets/doc${index + 1}.png`;
    const existing = await Doctor.findOne({ licenseNumber }).select("+licenseNumber");
    if (existing) {
      if (existing.name !== `Development Doctor ${number}`) {
        throw new Error(`Demo doctor license ${licenseNumber} is already assigned to another profile.`);
      }
      existing.image = imagePath;
      await existing.save();
      doctors.push(existing);
    } else {
      doctors.push(await Doctor.create({
        name: `Development Doctor ${number}`,
        image: imagePath,
        phone: `+91 90000 100${number}`,
        licenseNumber,
        speciality: specialities[index],
        department: departments[index]._id,
        hospital: hospital._id,
        degree: "Development sample qualification",
        experience: `${index + 1} years`,
        about: "Development-only sample profile. Not a real clinician.",
        fees: 500 + index * 50,
        approvalStatus: "approved",
        isActive: true,
      }));
      doctorsAdded += 1;
    }
  }

  const slotTimes = ["09:00", "10:00", "11:00", "13:00", "14:00", "15:00"];
  let scheduleDaysEnsured = 0;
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
      scheduleDaysEnsured += 1;
    }
  }

  let patientsAdded = 0;
  for (let index = 1; index <= 10; index += 1) {
    const number = String(index).padStart(2, "0");
    const email = `development.patient.${number}@example.test`;
    let user = await User.findOne({ email });
    let createdUser = false;
    if (user && user.role !== "patient") {
      throw new Error(`Demo patient email ${email} is already assigned to a non-patient account.`);
    }
    if (!user) {
      user = await User.create({
        name: `Development Patient ${number}`,
        email,
        phone: `+91 ${number}`,
        role: "patient",
        passwordHash: await bcrypt.hash(randomBytes(32).toString("hex"), 12),
      });
      createdUser = true;
    }
    const existingPatient = await Patient.exists({ user: user._id });
    if (!existingPatient) {
      try {
        await Patient.create({
          user: user._id,
          phone: user.phone,
          age: 20 + index,
          gender: ["female", "male", "other"][index % 3],
        });
        patientsAdded += 1;
      } catch (error) {
        if (createdUser) await User.deleteOne({ _id: user._id });
        throw error;
      }
    }
  }

  console.log(`Development seed complete: ${doctorsAdded} doctors and ${patientsAdded} patients added; ${scheduleDaysEnsured} doctor-days of sample availability ensured. Existing demo records were retained.`);
} finally {
  await mongoose.disconnect();
}
