import { useEffect, useRef, useState } from "react";

export interface MenuEntry {
  label?: string;
  shortcut?: string;
  disabled?: boolean;
  sep?: boolean;
  onClick?: () => void;
}

export interface TopMenu {
  label: string;
  items: MenuEntry[];
}

export function MenuBar({ menus }: { menus: TopMenu[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("mousedown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", down);
      window.removeEventListener("keydown", key);
    };
  }, []);

  return (
    <nav ref={ref} className="flex select-none items-center gap-0.5 border-b border-line bg-panel px-2 py-0.5 text-xs">
      {menus.map((m) => {
        const isOpen = open === m.label;
        return (
          <div key={m.label} className="relative">
            <button
              onClick={() => setOpen(isOpen ? null : m.label)}
              onMouseEnter={() => open && setOpen(m.label)}
              className={`rounded px-2.5 py-1 transition-colors ${isOpen ? "bg-hover text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}
            >
              {m.label}
            </button>
            {isOpen && (
              <div className="anim-pop absolute left-0 top-full z-50 mt-0.5 min-w-[220px] rounded-lg border border-line bg-panel py-1 shadow-2xl">
                {m.items.map((it, i) =>
                  it.sep ? (
                    <div key={i} className="my-1 border-t border-line" />
                  ) : (
                    <button
                      key={i}
                      disabled={it.disabled}
                      onClick={() => { setOpen(null); it.onClick?.(); }}
                      className="flex w-full items-center justify-between gap-4 px-3 py-1.5 text-left text-xs text-fg hover:bg-hover disabled:pointer-events-none disabled:opacity-40"
                    >
                      <span>{it.label}</span>
                      {it.shortcut && <span className="text-[11px] text-muted">{it.shortcut}</span>}
                    </button>
                  ),
                )}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
