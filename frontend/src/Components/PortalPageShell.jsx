import { useEffect, useRef } from "react";
import { Link, useLocation } from "react-router-dom";

export default function PortalPageShell({ portal, title, description, children, eyebrow, actions, targetId }) {
  const location = useLocation();
  const headingRef = useRef(null);

  useEffect(() => {
    document.title = `${title} | MediBook | ${portal}`;
    window.scrollTo({ top: 0, behavior: "auto" });
    if (targetId) {
      const frame = window.requestAnimationFrame(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: "auto", block: "start" });
      });
      return () => window.cancelAnimationFrame(frame);
    }
  }, [location.pathname, location.hash, portal, title, targetId]);

  return (
    <div className="portal-page">
      <header className="portal-page-header">
        <nav className="portal-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <span aria-hidden="true">/</span>
          <span>{portal}</span>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{title}</span>
        </nav>
        <div className="portal-page-heading-row">
          <div>
            {eyebrow && <span className="portal-page-eyebrow">{eyebrow}</span>}
            <h1 ref={headingRef}>{title}</h1>
            {description && <p>{description}</p>}
          </div>
          {actions && <div className="portal-page-actions">{actions}</div>}
        </div>
      </header>
      <div className="portal-page-content">{children}</div>
    </div>
  );
}
