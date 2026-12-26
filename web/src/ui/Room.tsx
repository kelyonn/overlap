"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { loopWhen, useFrames } from "@/lib/court";
import * as S from "@/lib/store";
import { Hero, Nav, Panel, Timeline } from "./panels";
import type { View } from "./World3D";

// three.js is most of this page's weight, so the words and the button arrive without waiting for it
const World3D = dynamic(() => import("./World3D"), { ssr: false });

export default function Room() {
  const [view, setView] = useState<View>("broadcast"), [gl, setGl] = useState<boolean | null>(null), mode = S.useLab((s) => s.mode);
  useEffect(() => { loopWhen(() => S.useLab.getState().mode === "home" || !!S.useLab.getState().pair); document.fonts.load("700 76px 'JetBrains Mono'").finally(() => setGl(!!document.createElement("canvas").getContext("webgl2"))); void S.start(); }, []);
  useFrames(() => {});
  return (
    <main className="room" data-mode={mode} data-draw={S.useDrawing()}>
      <div className="stage" aria-label="Basketball court in 3D">{gl && <World3D view={view} />}
        {gl === false && <p className="flat">This device cannot draw in 3D. <a href="/clipboard">Use the flat Clipboard version</a>, which does everything this one does.</p>}</div>
      <Nav look="Tactics room" />
      {mode === "home" && <Hero />}
      <Panel />
      {mode !== "home" && <div className="views" role="group" aria-label="Camera">{(["broadcast", "top", "eye"] as View[]).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{{ broadcast: "Broadcast", top: "From above", eye: "Player's eye" }[v]}</button>)}</div>}
      <Timeline />
    </main>);
}
