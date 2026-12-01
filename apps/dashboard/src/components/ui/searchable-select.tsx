import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { inputCls } from "@/components/app-shell";

export type SearchableOption = {
  value: string;
  label: string;
  sublabel?: string;
};

interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  /** Server-search mode: dipanggil debounced saat query berubah / dropdown dibuka */
  onSearch?: ((q: string) => void) | undefined;
  isSearching?: boolean | undefined;
  disableClientFilter?: boolean;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Cari atau pilih...",
  emptyText = "Data tidak ditemukan",
  onSearch,
  isSearching = false,
  disableClientFilter = false,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value),
    [options, value],
  );

  const filtered = useMemo(() => {
    if (disableClientFilter) return options;
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return options;
    return options.filter((opt) => {
      const target = `${opt.label} ${opt.sublabel ?? ""}`.toLowerCase();
      return tokens.every((token) => target.includes(token));
    });
  }, [options, query, disableClientFilter]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!onSearch || !open) return;
    const q = query.trim();
    if (!q) {
      onSearch("");
      return;
    }
    const t = setTimeout(() => onSearch(q), 300);
    return () => clearTimeout(t);
  }, [query, open, onSearch]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.children[highlightedIndex] as HTMLElement | undefined;
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [highlightedIndex, open]);

  const selectOption = (nextValue: string) => {
    onChange(nextValue);
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setOpen(true);
      return;
    }

    if (!open) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const picked = filtered[highlightedIndex];
      if (picked) selectOption(picked.value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      setQuery("");
      inputRef.current?.blur();
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          value={open ? query : (selected?.label ?? "")}
          placeholder={open ? (selected?.label ?? placeholder) : placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onChange={(e) => {
            if (!open) setOpen(true);
            setQuery(e.target.value);
          }}
          onKeyDown={handleKeyDown}
          className={`${inputCls} pl-10 pr-10`}
        />
        {open && query ? (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => {
              e.preventDefault();
              setQuery("");
              inputRef.current?.focus();
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => {
              e.preventDefault();
              if (open) {
                setOpen(false);
                setQuery("");
              } else {
                inputRef.current?.focus();
              }
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-150 ${open ? "rotate-180" : ""}`}
            />
          </button>
        )}
      </div>

      {open && (
        <div
          ref={listRef}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-60 overflow-y-auto rounded-2xl border border-border bg-card p-1.5 shadow-lg"
        >
          {isSearching ? (
            <p className="px-3.5 py-6 text-center text-sm text-muted-foreground">Mencari...</p>
          ) : filtered.length === 0 ? (
            <p className="px-3.5 py-6 text-center text-sm text-muted-foreground">{emptyText}</p>
          ) : (
            <>
              {onSearch && !query.trim() && (
                <p className="px-3.5 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Top 5
                </p>
              )}
              {filtered.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isHighlighted = idx === highlightedIndex;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectOption(opt.value);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors ${
                    isSelected
                      ? "bg-accent/15 font-semibold text-foreground"
                      : isHighlighted
                        ? "bg-secondary text-foreground"
                        : "text-foreground/90"
                  }`}
                >
                  <div className="min-w-0">
                    <span className="block truncate">{opt.label}</span>
                    {opt.sublabel && (
                      <span className="block truncate text-xs text-muted-foreground">
                        {opt.sublabel}
                      </span>
                    )}
                  </div>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-accent" />}
                </button>
              );
            })}
            </>
          )}
        </div>
      )}
    </div>
  );
}


