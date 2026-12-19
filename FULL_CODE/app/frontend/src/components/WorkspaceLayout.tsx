import { type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import {
  Activity,
  BarChart3,
  FileSpreadsheet,
  Layers,
  LayoutDashboard,
  ScanLine,
  ShieldAlert,
  Stethoscope,
} from "lucide-react";

interface NavGroup {
  heading: string;
  items: Array<{
    to: string;
    label: string;
    icon: typeof LayoutDashboard;
  }>;
}

const WORKSPACE_GROUPS: NavGroup[] = [
  {
    heading: "Operations",
    items: [
      { to: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { to: "/queue", label: "OPD Queue", icon: Activity },
    ],
  },
  {
    heading: "Intake Desk",
    items: [
      { to: "/triage", label: "Patient Intake", icon: Stethoscope },
      { to: "/scan", label: "Scan Paper Form", icon: ScanLine },
      { to: "/simultaneous", label: "Simultaneous Rush", icon: Layers },
      { to: "/batch", label: "Batch CSV", icon: FileSpreadsheet },
    ],
  },
  {
    heading: "Safety & Audit",
    items: [
      { to: "/metrics", label: "Safety Metrics", icon: BarChart3 },
      { to: "/rules", label: "Rules & Audit", icon: ShieldAlert },
    ],
  },
];

export function WorkspaceLayout({ children }: { children: ReactNode }) {
  const flatItems = WORKSPACE_GROUPS.flatMap((g) => g.items);

  return (
    <div className="tg-container py-6">
      {/* Compact mobile/tablet section rail */}
      <nav
        aria-label="Workspace sections"
        className="lg:hidden flex items-center gap-2 overflow-x-auto pb-4 mb-4 border-b"
        style={{ borderColor: "var(--line)" }}
      >
        {flatItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium whitespace-nowrap no-underline transition-colors"
              style={({ isActive }) => ({
                backgroundColor: isActive ? "var(--accent)" : "var(--surface)",
                color: isActive ? "var(--accent-ink)" : "var(--ink)",
                borderColor: isActive ? "var(--accent)" : "var(--line)",
              })}
            >
              <Icon size={13} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="flex items-start gap-8">
        {/* Desktop clinical workspace sidebar */}
        <aside
          aria-label="Workspace navigation"
          className="hidden lg:flex w-56 shrink-0 flex-col gap-6 sticky top-24 pr-4 border-r"
          style={{ borderColor: "var(--line)", minHeight: "calc(100vh - 8rem)" }}
        >
          {WORKSPACE_GROUPS.map((group) => (
            <div key={group.heading} className="flex flex-col gap-1.5">
              <div
                className="px-2.5 text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: "var(--muted)" }}
              >
                {group.heading}
              </div>
              <div className="flex flex-col gap-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium no-underline transition-colors"
                      style={({ isActive }) => ({
                        backgroundColor: isActive ? "var(--surface-elevated)" : "transparent",
                        color: isActive ? "var(--ink)" : "var(--muted)",
                        borderLeft: isActive ? "2px solid var(--accent)" : "2px solid transparent",
                      })}
                    >
                      <Icon size={15} aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </div>
          ))}

          <div
            className="mt-auto border-t pt-3 text-[11px] leading-relaxed"
            style={{ borderColor: "var(--line)", color: "var(--muted)" }}
          >
            Synthetic cohort demo. Hard clinical rules always override model scores upward.
          </div>
        </aside>

        {/* Dedicated page canvas */}
        <div className="flex-1 min-w-0">{children}</div>
      </div>
    </div>
  );
}
