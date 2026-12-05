import { useState } from "react";

export default function DoctorImage({ src, name, alt, className = "" }) {
  const [unavailable, setUnavailable] = useState(false);
  const accessibleName = alt === undefined ? `${name || "Doctor"} profile photo` : alt;
  const initials = (name || "D").trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() || "").join("") || "D";

  if (!src || unavailable) {
    return (
      <span
        className={`doctor-photo-fallback ${className}`.trim()}
        role={accessibleName ? "img" : undefined}
        aria-label={accessibleName || undefined}
        aria-hidden={accessibleName ? undefined : true}
      >
        <span aria-hidden="true">{initials}</span>
      </span>
    );
  }

  return <img className={className} src={src} alt={accessibleName} onError={() => setUnavailable(true)} />;
}
