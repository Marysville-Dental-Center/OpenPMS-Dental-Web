// SPDX-License-Identifier: AGPL-3.0-or-later
// The tab Movements: how the selected teeth stand, by steps or by numbers.
import { type KeyboardEvent, useMemo, useState } from "react";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { TextField } from "../../../ui/Field";
import styles from "./Marks.module.css";
import { type MarksProps, selectedText, selectFirst } from "./MissingTab";
import {
  allStill,
  applied,
  groups,
  type Marks,
  moved,
  movementsOf,
  readMovement,
  still,
  type Typed,
  type Way,
  ways,
} from "./marks";
import { useToothMarks } from "./useToothMarks";

export function MovementsTab({ PatNum, marks, numbering, teeth }: Omit<MarksProps, "onTeeth">) {
  const { mark, isSaving } = useToothMarks(PatNum);
  const ask = useAsk();
  const stored = useMemo(() => movementsOf(marks, teeth), [marks, teeth]);
  // With other teeth the fields begin anew. When these are moved, only the number that is another now takes the place of what was typed.
  const [typed, setTyped] = useState<Typed>(stored);
  const [given, setGiven] = useState({ teeth, stored });
  if (stored !== given.stored) {
    setGiven({ teeth, stored });
    const isOther = (way: Way) => teeth !== given.teeth || stored[way] !== given.stored[way];
    setTyped({ ...typed, ...Object.fromEntries(ways.filter(isOther).map((way) => [way, stored[way]])) });
  }
  const isWrong = (way: Way) => readMovement(typed[way]) === null;
  const isChanged = ways.some((way) => typed[way].trim() !== stored[way]);
  const noTooth = teeth.length === 0 && { why: selectFirst };
  const why = teeth.length === 0 ? selectFirst : ways.some(isWrong) ? "Please fix errors first." : undefined;
  const run = (what: Marks) => void mark(what);
  const apply = () => run(applied(teeth, typed));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || why || !isChanged || isSaving) return;
    event.preventDefault();
    apply();
  };
  const clearAll = async () => {
    const isYes = await ask({
      title: "Clear all movements",
      text: "Clear all movements on all teeth for this patient?",
      yes: "Clear all",
      isDanger: true,
    });
    if (isYes) run(allStill);
  };
  return (
    <div className={styles.tab}>
      <p className={styles.quiet}>{selectedText(teeth, numbering)}</p>
      <div className={styles.halves}>
        {groups.map((group) => (
          <fieldset key={group.title} className={styles.group}>
            <legend>{group.title}</legend>
            {group.ways.map(({ way, name, step }) => (
              <div key={way} className={styles.way}>
                <span className={styles.who}>{name}</span>
                <Button
                  icon="remove"
                  iconOnly
                  busy={isSaving}
                  onPress={() => run(moved(teeth, way, -step))}
                  {...noTooth}
                >
                  {`${name}, ${step} less`}
                </Button>
                <TextField
                  label={name}
                  labelHidden
                  value={typed[way]}
                  onChange={(text) => setTyped({ ...typed, [way]: text })}
                  onKeyDown={onKeyDown}
                  fault={isWrong(way) ? "Not a number" : null}
                />
                <Button icon="add" iconOnly busy={isSaving} onPress={() => run(moved(teeth, way, step))} {...noTooth}>
                  {`${name}, ${step} more`}
                </Button>
              </div>
            ))}
          </fieldset>
        ))}
      </div>
      <div className={styles.line}>
        <Button
          kind="primary"
          busy={isSaving}
          onPress={apply}
          {...(why ? { why } : !isChanged && { why: "No other number is typed." })}
        >
          Apply
        </Button>
        <span className={styles.quiet}>Clear Movements</span>
        <Button busy={isSaving} onPress={() => run(still(teeth))} {...noTooth}>
          Selected Teeth
        </Button>
        <Button busy={isSaving} onPress={() => void clearAll()}>
          All Teeth
        </Button>
      </div>
    </div>
  );
}
