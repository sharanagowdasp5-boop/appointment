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
    <div className="portal-page space-y-5">
      <header className="portal-page-header rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <nav className="portal-breadcrumb mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400" aria-label="Breadcrumb">
          <Link to="/" className="hover:text-blue-600 dark:hover:text-blue-400">Home</Link>
          <span aria-hidden="true">/</span>
          <span>{portal}</span>
          <span aria-hidden="true">/</span>
          <span className="text-slate-700 dark:text-slate-200" aria-current="page">{title}</span>
        </nav>
        <div className="portal-page-heading-row flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            {eyebrow && <span className="block text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">{eyebrow}</span>}
            <h1 ref={headingRef} className="mt-0.5 font-['Plus_Jakarta_Sans',sans-serif] text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
            {description && <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>}
          </div>
          {actions && <div className="portal-page-actions flex shrink-0 flex-wrap items-center gap-2.5">{actions}</div>}
        </div>
      </header>
      <div className="portal-page-content">{children}</div>
    </div>
  );
}
