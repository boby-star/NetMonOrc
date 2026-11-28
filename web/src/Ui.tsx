import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Hover help is also available to keyboard and touch users. Portal avoids table clipping.
export function HelpTip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const open = !dismissed && (hover || focus || pinned);
  const announce = () => document.dispatchEvent(new CustomEvent("netmonorc:help-open", { detail: id }));
  const enter = () => { if (timer.current) clearTimeout(timer.current); announce(); setHover(true); setDismissed(false); };
  const leave = () => { timer.current = setTimeout(() => setHover(false), 120); };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    const other = (event: Event) => { if ((event as CustomEvent<string>).detail !== id) { setDismissed(true); setPinned(false); setHover(false); } };
    const navigate = () => { setDismissed(true); setPinned(false); setHover(false); };
    document.addEventListener("netmonorc:help-open", other);
    window.addEventListener("hashchange", navigate);
    return () => { document.removeEventListener("netmonorc:help-open", other); window.removeEventListener("hashchange", navigate); };
  }, [id]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") { setDismissed(true); setPinned(false); } };
    const outside = (event: PointerEvent) => {
      if (!trigger.current?.contains(event.target as Node) && !popup.current?.contains(event.target as Node)) {
        setPinned(false); setHover(false); setDismissed(true);
      }
    };
    document.addEventListener("keydown", close);
    document.addEventListener("pointerdown", outside);
    return () => { document.removeEventListener("keydown", close); document.removeEventListener("pointerdown", outside); };
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const anchor = trigger.current?.getBoundingClientRect();
      const box = popup.current?.getBoundingClientRect();
      if (!anchor || !box) return;
      const left = Math.max(10, Math.min(anchor.left, window.innerWidth - box.width - 10));
      const top = anchor.bottom + box.height + 14 <= window.innerHeight
        ? anchor.bottom + 8 : Math.max(10, anchor.top - box.height - 8);
      setPosition({ left, top });
    };
    place(); window.addEventListener("resize", place); window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open]);
  return <span className="help-anchor" onMouseEnter={enter} onMouseLeave={leave}>
    <button ref={trigger} type="button" className="help-button" aria-label={`Пояснення: ${label}`}
      aria-expanded={open} aria-describedby={open ? id : undefined}
      onFocus={() => { announce(); setFocus(true); setDismissed(false); }} onBlur={() => { setFocus(false); }}
      onClick={() => { announce(); setPinned(!pinned); setDismissed(pinned); }}>?</button>
    {open && createPortal(<div ref={popup} id={id} role="tooltip" className="help-popup"
      style={position} onMouseEnter={enter} onMouseLeave={leave}>{children}</div>, document.body)}
  </span>;
}

export function SectionHeading({ title, help, meta }: { title: string; help?: ReactNode; meta?: ReactNode }) {
  return <div className="section-heading"><h2>{title}</h2>{meta && <span className="section-meta">{meta}</span>}
    {help && <HelpTip label={title}>{help}</HelpTip>}</div>;
}

export function StatStrip({ items }: { items: { label: string; value: ReactNode; help?: string }[] }) {
  return <dl className="stat-strip">{items.map((item) => <div key={item.label}>
    <dt>{item.label}{item.help && <HelpTip label={item.label}>{item.help}</HelpTip>}</dt><dd>{item.value}</dd>
  </div>)}</dl>;
}

export function Meter({ label, value }: { label: string; value: number | null }) {
  const percent = value === null || !Number.isFinite(value) ? null : Math.max(0, Math.min(100, value * 100));
  return <span className="meter-value"><span>{percent === null ? "—" : `${percent.toFixed(0)}%`}</span>
    {percent !== null && <span className="meter-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <span style={{ width: `${percent}%` }} />
    </span>}</span>;
}
