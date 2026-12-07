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
  return Number.isFinite(distanceKm) ? Math.round(distanceKm * 2) : null;
}

export function directionsUrl(destination, origin) {
  const params = new URLSearchParams({ api: "1", destination: `${destination.latitude},${destination.longitude}` });
  if (origin) params.set("origin", `${origin.latitude},${origin.longitude}`);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function getBrowserLocation() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Location services are not available in this browser."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      () => reject(new Error("Location permission was not granted.")),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });
}

export async function searchOpenStreetMap(query) {
  const search = query.trim();
  if (search.length < 3) throw new Error("Enter at least 3 characters to search for a place.");
  const params = new URLSearchParams({ q: search, format: "jsonv2", limit: "5", addressdetails: "1" });
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`);
  if (!response.ok) throw new Error("Address search is temporarily unavailable.");
  const results = await response.json();
  return results.map((item) => ({
    label: item.display_name,
    latitude: Number(item.lat),
    longitude: Number(item.lon),
  })).filter((item) => Number.isFinite(item.latitude) && Number.isFinite(item.longitude));
}

export async function reverseGeocodeOpenStreetMap(location) {
  const params = new URLSearchParams({
    lat: String(location.latitude),
    lon: String(location.longitude),
    format: "jsonv2",
    addressdetails: "1",
  });
  const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`);
  if (!response.ok) throw new Error("The selected map location could not be matched to an address.");
  const result = await response.json();
  return result.display_name || "";
}
