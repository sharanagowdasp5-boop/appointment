export function distanceInKilometers(from, to) {
  const coordinates = [from?.latitude, from?.longitude, to?.latitude, to?.longitude];
  if (!coordinates.every(Number.isFinite)
    || Math.abs(from.latitude) > 90
    || Math.abs(to.latitude) > 90
    || Math.abs(from.longitude) > 180
    || Math.abs(to.longitude) > 180) return null;

  const radians = (degrees) => degrees * Math.PI / 180;
  const latitudeDifference = radians(to.latitude - from.latitude);
  const longitudeDifference = radians(to.longitude - from.longitude);
  const fromLatitude = radians(from.latitude);
  const toLatitude = radians(to.latitude);
  const haversine = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(longitudeDifference / 2) ** 2;
  const boundedHaversine = Math.min(1, Math.max(0, haversine));
  return 6371 * 2 * Math.atan2(Math.sqrt(boundedHaversine), Math.sqrt(1 - boundedHaversine));
}

export function approximateTravelMinutes(distanceKm) {
  return Number.isFinite(distanceKm) && distanceKm >= 0 ? Math.round(distanceKm * 2) : null;
}
