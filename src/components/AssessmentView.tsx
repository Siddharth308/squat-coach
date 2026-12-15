import { useEffect, useState, type ReactNode } from "react";
import type { Measurements } from "../analysis/measure";
import { toFacts } from "../analysis/toFacts";
import { assess } from "../assess/assess";
import { pickMainFix } from "../assess/mainFix";
import type { Assessment, Finding, RuleSet } from "../assess/types";
import { CHECKS, NOT_CHECKED, VERDICT, measuredWords } from "../ui/checks";
import rulesJson from "../../skill/rules.json";

const RULES = rulesJson as RuleSet;
const RULE_ORDER = RULES.rules.map((r) => r.id);
const MEASURED = RULES.rules.filter((r) => r.sideView !== "not_assessable").map((r) => r.id);
const BLIND = RULES.rules.filter((r) => r.sideView === "not_assessable");

interface Props {
  measurements: Measurements;
  onShowFrame: (timeSec: number) => void;
  /** The annotated video, placed between the scorecard and the details so a frame jump lands next to them. */
  player: ReactNode;
}

const key = (f: { rep: number; ruleId: string }) => `${f.rep}:${f.ruleId}`;
const canShowFrame = (f: Finding) => f.result !== "cannot_assess" || f.measuredValue !== null;

/** Asks /api/assess for findings; if the API is unreachable, falls back to the rules-only assessment in the browser. */
export function AssessmentView({ measurements, onShowFrame, player }: Props) {
  const [state, setState] = useState<{ for: Measurements; a: Assessment } | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());

  useEffect(() => {
    const ctrl = new AbortController();
    const input = toFacts(measurements);
    fetch("/api/assess", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input), signal: ctrl.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`);
        return (await res.json()) as Assessment;
      })
      .catch(async (err: unknown) => {
        if (ctrl.signal.aborted) throw err;
        const a = await assess(input, RULES, null);
        return { ...a, corrections: [`The assessment service could not be reached (${(err as Error).message}); findings were written in the browser from the measurements.`, ...a.corrections.slice(1)] };
      })
      .then((a) => {
        setState({ for: measurements, a });
        const fix = pickMainFix(a.findings, RULE_ORDER);
        setOpen(new Set(fix ? [key(fix.first)] : []));
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, [measurements]);

  if (!state || state.for !== measurements) {
    return (
      <>
        <section className="assessment loading" aria-live="polite">Checking each rep against the guide…</section>
        {player}
      </>
    );
  }
  const { a } = state;
  const reps = [...new Set(a.findings.map((f) => f.rep))];
  const measured = a.findings.filter((f) => MEASURED.includes(f.ruleId));
  const find = (rep: number, ruleId: string) => measured.find((f) => f.rep === rep && f.ruleId === ruleId);
  const fix = pickMainFix(measured, RULE_ORDER);
  const anyChecked = measured.some((f) => f.result !== "cannot_assess");

  function showFinding(f: Finding) {
    setOpen((s) => new Set(s).add(key(f)));
    if (canShowFrame(f)) onShowFrame(f.timeSec);
  }

  return (
    <section className="assessment" aria-live="polite">
      <MainFixCard fix={fix} anyChecked={anyChecked} reps={reps.length} onShow={showFinding} />

      <div className="scorecard-wrap">
        <h2>Rep by rep</h2>
        <table className="scorecard">
          <thead>
            <tr>
              <th scope="col">Check</th>
              {reps.map((r) => <th scope="col" key={r}>Rep {r}</th>)}
            </tr>
          </thead>
          <tbody>
            {MEASURED.map((id) => (
              <tr key={id}>
                <th scope="row">
                  {CHECKS[id]?.name ?? id}
                  <small>{CHECKS[id]?.what}</small>
                </th>
                {reps.map((rep) => {
                  const f = find(rep, id);
                  if (!f) return <td key={rep} />;
                  const v = VERDICT[f.result];
                  return (
                    <td key={rep}>
                      <button className={`cell ${f.result}`} onClick={() => showFinding(f)} title={`Rep ${rep}, ${CHECKS[id]?.name}: ${v.word}. Click to see the frame and details.`}>
                        <span aria-hidden>{v.icon}</span> {v.word}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="hint">Click a result to jump the video to that moment and open the details below.</p>
      </div>

      {player}

      <div className="details-list">
        <h2>Details</h2>
        {reps.map((rep) => MEASURED.map((id) => {
          const f = find(rep, id);
          return f ? (
            <FindingDetails
              key={key(f)}
              f={f}
              open={open.has(key(f))}
              onToggle={(o) => setOpen((s) => { const n = new Set(s); if (o) n.add(key(f)); else n.delete(key(f)); return n; })}
              onShowFrame={onShowFrame}
            />
          ) : null;
        }))}
      </div>

      <details className="blind">
        <summary>Not checked from a side view ({BLIND.length})</summary>
        <p>The guide covers these too, but a side-view video cannot show them reliably:</p>
        <ul>
          {BLIND.map((r) => <li key={r.id}><b>{NOT_CHECKED[r.id] ?? r.criterion}.</b> {r.reason}</li>)}
        </ul>
      </details>

      <details className="about">
        <summary>About this assessment</summary>
        <p>{a.summary}</p>
        <p>
          {a.writer === "claude"
            ? <>Text written by {a.model}; every result was recomputed from the measurements{a.usage && <> · cost ${a.usage.costUsd.toFixed(3)}</>}.</>
            : <>Results and text come straight from the measurements and the rules (no AI-written text).</>}
          {" "}Rules v{a.skillVersion}. Page numbers refer to the reference squat guide.
          The tolerances for bar position, bar path and hip drive are this app's assumptions; the guide gives no numbers for them.
        </p>
        {a.corrections.length > 0 && (
          <>
            <p>Validator notes:</p>
            <ul>{a.corrections.map((c, i) => <li key={i}>{c}</li>)}</ul>
          </>
        )}
      </details>
    </section>
  );
}

function MainFixCard({ fix, anyChecked, reps, onShow }: { fix: ReturnType<typeof pickMainFix>; anyChecked: boolean; reps: number; onShow: (f: Finding) => void }) {
  if (!anyChecked) {
    return (
      <div className="main-fix none">
        <p className="eyebrow">Your result</p>
        <h2>We couldn't check this video</h2>
        <p>None of the {reps === 1 ? "rep" : `${reps} reps`} could be measured reliably. The details below say why for each check; most often the camera was not directly side-on or the plate was not marked.</p>
      </div>
    );
  }
  if (!fix) {
    return (
      <div className="main-fix good">
        <p className="eyebrow">Your result</p>
        <h2>Nothing to fix in what we could check</h2>
        <p>Every check we could make was within the guide's standard. Results marked "Couldn't check" are explained below.</p>
      </div>
    );
  }
  const cue = fix.first.feedback[0];
  const measured = measuredWords(fix.first.measurementName, fix.first.measuredValue);
  const repWords = fix.reps.length === reps ? (reps === 1 ? "your rep" : reps === 2 ? "both reps" : `all ${reps} reps`) : `rep${fix.reps.length > 1 ? "s" : ""} ${fix.reps.join(", ")}`;
  return (
    <div className="main-fix">
      <p className="eyebrow">Your main fix</p>
      <h2>{CHECKS[fix.ruleId]?.name ?? fix.first.criterion}</h2>
      {cue ? <p className="cue">{cue.text} <span className="page">(guide p. {cue.refPage})</span></p> : <p className="cue">{fix.first.criterion}</p>}
      <p>
        Seen on {repWords}.
        {measured && <> On rep {fix.first.rep}: {measured.charAt(0).toLowerCase() + measured.slice(1)}.</>}
      </p>
      <div className="actions">
        <button onClick={() => onShow(fix.first)}>Show me (rep {fix.first.rep})</button>
      </div>
      {fix.others.length > 0 && (
        <p className="also">Also needs work: {fix.others.map((id) => CHECKS[id]?.name ?? id).join(", ")}.</p>
      )}
    </div>
  );
}

function FindingDetails({ f, open, onToggle, onShowFrame }: { f: Finding; open: boolean; onToggle: (o: boolean) => void; onShowFrame: (t: number) => void }) {
  const v = VERDICT[f.result];
  const src = f.sources[0];
  const measured = measuredWords(f.measurementName, f.measuredValue);
  return (
    <details className={`finding ${f.result}`} open={open} onToggle={(e) => { if (e.currentTarget.open !== open) onToggle(e.currentTarget.open); }}>
      <summary>
        <span className={`verdict ${f.result}`}>{v.icon} {v.word}</span>
        <strong>Rep {f.rep} · {CHECKS[f.ruleId]?.name ?? f.ruleId}</strong>
      </summary>
      <dl>
        <div><dt>What we saw</dt><dd>{f.explanation}</dd></div>
        {f.feedback.length > 0 && (
          <div>
            <dt>Try this</dt>
            <dd><ul className="feedback">{f.feedback.map((fb, i) => <li key={i}>{fb.text} <span className="page">(p. {fb.refPage})</span></li>)}</ul></dd>
          </div>
        )}
        <div>
          <dt>What the guide says</dt>
          <dd>{f.criterion} <span className="quote">“{src.quote}”</span> <span className="page">({src.section}, p. {src.refPage}{f.sources.length > 1 && `; +${f.sources.length - 1} more`})</span></dd>
        </div>
        <div>
          <dt>Measurement</dt>
          <dd>
            {measured ?? "Not measured."}
            {canShowFrame(f) && <> · <button className="link" onClick={() => onShowFrame(f.timeSec)}>frame {f.frame} ({f.timeSec.toFixed(2)} s)</button></>}
          </dd>
        </div>
        {f.uncertainty && <div><dt>How sure we are</dt><dd>{f.uncertainty}</dd></div>}
        <div><dt>Result</dt><dd>{v.formal}</dd></div>
        {f.validatorNote && <div><dt>Validator</dt><dd className="validator">{f.validatorNote}</dd></div>}
      </dl>
    </details>
  );
}
