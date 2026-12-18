import { type FormEvent, useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Lock, Menu, ShieldCheck, Unlock, X } from "lucide-react";
import { api } from "../api/client";

const LANDING_LINKS = [
  { to: "/dashboard", label: "Dashboard" },
  { to: "/triage", label: "Intake" },
  { to: "/queue", label: "Queue" },
  { to: "/metrics", label: "Metrics" },
];

export function TopNav() {
  const location = useLocation();
  const isLanding = location.pathname === "/";
  const [open, setOpen] = useState(false);
  const [authModal, setAuthModal] = useState(false);
  const [authRequired, setAuthRequired] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [clinicianName, setClinicianName] = useState("Duty Triage Nurse");
  const [pin, setPin] = useState("");
  const [authErr, setAuthErr] = useState<string | null>(null);

  function refreshAuth() {
    api
      .authStatus()
      .then((s) => {
        setAuthRequired(s.auth_required);
        setAuthenticated(s.authenticated);
        if (s.clinician_name) setClinicianName(s.clinician_name);
      })
      .catch(() => {});
  }

  useEffect(() => {
    refreshAuth();
    window.addEventListener("tg-auth-changed", refreshAuth);
    return () => window.removeEventListener("tg-auth-changed", refreshAuth);
  }, []);

  async function handleUnlock(e: FormEvent) {
    e.preventDefault();
    setAuthErr(null);
    try {
      await api.login(pin, clinicianName);
      setPin("");
      setAuthModal(false);
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : "Invalid PIN");
    }
  }

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        backgroundColor: "rgba(5, 5, 6, 0.9)",
        borderColor: "var(--line)",
      }}
    >
      <div className="tg-container flex h-16 items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <NavLink
            to="/"
            className="flex items-center gap-2.5 text-base font-bold font-heading tracking-tight no-underline"
            style={{ color: "var(--ink)" }}
            onClick={() => setOpen(false)}
          >
            <ShieldCheck size={20} strokeWidth={2} style={{ color: "var(--accent)" }} aria-hidden="true" />
            <span>TriageGuard</span>
          </NavLink>

          {isLanding && (
            <nav aria-label="Main navigation" className="hidden md:flex items-center gap-6">
              {LANDING_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    `type-14 font-medium no-underline transition-colors ${isActive ? "font-semibold" : ""}`
                  }
                  style={({ isActive }) => ({
                    color: isActive ? "var(--accent)" : "var(--muted)",
                  })}
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {authRequired && (
            <button
              type="button"
              onClick={() => (authenticated ? api.logout() : setAuthModal((v) => !v))}
              className="tg-badge cursor-pointer"
              style={{
                backgroundColor: authenticated ? "var(--surface)" : "var(--dark-bg)",
                color: authenticated ? "var(--l4)" : "var(--dark-ink)",
                border: `1px solid ${authenticated ? "var(--olive)" : "var(--brass)"}`,
              }}
              title={authenticated ? `Signed in as ${clinicianName} (click to lock)` : "Unlock nurse/doctor override & queue actions"}
            >
              {authenticated ? <Unlock size={12} aria-hidden="true" /> : <Lock size={12} aria-hidden="true" />}
              <span>{authenticated ? "Clinician Unlocked" : "Clinician Lock"}</span>
            </button>
          )}

          <span
            className="tg-badge hidden sm:inline-flex"
            style={{
              backgroundColor: "var(--surface)",
              color: "var(--muted)",
              border: "1px solid var(--line)",
            }}
          >
            Not for clinical use
          </span>

          <button
            type="button"
            className="md:hidden inline-flex items-center justify-center rounded-lg border p-2"
            style={{
              borderColor: "var(--line)",
              backgroundColor: "var(--surface)",
              color: "var(--ink)",
            }}
            aria-label={open ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>
      </div>

      {authModal && (
        <div className="border-t py-3" style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)" }}>
          <form onSubmit={handleUnlock} className="tg-container flex flex-wrap items-center justify-end gap-2.5">
            <span className="text-xs" style={{ color: "var(--muted)" }}>
              Unlock overrides &amp; queue actions (demo PIN in .env.example: 2026):
            </span>
            <input
              type="text"
              value={clinicianName}
              onChange={(e) => setClinicianName(e.target.value)}
              placeholder="Clinician name"
              className="rounded-lg border px-2.5 py-1.5 text-xs"
              style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
            />
            <input
              type="password"
              required
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="PIN"
              className="rounded-lg border px-2.5 py-1.5 text-xs w-28"
              style={{ borderColor: "var(--line)", backgroundColor: "var(--bg)", color: "var(--ink)" }}
            />
            <button
              type="submit"
              className="rounded-full px-4 py-1.5 text-xs font-semibold border-0 cursor-pointer"
              style={{ backgroundColor: "var(--accent)", color: "var(--accent-ink)" }}
            >
              Unlock
            </button>
            {authErr && <span className="text-xs" style={{ color: "var(--l1)" }}>{authErr}</span>}
          </form>
        </div>
      )}

      {open && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t px-4 py-3 flex flex-col gap-3"
          style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)" }}
        >
          {LANDING_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className="type-14 font-medium no-underline py-1"
              style={({ isActive }) => ({
                color: isActive ? "var(--accent)" : "var(--ink)",
              })}
              onClick={() => setOpen(false)}
            >
              {item.label}
            </NavLink>
          ))}
          <span className="type-14" style={{ color: "var(--muted)" }}>
            Synthetic data · Not for clinical use
          </span>
        </nav>
      )}
    </header>
  );
}
