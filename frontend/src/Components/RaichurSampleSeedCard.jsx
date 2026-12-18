import { useMemo, useState } from "react";
import { Building2, CheckCircle2, ChevronDown, ChevronUp, Copy, Eye, EyeOff, Users } from "lucide-react";
import { api } from "../api/client";

const PASSWORD_RULE_MESSAGE = "Password must be at least 12 characters and include uppercase, lowercase, a number, and a symbol.";

function isValidPassword(value) {
  return typeof value === "string"
    && value.length >= 12
    && value.length <= 128
    && /[a-z]/.test(value)
    && /[A-Z]/.test(value)
    && /\d/.test(value)
    && /[^A-Za-z0-9]/.test(value);
}

const ROLE_LABELS = {
  doctor: "Doctor",
  nurse: "Nurse",
  receptionist: "Receptionist",
  patient: "Patient",
};

export default function RaichurSampleSeedCard({ onSeeded }) {
  const [expanded, setExpanded] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [roleFilter, setRoleFilter] = useState("all");
  const [copiedEmail, setCopiedEmail] = useState("");

  const filteredAccounts = useMemo(() => {
    if (!result?.accounts) return [];
    if (roleFilter === "all") return result.accounts;
    return result.accounts.filter((account) => account.role === roleFilter);
  }, [result, roleFilter]);

  const handleCopy = async (email) => {
    try {
      await navigator.clipboard.writeText(email);
      setCopiedEmail(email);
      window.setTimeout(() => setCopiedEmail(""), 1800);
    } catch {
      // Ignore clipboard permission errors in restricted contexts
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (!isValidPassword(password)) {
      setError(PASSWORD_RULE_MESSAGE);
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!confirmed) {
      setError("Confirm before adding the sample hospitals and user accounts.");
      return;
    }

    setLoading(true);
    try {
      const data = await api("/admin/seed-sample-network", {
        method: "POST",
        timeout: 60000,
        body: JSON.stringify({ password, confirm: true }),
      });
      setResult(data);
      setPassword("");
      setConfirmPassword("");
      setConfirmed(false);
      setRoleFilter("all");
      onSeeded?.();
    } catch (requestError) {
      setError(requestError.message || "Could not load sample hospitals and accounts.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="my-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            <Building2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Raichur Sample Hospital Network
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Add 3 approved Raichur hospitals (including Navodaya), 10 doctors, 10 patients, 6 nurses, and 3 receptionists using an initial password you choose.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setExpanded((open) => !open);
            setError("");
          }}
          aria-expanded={expanded}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-blue-500 hover:text-blue-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-200"
        >
          <Users className="h-4 w-4" aria-hidden="true" />
          <span>{expanded ? "Hide setup" : "Load sample data"}</span>
          {expanded ? <ChevronUp className="h-4 w-4" aria-hidden="true" /> : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
        </button>
      </div>

      {expanded && (
        <div className="mt-4 border-t border-slate-200 pt-4 dark:border-slate-800">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Initial password for new accounts
                <div className="relative mt-1.5">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="12+ chars, upper, lower, number, symbol"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    required
                    className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white py-2 pl-3 pr-16 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    {showPassword ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                    <span>{showPassword ? "Hide" : "Show"}</span>
                  </button>
                </div>
              </label>

              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                Confirm password
                <input
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="Re-enter initial password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={128}
                  required
                  className="mt-1.5 w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              {PASSWORD_RULE_MESSAGE} This password is hashed with bcrypt on the server and is never stored in source code or logs. Existing accounts keep their current passwords.
            </p>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => setConfirmed(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>
                Add Navodaya Medical College Hospital &amp; Research Centre, RIMS Raichur, and Suraksha Multi-Speciality Hospital along with 10 doctors, 10 patients, 6 nurses, and 3 receptionists (existing emails are skipped).
              </span>
            </label>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200" role="alert">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Adding hospitals & hashing passwords…" : "Add 3 hospitals & 29 users"}
            </button>
          </form>

          {result?.summary && (
            <div className="mt-5 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/25">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <div className="text-xs text-slate-800 dark:text-slate-100">
                  <strong className="block text-sm font-semibold">Sample network ready</strong>
                  <p className="mt-1">
                    Hospitals: {result.summary.hospitals.created} created ({result.summary.hospitals.existing} existing) ·
                    Doctors: {result.summary.doctors.created} created ({result.summary.doctors.existing} existing) ·
                    Nurses: {result.summary.nurses.created} created ({result.summary.nurses.existing} existing) ·
                    Receptionists: {result.summary.receptionists.created} created ({result.summary.receptionists.existing} existing) ·
                    Patients: {result.summary.patients.created} created ({result.summary.patients.existing} existing).
                  </p>
                  <p className="mt-1 text-slate-600 dark:text-slate-300">
                    Sign in to newly created accounts using the emails below and the password you just entered. Receptionists must also enter a Shift Start Time on the login screen.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter seeded accounts by role">
                {["all", "doctor", "nurse", "receptionist", "patient"].map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => setRoleFilter(role)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                      roleFilter === role
                        ? "border-blue-600 bg-blue-600 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    }`}
                  >
                    {role === "all" ? `All (${result.accounts.length})` : `${ROLE_LABELS[role]}s (${result.accounts.filter((a) => a.role === role).length})`}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Role</th>
                      <th className="px-3 py-2 font-semibold">Name</th>
                      <th className="px-3 py-2 font-semibold">Email</th>
                      <th className="px-3 py-2 font-semibold">Hospital</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredAccounts.map((account) => (
                      <tr key={account.email} className="text-slate-800 dark:text-slate-200">
                        <td className="px-3 py-2 font-medium whitespace-nowrap">{ROLE_LABELS[account.role] || account.role}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{account.name}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <span className="font-mono text-[11px]">{account.email}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopy(account.email)}
                            aria-label={`Copy ${account.email}`}
                            className="ml-1.5 inline-flex items-center text-blue-600 hover:text-blue-800 dark:text-blue-400"
                          >
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            {copiedEmail === account.email && <span className="ml-1 text-[10px]">Copied</span>}
                          </button>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">{account.hospital}</td>
                        <td className="px-3 py-2 whitespace-nowrap capitalize">{account.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
