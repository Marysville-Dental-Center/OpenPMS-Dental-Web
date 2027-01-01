// SPDX-License-Identifier: AGPL-3.0-or-later
// What is drawn on an image or a mount, as SVG in its own pixels. After the Windows app (ControlImageDisplay.cs, DrawDrawings and DrawDrawing).
import type { Orientation, Size } from "../../../ui/image-viewer/geometry";
import { type Drawing, isClear, pointsOf, wordsOf } from "../changes/drawings";
import { kindsOf } from "../changes/layers";
import { AS_TAKEN, inkOf, LEAST, WIDE } from "./ink";
import { type Hidden, shownDrawing } from "./masks";
import type { ShownDrawing } from "./shownHere";
import { BASE, FAMILY, lettersOf, uprightOn } from "./texts";
import { useHidden } from "./useHidden";

/** Birth dates and the like have their masks here. `zoom`: so many points of the screen are one pixel of the image. */
export function Drawings({
  drawings,
  size,
  zoom,
  lie = AS_TAKEN,
}: {
  drawings: readonly ShownDrawing[];
  size: Size;
  zoom: number;
  /** How the image lies, so that the letters stand upright. */
  lie?: Pick<Orientation, "turn" | "flipped">;
}) {
  const hidden = useHidden();
  return drawings.map(({ drawing, slot, matrix }, at) => {
    // A finding ends where the slot of its image does, and nothing goes beyond the image.
    const box = slot ?? { x: 0, y: 0, ...size };
    const one = (
      <One
        drawing={shownDrawing(drawing, hidden)}
        zoom={zoom * (matrix ? Math.hypot(matrix[0], matrix[1]) : 1)}
        lie={matrix ? AS_TAKEN : lie}
      />
    );
    return (
      <svg
        key={drawing.ImageDrawNum ?? `new ${at}`}
        x={box.x}
        y={box.y}
        width={box.width}
        height={box.height}
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        overflow="hidden"
        aria-hidden="true"
      >
        {matrix ? <g transform={`matrix(${matrix.join(" ")})`}>{one}</g> : one}
      </svg>
    );
  });
}

function One({ drawing, zoom, lie }: { drawing: Drawing; zoom: number; lie: Pick<Orientation, "turn" | "flipped"> }) {
  const { color, opacity } = inkOf(drawing.ColorDraw);
  if (drawing.DrawType === "Text") {
    const { x, y } = wordsOf(drawing);
    const { text, pixels, beside, width, height } = lettersOf(drawing);
    const ground = drawing.ColorBack ?? 0;
    return (
      <g transform={`translate(${x} ${y}) ${uprightOn(lie)}${lie.flipped ? ` translate(${-width} 0)` : ""}`}>
        {!isClear(ground) && <rect width={width} height={height} fill={inkOf(ground).color} />}
        <text x={beside} y={BASE * pixels} fontSize={pixels} fontFamily={FAMILY} fill={color} fillOpacity={opacity}>
          {text}
        </text>
      </g>
    );
  }
  const points = pointsOf(drawing)
    .map(({ x, y }) => `${x},${y}`)
    .join(" ");
  if (drawing.DrawType === "Polygon")
    return <polygon points={points} fill={color} fillOpacity={opacity} fillRule="evenodd" />;
  return (
    <polyline
      points={points}
      fill="none"
      stroke={color}
      strokeOpacity={opacity}
      strokeWidth={Math.max(WIDE, LEAST / zoom)}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/** For who doesn't see them: "Drawn on it: 2 lines, the text "Watch this". Found by the image analysis: 1 Calculus." */
export function drawnWords(drawings: readonly ShownDrawing[], hidden: Hidden): string {
  const own = drawings.map(({ drawing }) => drawing).filter((one) => !one.Finding);
  const count = (is: Drawing["DrawType"], one: string, many: string) => {
    const all = own.filter((drawing) => drawing.DrawType === is).length;
    return all === 0 ? [] : [`${all} ${all === 1 ? one : many}`];
  };
  const parts = [
    ...count("Line", "line", "lines"),
    ...count("Pen", "line by hand", "lines by hand"),
    ...count("Polygon", "area", "areas"),
    ...own
      .filter((one) => one.DrawType === "Text")
      .map((one) => `the text "${wordsOf(shownDrawing(one, hidden)).text}"`),
  ];
  const found = kindsOf(drawings.map(({ drawing }) => drawing).filter((one) => one.Finding));
  return [parts.length > 0 && `Drawn on it: ${parts.join(", ")}.`, found && `Found by the image analysis: ${found}.`]
    .filter(Boolean)
    .join(" ");
}
