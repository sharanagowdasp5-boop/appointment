import { Appointment, Doctor, DoctorAvailability, DoctorSchedule, Hospital, Review } from "../models/index.js";
import { AppError, asyncHandler, authorize, objectId, requireAuth, requirePatient, validate } from "../middleware/index.js";
import { hospitalClock, isPastSlot } from "../helpers/time.js";
import { approximateTravelMinutes, distanceInKilometers } from "../helpers/geo.js";
import { receiveDoctorImage, uploadDoctorImage } from "../services/doctor-images.js";
import { publishAvailabilityUpdate } from "../services/appointment-events.js";
import { canQueryModel, generateDoctorAvailabilityRange } from "../services/schedule-engine.js";
import { validDaySchema } from "../validators/doctors.js";

const dayStart = (value) => new Date(`${value}T00:00:00.000Z`);
const shiftDay = (value, days) => {
  const date = dayStart(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const escaped = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const approvedDoctorFilter = { isActive: true, $and: [{ $or: [{ approvalStatus: "approved" }, { approvalStatus: { $exists: false } }] }] };
export async function doctorsHandler1(request, response) {
  const filter = { ...approvedDoctorFilter };
  const availableOnly = request.query.available === "true";
  if (request.query.speciality) filter.speciality = new RegExp(`^${escaped(String(request.query.speciality))}$`, "i");
  if (request.query.q) {
    const term = escaped(String(request.query.q).slice(0, 100));
    filter.$or = [{ name: new RegExp(term, "i") }, { speciality: new RegExp(term, "i") }];
  }
  const limit = Math.min(Math.max(Number(request.query.limit) || 100, 1), 100);
  const doctors = await Doctor.find(filter)
    .limit(limit)
    .sort({ name: 1 })
    .populate("hospital", availableOnly ? "name address.city timeZone" : "name address.city")
    .populate("department", "name");
  if (!availableOnly || doctors.length === 0) return response.json({ doctors });

  const today = hospitalClock("Asia/Kolkata").date;
  const schedules = await DoctorAvailability.find({
    doctor: { $in: doctors.map((doctor) => doctor._id) },
    date: { $gte: dayStart(shiftDay(today, -1)), $lte: dayStart(shiftDay(today, 8)) },
    "slots.isBooked": false,
  }).select("doctor date isBlocked slots.startAt slots.isBooked");
  const doctorsById = new Map(doctors.map((doctor) => [doctor._id.toString(), doctor]));
  const availableDoctorIds = new Set();
  for (const schedule of schedules) {
    if (schedule.isBlocked) continue;
    const doctor = doctorsById.get(schedule.doctor.toString());
    if (!doctor) continue;
    const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
    const localToday = hospitalClock(timeZone).date;
    const scheduleDate = schedule.date.toISOString().slice(0, 10);
    if (scheduleDate < localToday || scheduleDate > shiftDay(localToday, 6)) continue;
    if (schedule.slots.some((slot) => !slot.isBooked && !isPastSlot(schedule.date, slot.startAt, timeZone))) {
      availableDoctorIds.add(doctor._id.toString());
    }
  }
  if (canQueryModel(DoctorSchedule, "find")) {
    await Promise.all(
      doctors
        .filter((doctor) => !availableDoctorIds.has(doctor._id.toString()))
        .map(async (doctor) => {
          const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
          const localToday = hospitalClock(timeZone).date;
          const days = await generateDoctorAvailabilityRange({
            doctor,
            fromStr: localToday,
            toStr: shiftDay(localToday, 6),
            timeZone,
          });
          if (days.some((day) => !day.isBlocked && day.slots.some((slot) => !slot.isBooked))) {
            availableDoctorIds.add(doctor._id.toString());
          }
        }),
    );
  }
  const availableDoctors = doctors.filter((doctor) => availableDoctorIds.has(doctor._id.toString()));
  return response.json({ doctors: availableDoctors });
}

export async function doctorsHandler2(request, response) {
  const { latitude, longitude, speciality } = request.validatedQuery;
  const filter = { ...approvedDoctorFilter };
  if (speciality) filter.speciality = new RegExp(`^${escaped(speciality)}$`, "i");
  const activeHospitalIds = await Hospital.find({
    isActive: true,
    "location.latitude": { $type: "number" },
    "location.longitude": { $type: "number" },
  }).distinct("_id");
  if (!activeHospitalIds.length) return response.json({ recommendations: [] });
  const doctors = await Doctor.find({ ...filter, hospital: { $in: activeHospitalIds } })
    .select("name speciality image degree experience fees rating hospital")
    .limit(200)
    .populate("hospital", "name location address.city timeZone");
  const locatedDoctors = doctors
    .filter((doctor) => Number.isFinite(doctor.hospital?.location?.latitude) && Number.isFinite(doctor.hospital?.location?.longitude))
    .map((doctor) => ({
      doctor,
      distanceKm: distanceInKilometers(
        { latitude, longitude },
        doctor.hospital.location,
      ),
    }))
    .filter((item) => item.distanceKm !== null)
    .sort((left, right) => left.distanceKm - right.distanceKm);
  if (!locatedDoctors.length) return response.json({ recommendations: [] });

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const scheduleStart = new Date(today);
  scheduleStart.setUTCDate(scheduleStart.getUTCDate() - 1);
  const scheduleEnd = new Date(today);
  scheduleEnd.setUTCDate(scheduleEnd.getUTCDate() + 7);
  const doctorIds = locatedDoctors.map(({ doctor }) => doctor._id);
  const schedules = await DoctorAvailability.find({
    doctor: { $in: doctorIds },
    date: { $gte: scheduleStart, $lte: scheduleEnd },
    "slots.isBooked": false,
  }).sort({ date: 1 }).select("doctor date slots");
  const doctorsById = new Map(locatedDoctors.map(({ doctor }) => [doctor._id.toString(), doctor]));
  const schedulesByDoctor = new Map();
  for (const schedule of schedules) {
    const doctor = doctorsById.get(schedule.doctor.toString());
    if (!doctor) continue;
    const timeZone = doctor.hospital.timeZone || "Asia/Kolkata";
    const localDate = schedule.date.toISOString().slice(0, 10);
    const localToday = hospitalClock(timeZone).date;
    if (localDate < localToday || localDate > shiftDay(localToday, 6)) continue;
    const slots = schedule.slots
      .filter((slot) => !slot.isBooked && !isPastSlot(schedule.date, slot.startAt, timeZone))
      .map((slot) => ({ date: schedule.date, startAt: slot.startAt }))
      .sort((left, right) => left.startAt.localeCompare(right.startAt));
    if (!slots.length) continue;
    const key = schedule.doctor.toString();
    schedulesByDoctor.set(key, [...(schedulesByDoctor.get(key) || []), ...slots]);
  }

  const recommendations = locatedDoctors
    .map(({ doctor, distanceKm }) => {
      const availableSlots = schedulesByDoctor.get(doctor._id.toString()) || [];
      const rating = doctor.rating || 0;
      const experienceYears = Number.parseInt(doctor.experience, 10) || 0;
      const score = (availableSlots.length ? 50 : 0)
        + Math.max(0, 30 - distanceKm) / 30 * 30
        + rating / 5 * 15
        + Math.min(experienceYears, 20) / 20 * 5;
      return {
        ...doctor.toObject(),
        distanceKm: Math.round(distanceKm * 10) / 10,
        approximateTravelMinutes: approximateTravelMinutes(distanceKm),
        availableSlots,
        recommendationScore: Math.round(score * 10) / 10,
      };
    })
    .filter((doctor) => doctor.availableSlots.length > 0)
    .sort((left, right) => right.recommendationScore - left.recommendationScore)
    .slice(0, 20);
  return response.json({ recommendations });
}

export async function doctorsHandler3(request, response) {
  const doctor = await Doctor.findOne({ user: request.user._id }).select("+phone +licenseNumber").populate("hospital", "name timeZone").populate("department", "name");
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  return response.json({ doctor });
}

export async function doctorsHandler4(request, response) {
  const { period } = request.validatedQuery;
  const doctor = await Doctor.findOne({ user: request.user._id }).populate("hospital", "timeZone");
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  if (doctor.approvalStatus && doctor.approvalStatus !== "approved") {
    throw new AppError(403, "Your doctor registration must be approved before viewing dashboard analytics.");
  }

  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  const today = hospitalClock(timeZone).date;
  const todayStart = dayStart(today);
  const tomorrowStart = dayStart(shiftDay(today, 1));
  const historyStart = dayStart(shiftDay(today, period === "month" ? -29 : -6));
  const [summary = { statuses: [], totals: [], todayPatients: [], todayAppointments: [], daily: [] }] = await Appointment.aggregate([
    { $match: { doctor: doctor._id } },
    {
      $facet: {
        statuses: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
        totals: [{
          $group: {
            _id: null,
            totalAppointments: { $sum: 1 },
            paidAppointmentCount: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] } },
            paidAppointmentValue: { $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, "$amount", 0] } },
          },
        }],
        todayPatients: [
          { $match: { date: { $gte: todayStart, $lt: tomorrowStart }, status: { $in: ["pending", "confirmed", "checked-in", "in-consultation"] } } },
          { $group: { _id: "$patient" } },
          { $count: "count" },
        ],
        todayAppointments: [
          { $match: { date: { $gte: todayStart, $lt: tomorrowStart } } },
          { $count: "count" },
        ],
        daily: [
          { $match: { date: { $gte: historyStart, $lt: tomorrowStart } } },
          { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$date", timezone: "UTC" } }, appointments: { $sum: 1 } } },
          { $sort: { _id: 1 } },
        ],
      },
    },
  ]);
  const statusCounts = Object.fromEntries(summary.statuses.map(({ _id, count }) => [_id, count]));
  const totals = summary.totals[0] || {};

  return response.json({
    metrics: {
      totalAppointments: totals.totalAppointments || 0,
      todayAppointments: summary.todayAppointments[0]?.count || 0,
      todayPatients: summary.todayPatients[0]?.count || 0,
      pendingRequests: statusCounts.pending || 0,
      confirmedAppointments: statusCounts.confirmed || 0,
      checkedInAppointments: statusCounts["checked-in"] || 0,
      inConsultationAppointments: statusCounts["in-consultation"] || 0,
      completedConsultations: statusCounts.completed || 0,
      cancelledAppointments: statusCounts.cancelled || 0,
      noShowAppointments: statusCounts["no-show"] || 0,
      paidAppointmentCount: totals.paidAppointmentCount || 0,
      paidAppointmentValue: totals.paidAppointmentValue || 0,
      averageRating: doctor.rating || 0,
    },
    daily: summary.daily,
    timeZone,
    period,
  });
}

export async function doctorsHandler5(request, response) {
  const doctor = await Doctor.findOne({ user: request.user._id }).select("_id approvalStatus");
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  if (doctor.approvalStatus && doctor.approvalStatus !== "approved") {
    throw new AppError(403, "Your doctor registration must be approved before viewing reviews.");
  }
  const [reviews, total] = await Promise.all([
    Review.find({ doctor: doctor._id })
      .select("rating comment createdAt patient appointment")
      .sort({ createdAt: -1 })
      .limit(50)
      .populate({ path: "patient", select: "user", populate: { path: "user", select: "name" } })
      .populate("appointment", "date"),
    Review.countDocuments({ doctor: doctor._id }),
  ]);
  return response.json({
    reviews: reviews.map((review) => ({
      id: review._id,
      rating: review.rating,
      comment: review.comment || "",
      createdAt: review.createdAt,
      patientName: review.patient?.user?.name || "Patient",
      appointmentDate: review.appointment?.date || null,
    })),
    total,
  });
}

export async function doctorsHandler6(request, response) {
  const doctor = await Doctor.findOne({ user: request.user._id });
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  doctor.image = await uploadDoctorImage(request.file, doctor._id.toString());
  await doctor.save();
  return response.json({ doctor: await Doctor.findById(doctor._id).select("+phone +licenseNumber").populate("hospital", "name timeZone").populate("department", "name") });
}

export async function doctorsHandler7(request, response) {
  const doctor = await Doctor.findOne({ user: request.user._id });
  if (!doctor) throw new AppError(404, "Doctor profile was not found.");
  const requiresReview = ["speciality", "degree", "experience"].some((field) => request.body[field] !== undefined && request.body[field] !== doctor[field]);
  Object.assign(doctor, request.body);
  if (requiresReview) {
    doctor.approvalStatus = "pending";
    doctor.isActive = false;
  }
  await doctor.save();
  if (request.body.phone) {
    request.user.phone = request.body.phone;
    await request.user.save();
  }
  return response.json({ doctor: await Doctor.findById(doctor._id).select("+phone +licenseNumber").populate("hospital", "name timeZone").populate("department", "name") });
}

export async function doctorsHandler8(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid doctor ID is required.");
  const from = validDaySchema.safeParse(request.query.from);
  const to = validDaySchema.safeParse(request.query.to);
  if (!from.success || !to.success) throw new AppError(400, "A valid date range is required.");
  const start = dayStart(from.data);
  const end = dayStart(to.data);
  if (end < start || end - start > 31 * 86400000) throw new AppError(400, "Choose a date range of 31 days or less.");
  const doctor = await Doctor.findOne({ _id: id.data, ...approvedDoctorFilter }).populate("hospital", "timeZone");
  if (!doctor) throw new AppError(404, "Doctor was not found.");
  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  if (canQueryModel(DoctorSchedule, "find")) {
    const availability = await generateDoctorAvailabilityRange({
      doctor,
      fromStr: from.data,
      toStr: to.data,
      timeZone,
    });
    return response.json({ availability });
  }
  const days = await DoctorAvailability.find({ doctor: id.data, date: { $gte: start, $lte: end } }).sort({ date: 1 }).select("date isBlocked blockReason slots.startAt slots.isBooked");
  const availability = days.map((day) => ({
    date: day.date,
    isBlocked: day.isBlocked,
    blockReason: day.blockReason,
    slots: day.slots.map((slot) => ({ startAt: slot.startAt, isBooked: slot.isBooked || isPastSlot(day.date, slot.startAt, timeZone) })),
  }));
  return response.json({ availability });
}

export async function doctorsHandler9(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid doctor ID is required.");
  const doctor = await Doctor.findById(id.data).populate("hospital", "timeZone");
  if (!doctor || !doctor.isActive || (doctor.approvalStatus && doctor.approvalStatus !== "approved")) throw new AppError(404, "An approved doctor was not found.");
  if (request.user.role === "doctor" && doctor.user?.toString() !== request.user._id.toString()) throw new AppError(403, "You can only manage your own availability.");
  const date = dayStart(request.body.date);
  const timeZone = doctor.hospital?.timeZone || "Asia/Kolkata";
  const slots = request.body.slots || [];
  if (slots.some((slot) => isPastSlot(request.body.date, slot, timeZone))) throw new AppError(400, "Availability must contain future time slots.");
  const uniqueSlots = [...new Set(slots)].sort();
  const existing = await DoctorAvailability.findOne({ doctor: doctor._id, date });
  if (existing?.slots.some((slot) => slot.isBooked)) throw new AppError(409, "Booked appointments prevent changing this day’s schedule.");
  let availability;
  try {
    availability = await DoctorAvailability.findOneAndUpdate(
      { doctor: doctor._id, date, "slots.isBooked": { $ne: true } },
      { $set: {
        isBlocked: request.body.isBlocked === true,
        blockReason: request.body.isBlocked ? request.body.blockReason : undefined,
        slots: request.body.isBlocked ? [] : uniqueSlots.map((startAt) => ({ startAt, isBooked: false })),
      } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    );
  } catch (error) {
    if (error?.code === 11000) throw new AppError(409, "This date’s schedule changed. Reload it and try again.");
    throw error;
  }
  if (!availability) throw new AppError(409, "Booked appointments prevent changing this day’s schedule.");
  publishAvailabilityUpdate(request.app.locals.io, doctor._id, [date]);
  return response.status(200).json({ availability });
}

export async function doctorsHandler10(request, response) {
  const id = objectId.safeParse(request.params.id);
  if (!id.success) throw new AppError(400, "A valid doctor ID is required.");
  const doctor = await Doctor.findOne({ _id: id.data, ...approvedDoctorFilter }).populate("hospital", "name address phone timeZone location").populate("department", "name");
  if (!doctor) throw new AppError(404, "Doctor was not found.");
  return response.json({ doctor });
}

export async function doctorsHandler11(_request, response) {
  const hospitals = await Hospital.find({ isActive: true, contactDetailsVerified: true }).sort({ name: 1 }).lean();
  for (const hospital of hospitals) {
    hospital.hasVerifiedNabhCertificate = Boolean(
      hospital.verificationStatus === "approved"
      && Array.isArray(hospital.documents)
      && hospital.documents.some((doc) => doc.documentType === "nabh_certificate"),
    );
    delete hospital.documents;
    if (hospital.contactDetailsVerified) continue;
    delete hospital.address;
    delete hospital.phone;
    delete hospital.email;
    delete hospital.workingHours;
    delete hospital.emergencyPhone;
    delete hospital.socialLinks;
  }
  return response.json({ hospitals });
}
