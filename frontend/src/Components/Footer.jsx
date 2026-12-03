import { Link } from "react-router-dom";

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer-inner">
        <span>© 2025 MediBook Health. Care, made simpler.</span>
        <nav className="footer-links" aria-label="Footer navigation">
          <Link to="/about">About</Link><Link to="/contact">Contact</Link><Link to="/privacy">Privacy</Link>
        </nav>
      </div>
    </footer>
  );
}
