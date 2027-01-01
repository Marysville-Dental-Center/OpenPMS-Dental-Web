// SPDX-License-Identifier: AGPL-3.0-or-later
// Perio Setup and Graphical Perio Setup on one page: the usual depths for each tooth, what counts while charting, and the colors of the drawing.
import { useRef } from "react";
import { prefOf } from "../../../app/lists";
import { numberingOf, toothShown } from "../../../app/teeth";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { toField } from "../colors";
import { rowOf } from "../preferences/edit";
import { SettingsPage } from "../preferences/SettingsPage";
import type { Preferences } from "../preferences/usePreferences";
import styles from "./Chart.module.css";
import { all323, depthRows, depthsAt, perioPage, withDepths } from "./pages";

const name = "PerioDefaultProbeDepths";

export const Perio = () => (
  <SettingsPage page={perioPage} where="Setup > Chart" actions={(settings) => <Depths settings={settings} />}>
    {(settings) => <Drawing settings={settings} />}
  </SettingsPage>
);

const halves = [0, 8] as const;
const placesOf = (half: number) => Array.from({ length: 8 }, (_, at) => half + at);

function Depths({ settings }: { settings: Preferences }) {
  const fields = useRef(new Map<number, HTMLInputElement>());
  const row = rowOf(name);
  if (!row || !settings.lists) return null;
  const value = settings.valueNow(row);
  const numbering = numberingOf(prefOf(settings.lists.Prefs, "UseInternationalToothNumbers"));
  const put = (next: string) => void settings.change(row, next);
  const toothAt = (line: number, place: number) => toothShown(String(line < 2 ? place + 1 : 32 - place), numbering);
  const type = (line: number, place: number, typed: string) => {
    const next = withDepths(value, line, place, typed);
    put(next);
    // Full: on to the next tooth, as one reads them out one after the other.
    if (depthsAt(next, line, place).length === 3 && depthsAt(value, line, place).length < 3)
      fields.current.get(line * 16 + place + 1)?.focus();
  };
  const fault = settings.faults[name];
  const numbers = (line: number, half: number) => (
    <div className={styles.teeth} aria-hidden="true">
      <span />
      {placesOf(half).map((place) => (
        <span key={place}>{toothAt(line, place)}</span>
      ))}
    </div>
  );
  return (
    <Card
      title="Default probing depths"
      level={3}
      actions={
        !settings.isLocked && (
          <>
            <Button onPress={() => put(all323)}>Set All 323</Button>
            <Button kind="subtle" onPress={() => put("")}>
              Empty all
            </Button>
          </>
        )
      }
    >
      <p>The button Default in a perio exam fills these in. Three numbers for each tooth, from the patient's right.</p>
      <div className={styles.depths}>
        {halves.map((half) => (
          <div key={half}>
            {numbers(0, half)}
            {depthRows.map((text, line) => (
              <div key={text} className={styles.teeth}>
                <span>{text}</span>
                {placesOf(half).map((place) => (
                  <input
                    key={place}
                    ref={(field) => {
                      if (field) fields.current.set(line * 16 + place, field);
                    }}
                    aria-label={`${text}, tooth ${toothAt(line, place)}`}
                    inputMode="numeric"
                    maxLength={3}
                    autoComplete="off"
                    readOnly={settings.isLocked}
                    aria-invalid={fault !== undefined && depthsAt(value, line, place).length < 3}
                    value={depthsAt(value, line, place)}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => type(line, place, event.target.value)}
                  />
                ))}
              </div>
            ))}
            {numbers(2, half)}
          </div>
        ))}
      </div>
      {fault && <p role="alert">{fault}</p>}
    </Card>
  );
}

const line = (points: readonly number[]) => points.map((y, at) => `${10 + at * 32},${y}`).join(" ");

/** What each color is for, on three teeth. The words beside the colors say the same. */
function Drawing({ settings }: { settings: Preferences }) {
  const color = (setting: string) => {
    const row = rowOf(setting);
    return row && toField(Number(settings.valueNow(row)));
  };
  return (
    <Card title="How it looks" level={3}>
      <svg viewBox="0 0 212 110" className={styles.drawing} aria-hidden="true">
        {[36, 106, 176].map((x) => (
          <path
            key={x}
            className={styles.tooth}
            d={`M${x - 22} 30q0-22 22-22t22 22l-7 66q-6 10-9-4l-6-30-6 30q-3 14-9 4z`}
          />
        ))}
        {[24, 48, 94, 164, 188].map((x) => (
          <line key={x} x1={x} x2={x} y1="34" y2="50" strokeWidth="5" stroke={color("PerioColorProbing")} />
        ))}
        <line x1="118" x2="118" y1="36" y2="74" strokeWidth="5" stroke={color("PerioColorProbingRed")} />
        <polyline points={line([32, 30, 33, 36, 31, 33, 30])} stroke={color("PerioColorGM")} />
        <polyline points={line([50, 48, 52, 74, 50, 52, 49])} stroke={color("PerioColorCAL")} />
        <polyline points="10,82 202,82" stroke={color("PerioColorMGJ")} />
        <path d="M36 62l5 9h-10z" stroke={color("PerioColorFurcations")} />
        <path d="M106 62l5 9h-10z" stroke={color("PerioColorFurcationsRed")} />
      </svg>
    </Card>
  );
}
