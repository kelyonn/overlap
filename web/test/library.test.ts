import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { borrow, fromLink, scriptOf, toLink, unpack, type Card, type Play } from "@/engine/plays";

const dir = new URL("../public/plays/", import.meta.url);
const read = <T,>(f: string) => JSON.parse(readFileSync(new URL(f, dir), "utf8")) as T;
const cards = read<Card[]>("index.json"), plays = cards.map((c) => unpack(read<Play>(`${c.id}.json`)));

it("has a file for every card and nothing extra", () => expect(readdirSync(dir).length).toBe(cards.length + 1));

it("keeps every borrowed play after a save and a reload", () => {
  const lost = plays.filter((l) => !fromLink(toLink(borrow(l)))).map((l) => l.play.id);
  expect(lost).toEqual([]);
});

it("can re-run every play from two seconds before the shot", () => {
  for (const l of plays) {
    const s = scriptOf(l, { from: l.play.release - 20, trails: {} });
    expect(s.actions.filter((a) => a.type === "shot")).toHaveLength(1);
    expect(s.paths.flat(2).every(Number.isFinite)).toBe(true);
  }
});
