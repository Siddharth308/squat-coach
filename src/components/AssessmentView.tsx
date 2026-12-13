import { useEffect, useState } from "react";
import type { Measurements } from "../analysis/measure";
import { toFacts } from "../analysis/toFacts";
import { assess } from "../assess/assess";
import type { Assessment, Finding, Result, RuleSet } from "../assess/types";
import rulesJson from "../../skill/rules.json";

interface Props {
  measurements: Measurements;
  onShowFrame: (timeSec: number) => void;
}

const LABEL: Record<Result, string> = { meets: "Meets", does_not_meet: "Does not meet", cannot_assess: "Cannot assess" };

/** Asks /api/assess for findings; if the API is unreachable, falls back to the rules-only assessment in the browser. */
export function AssessmentView({ measurements, onShowFrame }: Props) {
  const [state, setState] = useState<{ for: Measurements; a: Assessment } | null>(null);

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
        const a = await assess(input, rulesJson as RuleSet, null);
        return { ...a, corrections: [`The assessment service could not be reached (${(err as Error).message}); findings were written in the browser from the measurements.`, ...a.corrections.slice(1)] };
      })
      .then((a) => setState({ for: measurements, a }))
      .catch(() => {});
    return () => ctrl.abort();
  }, [measurements]);

  if (!state || state.for !== measurements) {
    return <section className="assessment loading" aria-live="polite">Checking each rep against the rules…</section>;
  }
  const { a } = state;
  const reps = [...new Set(a.findings.map((f) => f.rep))];

  return (
    <section className="assessment" aria-live="polite">
      <h2>Assessment</h2>
      <p className="summary">{a.summary}</p>
      <p className="writer">
        {a.writer === "claude"
          ? <>Text written by {a.model}; every verdict checked against the measurements{a.usage && <> · cost ${a.usage.costUsd.toFixed(3)}</>}.</>
          : <>Written from the measurements only (no AI text).</>}
        {" "}Rules v{a.skillVersion}.
      </p>
      {a.corrections.length > 0 && (
        <details className="corrections">
          <summary>{a.corrections.length} validator note{a.corrections.length === 1 ? "" : "s"}</summary>
          <ul>{a.corrections.map((c, i) => <li key={i}>{c}</li>)}</ul>
        </details>
      )}
      {reps.map((rep) => (
        <article className="rep-findings" key={rep}>
          <h3>Rep {rep}</h3>
          {a.findings.filter((f) => f.rep === rep).map((f) => <FindingCard key={f.ruleId} f={f} onShowFrame={onShowFrame} />)}
        </article>
      ))}
    </section>
  );
}

function FindingCard({ f, onShowFrame }: { f: Finding; onShowFrame: (t: number) => void }) {
  const src = f.sources[0];
  return (
    <div className={`finding ${f.result}`}>
      <header>
        <span className={`verdict ${f.result}`}>{LABEL[f.result]}</span>
        <strong>{f.criterion}</strong>
      </header>
      <p className="cite">
        Source: {src.section}, p. {src.refPage}
        {f.sources.length > 1 && ` (+${f.sources.length - 1} more)`}
        {f.result !== "cannot_assess" || f.measuredValue !== null ? (
          <> · <button className="link" onClick={() => onShowFrame(f.timeSec)}>frame {f.frame} ({f.timeSec.toFixed(2)} s)</button></>
        ) : null}
      </p>
      <p>{f.explanation}</p>
      {f.feedback.length > 0 && (
        <ul className="feedback">
          {f.feedback.map((fb, i) => <li key={i}>{fb.text} <span className="page">(p. {fb.refPage})</span></li>)}
        </ul>
      )}
      {f.uncertainty && <p className="uncertainty">{f.uncertainty}</p>}
      {f.validatorNote && <p className="validator">{f.validatorNote}</p>}
    </div>
  );
}
