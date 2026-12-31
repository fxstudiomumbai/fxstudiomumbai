import { useEffect, useMemo, useRef, useState } from "react";
import { searchPlaces, type Place } from "../data/places";

interface Props {
  label: string;
  dot: string; // css colour
  value: Place | null;
  onChange: (p: Place | null) => void;
  placeholder?: string;
}

export default function PlaceInput({ label, dot, value, onChange, placeholder }: Props) {
  const [text, setText] = useState(value?.name ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setText(value?.name ?? "");
  }, [value]);

  const results = useMemo(() => (open ? searchPlaces(text === value?.name ? "" : text) : []), [open, text, value]);

  useEffect(() => {
    setActive(0);
  }, [text, open]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setText(value?.name ?? "");
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [value]);

  const pick = (p: Place) => {
    onChange(p);
    setText(p.name);
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="relative">
      <label className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-slate-400">
        <span className="inline-block h-2 w-2 rounded-full" style={{ background: dot, boxShadow: `0 0 10px ${dot}` }} />
        {label}
      </label>
      <div className="relative">
        <input
          value={text}
          placeholder={placeholder}
          onFocus={(e) => {
            setOpen(true);
            e.currentTarget.select();
          }}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (results[active]) pick(results[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
              (e.target as HTMLInputElement).blur();
            }
          }}
          className="w-full rounded-xl border border-white/10 bg-slate-900/70 px-3.5 py-2.5 pr-9 text-sm text-white placeholder-slate-500 outline-none transition focus:border-sky-400/70 focus:ring-2 focus:ring-sky-400/20"
        />
        {value && (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => {
              onChange(null);
              setText("");
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md px-1.5 text-slate-400 hover:text-white"
          >
            ✕
          </button>
        )}
      </div>

      {open && results.length > 0 && (
        <ul className="absolute z-50 mt-1.5 max-h-64 w-full overflow-auto rounded-xl border border-white/10 bg-slate-900/95 p-1 shadow-2xl shadow-black/60 backdrop-blur-xl">
          {results.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(p);
                }}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${
                  i === active ? "bg-sky-500/20 text-white" : "text-slate-300"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span>{p.type === "city" ? "🏙️" : "🌍"}</span>
                  {p.name}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-slate-500">
                  {p.type === "city" ? p.country : "country"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
