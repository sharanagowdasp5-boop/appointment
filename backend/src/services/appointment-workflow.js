export const appointmentTransitions = Object.freeze({
  pending: ["confirmed", "rejected", "cancelled"],
  confirmed: ["checked-in", "in-consultation", "cancelled", "no-show"],
  "checked-in": ["in-consultation"],
  "in-consultation": ["completed"],
  rejected: [],
  completed: [],
  cancelled: [],
  "no-show": [],
});

export function transitionUpdate(status, changedBy, reason, changedAt = new Date()) {
  const set = { status };
  if (status === "checked-in") set.checkedInAt = changedAt;
  if (status === "in-consultation") set.consultationStartedAt = changedAt;
  if (status === "completed") set.completedAt = changedAt;
  if (status === "no-show") set.noShowAt = changedAt;
  if (status === "cancelled" && reason) set.cancellationReason = reason;
  if (status === "rejected" && reason) set.rejectionReason = reason;

  const update = {
    $set: set,
    $push: {
      statusHistory: {
        status,
        action: "status",
        changedBy,
        ...(reason ? { reason } : {}),
        changedAt,
      },
    },
  };
  if (["rejected", "completed", "cancelled", "no-show"].includes(status)) {
    update.$unset = { activeSlotKey: 1 };
  }
  return update;
}

export function rescheduleHistory(status, changedBy, fromDate, fromSlot, toDate, toSlot, changedAt = new Date()) {
  return {
    status,
    action: "rescheduled",
    changedBy,
    reason: `Moved from ${fromDate.toISOString().slice(0, 10)} ${fromSlot} to ${toDate.toISOString().slice(0, 10)} ${toSlot}.`,
    changedAt,
  };
}
