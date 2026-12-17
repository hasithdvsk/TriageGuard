interface SideProgressProps {
  scenes: Array<{ id: string; label: string }>;
  activeIndex: number;
  isDarkScene: boolean;
  onSelect: (index: number) => void;
}

export function SideProgress({ scenes, activeIndex, isDarkScene, onSelect }: SideProgressProps) {
  return (
    <aside
      aria-label="Landing scene progress"
      className="fixed right-6 top-1/2 z-30 hidden -translate-y-1/2 xl:flex flex-col items-end gap-3"
    >
      {scenes.map((scene, idx) => {
        const active = idx === activeIndex;
        const textColor = isDarkScene ? "var(--dark-ink)" : "var(--ink)";
        const mutedColor = isDarkScene ? "rgba(247,247,245,0.55)" : "var(--muted)";
        return (
          <button
            key={scene.id}
            type="button"
            onClick={() => onSelect(idx)}
            aria-label={`Jump to scene ${idx + 1}: ${scene.label}`}
            aria-current={active ? "step" : undefined}
            className="group flex items-center gap-3 bg-transparent border-0 p-1 cursor-pointer"
          >
            <span
              className={`text-xs font-medium transition-opacity duration-150 ${
                active ? "opacity-100" : "opacity-0 group-hover:opacity-100"
              }`}
              style={{
                color: active ? textColor : mutedColor,
              }}
            >
              0{idx + 1} · {scene.label}
            </span>
            <span
              className="block rounded-full transition-all duration-200"
              style={{
                width: active ? "24px" : "8px",
                height: "8px",
                backgroundColor: active ? "var(--accent)" : mutedColor,
              }}
            />
          </button>
        );
      })}
    </aside>
  );
}
