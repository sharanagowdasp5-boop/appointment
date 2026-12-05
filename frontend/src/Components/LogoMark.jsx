const logoThemes = {
  brand: { background: "#2563eb", accent: "#a5f3fc" },
  patient: { background: "#2563eb", accent: "#a5f3fc" },
  doctor: { background: "#0f766e", accent: "#a7f3d0" },
  admin: { background: "#1d3557", accent: "#f5c66b" },
};

export default function LogoMark({ className, variant = "brand" }) {
  const theme = logoThemes[variant] || logoThemes.brand;

  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="14" fill={theme.background} />
      {variant === "patient" ? (
        <>
          <path d="M24 36s-12-7.5-12-16a7.5 7.5 0 0 1 12-5.8A7.5 7.5 0 0 1 36 20c0 8.5-12 16-12 16Z" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" />
          <path d="M12.5 23h6l3-5 4 10 3-5h7" fill="none" stroke={theme.accent} strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : variant === "doctor" ? (
        <>
          <path d="M24 8v14m-7-7h14" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M17 25v3a7 7 0 0 0 14 0v-3m-7 3v1.5" fill="none" stroke={theme.accent} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="24" cy="34" r="2" fill={theme.accent} />
        </>
      ) : variant === "admin" ? (
        <>
          <path d="m24 8 12 5v9c0 8-5.5 13-12 18-6.5-5-12-10-12-18v-9l12-5Z" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="m18 24 4 4 8-9" fill="none" stroke={theme.accent} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <path d="M24 9v14m-7-7h14" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
          <path d="M8 32h9l4-6 5 10 4-6h10" fill="none" stroke={theme.accent} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="39" cy="9" r="2" fill="#f5c66b" />
        </>
      )}
    </svg>
  );
}
