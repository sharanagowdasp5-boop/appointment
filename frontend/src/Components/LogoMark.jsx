export default function LogoMark({ className }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <rect x="2" y="2" width="44" height="44" rx="14" fill="#2563eb" />
      <path d="M24 9v14m-7-7h14" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
      <path d="M8 32h9l4-6 5 10 4-6h10" fill="none" stroke="#a5f3fc" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="39" cy="9" r="2" fill="#f5c66b" />
    </svg>
  );
}
