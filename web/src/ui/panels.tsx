"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { holderAt, READY, SETS, type Drawn } from "@/engine/plays";
import type { Summary } from "@/engine/coach";
import * as S from "@/lib/store";
import { sound, tap, whistle } from "@/lib/sound";

const { useLab, clock } = S;
export const pct = (n: number) => `${Math.round(n * 100)}%`;
export const last = (n: string) => n.split(" ").slice(1).join(" ") || n;
export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
export const quarter = (q: number) => (q > 4 ? "overtime" : ["1st", "2nd", "3rd", "4th"][q - 1] + " quarter");

export const LOOKS = [["/", "Game programme"], ["/room", "Tactics room"], ["/floor", "Glass floor"]] as const;
const MODES: [S.Mode, string][] = [["replay", "Replay Lab"], ["studio", "Playbook Studio"], ["clash", "Clash"]];

export function Nav({ look }: { look: string }) {
  const mode = useLab((s) => s.mode), [on, setOn] = useState(sound.on);
  useEffect(() => { if (mode === "book") S.go("studio"); }, [mode]); // only Game programme has a My plays page
  return (
    <header className="nav">
      <button className="brand" onClick={() => S.go("home")}>Overlap</button>
      <nav aria-label="Modes">{MODES.map(([m, n]) => <button key={m} aria-current={mode === m ? "page" : undefined} onClick={() => S.go(m)}>{n}</button>)}</nav>
      <div className="extra">
        <button aria-pressed={on} onClick={() => { sound.on = !on; setOn(!on); tap(); }}>{on ? "Sound on" : "Sound off"}</button>
        <span className="looks" role="group" aria-label="Look">{LOOKS.map(([href, n]) => <Link key={href} href={href} aria-current={look === n ? "true" : undefined}>{n}</Link>)}</span>
      </div>
    </header>
  );
}

export function Hero({ children }: { children?: React.ReactNode }) {
  const real = useLab((s) => s.real);
  return (
    <section className="hero">
      <h1>Every play has another ending</h1>
      <p>Freeze a real NBA play, move anyone, and see what the defence does about it.</p>
      <Notice />
      <button className="main" disabled={!real} onClick={() => { S.go("replay"); clock.t = Math.max(0.5, (real!.play.release - 25) / 10); S.freeze(); }}>Rewrite it</button>
      {real && <p className="now">Now playing: {real.play.title}. {S.NAMES[real.play.off]} against {S.NAMES[real.play.def]}, {real.play.date}.</p>}
      {children}
    </section>
  );
}

export function Notice() {
  const error = useLab((s) => s.error), busy = useLab((s) => s.busy);
  return <div className="notice" role="status" aria-live="polite">{error ? <p className="bad">{error}</p> : busy ? <p className="busy">{busy}</p> : null}</div>;
}

export function Timeline() {
  const { mode, real, rewrite, pair, drawn, runs, clash } = useLab(), tick = useLab((s) => s.tick);
  const bar = useRef<HTMLInputElement>(null), out = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    let id = 0;
    const loop = () => {
      const b = bar.current, d = S.duration();
      if (b) { b.max = String(d); if (document.activeElement !== b || clock.playing) b.value = String(clock.t); b.style.setProperty("--at", `${d ? (clock.t / d) * 100 : 0}%`); }
      if (out.current) out.current.value = `${clock.t.toFixed(1)} s`;
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, []);
  if (mode === "home" || (mode === "clash" && !clash)) return null;
  const d = S.duration() || 1, frozen = mode === "replay" && rewrite && !pair;
  const marks: [number, string][] = mode === "replay" && real && !pair
    ? [...real.play.passes.map((p): [number, string] => [p[0] / 10, "Pass"]), [real.play.release / 10, "Shot"]]
    : mode === "studio" ? [...drawn.passes.map((p): [number, string] => [p.t, "Pass"]), [drawn.shotAt, "Shot"]] : [];
  return (
    <section className="time" aria-label="Timeline" data-tick={tick}>
      <button className="playbtn" disabled={!!frozen} onClick={() => S.play()}>{clock.playing ? "Pause" : "Play"}</button>
      <div className="track">
        <input ref={bar} type="range" min={0} max={d} step={0.05} defaultValue={0} disabled={!!frozen} aria-label="Time in the play"
          onChange={(e) => { clock.playing = false; S.seek(+e.target.value); useLab.setState((s) => ({ tick: s.tick + 1 })); }} />
        {marks.map(([t, n], i) => <i key={i} className={n.toLowerCase()} style={{ left: `${Math.min(100, (t / d) * 100)}%` }} title={`${n} at ${t.toFixed(1)} s`} />)}
      </div>
      <output ref={out}>0.0 s</output>
      {mode === "replay" && !rewrite && <button className="main" onClick={() => { S.freeze(); tap(); }}>Freeze here</button>}
      {mode === "studio" && runs && <button onClick={() => { useLab.setState({ runs: null, sum: null, tweaks: null }); clock.t = 0; S.play(false); }}>Back to drawing</button>}
    </section>
  );
}

export function Panel() {
  const mode = useLab((s) => s.mode);
  if (mode === "home") return null;
  return <aside className="panel" key={mode}><Notice />{mode === "replay" ? <Replay /> : mode === "studio" ? <Studio /> : <Clash />}</aside>;
}

/* ---------- Replay Lab ---------- */

function Library({ on, chosen }: { on: (id: string) => void; chosen?: string }) {
  const { cards, team, tag } = useLab();
  const tags = [...new Set(cards.flatMap((c) => c.tags))].sort(), teams = [...new Set(cards.map((c) => c.off))].sort();
  const list = cards.filter((c) => (!team || c.off === team || c.def === team) && (!tag || c.tags.includes(tag)));
  return (
    <div className="library">
      <div className="filters">
        <label>Team <select value={team} onChange={(e) => useLab.setState({ team: e.target.value })}><option value="">Any team</option>{teams.map((t) => <option key={t} value={t}>{S.NAMES[t] ?? t}</option>)}</select></label>
        <label>Kind of play <select value={tag} onChange={(e) => useLab.setState({ tag: e.target.value })}><option value="">Any kind</option>{tags.map((t) => <option key={t}>{t}</option>)}</select></label>
      </div>
      {list.length ? <ul className="cards">{list.map((c) => (
        <li key={c.id}><button aria-pressed={c.id === chosen} onClick={() => { on(c.id); tap(); }}>
          <strong>{c.title}</strong><span>{c.off} v {c.def}, {quarter(c.quarter)} {mmss(c.clock)}</span><em className={c.result}>{c.result === "made" ? "Went in" : "Missed"}</em>
        </button></li>))}</ul>
        : <p>No plays match both filters. <button onClick={() => useLab.setState({ team: "", tag: "" })}>Clear filters</button></p>}
    </div>
  );
}

function Replay() {
  const { real, rewrite, pair, busy } = useLab();
  if (!real) return null;
  const p = real.play;
  if (!rewrite) return (
    <>
      <h2>{p.title}</h2>
      <p>{S.NAMES[p.off]} against {S.NAMES[p.def]}, {p.score}, {quarter(p.quarter)}, {mmss(p.clock)} left. The shot {p.result === "made" ? "went in" : "missed"}.</p>
      <p>Play it, then freeze it where you would have done something different.</p>
      <button onClick={() => { S.saveReal(); tap(); }}>Copy to my playbook</button>
      <Library on={S.open} chosen={p.id} />
    </>);
  const h = holderAt(p, rewrite.from), moved = Object.keys(rewrite.trails).map(Number);
  if (!pair) return (
    <>
      <h2>Frozen with {((p.release - rewrite.from) / 10).toFixed(1)} seconds to the shot</h2>
      <p>Drag any attacker to give them a new run. Or use a player below and the arrow keys.</p>
      <div className="five" role="group" aria-label="Attackers">{[0, 1, 2, 3, 4].map((k) => (
        <button key={k} className={moved.includes(k) ? "moved" : ""} aria-label={`${p.players[k][0]}${k === h ? ", has the ball" : ""}. Use arrow keys to move`}
          onKeyDown={(e) => arrows(e, k)}><b>{p.players[k][1]}</b> {last(p.players[k][0])}{k === h ? " (ball)" : ""}</button>))}</div>
      <fieldset><legend>{last(p.players[h][0])} has the ball</legend>
        <label><input type="radio" name="ball" checked={!rewrite.ball} onChange={() => S.setBall(undefined)} /> Same passes and shot as the real play</label>
        <label><input type="radio" name="ball" checked={rewrite.ball?.type === "shoot"} onChange={() => S.setBall({ type: "shoot" })} /> Shoot it from here</label>
        {[0, 1, 2, 3, 4].filter((k) => k !== h).map((k) => <label key={k}><input type="radio" name="ball" checked={rewrite.ball?.type === "pass" && rewrite.ball.to === k} onChange={() => S.setBall({ type: "pass", to: k })} /> Pass to {last(p.players[k][0])}, who shoots</label>)}
      </fieldset>
      <div className="row"><button className="main" disabled={!!busy || (!moved.length && !rewrite.ball)} onClick={() => { whistle(); S.resim(); }}>See what happens</button><button onClick={S.unfreeze}>Cancel</button></div>
    </>);
  const { real: a, mine: b, say } = pair;
  return (
    <>
      <h2>{Math.abs(b.expected - a.expected) < 0.04 ? "About the same" : b.expected > a.expected ? "Yours is better" : "Theirs was better"}</h2>
      <Versus a={a.expected} b={b.expected} />
      <div className="say">{say.map((x) => <p key={x}>{x}</p>)}</div>
      <p className="fine">Both versions face the same learned defence, so the gap comes from your change.</p>
      <div className="row"><button className="main" onClick={S.freeze}>Try another change</button><button onClick={S.unfreeze}>Done</button></div>
    </>);
}

function Versus({ a, b }: { a: number; b: number }) {
  return <div className="versus">{([["Real", a, "real"], ["Yours", b, "mine"]] as const).map(([n, v, c]) => (
    <div key={n} className={c}><span>{n}</span><i><b style={{ width: `${Math.min(100, (v / 1.8) * 100)}%` }} /></i><strong>{v.toFixed(2)}</strong></div>))}<small>Expected points per try</small></div>;
}

export function arrows(e: React.KeyboardEvent, k: number) {
  const d = ({ ArrowUp: [-2, 0], ArrowDown: [2, 0], ArrowLeft: [0, -2], ArrowRight: [0, 2] } as Record<string, number[]>)[e.key];
  if (d) { e.preventDefault(); S.nudge(k, d[0], d[1]); }
}

/* ---------- Playbook Studio ---------- */

function Studio() {
  const { drawn: d, tool, style, runs, sum, tweaks, busy, book } = useLab();
  if (runs && sum) return (
    <>
      <h2>{sum.points.toFixed(2)} points a try</h2>
      <Spread s={sum} />
      <div className="say">{S.sayDrawn(sum).map((x) => <p key={x}>{x}</p>)}</div>
      {tweaks ? (tweaks.length ? <div className="tweaks"><h3>Small changes that help</h3>{tweaks.map((t) => (
        <button key={t.say} disabled={!!busy} onClick={() => S.applyTweak(t)}>{t.say}<b>+{t.gain.toFixed(2)}</b></button>))}</div>
        : <p>None of the small changes it tried made this better. Change the shape of the play instead.</p>)
        : <button className="main" disabled={!!busy} onClick={S.coach}>Suggest changes</button>}
      <Save d={d} />
    </>);
  return (
    <>
      <h2>Draw a play</h2>
      <p>Drag a player to run them. Scrub the timeline to draw what happens next.</p>
      <div className="row tools" role="group" aria-label="Drawing tool">
        <button aria-pressed={tool === "run"} onClick={() => useLab.setState({ tool: "run" })}>Run or dribble</button>
        <button aria-pressed={tool === "pass"} onClick={() => useLab.setState({ tool: "pass" })}>Pass</button>
        <button disabled={!d.moves.length && !d.passes.length} onClick={S.undo}>Undo</button>
      </div>
      <div className="five" role="group" aria-label="Players">{[0, 1, 2, 3, 4].map((k) => <button key={k} aria-label={`Player ${k + 1}. Use arrow keys to run`} onKeyDown={(e) => arrows(e, k)}><b>{k + 1}</b>{d.holder === k ? " (starts with ball)" : ""}</button>)}</div>
      <label>Starting shape <select value="" onChange={(e) => S.newPlay(e.target.value)}><option value="">Start again from</option>{Object.keys(SETS).map((n) => <option key={n}>{n}</option>)}</select></label>
      <label>Shot at <input type="number" min={0.6} max={14} step={0.2} value={d.shotAt} onChange={(e) => { const v = +e.target.value; if (v >= 0.6 && v <= 14) S.edit({ shotAt: v }); }} /> seconds</label>
      <fieldset className="styles"><legend>Defence</legend>{S.STYLES.map((s) => <label key={s.id} className={style === s.id ? "on" : ""}><input type="radio" name="style" checked={style === s.id} onChange={() => S.setStyle(s.id)} /><strong>{s.name}</strong><span>{s.what}</span></label>)}</fieldset>
      <button className="main" disabled={!!busy} onClick={() => { whistle(); S.test(); }}>Run it 60 times</button>
      <Save d={d} />
      {book.length > 0 && <Book onPick={(b) => S.edit({ ...b })} />}
    </>);
}

export function SharedLink() {
  const link = useLab((s) => s.link);
  return link ? <label className="fine">Share link <input readOnly value={link} onFocus={(e) => e.target.select()} /></label> : null;
}

function Save({ d }: { d: Drawn }) {
  return (
    <div className="save">
      <label>Name <input value={d.name} maxLength={60} placeholder="Name this play" onChange={(e) => useLab.setState((s) => ({ drawn: { ...s.drawn, name: e.target.value } }))} /></label>
      <div className="row"><button onClick={() => { S.savePlay(); tap(); }}>Save to my playbook</button><button onClick={() => S.share(d)}>Copy share link</button></div>
      <SharedLink />
    </div>);
}

function Book({ onPick, chosen }: { onPick: (d: Drawn) => void; chosen?: string }) {
  const book = useLab((s) => s.book);
  return <div className="book"><h3>My playbook</h3><ul className="cards">{book.map((b) => (
    <li key={b.id}><button aria-pressed={b.id === chosen} onClick={() => onPick(b)}><strong>{b.name}</strong><span>{b.passes.length} {b.passes.length === 1 ? "pass" : "passes"}, shot at {b.shotAt.toFixed(1)} s</span></button>
      <button className="drop" aria-label={`Delete ${b.name}`} onClick={() => { if (confirm(`Delete "${b.name}" from your playbook?`)) S.forget(b.id); }}>Delete</button></li>))}</ul></div>;
}

export function Spread({ s }: { s: Summary }) {
  return <div className="spread" aria-label="How the tries ended">{s.spread.map((x) => <div key={x.label} className={x.label.split(" ")[0].toLowerCase()}><span>{x.label}</span><i><b style={{ width: pct(x.share) }} /></i><strong>{pct(x.share)}</strong></div>)}</div>;
}

/* ---------- Clash ---------- */

function Clash() {
  const { clashPlay, moment, from, clash, busy, book } = useLab();
  if (clash && moment && clashPlay) {
    const { sum, base } = clash, d = sum.points - base.points, w = S.swing(moment, from, sum.points), r = S.swing(moment, from, base.points), p = moment.play;
    return (
      <>
        <h2>You score {pct(sum.scored)} of the time</h2>
        <Versus a={base.points} b={sum.points} />
        <Spread s={sum} />
        <div className="say">
          <p>{Math.abs(d) < 0.04 ? "Your play is worth about the same as theirs here." : `Your play is worth ${Math.abs(d).toFixed(2)} points ${d > 0 ? "more" : "less"} than theirs.`}</p>
          <p>{S.NAMES[p.off]}&apos;s chance of winning goes from {pct(w.before)} to {pct(w.after)} with yours, and to {pct(r.after)} with theirs.</p>
          <p>What really happened: {last(p.players[p.shooter][0])} shot, and it {p.result === "made" ? "went in" : "missed"}.</p>
        </div>
        <p className="fine">The learned defence is softer on drawn plays than real defenders would be, so most of them beat the real one. Comparing your own plays with each other is the fairer test.</p>
        <div className="row"><button className="main" onClick={() => useLab.setState({ clash: null })}>Try another moment</button><button onClick={() => S.share(clashPlay)}>Copy play link</button></div>
        <SharedLink />
      </>);
  }
  return (
    <>
      <h2>Your play, their moment</h2>
      <div className="book"><h3>Pick a play</h3><ul className="cards">{READY.map((b) => <li key={b.id}><button aria-pressed={clashPlay?.id === b.id} onClick={() => { S.pickPlay(b); tap(); }}><strong>{b.name}</strong><span>Ready made</span></button></li>)}</ul></div>
      {book.length > 0 ? <Book onPick={S.pickPlay} chosen={clashPlay?.id} /> : <p className="fine">Plays you save in the Studio show up here too.</p>}
      <h3>Pick a real moment</h3>
      {moment && <p>{S.NAMES[moment.play.off]} against {S.NAMES[moment.play.def]}, {moment.play.score}. The learned defence starts from exactly where they stood.</p>}
      <button className="main" disabled={!clashPlay || !moment || !!busy} onClick={() => { whistle(); S.runClash(); }}>{clashPlay ? "Play it 100 times" : "Pick a play first"}</button>
      <Library on={S.pickMoment} chosen={moment?.play.id} />
    </>);
}
