// SPDX-License-Identifier: AGPL-3.0-or-later
// FormPerioGraphical: the exam that is shown, as a drawing in place of the numbers. It always has the numbers as they stand now.
import { useEffect, useRef, useState } from "react";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import styles from "./Graphical.module.css";
import { GraphicalPainter } from "./paint";
import { type Drawn, shownMm } from "./scene";

export function Graphical({ drawn, name }: { drawn: Drawn; name: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const painter = useRef<GraphicalPainter | null>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [trouble, setTrouble] = useState<"teeth" | "all" | null>(null);
  const [tried, setTried] = useState(0);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const look = () => setRoom({ width: element.clientWidth, height: element.clientHeight });
    look();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(look);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);

  useEffect(
    () => () => {
      painter.current?.end();
      painter.current = null;
    },
    [],
  );

  const scale = Math.min(room.width / shownMm.width, room.height / shownMm.height);
  const width = Math.floor(shownMm.width * scale);
  const height = Math.floor(shownMm.height * scale);
  // biome-ignore lint/correctness/useExhaustiveDependencies: to try it again is a reason of its own
  useEffect(() => {
    const target = canvas.current;
    if (!target || width <= 0 || height <= 0) return;
    let isOver = false;
    const density = window.devicePixelRatio || 1;
    // Only the last of several sizes is drawn, while a window is pulled.
    const waiting = setTimeout(async () => {
      painter.current ??= new GraphicalPainter();
      try {
        const next = document.createElement("canvas");
        const { hasTeeth } = await painter.current.draw(
          next,
          drawn,
          Math.round(width * density),
          Math.round(height * density),
          density,
        );
        if (isOver) return;
        target.width = next.width;
        target.height = next.height;
        target.getContext("2d")?.drawImage(next, 0, 0);
        setTrouble(hasTeeth ? null : "teeth");
      } catch {
        if (!isOver) setTrouble("all");
      }
    }, 30);
    return () => {
      isOver = true;
      clearTimeout(waiting);
    };
  }, [drawn, width, height, tried]);

  return (
    <div className={styles.graphical}>
      {trouble && (
        <Bar kind="warning" actions={<Button onPress={() => setTried(tried + 1)}>Retry</Button>}>
          {trouble === "teeth"
            ? "This browser can't draw the teeth just now. What was measured is shown without them."
            : "The drawing couldn't be made. The numbers are in the chart: press Graphical again."}
        </Bar>
      )}
      <div ref={frame} className={styles.frame}>
        <canvas
          ref={canvas}
          role="img"
          aria-label={`${name} as a drawing. The same numbers can be read in the chart: press Graphical again.`}
          className={styles.canvas}
          width={1}
          height={1}
          style={{ width: `${Math.max(1, width)}px`, height: `${Math.max(1, height)}px` }}
        />
      </div>
    </div>
  );
}
