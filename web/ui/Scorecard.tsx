// "How wrong were we?": every fall the site had predicted against what happened, then the test on past falls.
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";
import { BACKTEST } from "@/lib/results";
import { type Check, RULE, SCORE_HOURS, type ScoredFall, type Scorecard as Scores, missOf, shareOf, shortly, summarise } from "@/lib/score";
import { utc } from "@/lib/view";

const WAIT_MS = 10_000;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const ahead = (hours: number) => (hours >= 24 ? `${hours / 24} day${hours > 24 ? "s" : ""}` : `${hours} hours`);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

function Result({ check, hours }: { check: Check | null; hours: number }) {
  if (!check) return <td className="none"><span aria-hidden="true">–</span><span className="hear">No prediction yet</span></td>;
  return (
    <td className={check.inside ? "held" : "missed"}>
      <b><i aria-hidden="true" />{missOf(check.lateH)}</b>
      <span>{pct(shareOf(check, hours))}<span className="hear"> of the time left, {check.inside ? "inside" : "outside"} our window</span></span>
    </td>
  );
}

function Falls({ falls }: { falls: ScoredFall[] }) {
  return (
    <table className="falls">
      <thead><tr>{SCORE_HOURS.map((h) => <th key={h} scope="col">{ahead(h)}<span> before</span></th>)}</tr></thead>
      {falls.map((f) => (
        <tbody key={f.norad}>
          <tr><th colSpan={SCORE_HOURS.length} scope="rowgroup"><b>{f.name}</b> fell {utc(f.at)}</th></tr>
          <tr>{f.checks.map((c, i) => <Result key={SCORE_HOURS[i]} check={c} hours={SCORE_HOURS[i]} />)}</tr>
        </tbody>
      ))}
    </table>
  );
}

const Tile = ({ value, children }: { value: string; children: ReactNode }) => <div><dt>{children}</dt><dd>{value}</dd></div>;

function Live({ scores }: { scores: Scores }) {
  const s = summarise(scores.falls);
  const { waiting } = scores;
  return (
    <>
      {s.checks > 0 && (
        <dl className="tiles">
          <Tile value={String(s.falls)}>{s.falls === 1 ? "fall scored" : "falls scored"}</Tile>
          <Tile value={`${s.held} of ${s.checks}`}>guesses whose window held</Tile>
          <Tile value={`${s.withinRule} of ${s.checks}`}>guesses within {pct(RULE)} of the time left</Tile>
        </dl>
      )}
      {s.worst && <p>Worst miss for the time left: {s.worst.name}, {missOf(s.worst.check.lateH)} with {ahead(s.worst.hours)} to go.</p>}
      {s.falls > 0 && s.falls < 20 && <p>That is too few to judge the model by. It fills up as objects come down.</p>}
      {scores.falls.length > 0 ? <Falls falls={scores.falls} /> : <p>No fall has been scored yet. The first will appear here once its time is published.</p>}
      {scores.falls.length > 0 && <p className="key"><span><i aria-hidden="true" />The fall came inside our window.</span> <span><i className="out" aria-hidden="true" />It came outside.</span></p>}
      {waiting.length > 0 && (
        <p>Down, but not scored until a time is published: {waiting.map((w) => (w.day ? `${w.name} (${day(w.day)})` : w.name)).join(", ")}.</p>
      )}
    </>
  );
}

const AXIS = 0.25; // a full bar, as a share of the time left

function PastTest() {
  return (
    <table className="test" style={{ "--rule": `${(RULE / AXIS) * 100}%` } as CSSProperties}>
      <thead><tr>
        <th scope="col">Time left</th><th scope="col">Typical miss, as a share of it</th>
        <th scope="col">Within {pct(RULE)}</th><th scope="col">Window held</th>
      </tr></thead>
      <tbody>
        {BACKTEST.marks.map((m) => (
          <tr key={m.hours}>
            <th scope="row">{ahead(m.hours)}</th>
            <td className="bar">
              {m.medianErrorPct.toFixed(1)}% <span>({shortly(m.medianErrorH)})</span>
              <div aria-hidden="true"><i style={{ width: `${m.medianErrorPct / AXIS}%` }} /></div>
            </td>
            <td>{pct(m.withinRule)}</td><td>{pct(m.insideWindow)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Scorecard() {
  const last = BACKTEST.marks.at(-1)!;
  const [scores, setScores] = useState<Scores | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const stop = new AbortController();
    fetch("/api/scorecard", { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(WAIT_MS)]) })
      .then((r) => { if (!r.ok) throw new Error(`the scorecard answered ${r.status}`); return r.json(); })
      .then(setScores)
      .catch(() => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  }, []);
  return (
    <div id="scores">
      <h2 className="title">How wrong were we?</h2>
      <p>Every prediction this site makes is saved and can never be edited. Once an object is down, we compare what we said with what happened.</p>
      <h2>The live record</h2>
      <p>Each column is what the site said that long before the fall. Below each miss is its share of the time that was left.</p>
      {scores ? <Live scores={scores} /> : <p role="status">{failed ? "The live record could not be loaded. Try again later." : "Loading the record..."}</p>}
      <h2>A test on past falls</h2>
      <p>This is a test, not the live record. We ran the model on {BACKTEST.objects} rocket bodies that had already fallen, giving it only what had been published at the time.</p>
      <PastTest />
      <p>&ldquo;Typical&rdquo; is the median: half the misses were bigger. The dashed line marks {pct(RULE)}, the usual rule of thumb. In <a href="https://conference.sdo.esoc.esa.int/proceedings/sdc7/paper/191/SDC7-paper191.pdf" target="_blank" rel="noopener">a study of 316 predictions</a> from space agencies&rsquo; test campaigns, nearly 90% were within {pct(RULE)} of the time left. Of our {BACKTEST.predictions}, {pct(BACKTEST.withinRule)} were, and only {pct(last.withinRule)} of those made {ahead(last.hours)} before. The objects and moments differ, so the comparison is a rough one.</p>
      <p>Our windows are wider than {pct(RULE)}, so they held {pct(BACKTEST.insideWindow)} of the time. Large satellites were not tested.</p>
      <h2>Whose word we take</h2>
      <p>An object counts as down only when Space-Track or the public catalogue says so. The time comes from <a href="https://planet4589.org/space/gcat" target="_blank" rel="noopener">GCAT</a>, usually some days later. Falls the site never predicted are not here. The model has been improved along the way, and older versions&rsquo; misses still count.</p>
    </div>
  );
}
