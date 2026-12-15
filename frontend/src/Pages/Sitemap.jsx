import { Link } from "react-router-dom";

const sections = [
  {
    title: "Care & Discovery",
    links: [
      { label: "Home", to: "/" },
      { label: "About MediBook", to: "/about" },
      { label: "Our Hospitals", to: "/hospitals" },
      { label: "Find a Doctor", to: "/doctors" },
      { label: "Emergency Care", to: "/emergency" },
      { label: "Contact Hospitals", to: "/contact" },
    ],
  },
  {
    title: "Specialties & Services",
    links: [
      { label: "General Physician", to: "/doctors/General%20physician" },
      { label: "Cardiology", to: "/doctors/Cardiologist" },
      { label: "Dermatology", to: "/doctors/Dermatologist" },
      { label: "Pediatrics (Child Care)", to: "/doctors/Pediatrician" },
      { label: "Neurology", to: "/doctors/Neurologist" },
      { label: "Gynecology (Maternal Care)", to: "/doctors/Gynecologist" },
    ],
  },
  {
    title: "Support & Legal",
    links: [
      { label: "Help & FAQ", to: "/faq" },
      { label: "Patient Sign In", to: "/login" },
      { label: "Patient Registration", to: "/login?mode=register" },
      { label: "Privacy Policy", to: "/privacy" },
      { label: "Terms & Conditions", to: "/terms" },
      { label: "Cookie Policy", to: "/cookies" },
    ],
  },
];

export default function Sitemap() {
  return (
    <article className="info-page sitemap-page">
      <span className="eyebrow">SITE DIRECTORY</span>
      <h1>MediBook Sitemap</h1>
      <p>Quickly navigate to care directories, specialty clinics, support resources, and legal notices.</p>
      <div className="sitemap-grid">
        {sections.map((section) => (
          <section className="sitemap-card" key={section.title}>
            <h2>{section.title}</h2>
            <ul>
              {section.links.map((item) => (
                <li key={item.label}>
                  <Link to={item.to}>
                    <span>{item.label}</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </article>
  );
}
