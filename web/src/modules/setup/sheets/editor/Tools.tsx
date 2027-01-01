// SPDX-License-Identifier: AGPL-3.0-or-later
// Above the paper: what is added, and what is done with the fields that are chosen.
import { useEffect, useRef } from "react";
import { Button } from "../../../../ui/Button";
import { CheckField, ChoiceField } from "../../../../ui/Field";
import { useKeys } from "../../../../ui/keys";
import { MenuButton, type MenuEntries } from "../../../../ui/Menu";
import styles from "./Editor.module.css";
import { always, mayAdd, type Offered } from "./offered";
import type { Lining } from "./places";
import { kindOfField } from "./rules";
import type { DeskWork } from "./useDesk";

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

export function Tools({
  work,
  offered,
  hasLanguages,
  readOnly,
}: {
  work: DeskWork;
  offered: Offered;
  hasLanguages: boolean;
  readOnly: boolean;
}) {
  const closed = readOnly && { needs: "Setup" };
  const none = work.keys.size === 0 && { why: "Choose a field first." };
  const adding: MenuEntries = [
    ...always
      .filter((type) => mayAdd(offered, type))
      .map((type) => ({ text: kindOfField(type), onSelect: () => work.startPlacing(type) })),
    "line",
    {
      text: kindOfField("OutputText"),
      why: offered.why,
      entries: (offered.kind?.OutputTexts ?? []).map((name) => ({
        text: name,
        onSelect: () => work.startPlacing("OutputText", name),
      })),
    },
    // Not on every kind, so only once the server says so.
    ...(offered.kind && !mayAdd(offered, "PatImage")
      ? []
      : [{ text: kindOfField("PatImage"), why: offered.why, onSelect: () => work.startPlacing("PatImage") }]),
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
        <ChoiceField
          label="Grid"
          value={work.grid}
          choices={grids.map((value) => ({ value, text: value ? String(value) : "None" }))}
          onChange={work.setGrid}
        />
        {hasLanguages && (
          <CheckField
            label="Change matching fields of other languages too"
            checked={work.alsoOthers}
            readOnly={readOnly}
            onChange={work.setAlsoOthers}
          />
        )}
      </div>
      {work.isPlacing && <Placing work={work} what={kindOfField(work.isPlacing.FieldType).toLowerCase()} />}
      <p role="status" className={styles.told}>
        {work.told}
      </p>
    </>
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
