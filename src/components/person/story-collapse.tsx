"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

/** Dlhý príbeh na profile zbalí a ukáže „Čítať celé“; krátky nechá tak. */
export function StoryCollapse({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    // Výška sa mení s šírkou okna a načítaním písma.
    const observer = new ResizeObserver(() => setOverflows(element.scrollHeight > element.clientHeight + 1));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const collapsed = !open && overflows;
  return (
    <div className="flex flex-col gap-3">
      <div
        ref={ref}
        className={
          open
            ? ""
            : `max-h-[22rem] overflow-hidden md:max-h-[30rem] ${collapsed ? "[mask-image:linear-gradient(to_bottom,black_65%,transparent)]" : ""}`
        }
      >
        {children}
      </div>
      {collapsed && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-11 items-center gap-1.5 self-start text-sm text-ink-2 hover:text-ink"
        >
          Čítať celé
          <ChevronDown size={16} strokeWidth={1.6} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
