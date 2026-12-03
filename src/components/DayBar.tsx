"use client";

import { addDays } from "@/lib/dates";
import { today } from "@/lib/useDay";

export default function DayBar({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const t0 = date ? today() : "";
  const label = date
    ? new Date(date + "T12:00:00").toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long" })
    : "";
  return (
    <>
      <div className="daybar">
        <button className="arrow" aria-label="Önceki gün" onClick={() => setDate(addDays(date, -1))}>‹</button>
        <div className="chips">
          {[
            ["Dün", addDays(t0, -1)],
            ["Bugün", t0],
            ["Yarın", addDays(t0, 1)],
          ].map(([l, d]) => (
            <button key={l} className={`chip ${date === d ? "on" : ""}`} onClick={() => setDate(d)}>
              {l}
            </button>
          ))}
        </div>
        <button className="arrow" aria-label="Sonraki gün" onClick={() => setDate(addDays(date, 1))}>›</button>
        <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </div>
      <div className="daytitle">{label}</div>
    </>
  );
}
