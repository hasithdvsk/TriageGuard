import { useState } from "react";
import { NavLink } from "react-router-dom";
import { ShieldCheck, Menu, X } from "lucide-react";

const LINKS = [
  { to: "/triage", label: "Triage" },
  { to: "/queue", label: "Queue" },
  { to: "/metrics", label: "Metrics" },
];

export function TopNav() {
  const [open, setOpen] = useState(false);

  return (
    <header
      className="sticky top-0 z-40 border-b"
      style={{
        backgroundColor: "var(--bg)",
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

          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-6">
            {LINKS.map((item) => (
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
        </div>

        <div className="flex items-center gap-3">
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

      {open && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t px-4 py-3 flex flex-col gap-3"
          style={{ backgroundColor: "var(--surface)", borderColor: "var(--line)" }}
        >
          {LINKS.map((item) => (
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
