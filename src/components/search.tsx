"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search as SearchIcon, X } from "lucide-react";
import { matchItems, type SearchItem } from "@/lib/search";

function useResults(items: SearchItem[], query: string) {
  return useMemo(() => matchItems(items, query, 8), [items, query]);
}

function SearchCombobox({
  items,
  autoFocus,
  onDone,
  inputRef,
  className,
}: {
  items: SearchItem[];
  autoFocus?: boolean;
  onDone?: () => void;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const results = useResults(items, query);
  const expanded = open && query.trim().length > 0;

  function choose(item: SearchItem) {
    const base = pathname === "/strom" ? "/strom" : "/";
    setQuery("");
    setOpen(false);
    onDone?.();
    router.push(`${base}?stred=${item.id}`);
  }

  return (
    <div className={`relative ${className ?? ""}`}>
      <label className="flex h-11 items-center gap-2.5 rounded-control border border-edge-2 bg-panel px-3.5 focus-within:border-edge-3">
        <SearchIcon size={18} strokeWidth={1.6} className="shrink-0 text-ink-3" aria-hidden="true" />
        <span className="sr-only">Hľadať v rodokmeni</span>
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && results[active] ? `${listId}-${results[active].id}` : undefined}
          autoFocus={autoFocus}
          placeholder="Hľadať osobu, miesto alebo rok"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((index) => Math.min(index + 1, results.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((index) => Math.max(index - 1, 0));
            } else if (event.key === "Enter" && results[active]) {
              event.preventDefault();
              choose(results[active]);
            } else if (event.key === "Escape") {
              setQuery("");
              setOpen(false);
              onDone?.();
              event.currentTarget.blur();
            }
          }}
          className="min-w-0 flex-1 appearance-none border-0 bg-transparent text-sm text-ink outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        <kbd className="hidden rounded-md border border-edge-2 px-1.5 py-0.5 font-sans text-xs text-ink-3 md:inline">
          ⌘K
        </kbd>
      </label>
      {expanded && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Výsledky hľadania"
          className="absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-[60vh] overflow-auto rounded-card border border-edge-2 bg-panel p-1.5 shadow-2xl shadow-black/40"
        >
          {results.length === 0 ? (
            <li className="px-3 py-3 text-sm text-ink-3">Nikoho sme nenašli.</li>
          ) : (
            results.map((item, index) => (
              <li
                key={item.id}
                id={`${listId}-${item.id}`}
                role="option"
                aria-selected={index === active}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActive(index)}
                onClick={() => choose(item)}
                className={`flex min-h-11 cursor-pointer flex-col justify-center rounded-[10px] px-3 py-1.5 ${
                  index === active ? "bg-raised" : ""
                }`}
              >
                <span className="font-serif text-[17px] leading-tight">{item.name}</span>
                {item.meta && <span className="text-xs text-ink-3">{item.meta}</span>}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/** Pole v hlavičke na desktope, ⌘K / Ctrl+K doň presunie fokus. */
export function SearchField({ items }: { items: SearchItem[] }) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return <SearchCombobox items={items} inputRef={inputRef} className="max-w-[420px] flex-[1_1_260px]" />;
}

/** Tlačidlo v mobilnej hlavičke, otvorí hľadanie cez celú šírku. */
export function SearchButton({ items }: { items: SearchItem[] }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        aria-label="Hľadať"
        onClick={() => setOpen(true)}
        className="flex size-11 items-center justify-center rounded-full border border-edge-2 bg-panel"
      >
        <SearchIcon size={18} strokeWidth={1.6} aria-hidden="true" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Hľadať v rodokmeni"
          className="safe-pad fixed inset-0 z-50 flex flex-col gap-3 bg-night/95 backdrop-blur-sm"
        >
          <div className="flex items-center gap-2">
            <SearchCombobox items={items} autoFocus onDone={() => setOpen(false)} className="flex-1" />
            <button
              type="button"
              aria-label="Zavrieť hľadanie"
              onClick={() => setOpen(false)}
              className="flex size-11 shrink-0 items-center justify-center rounded-full border border-edge-2 bg-panel"
            >
              <X size={18} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
