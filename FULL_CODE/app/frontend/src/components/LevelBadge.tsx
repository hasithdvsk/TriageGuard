import { AlertTriangle } from "lucide-react";

interface LevelBadgeProps {
  level: number | "ABSTAIN" | string;
  size?: "sm" | "md" | "lg";
}

const LEVEL_META: Record<
  string,
  { label: string; bg: string; fg: string; border: string }
> = {
  "1": { label: "Level 1 · Resuscitation", bg: "var(--l1)", fg: "#F3F4F0", border: "var(--l1)" },
  "2": { label: "Level 2 · Emergent", bg: "var(--l2)", fg: "#050506", border: "var(--l2)" },
  "3": { label: "Level 3 · Urgent", bg: "var(--l3)", fg: "#050506", border: "var(--l3)" },
  "4": { label: "Level 4 · Less Urgent", bg: "var(--l4)", fg: "#050506", border: "var(--l4)" },
  "5": { label: "Level 5 · Non-Urgent", bg: "var(--l5)", fg: "#F3F4F0", border: "var(--l5)" },
  ABSTAIN: { label: "ABSTAIN · Nurse Now", bg: "var(--forest)", fg: "var(--brass)", border: "var(--brass)" },
};

export function LevelBadge({ level, size = "md" }: LevelBadgeProps) {
  const key = String(level).toUpperCase();
  const meta = LEVEL_META[key] ?? LEVEL_META["4"];
  const padClass = size === "lg" ? "px-4 py-2 text-sm" : size === "sm" ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-xs";

  return (
    <span
      className={`tg-badge font-heading ${padClass}`}
      style={{
        backgroundColor: meta.bg,
        color: meta.fg,
        border: `1px solid ${meta.border}`,
      }}
    >
      {key === "ABSTAIN" && <AlertTriangle size={14} strokeWidth={2} aria-hidden="true" />}
      <span>{meta.label}</span>
    </span>
  );
}
