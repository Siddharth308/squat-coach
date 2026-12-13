import type { Measurements } from "../analysis/measure";
import { depthWords } from "../analysis/describe";

interface Props {
  measurements: Measurements;
  onShowFrame: (timeSec: number) => void;
}

const pct = (v: number) => `${Math.round(Math.abs(v) * 100)}%`;

/** Per-rep measurement evidence. Verdicts against the document come in a later phase. */
export function RepList({ measurements: m, onShowFrame }: Props) {
  return (
    <div className="reps">
      <h2>{m.reps.length} rep{m.reps.length === 1 ? "" : "s"} found</h2>
      {m.problems.map((p) => (
        <div className="notice" key={p}>{p}</div>
      ))}
      {m.reps.map((r) => (
        <article className="rep" key={r.rep}>
          <header>
            <h3>Rep {r.rep}</h3>
            <span className="time">{r.startSec.toFixed(1)}–{r.endSec.toFixed(1)} s</span>
            <button className="secondary small" onClick={() => onShowFrame(r.bottomSec)}>
              Show bottom ({r.bottomSec.toFixed(2)} s)
            </button>
          </header>
          {r.problems.length > 0 ? (
            <ul className="problems">
              {r.problems.map((p) => <li key={p}>{p}</li>)}
            </ul>
          ) : (
            <dl className="measures">
              <div>
                <dt>Depth at the bottom <span className="tag estimate">estimate</span></dt>
                <dd>
                  {Math.abs(r.depth.margin) <= r.depth.noise ? (
                    <>Hip centre is about level with the knee centre: the difference ({pct(r.depth.margin)} of thigh length) is smaller than the tracking noise</>
                  ) : (
                    <>Hip centre is {pct(r.depth.margin)} of thigh length {depthWords(r.depth.margin, r.depth.noise)} knee centre</>
                  )}
                  <small> (noise ±{pct(r.depth.noise)})</small>
                </dd>
              </div>
              <div>
                <dt>Knee angle at the bottom <span className="tag observed">observed</span></dt>
                <dd>{Math.round(r.kneeAngleDeg)}°</dd>
              </div>
              {r.bar === null ? (
                <div>
                  <dt>Bar</dt>
                  <dd className="muted">The bar was not marked, so bar position and hip drive cannot be measured.</dd>
                </div>
              ) : (
                <>
                  {r.bar.midfootOffset !== null && (
                    <div>
                      <dt>Bar over midfoot at the bottom <span className="tag estimate">estimate</span></dt>
                      <dd>
                        Bar is {pct(r.bar.midfootOffset)} of foot length{" "}
                        {r.bar.midfootOffset >= 0 ? "in front of" : "behind"} the midfoot
                      </dd>
                    </div>
                  )}
                  {r.bar.horizontalRange !== null && (
                    <div>
                      <dt>Bar drift during the rep <span className="tag estimate">estimate</span></dt>
                      <dd>The bar moved {pct(r.bar.horizontalRange)} of foot length forwards and backwards</dd>
                    </div>
                  )}
                  {r.bar.backAngleChangeDeg !== null && (
                    <div>
                      <dt>Back angle out of the bottom <span className="tag estimate">estimate</span></dt>
                      <dd>
                        {Math.round(r.bar.backAngleBottomDeg!)}° at the bottom, {Math.round(r.bar.backAngleEarlyAscentDeg!)}° early in the
                        ascent ({r.bar.backAngleChangeDeg >= 0 ? "+" : ""}{Math.round(r.bar.backAngleChangeDeg)}°,{" "}
                        {r.bar.backAngleChangeDeg >= 0 ? "more upright" : "more inclined"})
                      </dd>
                    </div>
                  )}
                  {r.bar.problems.length > 0 && (
                    <ul className="problems">
                      {r.bar.problems.map((p) => <li key={p}>{p}</li>)}
                    </ul>
                  )}
                </>
              )}
            </dl>
          )}
        </article>
      ))}
    </div>
  );
}
