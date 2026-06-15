import { useState, useEffect, useRef } from "react";
import { C } from "../constants";

// ─────────────────────────────────────────────────────────────────────────────
// DatePicker
// Props: value (YYYY-MM-DD), onChange, min (YYYY-MM-DD), max (YYYY-MM-DD)
// ─────────────────────────────────────────────────────────────────────────────
export default function DatePicker({ value, onChange, min, max }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  // Close on outside click
  useEffect(() => {
    function handleClick(e) { if (ref.current && !ref.current.contains(e.target)) setOpen(false); }
    if (open) { document.addEventListener("mousedown", handleClick); return () => document.removeEventListener("mousedown", handleClick); }
  }, [open]);

  const selected    = new Date(value + "T00:00:00");
  const year        = selected.getFullYear();
  const month       = selected.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDay    = new Date(year, month, 1).getDay();
  const minDate     = min ? new Date(min + "T00:00:00") : null;
  const maxDate     = max ? new Date(max + "T00:00:00") : null;

  function isDisabled(day) {
    const d = new Date(year, month, day);
    if (minDate && d < minDate) return true;
    if (maxDate && d > maxDate) return true;
    return false;
  }

  function selectDate(day) {
    if (isDisabled(day)) return;
    const d = new Date(year, month, day);
    onChange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    setOpen(false);
  }

  function shiftMonth(delta) {
    const d = new Date(year, month + delta, 1);
    // Clamp day to new month's max
    const newMax  = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    const newDay  = Math.min(selected.getDate(), newMax);
    onChange(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(newDay).padStart(2, "0")}`);
  }

  const WEEK = ["日", "一", "二", "三", "四", "五", "六"];

  return (
    <div ref={ref} style={{ position: "relative" }}>
      {/* Trigger */}
      <div onClick={() => setOpen(!open)} style={{
        width: "100%", background: C.surface, border: `0.5px solid ${C.border}`, borderRadius: 7,
        padding: "7px 9px", fontSize: 12, color: C.text, boxSizing: "border-box",
        cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center",
      }}>
        <span>{value}</span>
        <span style={{ fontSize: 13, opacity: .7 }}>📅</span>
      </div>

      {/* Dropdown calendar */}
      {open && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, zIndex: 100,
          background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 10,
          padding: 10, width: 220, boxShadow: "0 8px 24px rgba(0,0,0,.35)",
        }}>
          {/* Month nav */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <button onClick={() => shiftMonth(-1)} style={{ background: "none", border: "none", color: C.text, cursor: "pointer", fontSize: 16, padding: "2px 6px" }}>‹</button>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{year}年{month + 1}月</span>
            <button onClick={() => shiftMonth(1)}  style={{ background: "none", border: "none", color: C.text, cursor: "pointer", fontSize: 16, padding: "2px 6px" }}>›</button>
          </div>

          {/* Weekday headers */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2, textAlign: "center", marginBottom: 4 }}>
            {WEEK.map(w => <div key={w} style={{ fontSize: 10, color: C.muted, padding: "4px 0" }}>{w}</div>)}
          </div>

          {/* Day cells */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2 }}>
            {Array.from({ length: firstDay }).map((_, i) => <div key={`e${i}`} />)}
            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map(day => {
              const disabled = isDisabled(day);
              const isSel    = day === selected.getDate() && month === selected.getMonth() && year === selected.getFullYear();
              return (
                <button key={day} onClick={() => selectDate(day)} disabled={disabled} style={{
                  padding: "5px 0", borderRadius: 5, border: "none", fontSize: 11,
                  cursor: disabled ? "not-allowed" : "pointer",
                  background: isSel ? C.teal : "transparent",
                  color: disabled ? C.muted : isSel ? "#04071a" : C.text,
                  fontWeight: isSel ? 700 : 400, opacity: disabled ? .35 : 1,
                }}>
                  {day}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
