// SPDX-License-Identifier: AGPL-3.0-or-later
// A faint drawing over the live picture where there is no earlier one: where the lips, the row of teeth and the middle belong. Only a help for the
// eye; nothing is measured by it.
import styles from "./Camera.module.css";
import type { Guide } from "./views";

const row = (from: number, width: readonly number[], top: number, tall: number, bow: number) => {
  const all = width.reduce((sum, one) => sum + one, 0);
  let x = from;
  return width.map((one) => {
    const middle = x + one / 2 - from - all / 2;
    const y = top + bow * (middle / (all / 2)) ** 2;
    const path = `M${x + 1} ${y}h${one - 2}v${tall - 5}q0 5-5 5h${12 - one}q-5 0-5-5z`;
    x += one;
    return path;
  });
};
const arch = (isUpper: boolean) =>
  Array.from({ length: 14 }, (_, at) => {
    const turn = (Math.PI * (at + 0.5)) / 14;
    const size = at < 3 || at > 10 ? 20 : at < 5 || at > 8 ? 14 : 12;
    return {
      x: 200 - 105 * Math.cos(turn),
      y: isUpper ? 235 - 160 * Math.sin(turn) : 65 + 160 * Math.sin(turn),
      size,
      name: at,
    };
  });

const front = [26, 28, 30, 38, 38, 30, 28, 26];
const side = [30, 28, 32, 30, 36, 40, 34];

export function Outline({ guide }: { guide: Guide }) {
  return (
    <svg className={styles.outline} viewBox="0 0 400 300" aria-hidden="true">
      {guide === "front" && (
        <>
          <ellipse cx="200" cy="150" rx="165" ry="95" />
          {[...row(78, front, 88, 58, -8), ...row(90, [24, 26, 28, 32, 32, 28, 26, 24], 152, 50, 6)].map((path) => (
            <path key={path} d={path} />
          ))}
          <path className={styles.middle} d="M200 40v220" />
        </>
      )}
      {(guide === "left" || guide === "right") && (
        <g transform={guide === "right" ? "translate(400 0) scale(-1 1)" : undefined}>
          <path d="M60 150q70-95 290-70M60 150q70 95 290 70" />
          {[...row(88, [...side].reverse(), 92, 54, -4), ...row(96, [...side].reverse(), 152, 48, 4)].map((path) => (
            <path key={path} d={path} />
          ))}
        </g>
      )}
      {(guide === "upper" || guide === "lower") && (
        <>
          {arch(guide === "upper").map(({ x, y, size, name }) => (
            <circle key={name} cx={x} cy={y} r={size} />
          ))}
          <path className={styles.middle} d="M200 30v240" />
        </>
      )}
    </svg>
  );
}
