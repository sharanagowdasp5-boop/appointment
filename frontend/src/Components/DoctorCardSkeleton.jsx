export default function DoctorCardSkeleton({ count = 4, className = "" }) {
  return (
    <div className={`doctor-grid doctor-skeleton-grid ${className}`.trim()} role="status" aria-label="Loading doctor profiles">
      <span className="sr-only">Loading doctor profiles</span>
      {Array.from({ length: count }, (_, index) => (
        <div className="doctor-skeleton-card" aria-hidden="true" key={index}>
          <div className="doctor-skeleton-photo" />
          <div className="doctor-skeleton-copy">
            <span className="doctor-skeleton-line skeleton-name" />
            <span className="doctor-skeleton-line skeleton-specialty" />
            <span className="doctor-skeleton-line skeleton-experience" />
            <span className="doctor-skeleton-line skeleton-hospital" />
          </div>
        </div>
      ))}
    </div>
  );
}
