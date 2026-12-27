"use client";
import { create } from "zustand";
import C from "@/engine/constants.json";
import { BASKETBALL, FOOTBALL, gameOf, list, sizeOf, type Game, type Level } from "@/engine/game";
import { blank, borrow, compile, dropIn, drawnHolder, flight, fromLink, holderAt, HZ, scriptOf, SETS, spot, toLink, unpack, at,
  type Card, type Drawn, type Loaded, type Play, type Rewrite } from "@/engine/plays";
import { AVERAGE, sayDrawn, sayRewrite, summarise, type Summary, type Tweak } from "@/engine/coach";
import { dist, winChance } from "@/engine/odds";
import type { DefenceStyle, Run, XY } from "@/engine/types";
import { askCoach, lastMs, runSim } from "./engine";

export type Mode = "home" | "replay" | "studio" | "clash" | "book";
export const NAMES: Record<string, string> = { ATL: "Atlanta", BKN: "Brooklyn", BOS: "Boston", CHA: "Charlotte", CHI: "Chicago", CLE: "Cleveland", DAL: "Dallas", DEN: "Denver", DET: "Detroit", GSW: "Golden State", HOU: "Houston", IND: "Indiana", LAC: "LA Clippers", LAL: "LA Lakers", MEM: "Memphis", MIA: "Miami", MIL: "Milwaukee", MIN: "Minnesota", NOP: "New Orleans", NYK: "New York", OKC: "Oklahoma City", ORL: "Orlando", PHI: "Philadelphia", PHX: "Phoenix", POR: "Portland", SAC: "Sacramento", SAS: "San Antonio", TOR: "Toronto", UTA: "Utah", WAS: "Washington",
  AUC: "Auckland", BRR: "Brisbane", CCM: "Central Coast", MEL: "Melbourne City", NEW: "Newcastle", PER: "Perth", WEU: "Western United" };
export type Sport = Game["id"];
type Style = { id: DefenceStyle; name: string; what: string };
export const STYLES: Record<Sport, Style[]> = { basketball: [
  { id: "real", name: "Real NBA", what: "Real NBA learned to defend from 509 real games." },
  { id: "man", name: "Man to man", what: "Each defender stays with one player." },
  { id: "zone", name: "2-3 zone", what: "Each defender guards an area." },
  { id: "press", name: "Press", what: "Tight, and two trap the ball." }], football: [
  { id: "real", name: "Real A-League", what: "Real A-League learned to defend from 13 real matches." },
  { id: "man", name: "Man to man", what: "Each defender stays with one player, and the keeper stays home." },
  { id: "zone", name: "4-4-2 block", what: "Two lines of four that shift with the ball." },
  { id: "press", name: "High press", what: "Tight marking, and three go to the ball." }] };
export const LEVELS: { id: Level; name: string }[] = [{ id: "easy", name: "Easy" }, { id: "normal", name: "Normal" }, { id: "hard", name: "Hard" }];
/** A saved play's points a try. `level` is set only when the learned defence was the one tested. */
export interface Score { points: number; level?: Level }
const DIR: Record<Sport, string> = { basketball: "/plays/", football: "/football/" };

/** Playhead in seconds. Lives outside React so 60 frames a second cause no renders. */
export const clock = { t: 0, playing: false };

interface State {
  sport: Sport;
  mode: Mode; cards: Card[]; error: string; badLink: boolean; scores: Record<string, Score | number>; busy: string; tick: number; ms: number;
  team: string; tag: string;
  real: Loaded | null; rewrite: Rewrite | null; pair: { real: Run; mine: Run; say: string[] } | null;
  drawn: Drawn; tool: "run" | "pass"; style: DefenceStyle; level: Level; runs: Run[] | null; sum: Summary | null; tweaks: Tweak[] | null; book: Drawn[];
  clashPlay: Drawn | null; moment: Loaded | null; from: number; clash: { runs: Run[]; sum: Summary; base: Summary } | null;
  drag: { who: number; path: XY[] } | null; link: string;
}

/** Seconds between two frames of a simulated run. */
export const SIM_DT = C.dt;

const empty = { pair: null, runs: null, sum: null, tweaks: null, clash: null, drag: null, link: "" };
export const useLab = create<State>(() => ({
  sport: "basketball", mode: "home", cards: [], error: "", badLink: false, scores: {}, busy: "", tick: 0, ms: 0, team: "", tag: "", real: null, rewrite: null,
  drawn: blank(), tool: "run", style: "real", level: "normal", book: [], clashPlay: null, moment: null, from: 0, ...empty,
}));
const set = useLab.setState, get = useLab.getState;
/** Sizes and speeds of the sport on show. */
export const game = () => (get().sport === "football" ? FOOTBALL : BASKETBALL);
/** The learned defence at one level, in the sport on show. The written styles ignore the strength. */
const learned = (level: Level) => ({ style: "real" as const, strength: game().strength[level] });
const defence = () => { const { style, level } = get(); return { style, strength: game().strength[level] }; };
const bump = () => set((s) => ({ tick: s.tick + 1 }));

export function play(on = !clock.playing) {
  if (on && clock.t >= duration() - 0.05) clock.t = 0;
  clock.playing = on; bump();
}
export function seek(t: number) { clock.t = Math.max(0, Math.min(duration(), t)); }

/** The system setting for less motion: nothing starts moving until the user presses Play. */
export const still = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

let started = false;
export async function start() {
  if (started) return;
  started = true;
  try { set({ book: (JSON.parse(localStorage.getItem("overlap.book") ?? "[]") as string[]).map(fromLink).filter((d): d is Drawn => !!d).map((d, i) => ({ ...d, id: `b${i}` })) }); }
  catch { set({ error: "Your saved playbook could not be read in this browser." }); }
  try { set({ scores: JSON.parse(localStorage.getItem("overlap.scores") ?? "{}") ?? {} }); } catch { /* scores are a nicety; the plays still open */ }
  const hash = location.hash.startsWith("#play=") ? location.hash.slice(6) : null, shared = hash ? fromLink(hash) : null;
  if (!(await library(shared ? gameOf(shared.start.length).id : "basketball"))) { started = false; return; }
  if (hash !== null && !shared) set({ badLink: true, error: "That share link is damaged, so it could not be opened." });
  if (shared) { set({ mode: "studio", drawn: shared }); clock.playing = false; } else play(!still());
}

const kept: Partial<Record<Sport, Drawn>> = {}; // an unsaved drawing survives a trip to the other sport
/** Load one sport's plays and put its first one on show. */
async function library(sport: Sport) {
  const mine = ++ticket;
  kept[get().sport] = get().drawn;
  set({ sport, cards: [], real: null, rewrite: null, moment: null, clashPlay: null, team: "", tag: "", style: "real", busy: "", error: "", drawn: kept[sport] ?? blank(Object.keys(SETS[sport])[0]), ...empty });
  clock.t = 0;
  try {
    const r = await fetch(`${DIR[sport]}index.json`);
    if (!r.ok) throw 0;
    const cards = (await r.json()) as Card[];
    if (mine !== ticket) return true; // the user has already switched again
    set({ cards });
    const first = cards.find((c) => c.tags.includes(sport === "football" ? "passing move" : "ball movement") && c.result === "made") ?? cards.find((c) => c.result === "made") ?? cards[0];
    if (first) await open(first.id);
    return true;
  } catch { if (mine === ticket) set({ error: "The play library did not load. Check your connection and reload the page." }); return false; }
}
/** Change sport and stay on the same page. */
export async function switchTo(sport: Sport) {
  if (sport === get().sport) return;
  await library(sport);
  if (get().sport === sport) go(get().mode);
}
/** Open a saved play in the Studio or in Clash, whichever sport it belongs to. */
export async function take(d: Drawn, mode: "studio" | "clash") {
  await switchTo(gameOf(d.start.length).id);
  go(mode);
  if (mode === "studio") edit({ ...d }); else pickPlay(d);
}

const cache = new Map<string, Loaded>();
async function load(id: string) {
  const hit = cache.get(id);
  if (hit) return hit;
  const r = await fetch(`${DIR[get().sport]}${id}.json`);
  if (!r.ok) throw new Error("That play did not load. Try another one.");
  const l = unpack((await r.json()) as Play);
  cache.set(id, l);
  return l;
}

/** Runs one slow job at a time, shows what is happening, and drops the answer if the user has moved on. */
let ticket = 0;
async function work<T>(busy: string, job: () => Promise<T>, done: (v: T) => void) {
  const mine = ++ticket;
  set({ busy, error: "" });
  try { const v = await job(); if (mine === ticket) { done(v); set({ busy: "", ms: lastMs }); } }
  catch (e) { if (mine === ticket) set({ busy: "", error: e instanceof Error ? e.message : "Something went wrong. Try again." }); }
}

/** Stop waiting for the current job. Its answer is dropped when it arrives. */
export const cancel = () => { ticket++; set({ busy: "" }); };

export function go(mode: Mode) {
  ticket++;
  set({ mode, busy: "", error: "", badLink: false, ...empty, rewrite: null });
  clock.t = 0; clock.playing = (mode === "home" || mode === "replay") && !still();
  if (mode === "clash" && !get().moment && get().real) set({ moment: get().real, from: momentStart(get().real!) });
}

/* ---------- Replay Lab ---------- */

export const open = (id: string) => work("Opening the play", () => load(id), (real) => {
  set({ real, rewrite: null, pair: null, drag: null }); clock.t = 0; clock.playing = true;
});

export function freeze() {
  const { real } = get();
  if (!real) return;
  const from = Math.max(5, Math.min(Math.round(clock.t * HZ), real.play.release - 6));
  clock.t = from / HZ; clock.playing = false;
  set({ rewrite: { from, trails: {} }, pair: null });
}
export const unfreeze = () => { ticket++; set({ rewrite: null, pair: null, busy: "", drag: null }); play(true); };
export const setBall = (ball: Rewrite["ball"]) => { set((s) => ({ rewrite: s.rewrite && { ...s.rewrite, ball }, pair: null })); };

/** Add a pass to the end of the chain. Whoever has the ball by then cannot pass to himself. */
export function passTo(to: number) {
  const { real, rewrite } = get();
  if (!real || !rewrite) return;
  const chain = rewrite.ball?.type === "pass" ? rewrite.ball.to : [];
  if (to !== (chain.at(-1) ?? holderAt(real.play, rewrite.from))) setBall({ type: "pass", to: [...chain, to] });
}
export function dropPass() {
  const b = get().rewrite?.ball;
  if (b?.type === "pass") setBall(b.to.length > 1 ? { type: "pass", to: b.to.slice(0, -1) } : undefined);
}

export const resim = () => {
  const { real, rewrite } = get();
  if (!real || !rewrite) return;
  return work("Asking the defence", async () => {
    // both versions go through the same defence, so the difference is the rewrite and nothing else
    const opt = { ...learned("normal"), noise: 0 };
    const [a] = await runSim(scriptOf(real, { from: rewrite.from, trails: {} }), opt);
    const script = scriptOf(real, rewrite), [b] = await runSim(script, opt);
    const shooter = script.actions.filter((x) => x.type === "pass").reduce((h, x) => (x.type === "pass" ? x.to : h), script.holder);
    return { real: a, mine: b, say: sayRewrite(real, a, b, Object.keys(rewrite.trails).map(Number), shooter) };
  }, (pair) => { set({ pair }); clock.t = rewrite.from / HZ; clock.playing = true; });
};

export function saveReal() {
  const { real } = get();
  if (real) keep(borrow(real));
}

/* ---------- Playbook Studio ---------- */

export const edit = (d: Partial<Drawn>) => { ticket++; set((s) => ({ drawn: { ...s.drawn, ...d }, runs: null, sum: null, tweaks: null, busy: "", link: "" })); };
export const newPlay = (name: string) => { if (SETS[get().sport][name]) edit(blank(name)); clock.t = 0; clock.playing = false; };
export const setStyle = (style: DefenceStyle) => { ticket++; set({ style, runs: null, sum: null, tweaks: null, busy: "" }); };

export const setLevel = (level: Level) => { ticket++; set({ level, runs: null, sum: null, tweaks: null, clash: null, busy: "" }); };

export function undo() {
  const { drawn: d } = get(), m = d.moves.at(-1), p = d.passes.at(-1);
  if (p && (!m || p.t >= m.t)) { clock.t = p.t; edit({ passes: d.passes.slice(0, -1) }); } else if (m) edit({ moves: d.moves.slice(0, -1) });
}

export const test = () => {
  const { drawn } = get();
  return work("Running it 60 times", () => runSim(compile(drawn), { ...defence(), runs: 60, noise: 1 }), (runs) => {
    set({ runs, sum: summarise(runs) }); clock.t = 0; clock.playing = true;
  });
};
export const coach = () => {
  const { drawn } = get();
  return work("Trying small changes", () => askCoach(drawn, defence()), (tweaks) => set({ tweaks }));
};
export const applyTweak = (t: Tweak) => { edit({ ...t.play }); return test(); };

function keep(d: Drawn) {
  const saved = { ...d, id: `b${Date.now()}`, name: d.name.trim() || `Play ${get().book.length + 1}` };
  store([saved, ...get().book]);
}
function store(book: Drawn[]) {
  try { localStorage.setItem("overlap.book", JSON.stringify(book.map(toLink))); set({ book }); }
  catch { set({ error: "This browser would not save the play. Copy its share link instead." }); }
}
export const savePlay = () => {
  const { sum, scores, book, style, level } = get();
  keep(get().drawn);
  const saved = get().book[0];
  if (!sum || get().book === book) return; // untested, or the browser refused to save it
  const next = { ...scores, [toLink(saved)]: style === "real" ? { points: sum.points, level } : { points: sum.points } };
  set({ scores: next });
  try { localStorage.setItem("overlap.scores", JSON.stringify(next)); } catch { /* the play itself is saved */ }
};
/** The score when this saved play was last tested, if it was. Scores saved before levels are bare numbers, shown as Easy. */
export function scoreOf(d: Drawn): Score | undefined {
  const s = get().scores[toLink(d)];
  return typeof s === "number" ? { points: s, level: "easy" } : s;
}
export const forget = (id: string) => store(get().book.filter((b) => b.id !== id));
export async function share(d: Drawn) {
  const link = `${location.origin}${location.pathname}#play=${toLink(d)}`;
  set({ link });
  try { await navigator.clipboard.writeText(link); } catch { /* the link is also shown, so it can be copied by hand */ }
}

/* ---------- Clash ---------- */

const momentStart = (l: Loaded) => Math.max(5, l.play.release - 60);
export const pickPlay = (clashPlay: Drawn) => { ticket++; set({ clashPlay, clash: null, busy: "" }); };
export const pickMoment = (id: string) => work("Finding the moment", () => load(id), (moment) => { set({ moment, from: momentStart(moment), clash: null }); clock.t = 0; });

export const runClash = () => {
  const { clashPlay, moment, from } = get();
  if (!clashPlay || !moment) return;
  const opt = { ...learned(get().level), runs: 100, noise: 1 };
  return work("Playing it 100 times", async () => {
    const runs = await runSim(dropIn(clashPlay, moment, from).script, opt);
    const base = await runSim(scriptOf(moment, { from, trails: {} }), { ...opt, seed: 4242 });
    return { runs, sum: summarise(runs), base: summarise(base) };
  }, (clash) => { set({ clash }); clock.t = 0; clock.playing = true; });
};

/** Win chance before and after, for the team with the ball. Overtime counts as the last seconds of the game. */
export function swing(l: Loaded, from: number, points: number) {
  const { play: p } = l, [away, home] = p.score.split(" - ").map(Number), atHome = p.home === p.off, lead = (home - away) * (atHome ? 1 : -1);
  const left = Math.max(0, 4 - p.quarter) * 720 + Math.max(0, p.clock - from / HZ);
  return { before: winChance(lead, left, atHome), after: winChance(lead + points, Math.max(1, left - 6), atHome), left };
}

/* ---------- what is on the court right now ---------- */

export interface Scene {
  /** Two numbers per body: attackers, defenders, ball. */
  solid: Float32Array | null; ghost: Float32Array | null;
  lines: { who: number; path: XY[]; kind: "run" | "pass" | "new" }[];
  labels: string[];
}

/** The attacker nearest the ball. Works for any frame being drawn, real or simulated. */
export function onBall(p: Float32Array) {
  let who = 0, best = 1e9;
  const g = game(), b = (g.A + g.D) * 2;
  for (let k = 0; k < g.A; k++) { const d = dist(p[k * 2], p[k * 2 + 1], p[b], p[b + 1]); if (d < best) { best = d; who = k; } }
  return who;
}

export function duration() {
  const s = get();
  if (s.mode === "studio") return s.runs ? (s.runs[0].steps - 1) * C.dt : s.drawn.shotAt;
  if (s.mode === "clash") return s.clash ? (s.clash.runs[0].steps - 1) * C.dt : 0;
  if (!s.real) return 0;
  const base = (s.real.count - 1) / HZ;
  return s.pair ? s.rewrite!.from / HZ + (Math.max(s.pair.real.steps, s.pair.mine.steps) - 1) * C.dt : base;
}

function runAt(r: Run, t: number) {
  const n = r.frames.length / r.steps, out = new Float32Array(n), f = Math.max(0, Math.min(r.steps - 1, t / C.dt)), i = Math.floor(f), j = Math.min(r.steps - 1, i + 1), u = f - i;
  for (let k = 0; k < n; k++) out[k] = r.frames[i * n + k] * (1 - u) + r.frames[j * n + k] * u;
  return out;
}
function realAt(l: Loaded, t: number) {
  const f = Math.max(0, Math.min(l.count - 1, t * HZ)), i = Math.floor(f), j = Math.min(l.count - 1, i + 1), u = f - i, n = l.row - 1, out = new Float32Array(n);
  for (let k = 0; k < n; k++) out[k] = l.frames[i * l.row + k] * (1 - u) + l.frames[j * l.row + k] * u;
  return out;
}
const numbers = list(FOOTBALL.A).map((k) => String(k + 1));

export function scene(): Scene {
  const s = get(), G = game(), t = clock.t, none = { ghost: null, lines: [] as Scene["lines"] };
  const dragged = s.drag ? [{ who: s.drag.who, path: s.drag.path, kind: (s.mode === "studio" && s.tool === "pass" ? "pass" : "new") as "new" | "pass" }] : [];
  if (s.mode === "studio") {
    const d = s.drawn, lines: Scene["lines"] = [...d.moves.map((m) => ({ who: m.who, path: m.path, kind: "run" as const })),
      ...d.passes.map((p) => { const a = drawnHolder(d, p.t - 0.01); return { who: a, path: [spot(d, a, p.t), spot(d, p.to, p.t + 0.4)], kind: "pass" as const }; }), ...dragged];
    if (s.runs && s.sum) {
      const r = s.runs[s.sum.best];
      return { ...none, solid: runAt(r, t), lines, labels: numbers };
    }
    const h = drawnHolder(d, t), p = new Float32Array(sizeOf(G)).fill(-99);
    for (let k = 0; k < G.A; k++) p.set(spot(d, k, t), k * 2);
    p.set(spot(d, h, t), (G.A + G.D) * 2);
    return { ...none, solid: p, lines, labels: numbers };
  }
  if (s.mode === "clash" && s.moment) {
    const m = s.moment, labels = m.play.players.map((p) => p[1]);
    if (s.clash) {
      const r = s.clash.runs[s.clash.sum.best];
      return { ...none, solid: runAt(r, t), labels };
    }
    const lines = s.clashPlay ? dropIn(s.clashPlay, m, s.from).script.paths.map((path, who) => ({ who, path, kind: "new" as const })) : [];
    return { ...none, solid: realAt(m, s.from / HZ), lines, labels };
  }
  if (!s.real) return { ...none, solid: null, labels: [] };
  const l = s.real, labels = l.play.players.map((p) => p[1]);
  // before the freeze both versions are the same play, so there is only one to draw
  if (s.pair && s.rewrite && t >= s.rewrite.from / HZ) {
    const u = t - s.rewrite.from / HZ, real = realAt(l, t);
    return { ...none, solid: real, ghost: runAt(s.pair.mine, u), labels };
  }
  const real = realAt(l, t);
  return { ...none, solid: real, labels,
    lines: [...Object.entries(s.rewrite?.trails ?? {}).map(([who, path]) => ({ who: +who, path, kind: "new" as const })), ...dragged] };
}

/* ---------- drawing on the court; every version calls these with court feet or pitch metres ---------- */

/** True when the court is for drawing on, so a finger there should not scroll the page. */
export const useDrawing = () => useLab((s) => (s.mode === "studio" && !s.runs) || (s.mode === "replay" && !!s.rewrite && !s.pair));

export const canDraw = () => { const s = get(); return s.mode === "studio" ? !clock.playing : s.mode === "replay" && !!s.rewrite && !s.pair; };

export function down(x: number, y: number, reach = game().reach): boolean {
  if (!canDraw()) return false;
  const s = get(), p = scene().solid;
  if (!p) return false;
  let who = -1, best = reach;
  for (let k = 0; k < game().A; k++) { const d = dist(p[k * 2], p[k * 2 + 1], x, y); if (d < best) { best = d; who = k; } }
  if (who < 0) return false;
  if (s.mode === "studio" && s.tool === "pass" && who !== drawnHolder(s.drawn, clock.t)) { set({ error: "Start a pass from the player with the ball." }); return false; }
  set({ drag: { who, path: [[p[who * 2], p[who * 2 + 1]]] }, error: "" });
  return true;
}
const inside = (x: number, y: number): XY => { const g = game(); return [Math.max(0.5, Math.min(g.depth - 0.5, x)), Math.max(0.5, Math.min(g.width - 0.5, y))]; };
export function move(x: number, y: number) {
  const g = get().drag;
  if (!g) return;
  const q = inside(x, y), l = g.path.at(-1)!;
  if (dist(q[0], q[1], l[0], l[1]) > game().grain) set({ drag: { who: g.who, path: [...g.path, q] } });
}
export function up() {
  const s = get(), g = s.drag;
  set({ drag: null });
  if (!g || g.path.length < 2) return;
  if (s.mode === "replay" && s.rewrite) return set({ rewrite: { ...s.rewrite, trails: { ...s.rewrite.trails, [g.who]: g.path } }, pair: null });
  const G = game(), t = Math.round(clock.t * 10) / 10, d = s.drawn;
  if (s.tool === "pass") {
    const e = g.path.at(-1)!;
    const near = list(G.A).filter((k) => k !== g.who).map((k) => { const p = spot(d, k, t + 0.4); return [dist(p[0], p[1], e[0], e[1]), k]; }).sort((a, b) => a[0] - b[0])[0];
    if (near[0] > G.catchR) return set({ error: "Finish the pass on a teammate." });
    const caught = Math.ceil((t + flight(spot(d, g.who, t), spot(d, near[1], t + 0.4), G)) * 10) / 10, shotAt = Math.max(d.shotAt, Math.round(Math.max(t + 1.2, caught + 0.6) * 10) / 10);
    if (shotAt > 14) return set({ error: "A play can last 14 seconds at most. Undo something to make room." });
    // move on to the catch, so the next pass follows this one instead of replacing it
    clock.t = caught;
    return edit({ passes: [...d.passes.filter((p) => p.t < t), { t, to: near[1] }], shotAt });
  }
  const dur = g.path.reduce((a, q, i) => (i ? a + dist(q[0], q[1], g.path[i - 1][0], g.path[i - 1][1]) : 0), 0) / G.runSpeed;
  edit({ moves: [...d.moves.filter((m) => m.who !== g.who || m.t < t), { who: g.who, t, path: g.path }], shotAt: Math.max(d.shotAt, Math.ceil((t + dur) * 10) / 10) });
}

/** Keyboard route to the same edit: nudge a player's end point. */
export function nudge(who: number, dx: number, dy: number) {
  if (!canDraw()) return;
  const s = get(), p = scene().solid!, here: XY = [p[who * 2], p[who * 2 + 1]];
  const old = s.mode === "replay" ? s.rewrite!.trails[who] : s.drawn.moves.filter((m) => m.who === who && m.t >= clock.t - 0.05).at(-1)?.path;
  const e = old?.at(-1) ?? here, to = inside(e[0] + dx, e[1] + dy);
  set({ drag: { who, path: old ? [...old, to] : [here, to] }, ...(s.mode === "studio" ? { tool: "run" as const } : {}) });
  up();
}
export { at, sayDrawn, AVERAGE, spot as spotAt };
export const holderBefore = (d: Drawn, t: number) => drawnHolder(d, t - 0.01);
