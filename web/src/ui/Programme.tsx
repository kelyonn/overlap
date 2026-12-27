"use client";
import { useEffect, useRef, useState } from "react";
import { gap, type Summary } from "@/engine/coach";
import { gameOf, list, type Level } from "@/engine/game";
import { drawnHolder, holderAt, READY, SETS, type Card, type Drawn } from "@/engine/plays";
import * as S from "@/lib/store";
import { sound, tap, whistle } from "@/lib/sound";
import { arrows, last, mmss, Notice, pct, quarter, SharedLink } from "./panels";
import { Court, DrawnThumb, RealThumb, thinking } from "./print";

const { useLab, clock } = S;
const NAV: [S.Mode, string, string][] = [["replay", "Replay Lab", "Replay"], ["studio", "Studio", "Studio"], ["clash", "Clash", "Clash"], ["book", "My plays", "My plays"]];

/** Drawings of the real plays, fetched once and only when a list needs them. */
const thumbs: Partial<Record<S.Sport, Record<string, string[]>>> = {};
function useThumbs() {
  const sport = useLab((s) => s.sport), [, seen] = useState(0);
  useEffect(() => { if (!thumbs[sport]) fetch(sport === "football" ? "/football/thumbs.json" : "/thumbs.json").then((r) => r.json()).then((v) => { thumbs[sport] = v; seen((n) => n + 1); }).catch(() => { /* the lists still work without pictures */ }); }, [sport]);
  return thumbs[sport];
}
const useFoot = () => useLab((s) => s.sport) === "football";
/** When it happened: a quarter and the clock left, or a football minute. */
const when = (c: Card, foot: boolean) => (foot ? `${c.quarter === 1 ? "1st" : "2nd"} half, minute ${Math.floor(c.clock / 60) + 1}` : `${quarter(c.quarter)}, ${mmss(c.clock)}`);
/** What a play is worth. A goal chance is small, so football counts goals in 100 tries. */
const worth = (n: number, foot: boolean) => (foot ? (n * 100).toFixed(1) : n.toFixed(2));

function Sports() {
  const sport = useLab((s) => s.sport);
  return <div className="sports" role="group" aria-label="Sport">{(["basketball", "football"] as const).map((x) => <button key={x} aria-pressed={x === sport} onClick={() => { void S.switchTo(x); tap(); }}>{x === "football" ? "Football" : "Basketball"}</button>)}</div>;
}
/** Both sources ask for this wherever their data, or work made from it, is shown. */
function Credit({ show = false }: { show?: boolean }) {
  return useFoot() || show ? <p className="credit"><span>Tracking data by <a href="https://skillcorner.com">SkillCorner</a>. Shot chances from</span><a href="https://statsbomb.com"><img src="/statsbomb.png" alt="StatsBomb" /></a><span>data.</span></p> : null;
}

export default function Programme() {
  const { mode, rewrite, pair, runs, clash, badLink } = useLab(), [watching, setWatching] = useState(false);
  useEffect(() => setWatching(false), [mode]);
  const view = badLink ? "broken" : mode === "home" ? "home" : mode === "book" ? "book" : mode === "studio" ? (runs ? "tested" : "studio") : mode === "clash" ? (clash ? "clashed" : "clash") : pair ? "result" : rewrite ? "rewrite" : watching ? "watch" : "library";
  useEffect(() => { scrollTo(0, 0); }, [view]);
  return (
    <main className="prog" data-view={view} data-draw={S.useDrawing()}>
      {view !== "broken" && view !== "book" && <section className="court"><Court /><Strip /></section>}
      {view === "broken" ? <Broken /> : view === "home" ? <Cover /> : view === "book" ? <MyPlays /> : view === "studio" ? <Draw /> : view === "tested" ? <Tested />
        : view === "clash" ? <ClashPick /> : view === "clashed" ? <Clashed /> : view === "result" ? <Result /> : view === "rewrite" ? <RewriteIt /> : <Library onWatch={() => setWatching(true)} onList={() => setWatching(false)} />}
      <footer className="foot">
        <button className="brand" onClick={() => S.go("home")}>Overlap</button>
        <nav aria-label="Main">{NAV.map(([m, long, short]) => <button key={m} aria-current={mode === m ? "page" : undefined} onClick={() => S.go(m)}><span className="long">{long}</span><span className="short">{short}</span></button>)}</nav>
        <More />
      </footer>
    </main>);
}

function More() {
  const [on, setOn] = useState(sound.on);
  return <div className="more"><Sports /><button aria-pressed={on} onClick={() => { sound.on = !on; setOn(!on); tap(); }}>{on ? "Sound on" : "Sound off"}</button></div>;
}

function Cover() {
  const real = useLab((s) => s.real), foot = useFoot();
  return (
    <div className="side">
      <header><h1>Every play has another ending</h1></header>
      <div className="body">
        <p className="lead">Freeze a real {foot ? "A-League attack" : "NBA play"}, print your own version over it, and see what the defence does.</p><Sports />
        <Notice />
        <button className="solid big" disabled={!real} onClick={() => { S.go("replay"); clock.t = Math.max(0.5, (real!.play.release - 25) / 10); S.freeze(); }}>Freeze this play</button>
        {real && <p className="now">{score(real.play)}.<br />{date(real.play.date)}, {foot ? when(real.play, true) : quarter(real.play.quarter)}.</p>}
        <Credit />
      </div>
    </div>);
}
const score = (p: Card) => { const [away, home] = p.score.split(" - "), [o, d] = p.home === p.off ? [home, away] : [away, home]; return `${S.NAMES[p.off]} ${o}, ${S.NAMES[p.def]} ${d}`; };
const date = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/* ---------- the timeline, printed as a colour bar: one block every half second ---------- */

function Strip() {
  const { mode, real, rewrite, pair, drawn, runs, clash } = useLab(), tick = useLab((s) => s.tick);
  const box = useRef<HTMLDivElement>(null), bar = useRef<HTMLInputElement>(null), [width, setWidth] = useState(600);
  const shown = mode === "replay" ? !!real : mode === "studio" || (mode === "clash" && !!clash);
  useEffect(() => {
    const b = box.current;
    if (!b) return;
    const ro = new ResizeObserver(() => setWidth(b.clientWidth)); ro.observe(b);
    let id = 0;
    const loop = () => {
      const i = bar.current, d = S.duration();
      if (i) { i.max = String(d); if (document.activeElement !== i || clock.playing) i.value = String(clock.t); i.setAttribute("aria-valuetext", `${clock.t.toFixed(1)} seconds`); }
      b.style.setProperty("--at", `${d ? Math.min(100, (clock.t / d) * 100) : 0}%`);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(id); ro.disconnect(); };
  }, [shown]);
  if (!shown) return null;
  const d = S.duration() || 1, frozen = !!rewrite && !pair && mode === "replay", split = pair && rewrite ? rewrite.from / 10 : null;
  const passes = mode === "replay" && real ? real.play.passes.map((p) => p[0] / 10).filter((t) => split === null || t < split) : mode === "studio" ? drawn.passes.map((p) => p.t) : [];
  const fixed: [number, string][] = mode === "replay" && real ? [...(rewrite ? [[rewrite.from / 10, pair ? "Your change" : "Frozen here"] as [number, string]] : []), ...(pair ? [] : [[real.play.release / 10, "Shot"] as [number, string]])] : mode === "studio" ? [[drawn.shotAt, "Shot"]] : [];
  // labels that would touch are joined or left out; the notches still mark every pass
  const near = (a: number, b: number) => (Math.abs(a - b) / d) * width < 92, labels: [number, string][] = [], groups: number[][] = [];
  for (const [t, n] of fixed) if (!labels.some(([x]) => near(x, t))) labels.push([t, n]);
  for (const t of [...passes].sort((a, b) => a - b)) if (groups.length && near(groups.at(-1)!.at(-1)!, t)) groups.at(-1)!.push(t); else groups.push([t]);
  for (const g of groups) { const t = g.reduce((a, b) => a + b) / g.length; if (!labels.some(([x]) => near(x, t))) labels.push([t, g.length > 1 ? `${g.length} passes` : "Pass"]); }
  return (
    <div className="strip" role="group" aria-label="Timeline" data-tick={tick}>
      <button className="playbtn" disabled={frozen} aria-label={clock.playing ? "Pause" : "Play"} onClick={() => S.play()}>
        <svg aria-hidden="true" width="20" height="22" viewBox="0 0 20 22"><path d={clock.playing ? "M2 1H8V21H2ZM12 1H18V21H12Z" : "M2 1L19 11L2 21Z"} /></svg></button>
      <div className="track" ref={box} data-split={split !== null || undefined} style={{ "--n": Math.max(1, Math.round(d * 2)), "--split": `${((split ?? 0) / d) * 100}%` } as React.CSSProperties}>
        <i className="blocks" /><i className="now" />
        <input ref={bar} type="range" min={0} max={d} step={0.05} defaultValue={0} disabled={frozen} aria-label="Time in the play" onChange={(e) => { clock.playing = false; S.seek(+e.target.value); useLab.setState((s) => ({ tick: s.tick + 1 })); }} />
        {passes.map((t, i) => <i key={i} className="notch" style={{ left: `${(t / d) * 100}%` }} />)}
        {labels.map(([t, n]) => { const x = Math.min(100, (t / d) * 100); return <span key={n + t} data-end={x > 88 ? "right" : x < 7 ? "left" : undefined} style={{ left: `${x}%` }}>{n}</span>; })}
      </div>
    </div>);
}

/* ---------- shared pieces ---------- */

/** Covers a page's controls while the defence is working. Appears only if the answer takes a moment. */
function Wait() {
  const busy = useLab((s) => s.busy);
  return thinking(busy) ? <div className="wait" role="status"><h2>The defence is thinking</h2><p>Usually about a second. The first run also downloads the model.</p><button onClick={S.cancel}>Cancel</button></div> : null;
}

function Filters() {
  const { cards, team, tag } = useLab(), tags = [...new Set(cards.flatMap((c) => c.tags))].sort(), teams = [...new Set(cards.flatMap((c) => [c.off, c.def]))].sort((a, b) => (S.NAMES[a] ?? a).localeCompare(S.NAMES[b] ?? b));
  return <div className="two">
    <Pick label="Team" value={team} on={(v) => useLab.setState({ team: v })}><option value="">Any team</option>{teams.map((t) => <option key={t} value={t}>{S.NAMES[t] ?? t}</option>)}</Pick>
    <Pick label="Kind of play" value={tag} on={(v) => useLab.setState({ tag: v })}><option value="">Any kind</option>{tags.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}</Pick></div>;
}
function useFiltered() {
  const { cards, team, tag } = useLab();
  return cards.filter((c) => (!team || c.off === team || c.def === team) && (!tag || c.tags.includes(tag)));
}
const NoMatch = () => <p>No plays match both filters. <button className="text" onClick={() => useLab.setState({ team: "", tag: "" })}>Clear filters</button></p>;
function Pick({ label, value, on, children }: { label: string; value: string; on: (v: string) => void; children: React.ReactNode }) {
  return <label className="pick">{label}<span><select value={value} onChange={(e) => on(e.target.value)}>{children}</select><svg aria-hidden="true" width="16" height="10" viewBox="0 0 16 10"><path d="M1 1L8 8L15 1" /></svg></span></label>;
}
function Option({ name, on, pick, title, note }: { name: string; on: boolean; pick: () => void; title: string; note?: string }) {
  return <label className="option" data-on={on}><input type="radio" name={name} checked={on} onChange={pick} /><span><b>{title}</b>{note && <small>{note}</small>}</span></label>;
}
/** Points per try, drawn to one scale so the two bars can be compared by eye. */
function Bars({ a, b }: { a: number; b: number }) {
  const foot = useFoot(), top = Math.max(foot ? 0.2 : 1.6, a, b);
  return <div className="bars">{([["Real play", a, "real"], ["Your play", b, "mine"]] as const).map(([n, v, c]) => <div key={n} className={c}><b style={{ width: `${Math.max(22, (v / top) * 82)}%` }}>{worth(v, foot)}</b><span>{n}</span></div>)}<small>{foot ? "Goals in 100 tries, on average" : "Points per try, on average"}</small></div>;
}
/** One mark per try, from the same chances as the points, so the marks and the headline always agree. */
function Dots({ s, wide }: { s: Summary; wide?: boolean }) {
  const made = Math.round(s.scored * s.runs), lost = Math.min(s.runs - made, Math.round(s.lost * s.runs)), missed = s.runs - made - lost;
  return <div className="dots" data-wide={wide || undefined}><div role="img" aria-label={`Out of ${s.runs} tries: ${made} went in, ${missed} missed, ${lost} lost the ball`}>{Array.from({ length: s.runs }, (_, i) => <i key={i} className={i < made ? "in" : i < made + missed ? "miss" : "lost"} />)}</div>
    <p><b className="in">{made} went in</b><b>{missed} missed</b><b className="lost">{lost} lost</b></p></div>;
}
const Key = ({ both }: { both?: boolean }) => <p className="legend"><span className="real">Real play</span><span className="mine">Your play</span>{both ? <span className="both">Both the same</span> : <span className="def">Defender</span>}</p>;
/** Keyboard route to dragging. Hidden until someone tabs to it. */
function Five({ names, holder }: { names: string[]; holder: number }) {
  return <div className="five" role="group" aria-label="Move a player with the arrow keys">{names.map((n, k) => <button key={k} aria-label={`${n}${k === holder ? ", has the ball" : ""}. Use the arrow keys to move`} onKeyDown={(e) => arrows(e, k)}>{n}</button>)}<span>Arrow keys move the player</span></div>;
}

/** What was measured at each level (docs/models.md): real attacks against real defenders, and drawn plays against real ones. */
const NOTES: Record<S.Sport, Record<Level, string>> = {
  basketball: {
    easy: "On drawn plays this defence is much softer than a real one, so compare your own plays with each other.",
    normal: "A little tighter than real defenders on real plays. Drawn plays still do better than they should.",
    hard: "Tighter than real defenders on real plays. Drawn plays still do better than they should." },
  football: {
    easy: "This defence is softer than a real one, so compare your own plays with each other.",
    normal: "This defence is still a little softer than a real one, so compare your own plays with each other.",
    hard: "Tighter than real defenders on real attacks, though some drawn plays still beat real ones." } };
/** How hard the learned defence plays. The written styles have no levels. */
function Levels() {
  const level = useLab((s) => s.level);
  return <fieldset className="grid3"><legend>How hard is the defence?</legend>{S.LEVELS.map((l) => <Option key={l.id} name="level" on={level === l.id} pick={() => S.setLevel(l.id)} title={l.name} />)}</fieldset>;
}
const levelName = (id: string) => S.LEVELS.find((l) => l.id === id)!.name;

/* ---------- Replay Lab ---------- */

function Library({ onWatch, onList }: { onWatch: () => void; onList: () => void }) {
  const { cards, real } = useLab(), foot = useFoot(), t = useThumbs(), plays = useFiltered();
  return (
    <div className="side">
      <header><h1><span className="inlist">{cards.length || (foot ? 43 : 160)} real {foot ? "attacks" : "plays"}</span><span className="inwatch">{real?.play.title}</span></h1></header>
      <div className="body fill">
        <Notice />
        <div className="inlist fill"><div className="onlysmall"><Sports /></div><Filters />
          {plays.length ? <ul className="rows">{plays.map((c) => <li key={c.id}><button aria-pressed={c.id === real?.play.id} onClick={() => { S.open(c.id); tap(); }}>
            <RealThumb paths={t?.[c.id]} shooter={c.shooter} /><span><b>{c.title}</b><small>{c.off} v {c.def}, {c.score.replace(" - ", "–")}. {when(c, foot)}</small></span><em>{c.result === "made" ? "Went in" : "Missed"}</em></button></li>)}</ul> : <NoMatch />}</div>
        {real && <p className="inwatch">{score(real.play)}. The shot {real.play.result === "made" ? "went in" : "missed"}. Freeze it where you would have done something different.</p>}
        <div className="row onlywide"><button className="solid" disabled={!real} onClick={() => { S.freeze(); tap(); }}>Freeze it here</button><button className="outline" disabled={!real} onClick={() => { S.saveReal(); if (!useLab.getState().error) S.go("book"); tap(); }}>Copy to My plays</button></div>
        <button className="solid inlist onlysmall" disabled={!real} onClick={() => { clock.t = 0; S.play(true); onWatch(); }}>Watch this play</button>
        <div className="row inwatch onlysmall"><button className="solid" onClick={() => { S.freeze(); tap(); }}>Freeze it here</button><button className="outline" onClick={onList}>Other plays</button></div>
        <Credit />
      </div>
    </div>);
}

function RewriteIt() {
  const { real, rewrite, busy } = useLab();
  if (!real || !rewrite) return null;
  const p = real.play, name = (k: number) => last(p.players[k][0]), h = holderAt(p, rewrite.from), moved = Object.keys(rewrite.trails).map(Number), chain = rewrite.ball?.type === "pass" ? rewrite.ball.to : null;
  const has = chain?.at(-1) ?? h, mates = list(p.players.length > 10 ? 10 : 5).filter((k) => k !== has), first = moved.findLast((k) => k !== h) ?? mates[0];
  return (
    <div className="side">
      <header><h1>Drag a player, print a new run</h1></header>
      <div className="body">
        <p>{moved.length ? `You moved ${moved.map(name).join(moved.length > 2 ? ", " : " and ")}. Everyone else keeps doing what they really did.` : `Frozen ${((p.release - rewrite.from) / 10).toFixed(1)} seconds before the shot. Drag anyone in orange who has a number.`}</p>
        <Notice />
        <Five names={p.players.slice(0, mates.length + 1).map((x) => last(x[0]))} holder={h} />
        <fieldset><legend>What does {name(h)} do with the ball?</legend>
          <Option name="ball" on={!rewrite.ball} pick={() => S.setBall(undefined)} title="What really happened" note="The same passes and the same shot" />
          <Option name="ball" on={rewrite.ball?.type === "shoot"} pick={() => S.setBall({ type: "shoot" })} title="Shoot it now" note={moved.includes(h) ? "At the end of the new run" : "From where he stands"} />
          <Option name="ball" on={!!chain} pick={() => chain || S.passTo(first)} title={`Pass to ${(chain ?? [first]).map(name).join(", then ")}`} note={chain ? `${name(has)} takes the shot` : "Or tap teammates in the drawing, in order"} />
          {chain && <><p className="fine" id="next">Pass it again, to</p><div className="mates" role="group" aria-labelledby="next">{mates.map((k) => <button type="button" key={k} onClick={() => S.passTo(k)}>{name(k)}</button>)}</div>
            <button type="button" className="text" onClick={S.dropPass}>Take back the last pass</button></>}
        </fieldset>
        <div className="row"><button className="solid" disabled={!!busy || (!moved.length && !rewrite.ball)} onClick={() => { whistle(); S.resim(); }}>See what happens</button>
          <button className="outline" disabled={!moved.length && !rewrite.ball} onClick={() => useLab.setState({ rewrite: { from: rewrite.from, trails: {} } })}>Start over</button><button className="outline" onClick={S.unfreeze}>Cancel</button></div>
        <Key />
      </div>
      <Wait />
    </div>);
}

function Result() {
  const pair = useLab((s) => s.pair), foot = useFoot();
  if (!pair) return null;
  const { real: a, mine: b, say } = pair, d = b.expected - a.expected;
  return (
    <div className="side">
      <header><h1>{foot ? (gap(d) ? `Yours scores ${gap(d)} ${d > 0 ? "more" : "fewer"} in 100 tries` : "Yours is worth about the same") : Math.abs(d) < 0.04 ? "Yours is worth about the same" : `Yours is worth ${Math.abs(d).toFixed(2)} ${d > 0 ? "more" : "less"} a try`}</h1></header>
      <div className="body">
        <Bars a={a.expected} b={b.expected} />
        <p className="say">{say.slice(1).join(" ")}</p>
        <div className="row"><button className="solid" onClick={S.freeze}>Try another change</button><button className="outline" onClick={S.unfreeze}>Back to the real play</button></div>
        <Key both />
        <p className="fine">Both versions face the same learned defence on Normal, so the gap comes from your change.</p>
        <Credit />
      </div>
    </div>);
}

/* ---------- Studio ---------- */

function Draw() {
  const { drawn: d, tool, style, busy, sport } = useLab();
  return (
    <div className="side">
      <header><h1>{d.name || "Draw a play"}</h1></header>
      <div className="body">
        <p>{tool === "pass" ? "Drag from the player with the ball to a teammate. The timeline moves on to the catch, so you can pass again straight away." : "Drag anyone to give them a run. Move along the timeline to draw what happens next."}</p>
        <Notice />
        <Five names={d.start.map((_, k) => `Player ${k + 1}`)} holder={drawnHolder(d, clock.t)} />
        <div className="tools" role="group" aria-label="Drawing tool"><button aria-pressed={tool === "run"} onClick={() => useLab.setState({ tool: "run" })}>Run</button><button aria-pressed={tool === "pass"} onClick={() => useLab.setState({ tool: "pass" })}>Pass</button><button disabled={!d.moves.length && !d.passes.length} onClick={S.undo}>Undo</button></div>
        <fieldset className="grid2"><legend>Who defends it?</legend>{S.STYLES[sport].map((s) => <Option key={s.id} name="style" on={style === s.id} pick={() => S.setStyle(s.id)} title={s.name} />)}</fieldset>
        <p className="fine">{S.STYLES[sport].find((s) => s.id === style)!.what}</p>
        {style === "real" && <Levels />}
        <div className="two"><Pick label="Start again from" value="" on={(v) => v && S.newPlay(v)}><option value="">Choose a shape</option>{Object.keys(SETS[sport]).map((n) => <option key={n}>{n}</option>)}</Pick>
          <label className="pick">Shot at, seconds<input type="number" min={0.6} max={14} step={0.2} value={d.shotAt} onChange={(e) => { const v = +e.target.value; if (v >= 0.6 && v <= 14) S.edit({ shotAt: v }); }} /></label></div>
        <button className="solid" disabled={!!busy} onClick={() => { whistle(); S.test(); }}>Run it 60 times</button>
        <Save />
      </div>
      <Wait />
    </div>);
}

function Save({ solid, children }: { solid?: boolean; children?: React.ReactNode }) {
  const d = useLab((s) => s.drawn), book = useLab((s) => s.book), [open, setOpen] = useState(false), [saved, setSaved] = useState(false);
  if (saved) return <><p role="status">Saved to My plays.</p><div className="row"><button className="outline" onClick={() => S.go("book")}>Open My plays</button>{children}</div></>;
  if (!open) return <div className="row"><button className={solid ? "solid" : "outline"} onClick={() => setOpen(true)}>Save this play</button>{children}</div>;
  return (
    <form className="save" onSubmit={(e) => { e.preventDefault(); const n = book.length; S.savePlay(); setSaved(useLab.getState().book.length > n); tap(); }}>
      <label className="pick">Name<input autoFocus value={d.name} maxLength={60} placeholder={`Play ${book.length + 1}`} onChange={(e) => useLab.setState((s) => ({ drawn: { ...s.drawn, name: e.target.value } }))} /></label>
      <div className="row"><button className="solid">Save</button><button type="button" className="outline" onClick={() => S.share(d)}>Copy share link</button><button type="button" className="outline" onClick={() => setOpen(false)}>Cancel</button></div><SharedLink />
    </form>);
}

function Tested() {
  const { sum, tweaks, busy, drawn, style, level, sport } = useLab(), foot = useFoot();
  if (!sum) return null;
  const redraw = () => { useLab.setState({ runs: null, sum: null, tweaks: null, busy: "" }); clock.t = 0; S.play(false); };
  return (
    <div className="side">
      <header><h1>{worth(sum.points, foot)} {foot ? "goals in 100 tries" : "points a try"}</h1></header>
      <div className="body">
        <p>{foot ? "A shot in open play goes in about 9 times in 100." : `An average NBA half-court shot is worth about ${S.AVERAGE.toFixed(2)}.`}</p>
        <Dots s={sum} wide />
        <p className="say">{S.sayDrawn(sum, foot, drawn.passes.length > 0).slice(1).join(" ")}</p>
        <Notice />
        {tweaks?.length ? <section className="tips"><h2>Small changes that help</h2>{tweaks.map((t) => <button key={t.say} disabled={!!busy} onClick={() => S.applyTweak(t)}>{t.say}<b>+{worth(t.gain, foot)}</b></button>)}</section>
          : tweaks ? <p>None of the small changes it tried made this better. Change the shape of the play instead.</p>
            : <button className="outline" disabled={!!busy} onClick={S.coach}>{busy ? "Trying small changes" : "Suggest changes"}</button>}
        <Save solid key={sum.points}><button className="outline" onClick={redraw}>Keep drawing</button></Save>
        <p className="fine">Dots on the {foot ? "pitch" : "court"} show where defenders went over all {sum.runs} tries. Bigger means more often.{style === "real" && ` Defence: ${levelName(level)}. ${NOTES[sport][level]}`}</p>
        <Credit />
      </div>
      <Wait />
    </div>);
}

/* ---------- Clash ---------- */

function ClashPick() {
  const { clashPlay, moment, busy, book, cards } = useLab(), foot = useFoot(), t = useThumbs(), [all, setAll] = useState(false), found = useFiltered();
  const first = cards.filter((c) => c.id !== moment?.play.id).slice(0, 4), shown = all ? found : moment ? [moment.play as Card, ...first] : first;
  return (
    <>
      <section className="yours"><h1>Your play</h1><ul className="picks">{[...READY, ...book].filter((b) => (b.start.length > 5) === foot).map((b) => <li key={b.id}><button aria-pressed={clashPlay?.id === b.id} onClick={() => { S.pickPlay(b); tap(); }}><DrawnThumb d={b} /><b>{b.name}</b></button></li>)}</ul>
        <button className="ghost" onClick={() => S.go("studio")}>Draw a new play</button></section>
      <section className="theirs"><h1>Their moment</h1>{all && <Filters />}<ul className="picks">{shown.map((c) => <li key={c.id}><button aria-pressed={c.id === moment?.play.id} onClick={() => { S.pickMoment(c.id); tap(); }}><RealThumb paths={t?.[c.id]} shooter={c.shooter} /><span><b>{c.title}</b><small>{c.off} v {c.def}<br />{when(c, foot)}</small></span></button></li>)}</ul>
        {all && !shown.length && <NoMatch />}
        <button className="ghost" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `See all ${cards.length} plays`}</button></section>
      <div className="go"><Notice /><Levels /><button className="solid big" disabled={!clashPlay || !moment || !!busy} onClick={() => { whistle(); S.runClash(); }}>{clashPlay ? "Play it 100 times" : "Pick your play first"}</button>
        <p>Your play starts from exactly where they stood.</p><Wait /></div>
    </>);
}

function Clashed() {
  const { clash, moment, clashPlay, from, level, sport } = useLab(), foot = useFoot();
  if (!clash || !moment || !clashPlay) return null;
  const { sum, base } = clash, p = moment.play, w = S.swing(moment, from, sum.points), r = S.swing(moment, from, base.points);
  return (
    <div className="side">
      <header><h1>{Math.round(sum.scored * sum.runs)} in {sum.runs} go in</h1></header>
      <div className="tally"><Dots s={sum} /></div>
      <div className="stats"><Bars a={base.points} b={sum.points} />
        <p>{foot ? `Your play keeps the ball up to the shot in ${pct(1 - sum.lost)} of tries. Theirs does in ${pct(1 - base.lost)}.` : `${S.NAMES[p.off]}'s chance of winning goes from ${pct(w.before)} to ${pct(w.after)} with your play, and to ${pct(r.after)} with theirs.`}</p><Credit /></div>
      <div className="body">
        <p className="fine">{clashPlay.name}, dropped onto {p.title}. Dots show where defenders went in {sum.runs} tries.</p>
        <div className="row"><button className="solid" onClick={() => useLab.setState({ clash: null })}>Try another moment</button><button className="outline" onClick={() => S.share(clashPlay)}>Share</button></div><SharedLink />
        <p className="fine">Defence: {levelName(level)}. {NOTES[sport][level]}</p>
      </div>
    </div>);
}

/* ---------- My plays ---------- */

const INKS = ["blue", "paper", "dark", "orange"];
function MyPlays() {
  const book = useLab((s) => s.book), [on, setOn] = useState(""), chosen = book.find((b) => b.id === on)?.id ?? book[0]?.id;
  const act = (d: Drawn) => <div className="acts">
    <button className="solid" onClick={() => void S.take(d, "studio")}>Open in Studio</button><button className="outline" onClick={() => void S.take(d, "clash")}>Clash it</button><button className="outline" onClick={() => S.share(d)}>Share</button>
    <button className="outline wide" onClick={() => { if (confirm(`Delete "${d.name}" from My plays?`)) S.forget(d.id); }}>Delete</button><SharedLink /></div>;
  if (!book.length) return <div className="book empty"><header><h1>No plays saved yet</h1></header><p className="lead">Draw one in the Studio, or copy a real one from the Replay Lab.</p><Notice /><div className="row"><button className="solid" onClick={() => S.go("studio")}>Draw a play</button><button className="outline" onClick={() => S.go("replay")}>Open the Replay Lab</button></div></div>;
  return (
    <div className="book"><header><h1>My plays</h1></header><Notice />
      <ul className="posters">{book.map((b, i) => { const s = S.scoreOf(b); return <li key={b.id}><button className="poster" data-ink={INKS[(book.length - 1 - i) % 4]} aria-pressed={b.id === chosen} onClick={() => { setOn(b.id); useLab.setState({ link: "" }); }}><DrawnThumb d={b} /><b>{b.name}</b><small>{!s ? "Not tested yet" : `${gameOf(b.start.length).id === "football" ? `${worth(s.points, true)} goals in 100 tries` : `${worth(s.points, false)} points a try`}${s.level ? `, ${levelName(s.level)}` : ""}`}</small></button>{b.id === chosen && act(b)}</li>; })}</ul>
      <div className="hint"><p className="fine">Tap a poster to choose it. Plays are saved in this browser only, so copy a share link to keep one somewhere safe.</p>
      <Credit show={book.some((b) => b.start.length > 5)} /></div></div>);
}

function Broken() {
  return <div className="book broken" role="alert"><header><h1>That link is damaged</h1></header><p className="lead">The play in it could not be read. Ask for a fresh link, or start with a real play.</p><button className="solid" onClick={() => { history.replaceState(null, "", location.pathname); S.go("replay"); }}>Open the Replay Lab</button></div>;
}
