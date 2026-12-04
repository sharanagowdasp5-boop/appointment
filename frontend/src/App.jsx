import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Navbar from "./Components/Navbar";
import Footer from "./Components/Footer";
import LogoMark from "./Components/LogoMark";
import Home from "./Pages/Home";
import Doctors from "./Pages/Doctors";
import Login from "./Pages/Login";
import About from "./Pages/About";
import Contact from "./Pages/Contact";
import MyAppointment from "./Pages/MyAppointment";
import Appointment from "./Pages/Appointment";
import StaffDashboard from "./Pages/StaffDashboard";
import Chatbot from "./Components/Chatbot";
import NotificationBell from "./Components/NotificationBell";
import Privacy from "./Pages/Privacy";
import Profile from "./Pages/Profile";
import Faq from "./Pages/Faq";
import Terms from "./Pages/Terms";
import Cookies from "./Pages/Cookies";
import { useApp } from "./Context/AppContext";
import Emergency from "./Pages/Emergency";

function App() {
  const { user, signOut } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const compactFooter = Boolean(user) && ["/dashboard", "/my-appointment", "/profile"].includes(location.pathname);

  return (
    <div className="app-shell">
      <Navbar />
      <div className="page-shell">
        <header className="topbar">
          <div className="topbar-copy">
            <LogoMark className="topbar-brand-mark" />
            <div className="topbar-copy-text">
              <span className="eyebrow">YOUR HEALTH, IN GOOD HANDS</span>
              <p>Care that fits your life.</p>
            </div>
          </div>
          <div className="topbar-actions">
            <span className="secure-label"><span /> Secure patient portal</span>
            {user ? (
              <>
                <NotificationBell user={user} />
                <button className="avatar-button" onClick={() => navigate("/profile")} aria-label="Edit your profile">
                  {(user.name || "P").slice(0, 1).toUpperCase()}
                </button>
                <button className="mobile-signout" onClick={() => { signOut(); navigate("/"); }}>Sign out</button>
              </>
            ) : (
              <Link className="button button-outline button-small" to="/login">Sign in</Link>
            )}
          </div>
        </header>
        <main className="main-content">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/doctors" element={<Doctors />} />
            <Route path="/doctors/:speciality" element={<Doctors />} />
            <Route path="/login" element={user ? <Navigate to={user.role === "patient" ? "/my-appointment" : "/dashboard"} replace /> : <Login />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/cookies" element={<Cookies />} />
            <Route path="/faq" element={<Faq />} />
            <Route path="/emergency" element={<Emergency />} />
            <Route path="/profile" element={user ? <Profile /> : <Navigate to="/login" replace />} />
            <Route path="/appointment/:docId" element={<Appointment />} />
            <Route path="/my-appointment" element={user?.role === "patient" ? <MyAppointment /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="/dashboard" element={user && user.role !== "patient" ? <StaffDashboard /> : <Navigate to={user ? "/my-appointment" : "/login"} replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <Footer compact={compactFooter} />
        <Chatbot />
      </div>
    </div>
  );
}

export default App;
