import { createContext, useContext, useMemo, useState } from "react";
import { doctors } from "../assets/assets";

const AppContext = createContext(null);

export function AppProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("medibook-user") || "null");
    } catch {
      return null;
    }
  });

  const signOut = () => {
    localStorage.removeItem("medibook-token");
    localStorage.removeItem("medibook-user");
    setUser(null);
  };

  const value = useMemo(() => ({ doctors, user, setUser, signOut }), [user]);
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) throw new Error("useApp must be used within AppProvider");
  return context;
}

export default AppProvider;
