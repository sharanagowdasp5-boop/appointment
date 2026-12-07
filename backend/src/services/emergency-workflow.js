const emergencyStatusTransitions = {
  requested: ["acknowledged", "closed"],
  acknowledged: ["in-progress", "closed"],
  "in-progress": ["closed"],
  closed: [],
};

export function canTransitionEmergencyStatus(currentStatus, nextStatus) {
  return emergencyStatusTransitions[currentStatus]?.includes(nextStatus) || false;
}

export function getEmergencyStatusTransitions(status) {
  return emergencyStatusTransitions[status] || [];
}
