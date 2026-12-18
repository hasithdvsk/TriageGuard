import { AlertTriangle } from "lucide-react";

interface LevelBadgeProps {
  level: number | "ABSTAIN" | string;
  size?: "sm" | "md" | "lg";
}

const LEVEL_META: Record<
  string,
  { label: string; color: string; dot: string }
> = {
  "1": { label: "Level 1 · Resuscitation", color: "#F46B68", dot: "var(--l1)" },
  "2": { label: "Level 2 · Emergent", color: "#E6B84D", dot: "var(--l2)" },
  "3": { label: "Level 3 · Urgent", color: "#F0C442", dot: "var(--l3)" },
  "4": { label: "Level 4 · Less Urgent", color: "#A5B881", dot: "var(--l4)" },
  "5": { label: "Level 5 · Non-Urgent", color: "#9EA899", dot: "var(--l5)" },
  ABSTAIN: { label: "ABSTAIN · Nurse Now", color: "#E6B84D", dot: "var(--brass)" },
};

export function LevelBadge({ level, size = "md" }: LevelBadgeProps) {
  const key = String(level).toUpperCase();
  const meta = LEVEL_META[key] ?? LEVEL_META["4"];

  if (size === "lg") {
    return (
      <span
        className="inline-flex items-center gap-2.5 font-heading font-bold text-lg whitespace-nowrap border-l-2 pl-3"
        style={{ color: meta.color, borderColor: meta.dot }}
      >
        {key === "ABSTAIN" ? (
          <AlertTriangle size={16} strokeWidth={2.2} aria-hidden="true" />
        ) : (
          <span
            className="h-2.5 w-2.5 rounded-full shrink-0"
            style={{ backgroundColor: meta.dot, boxShadow: `0 0 8px ${meta.color}` }}
            aria-hidden="true"
          />
        )}
        <span>{meta.label}</span>
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-2 font-heading font-semibold text-xs whitespace-nowrap"
      style={{ color: meta.color }}
    >
      {key === "ABSTAIN" ? (
        <AlertTriangle size={13} strokeWidth={2.2} aria-hidden="true" />
      ) : (
        <span
          className="h-2 w-2 rounded-full shrink-0"
          style={{ backgroundColor: meta.dot }}
          aria-hidden="true"
        />
      )}
      <span>{meta.label}</span>
    </span>
  );
}
