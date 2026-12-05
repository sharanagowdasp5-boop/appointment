import { useEffect, useMemo } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

function MapViewport({ center, zoom, fitBounds, coordinateKey }) {
  const map = useMap();
  const coordinates = useMemo(
    () => coordinateKey.split("|").filter(Boolean).map((value) => value.split(",").map(Number)),
    [coordinateKey],
  );
  useEffect(() => {
    if (fitBounds && coordinates.length > 1) map.fitBounds(coordinates, { padding: [28, 28] });
    else map.setView(center, zoom);
  }, [center[0], center[1], coordinates, fitBounds, map, zoom]);
  return null;
}

export default function LocationMap({
  className,
  center,
  zoom = 12,
  currentLocation,
  markers = [],
  fitBounds = false,
}) {
  const coordinates = [
    ...(currentLocation ? [[currentLocation.latitude, currentLocation.longitude]] : []),
    ...markers.map((marker) => marker.position),
  ];
  const coordinateKey = coordinates.map(([latitude, longitude]) => `${latitude},${longitude}`).join("|");

  return (
    <MapContainer className={className} center={center} zoom={zoom} scrollWheelZoom>
      <MapViewport center={center} zoom={zoom} fitBounds={fitBounds} coordinateKey={coordinateKey} />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {currentLocation && <CircleMarker
        center={[currentLocation.latitude, currentLocation.longitude]}
        radius={9}
        pathOptions={{ color: "#2563eb", fillColor: "#60a5fa", fillOpacity: 0.9 }}
      >
        <Popup>Your current location</Popup>
      </CircleMarker>}
      {markers.map((marker) => <CircleMarker
        key={marker.id}
        center={marker.position}
        radius={marker.radius || 7}
        pathOptions={{ color: marker.color || "#168477", fillOpacity: 0.85 }}
      >
        <Popup>
          <strong>{marker.title}</strong>
          {marker.details && <div>{marker.details}</div>}
          {marker.distance && <div>{marker.distance}</div>}
          {marker.phone && marker.phoneVerified && <div><a href={`tel:${marker.phone}`}>Call emergency department</a></div>}
          {marker.directions && <div><a href={marker.directions} target="_blank" rel="noreferrer">Directions</a></div>}
        </Popup>
      </CircleMarker>)}
    </MapContainer>
  );
}
