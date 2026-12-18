import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, hospitalDate } from "../api/client";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function dayKey(date) {
  return date.toISOString().slice(0, 10);
}

function monthStartFromDay(day) {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1));
}

export default function AppointmentCalendar() {
  const today = hospitalDate();
  const [month, setMonth] = useState(() => monthStartFromDay(today));
  const [selectedDay, setSelectedDay] = useState(today);
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api("/appointments/me")
      .then(({ appointments: items }) => { if (active) setAppointments(items || []); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [reload]);

  const appointmentsByDay = useMemo(() => appointments.reduce((grouped, appointment) => {
    const key = dayKey(new Date(appointment.date));
    grouped[key] = [...(grouped[key] || []), appointment];
    return grouped;
  }, {}), [appointments]);

  const calendarDays = useMemo(() => {
    const year = month.getUTCFullYear();
    const monthIndex = month.getUTCMonth();
    const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
    const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
    return Array.from({ length: cellCount }, (_, index) => {
      const date = new Date(Date.UTC(year, monthIndex, index - firstWeekday + 1));
      return { key: dayKey(date), date, inMonth: date.getUTCMonth() === monthIndex };
    });
  }, [month]);

  const selectedAppointments = appointmentsByDay[selectedDay] || [];
  const monthLabel = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(month);
  const selectedDateLabel = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }).format(new Date(`${selectedDay}T00:00:00.000Z`));

  const changeMonth = (amount) => {
    const nextMonth = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + amount, 1));
    setMonth(nextMonth);
    setSelectedDay(dayKey(nextMonth));
  };

  return (
    <div className="calendar-page">
      <div className="page-intro">
        <span className="eyebrow">YOUR VISIT SCHEDULE</span>
        <h1>Appointment calendar</h1>
        <p>See your booked visits by date. Select a day to review its appointments.</p>
        <Link className="button button-primary book-visit-cta" to="/doctors">Book an appointment <span className="button-arrow" aria-hidden="true">→</span></Link>
      </div>
      {error && <div className="inline-error error-banner" role="alert">{error}<button className="text-link" type="button" onClick={() => { setError(""); setReload((value) => value + 1); }}>Try again</button></div>}
      <section className="calendar-card" aria-label="Appointment calendar">
        <div className="calendar-header">
          <h2>{monthLabel}</h2>
          <div className="calendar-month-controls">
            <button type="button" className="button button-outline button-small" onClick={() => changeMonth(-1)} aria-label="Previous month"><span className="calendar-chevron" aria-hidden="true">‹</span></button>
            <button type="button" className="button button-outline button-small" onClick={() => { setMonth(monthStartFromDay(today)); setSelectedDay(today); }}>Today</button>
            <button type="button" className="button button-outline button-small" onClick={() => changeMonth(1)} aria-label="Next month"><span className="calendar-chevron" aria-hidden="true">›</span></button>
          </div>
        </div>
        <div className="calendar-grid" role="group" aria-label={monthLabel}>
          {weekdays.map((day) => <div className="calendar-weekday" key={day}>{day}</div>)}
          {calendarDays.map(({ key, date, inMonth }) => {
            const dayAppointments = appointmentsByDay[key] || [];
            const isToday = key === today;
            return (
              <button
                type="button"
                key={key}
                className={`calendar-day${inMonth ? "" : " outside-month"}${key === selectedDay ? " selected" : ""}${isToday ? " today" : ""}`}
                aria-label={`${new Intl.DateTimeFormat("en", { month: "long", day: "numeric", timeZone: "UTC" }).format(date)}${dayAppointments.length ? `, ${dayAppointments.length} appointment${dayAppointments.length === 1 ? "" : "s"}` : ""}`}
                aria-pressed={key === selectedDay}
                aria-current={isToday ? "date" : undefined}
                onClick={() => setSelectedDay(key)}
              >
                <span>{date.getUTCDate()}</span>
                {dayAppointments.length > 0 && <span className="calendar-day-count" aria-hidden="true">{dayAppointments.length}</span>}
              </button>
            );
          })}
        </div>
      </section>
      <section className="calendar-agenda" aria-live="polite">
        <div className="calendar-agenda-heading">
          <div><span className="eyebrow">DAY SCHEDULE</span><h2>{selectedDateLabel}</h2></div>
          <span className="appointment-count">{selectedAppointments.length} visit{selectedAppointments.length === 1 ? "" : "s"}</span>
        </div>
        {loading ? <p className="loading-line">Loading your appointments…</p> : selectedAppointments.length ? (
          <div className="calendar-appointment-list">
            {selectedAppointments.map((appointment) => (
              <article className="calendar-appointment" key={appointment._id}>
                <span className="calendar-appointment-time">{appointment.slot || "Time not listed"}</span>
                <div>
                  <strong>{appointment.doctor?.name || "Your clinician"}</strong>
                  <p>{appointment.doctor?.speciality || "Specialist"}{appointment.doctor?.hospital?.name ? ` · ${appointment.doctor.hospital.name}` : ""}</p>
                </div>
                <span className={`status-pill status-${appointment.status}`}>{appointment.status}</span>
              </article>
            ))}
            <Link className="text-link calendar-appointments-link" to="/my-appointment">Manage appointments <span className="arrow-inline" aria-hidden="true">→</span></Link>
          </div>
        ) : !error && <div className="empty-state compact-empty"><strong>No appointments on this day</strong><p>Booked visits will appear here using your existing appointment records.</p><Link className="text-link" to="/doctors">Book an appointment <span className="arrow-inline" aria-hidden="true">→</span></Link></div>}
      </section>
    </div>
  );
}
