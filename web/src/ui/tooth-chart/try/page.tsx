// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * A page for looking at the chart with the made-up mouths, and for measuring a change. It is no part of what is built for users: nothing
 * imports it, and the build begins at web/index.html. How it is started stands in ../README.md.
 */
import { StrictMode, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { ChartContent } from "../content";
import type { DrawReport } from "../drawing";
import type { Hit } from "../hit";
import "../../fonts.css";
import { type Look, normalLook } from "../look";
import { ToothChart } from "../ToothChart";
import { ToothChartWords } from "../ToothChartWords";
import { isToothId, type ToothId } from "../teeth";
import { type Mouth, mouths } from "./mouths";
import styles from "./page.module.css";

const changes = 30;

/**
 * For one chart alone: ?mouth=3&width=700&ground=969198&letters=ffffff&selected=3,19, and &tongue, &tilt=40, &turn=-30, &zoom=2. `mouth` counts from 0, as they stand in mouths.ts.
 */
const asked = new URLSearchParams(window.location.search);

function Alone({ mouth }: { readonly mouth: Mouth }) {
  const [selected, setSelected] = useState<readonly ToothId[]>(() =>
    (asked.get("selected")?.split(",") ?? []).filter(isToothId),
  );
  const [look, setLook] = useState<Look>(() => ({
    ...normalLook,
    isFromTongue: asked.has("tongue"),
    tilt: Number(asked.get("tilt") ?? 0),
    turn: Number(asked.get("turn") ?? 0),
    zoom: Number(asked.get("zoom") ?? 1),
  }));
  const colors = {
    ...mouth.content.colors,
    ...(asked.has("ground") && { background: `#${asked.get("ground")}` as const }),
    ...(asked.has("letters") && { text: `#${asked.get("letters")}` as const }),
  };
  return (
    <div style={{ width: Number(asked.get("width") ?? 700) }}>
      <ToothChart
        look={look}
        onLook={setLook}
        content={{ ...mouth.content, colors }}
        selected={selected}
        onSelect={setSelected}
        label={mouth.name}
      />
    </div>
  );
}

function Page() {
  const [width, setWidth] = useState(500);
  return (
    <main>
      <h1>Tooth chart</h1>
      <p>
        <label>
          Width of each chart: {width} pixels{" "}
          <input
            type="range"
            min={250}
            max={1400}
            step={10}
            value={width}
            onChange={(event) => setWidth(Number(event.target.value))}
          />
        </label>{" "}
        One pixel here is {window.devicePixelRatio} on the screen.
      </p>
      <div className={styles.mouths}>
        {mouths.map(({ name, content }) => (
          <OneMouth key={name} name={name} content={content} width={width} />
        ))}
      </div>
    </main>
  );
}

type OneMouthProps = { readonly name: string; readonly content: ChartContent; readonly width: number };

function OneMouth({ name, content, width }: OneMouthProps) {
  const [selected, setSelected] = useState<readonly ToothId[]>([]);
  const [clicked, setClicked] = useState<Hit | null>(null);
  const [extra, setExtra] = useState<ChartContent["treatments"]>([]);
  const [times, setTimes] = useState("");
  const report = useRef<DrawReport | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const shown = { ...content, treatments: [...(content.treatments ?? []), ...(extra ?? [])] };

  /** Crowns in changing colors, or a changing selection: how long until the graphics card is done. */
  const measure = async (kind: "crown" | "selection") => {
    const work: number[] = [];
    const whole: number[] = [];
    for (let i = 0; i < changes; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const start = performance.now();
      flushSync(() => {
        if (kind === "selection") setSelected(i % 2 === 0 ? ["12"] : []);
        else setExtra([{ kind: "crown", tooth: "12", color: i % 2 === 0 ? "#c60000" : "#0000b5" }]);
      });
      work.push(report.current?.milliseconds ?? 0);
      waitForGraphicsCard(box.current);
      whole.push(performance.now() - start);
    }
    setExtra([]);
    setSelected([]);
    const anew = report.current?.rebuilt.length ?? 0;
    setTimes(
      `${kind}: whole change ${summary(whole)}; of it the chart's own work ${summary(work)}; teeth built anew: ${anew}`,
    );
  };

  return (
    <article style={{ width }}>
      <h2>{name}</h2>
      <div ref={box}>
        <ToothChart
          content={shown}
          selected={selected}
          onSelect={setSelected}
          onToothClick={setClicked}
          onDrawn={(latest) => {
            report.current = latest;
          }}
          label={name}
        />
      </div>
      <p>
        Selected: {selected.join(", ") || "none"}. Last click:{" "}
        {clicked ? `${clicked.tooth} ${clicked.surface ?? "no surface"}` : "none"}.
      </p>
      <button type="button" onClick={() => measure("crown")}>
        Measure {changes} changes of a crown
      </button>
      <button type="button" onClick={() => measure("selection")}>
        Measure {changes} changes of the selection
      </button>
      <button type="button" onClick={() => loseGraphicsCard(box.current)}>
        Take the graphics card away for 2 seconds
      </button>
      <p role="status">{times}</p>
      <ToothChartWords content={shown} />
    </article>
  );
}

function summary(times: readonly number[]): string {
  const sorted = [...times].sort((a, b) => a - b);
  const middle = sorted[Math.floor(sorted.length / 2)] ?? 0;
  return `${middle.toFixed(1)} ms in the middle, ${(sorted.at(-1) ?? 0).toFixed(1)} ms at most`;
}

/** Asking for a point of the picture makes the page wait until everything before it is drawn. */
function waitForGraphicsCard(box: HTMLElement | null) {
  const gl = box?.querySelector("canvas")?.getContext("webgl2");
  gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
}

function loseGraphicsCard(box: HTMLElement | null) {
  const extension = box?.querySelector("canvas")?.getContext("webgl2")?.getExtension("WEBGL_lose_context");
  extension?.loseContext();
  setTimeout(() => extension?.restoreContext(), 2000);
}

const root = document.getElementById("root");
if (!root) throw new Error("index.html has no element with the id root");
const alone = asked.has("mouth") ? mouths[Number(asked.get("mouth"))] : undefined;
createRoot(root).render(<StrictMode>{alone ? <Alone mouth={alone} /> : <Page />}</StrictMode>);
