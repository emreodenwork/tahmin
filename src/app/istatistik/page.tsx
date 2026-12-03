"use client";

import { clearAll, usePredictions } from "@/lib/predictions";
import { judge, pointsFor, POINTS } from "@/lib/scoring";

export default function Stats() {
  const preds = usePredictions();
  const all = Object.values(preds).sort((a, b) => b.utcDate.localeCompare(a.utcDate));
  const done = all.filter((p) => p.result);
  const verdicts = done.map((p) => judge(p.home, p.away, p.result!.home, p.result!.away));
  const total = verdicts.reduce((s, v) => s + pointsFor(v), 0);
  const exact = verdicts.filter((v) => v === "exact").length;
  const outcome = verdicts.filter((v) => v !== "miss").length;
  const rate = done.length ? Math.round((outcome / done.length) * 100) : 0;

  return (
    <>
      <div className="tiles">
        <div className="tile"><small>Toplam puan</small><b>{total}</b></div>
        <div className="tile"><small>Sonuçlanan tahmin</small><b>{done.length}</b></div>
        <div className="tile"><small>Tam skor</small><b>{exact}</b></div>
        <div className="tile"><small>Sonuç isabeti</small><b>%{rate}</b></div>
      </div>
      <p className="note">
        Puanlama: tam skor {POINTS.exact} puan, doğru sonuç (galibiyet, beraberlik, mağlubiyet) {POINTS.outcome} puan.
      </p>

      {all.length === 0 ? (
        <div className="empty">Henüz tahmin yok. Maçlar sayfasından başla.</div>
      ) : (
        <section className="league hist">
          <h2><span>Geçmiş</span><span>{all.length}</span></h2>
          {all.map((p) => {
            const v = p.result ? judge(p.home, p.away, p.result.home, p.result.away) : null;
            return (
              <div className="match" key={p.matchId}>
                <div>
                  <div><b>{p.homeTeam}</b> – <b>{p.awayTeam}</b></div>
                  <div className="meta">
                    {p.competition} · {new Date(p.utcDate).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </div>
                </div>
                <div className="center">
                  <div className="score">{p.result ? `${p.result.home} - ${p.result.away}` : "– : –"}</div>
                  <div className="mine">Tahminin: {p.home}-{p.away}</div>
                </div>
                {v ? (
                  <span className={`badge ${v}`}>+{pointsFor(v)}</span>
                ) : (
                  <span className="badge wait">Bekliyor</span>
                )}
              </div>
            );
          })}
        </section>
      )}
      {all.length > 0 && (
        <button
          className="danger"
          onClick={() => {
            if (window.confirm("Tüm tahminler silinsin mi?")) clearAll();
          }}
        >
          Tüm tahminleri sil
        </button>
      )}
    </>
  );
}
