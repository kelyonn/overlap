"use client";
let ctx: AudioContext | null = null;
export const sound = { on: false };
function tone(f: number, dur: number, vol: number, type: OscillatorType = "sine", wobble = 0) {
  if (!sound.on) return;
  ctx ??= new AudioContext();
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
  o.type = type; o.frequency.value = f;
  if (wobble) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 38; lg.gain.value = wobble; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur); }
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur);
}
export const whistle = () => tone(2350, 0.45, 0.06, "triangle", 160);
export const tap = () => tone(1300, 0.04, 0.04, "square");
