// SPDX-License-Identifier: AGPL-3.0-or-later
// The one window before an appointment is broken, sent to the Unscheduled List or deleted. In the Windows app these are up to three.
import { useState } from "react";
import { Button } from "../../../ui/Button";
import { Dialog } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { CheckField, RadioField } from "../../../ui/Field";
import styles from "./act.module.css";
import { type ActLists, Charge, Why } from "./BreakPart";
import { type Breaking, breakingOf, type Kind, type Next, type Subject, startOf, toDo } from "./rules";

export interface ActAnswer {
  breaking: Breaking | null;
  next: Next;
  hasCommlog: boolean;
  keepsNote: boolean;
}

export interface ActAsked {
  one: Subject;
  title: string;
  /** Who, when and where. */
  about: string;
  yes: string;
  isDanger?: boolean;
  /** Empty: it isn't broken, or the practice charts neither. */
  kinds: readonly Kind[];
  kind?: Kind | undefined;
  nexts?: readonly { value: Next; text: string; why?: string }[];
  next?: Next | undefined;
  /** The practice writes a commlog for each broken appointment. */
  hasCommlog?: boolean;
  /** The appointment goes, and its note may stay. */
  note?: string;
}

export function ActQuestion({
  asked,
  lists,
  onAnswer,
}: {
  asked: ActAsked;
  lists: ActLists;
  onAnswer: (answer: ActAnswer | null) => void;
}) {
  const { one, title, about, yes, isDanger = false, kinds, kind, nexts = [], note = "" } = asked;
  const today = useToday();
  const [breaking, setBreaking] = useState(() => breakingOf(kinds, kind));
  const [next, setNext] = useState<Next>(
    () =>
      (nexts.find((each) => !each.why && each.value === asked.next) ?? nexts.find((each) => !each.why))?.value ??
      "Stay",
  );
  const [isCommlog, setCommlog] = useState(true);
  const [isKept, setKept] = useState(true);
  const why = kinds.length > 0 ? toDo(breaking, lists, today) : null;
  return (
    <Dialog
      title={title}
      onClose={() => onAnswer(null)}
      buttons={
        <>
          <Button
            kind={isDanger ? "danger" : "primary"}
            {...(why && { why })}
            onPress={() =>
              onAnswer({
                breaking: kinds.length > 0 ? breaking : null,
                next,
                hasCommlog: asked.hasCommlog === true && isCommlog,
                keepsNote: note !== "" && isKept,
              })
            }
          >
            {yes}
          </Button>
          <Button onPress={() => onAnswer(null)} isFirst={isDanger}>
            Cancel
          </Button>
        </>
      }
    >
      <p>{about}</p>
      {(kinds.length > 0 || nexts.length > 0) && (
        <div className={styles.both}>
          {kinds.length > 0 && <Why kinds={kinds} breaking={breaking} onChange={setBreaking} />}
          {nexts.length > 0 && <RadioField label="Then" value={next} choices={nexts} onChange={setNext} />}
        </div>
      )}
      {kinds.length > 0 && <Charge one={one} lists={lists} breaking={breaking} onChange={setBreaking} />}
      {asked.hasCommlog && <CheckField label="Write a commlog" checked={isCommlog} onChange={setCommlog} />}
      {note && (
        <>
          <CheckField
            label={
              one.AptStatus.startsWith("PtNote") ? "Save patient note in CommLog" : "Save appointment note in CommLog"
            }
            checked={isKept}
            onChange={setKept}
          />
          <p className={styles.quiet}>{startOf(note)}</p>
        </>
      )}
    </Dialog>
  );
}
