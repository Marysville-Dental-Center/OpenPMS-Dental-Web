// SPDX-License-Identifier: AGPL-3.0-or-later
// Above the paper: what is added, and what is done with the fields that are chosen.
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../../ui/Button";
import { CheckField, ChoiceField } from "../../../../ui/Field";
import { useKeys } from "../../../../ui/keys";
import { MenuButton, type MenuEntries } from "../../../../ui/Menu";
import { newCharts, newSpecials, newTables, whyNoChart } from "./byProgram";
import { isDashboard } from "./dashboard";
import type { Draft } from "./draft";
import styles from "./Editor.module.css";
import { hasTabOrder } from "./forms";
import { always, mayAdd, type New, newBoxes, newInputs, newLists, type Offered, whyNotList } from "./offered";
import type { Lining } from "./places";
import { kindOfField } from "./rules";
import type { DeskWork } from "./useDesk";
import { WholeField } from "./WholeField";

const linings: readonly (readonly [Lining, string] | "line")[] = [
  ["left", "Left edges"],
  ["center", "Centers"],
  ["right", "Right edges"],
  "line",
  ["top", "Top edges"],
  ["middle", "Middles"],
  ["bottom", "Bottom edges"],
  "line",
  ["sameWidth", "Same width"],
  ["sameHeight", "Same height"],
  "line",
  ["spaceAcross", "Same space across"],
  ["spaceDown", "Same space down"],
];
const grids = [0, 10, 20, 25, 50, 100];
/** What no button says. */
const ways: readonly (readonly [does: string, how: string])[] = [
  [
    "Choose several",
    "Ctrl and click, or draw a frame from an empty place. With the frame Ctrl adds to those that are chosen",
  ],
  ["Move", "Drag, or the arrow keys; with Shift by 10"],
  ["Move freely", "Alt and drag: no helping lines, no grid"],
  ["Size", "Drag an edge, or Alt and the arrow keys"],
  ["Put down what was copied", "Alt and click, as often as you like"],
  ["Copy, cut, paste", "Ctrl+C, Ctrl+X, Ctrl+V, also from one layout to another"],
  ["Delete", "Delete or Backspace. Undo brings it back"],
  ["Choose all, or none", "Ctrl+A, Esc"],
  ["Set what a field has", "Enter"],
];

export function Tools({
  work,
  draft,
  language,
  offered,
  hasLanguages,
  isHealthHidden,
  readOnly,
}: {
  work: DeskWork;
  draft: Draft;
  language: string;
  offered: Offered;
  hasLanguages: boolean;
  /** The practice hides the feature Public Health, and with it its fields. */
  isHealthHidden: boolean;
  readOnly: boolean;
}) {
  const closed = readOnly && { needs: "Setup" };
  const none = work.keys.size === 0 && { why: "Choose a field first." };
  /** Without the server's word nobody knows what a kind has; with it, what it hasn't isn't offered. */
  const many = (type: New["type"], entriesOf: (kind: NonNullable<Offered["kind"]>) => readonly New[]): MenuEntries =>
    offered.kind && !mayAdd(offered, type)
      ? []
      : [
          {
            text: kindOfField(type),
            why: offered.why,
            entries: offered.kind
              ? entriesOf(offered.kind).map((one) => ({
                  text: one.text,
                  why: whyNot(one),
                  onSelect: () => work.startPlacing(one),
                }))
              : [],
          },
        ];
  const one = (type: New["type"]): MenuEntries =>
    offered.kind && !mayAdd(offered, type)
      ? []
      : [{ text: kindOfField(type), why: offered.why, onSelect: () => work.startPlacing({ type }) }];
  const whyNot = ({ type, text, FieldName }: New): string | undefined =>
    offered.kind && type === "ComboBox"
      ? whyNotList(offered.kind, text, isHealthHidden)
      : type === "ScreenChart"
        ? whyNoChart(draft, language, FieldName)
        : undefined;
  const adding: MenuEntries = [
    ...always
      .filter((type) => mayAdd(offered, type))
      .map((type) => ({ text: kindOfField(type), onSelect: () => work.startPlacing({ type }) })),
    "line",
    ...many("InputField", newInputs),
    ...many("CheckBox", newBoxes),
    ...many("ComboBox", newLists),
    ...one("SigBox"),
    // Only a treatment plan has it, so nobody is told about it elsewhere.
    ...(offered.kind ? one("SigBoxPractice") : []),
    "line",
    ...many("OutputText", ({ OutputTexts }) =>
      OutputTexts.map((name) => ({ text: name, type: "OutputText", FieldName: name })),
    ),
    ...one("PatImage"),
    // Most kinds have none of these, so they are there only once the server says so.
    ...(offered.kind
      ? [...many("Grid", newTables), ...many("Special", newSpecials), ...many("ScreenChart", newCharts)]
      : []),
  ];
  const [hasWays, setWays] = useState(false);
  const kinds = [...new Set(work.there.map(({ field }) => field.FieldType))].toSorted((one, other) =>
    kindOfField(one).localeCompare(kindOfField(other)),
  );
  const away = work.there.length - work.shown.length;
  /** With many fields on each other one works on some of them alone. */
  const showing: MenuEntries = [
    { text: "All", staysOpen: true, onSelect: () => work.setHidden(new Set()) },
    { text: "None", staysOpen: true, onSelect: () => work.setHidden(new Set(kinds)) },
    "line",
    ...kinds.map((kind) => {
      const isHidden = work.hidden.has(kind);
      return {
        text: kindOfField(kind),
        isChecked: !isHidden,
        staysOpen: true,
        onSelect: () => (isHidden ? work.show([kind]) : work.setHidden(new Set([...work.hidden, kind]))),
      };
    }),
  ];
  return (
    <>
      {/* biome-ignore lint/a11y/useSemanticElements: buttons that belong together, no fields of a form */}
      <div role="group" aria-label="Work on fields" className={styles.tools}>
        <MenuButton icon="add" entries={adding} {...closed}>
          Add
        </MenuButton>
        <Button {...none} onPress={work.copy} aria={{ "aria-keyshortcuts": "Control+C" }}>
          Copy
        </Button>
        <Button {...none} {...closed} onPress={work.cut} aria={{ "aria-keyshortcuts": "Control+X" }}>
          Cut
        </Button>
        <Button
          {...(!work.hasCopies && { why: "Nothing is copied." })}
          {...closed}
          onPress={work.paste}
          aria={{ "aria-keyshortcuts": "Control+V" }}
        >
          Paste
        </Button>
        <MenuButton
          entries={linings.map((one) => (one === "line" ? one : { text: one[1], onSelect: () => work.lineUp(one[0]) }))}
          {...(work.keys.size < 2 && { why: "Choose two fields or more." })}
          {...closed}
        >
          Align
        </MenuButton>
        <Button icon="delete" {...none} {...closed} onPress={work.remove} aria={{ "aria-keyshortcuts": "Delete" }}>
          Delete
        </Button>
        {!isDashboard(draft.def) && (
          <Button
            {...closed}
            {...(!work.there.some(({ field }) => hasTabOrder(field)) && {
              why: "Nothing is typed or chosen on this layout.",
            })}
            pressed={work.counting !== null}
            onPress={work.counting === null ? work.startCounting : work.stopCounting}
          >
            Tab key order
          </Button>
        )}
        <MenuButton entries={showing}>{away > 0 ? `Show (${away} hidden)` : "Show"}</MenuButton>
        <ChoiceField
          label="Grid"
          value={work.grid}
          choices={grids.map((value) => ({ value, text: value ? String(value) : "None" }))}
          onChange={work.setGrid}
        />
        <Button kind="subtle" pressed={hasWays} onPress={() => setWays(!hasWays)}>
          Mouse and keys
        </Button>
        {hasLanguages && (
          <CheckField
            label={`Change matching fields of other languages too${work.keys.size > 0 && work.goesAlong ? ` (${work.also} now)` : ""}`}
            checked={work.alsoOthers}
            readOnly={readOnly}
            onChange={work.setAlsoOthers}
          />
        )}
      </div>
      {hasWays && (
        <dl className={styles.ways} aria-label="Mouse and keys">
          {ways.map(([does, how]) => (
            <div key={does}>
              <dt>{does}</dt>
              <dd>{how}</dd>
            </div>
          ))}
        </dl>
      )}
      {work.counting !== null && <Counting work={work} next={work.counting} />}
      {work.isPlacing && <Placing work={work} what={kindOfField(work.isPlacing.FieldType).toLowerCase()} />}
      <p role="status" className={styles.told}>
        {work.told}
      </p>
    </>
  );
}

/** One goes through the fields, and they count. What had a number has it until somebody gives it another one. */
function Counting({ work, next }: { work: DeskWork; next: number }) {
  useKeys([{ keys: "Esc", does: "The order is done", run: work.stopCounting }]);
  return (
    <div className={styles.tools}>
      <p className={styles.hint}>
        Click the fields in the order in which the Tab key goes, or go there and press Enter.
      </p>
      <WholeField label="Next number" value={next} readOnly={false} onChange={(to) => to > 0 && work.setCounting(to)} />
      <Button kind="primary" onPress={work.stopCounting}>
        Done
      </Button>
      <Button onPress={work.clearCounting}>No order: from top to bottom</Button>
    </div>
  );
}

/** With the mouse one clicks where it goes; Enter puts it in the middle of what one sees. */
function Placing({ work, what }: { work: DeskWork; what: string }) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus(), []);
  useKeys([{ keys: "Esc", does: "Add nothing", run: work.stopPlacing }]);
  return (
    <div className={styles.tools}>
      <p className={styles.hint}>{`Click on the paper where the ${what} goes.`}</p>
      <Button kind="primary" ref={button} onPress={work.placeInView}>
        Put it in the middle
      </Button>
      <Button onPress={work.stopPlacing}>Cancel</Button>
    </div>
  );
}
