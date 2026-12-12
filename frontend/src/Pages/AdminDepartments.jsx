import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useApp } from "../contexts/AppContext";
import DepartmentManagement from "../Components/DepartmentManagement";

export default function AdminDepartments() {
  const { user } = useApp();
  const [searchParams] = useSearchParams();
  const initialHospitalFilter = searchParams.get("hospitalId") || "";
  const [hospitals, setHospitals] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [hospitalData, departmentData, doctorData] = await Promise.all([
        api("/admin/hospitals"),
        api("/admin/departments"),
        api("/admin/doctors"),
      ]);
      setHospitals(hospitalData.hospitals || []);
      setDepartments(departmentData.departments || []);
      setDoctors(doctorData.doctors || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  if (loading) return <div className="loading-line page-loading">Preparing departments…</div>;

  return (
    <div>
      {error && <div className="inline-error error-banner" role="alert">{error}</div>}
      <DepartmentManagement
        user={user}
        hospitals={hospitals}
        departments={departments}
        doctors={doctors}
        setDepartments={setDepartments}
        onRefresh={refresh}
        initialHospitalFilter={initialHospitalFilter}
      />
    </div>
  );
}
