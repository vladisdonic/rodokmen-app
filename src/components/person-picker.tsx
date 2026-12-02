"use client";

import { useId, useMemo, useState } from "react";
import { Search as SearchIcon } from "lucide-react";
import { matchItems, type SearchItem } from "@/lib/search";
import { normalize } from "@/lib/text";

/** Vyhľadanie osoby podľa mena (označenie na fotke, osoby pri nahrávaní). */
export function PersonPicker({
  items,
  exclude = [],
  onPick,
  placeholder = "Napíšte meno",
  autoFocus,
}: {
  items: SearchItem[];
  exclude?: number[];
  onPick: (item: SearchItem) => void;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const results = useMemo(
    () => matchItems(items.filter((item) => !exclude.includes(item.id)), query, 6, (item) => normalize(item.name)),
    [items, exclude, query],
  );

  const pick = (item: SearchItem) => {
    onPick(item);
    setQuery("");
    setActive(0);
  };

  return (
    <div className="relative">
      <label className="flex h-11 items-center gap-2 rounded-control border border-edge-2 bg-panel-deep px-3 focus-within:border-edge-3">
        <SearchIcon size={16} strokeWidth={1.6} className="text-ink-3" aria-hidden="true" />
        <span className="sr-only">{placeholder}</span>
        <input
          type="search"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActive((index) => Math.min(index + 1, results.length - 1));
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActive((index) => Math.max(index - 1, 0));
            } else if (event.key === "Enter") {
              event.preventDefault();
              if (results[active]) pick(results[active]);
            }
          }}
          className="min-w-0 flex-1 border-0 bg-transparent text-sm text-ink outline-none"
        />
      </label>
      {results.length > 0 && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-[calc(100%+4px)] z-30 rounded-card border border-edge-2 bg-panel p-1 shadow-xl shadow-black/40">
          {results.map((item, index) => (
            <li
              key={item.id}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(item)}
              className={`flex min-h-11 cursor-pointer flex-col justify-center rounded-[10px] px-3 py-1 ${index === active ? "bg-raised" : ""}`}
            >
              <span className="font-serif text-base leading-tight">{item.name}</span>
              {item.meta && <span className="text-xs text-ink-3">{item.meta}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
