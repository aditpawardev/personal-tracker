import { useEffect, useRef, useState } from "react";
import { EllipsisVertical } from "lucide-react";

export interface MenuItem {
  label: string;
  onSelect(): void;
  danger?: boolean;
  checked?: boolean;
}

/** Small "more actions" menu. Items are real buttons; Escape or a click outside closes it. */
export function Menu(props: { label: string; items: (MenuItem | "separator")[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="menu" ref={ref}>
      <button className="icon-btn" aria-label={props.label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <EllipsisVertical size={18} />
      </button>
      {open && (
        <div className="menu__list" role="menu">
          {props.items.map((item, i) =>
            item === "separator" ? (
              <hr key={`sep${i}`} />
            ) : (
              <button
                key={item.label}
                role="menuitem"
                className={item.danger ? "menu__item menu__item--danger" : "menu__item"}
                onClick={() => {
                  setOpen(false);
                  item.onSelect();
                }}
              >
                <span className="menu__check">{item.checked ? "✓" : ""}</span>
                {item.label}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
