// SPDX-License-Identifier: AGPL-3.0-or-later
// One person's screening (FormScreenEdit). Many are entered one after the other, so a new one can be saved and followed by the next person's.
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError, ask as readNow } from "../../api/client";
import { useApi } from "../../app/data";
import { useForm } from "../../app/form";
import { NotRead } from "../../app/NotRead";
import { useTell } from "../../app/notice";
import { nameOf } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { useToday } from "../../ui/dates";
import { ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import styles from "./Screenings.module.css";
import {
  bodyOf,
  choicesOf,
  type Draft,
  draftOf,
  faultsOf,
  findings,
  gradeWords,
  type Person,
  raceWords,
  sexWords,
  urgencyWords,
} from "./screening";

const yesNo = [
  { value: "Unknown", text: "Unknown" },
  { value: "Yes", text: "Yes" },
  { value: "No", text: "No" },
] as const;

export interface Turn {
  /** Null: somebody who isn't on the list, without a name. */
  person: Person | null;
  order: number;
  /** From the one before: a class has one grade, and about one age. */
  GradeLevel: Draft["GradeLevel"];
  Age: string;
}
interface Common {
  ScreenGroupNum: number;
  /** A medical practice has none of the findings on teeth. */
  hasTeeth: boolean;
  onClose: () => void;
}

/** New ones, one after the other. `next`: whose turn it is after this one; null: nobody's. */
export function NewScreenings({
  first,
  next,
  ...common
}: Common & { first: Turn; next: (turn: Turn, saved: Draft) => Turn | null }) {
  const [turn, setTurn] = useState(first);
  const PatNum = turn.person?.PatNum ?? null;
  const patient = useApi("getPatient", { Path: { PatNum: PatNum ?? 0 } }, { isOn: PatNum !== null });
  const key = `${turn.order} ${turn.person?.ScreenPatNum ?? ""}`;
  if (PatNum !== null && !patient.data && !patient.error)
    return (
      <Panel title="New Screening" onClose={common.onClose}>
        <Loading />
      </Panel>
    );
  const known = PatNum === null ? undefined : patient.data?.data;
  const stored = {
    fields: draftOf({
      ScreenGroupOrder: turn.order,
      GradeLevel: known ? (known.GradeLevel ?? "Unknown") : turn.GradeLevel,
      Gender: known?.Gender ?? "Unknown",
      Urgency: known?.Urgency ?? "Unknown",
      Age: turn.person ? 0 : Number(turn.Age),
    }),
    etag: undefined,
  };
  return (
    <One
      key={key}
      {...common}
      num={null}
      person={turn.person}
      stored={stored}
      hint={
        PatNum !== null && !known
          ? `Sex, grade and urgency couldn't be taken from the patient: ${troubleOf(patient.error).title}`
          : undefined
      }
      onSaved={(draft) => {
        const following = next(turn, draft);
        if (following) setTurn(following);
        return following !== null;
      }}
    />
  );
}

export function StoredScreening({ num, person, ...common }: Common & { num: number; person: Person | null }) {
  const answer = useApi("getScreen", { Path: { ScreenNum: num } }, { old: { types: ["screen.*"] } });
  if (!answer.data)
    return (
      <Panel title="Screening" onClose={common.onClose}>
        {answer.error ? <NotRead error={answer.error} onRetry={() => void answer.refetch()} /> : <Loading />}
      </Panel>
    );
  return (
    <One
      {...common}
      num={num}
      person={person}
      stored={{ fields: draftOf(answer.data.data), etag: answer.data.etag ?? undefined }}
    />
  );
}

function One({
  ScreenGroupNum,
  hasTeeth,
  num,
  person,
  stored,
  hint,
  onSaved,
  onClose,
}: Common & {
  num: number | null;
  person: Person | null;
  stored: { fields: Draft; etag: string | undefined };
  hint?: string | undefined;
  /** Whether somebody follows. */
  onSaved?: (draft: Draft) => boolean;
}) {
  const memory = useQueryClient();
  const ask = useAsk();
  const tell = useTell();
  const today = useToday();
  const creating = useSave("createScreen", { record: "the screening" });
  const updating = useSave("updateScreen");
  const deleting = useSave("deleteScreen");
  const form = useForm<Draft>({
    stored,
    isNew: num === null,
    check: (mine) => faultsOf(mine, today),
    send: (mine, changes, etag) => {
      if (num !== null)
        return updating.save({ Path: { ScreenNum: num }, Body: bodyOf(changes, mine, today) }, { etag });
      const { Birthdate = null, Age = 0, ...rest } = bodyOf(mine, mine, today);
      return creating.save({
        Body: {
          ...rest,
          ScreenGroupNum,
          ...(person
            ? { ScreenPatNum: person.ScreenPatNum ?? null, BirthdateFromPatient: true, ...(mine.Age.trim() && { Age }) }
            : { Birthdate, Age }),
        },
      });
    },
    readAgain: async () => {
      if (num === null) return undefined;
      try {
        const now = await readNow("getScreen", { Path: { ScreenNum: num } });
        return { fields: draftOf(now.data), etag: now.etag ?? undefined };
      } catch (error) {
        return error instanceof ApiError && error.status === 404 ? null : undefined;
      }
    },
  });
  const { mine, take, faults } = form;
  const refresh = () => {
    for (const name of ["getScreenGroupEdit", "getScreen"]) void memory.invalidateQueries({ queryKey: [name] });
  };
  const save = async () => {
    const isSaved = await form.save();
    refresh();
    return isSaved;
  };
  const saveAndNext = async () => {
    if (!(await save())) return;
    if (!onSaved?.(mine)) {
      tell({ kind: "done", text: "Saved. Everybody who is allowed is screened." });
      onClose();
    }
  };
  const remove = async () => {
    const isSure = await ask({
      title: "Delete this screening?",
      text: "Are you sure you want to delete this screening?",
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure || num === null) return;
    const isGone = await form.sendWith((_, etag) => deleting.save({ Path: { ScreenNum: num } }, { etag }), {
      isAnyway: true,
    });
    refresh();
    if (isGone) onClose();
  };
  return (
    <Panel
      title={num === null ? "New Screening" : "Screening"}
      about={person ? whoOf(person) : "Anonymous"}
      message={
        form.trouble ? <Bar kind="danger">{form.trouble}</Bar> : hint ? <Bar kind="warning">{hint}</Bar> : undefined
      }
      isUnsaved={form.isUnsaved}
      isSaving={form.isSaving}
      onSave={save}
      buttons={
        num === null ? (
          <Button busy={form.isSaving} onPress={() => void saveAndNext()}>
            Save and Next
          </Button>
        ) : (
          <Button kind="danger" busy={form.isSaving} onPress={() => void remove()}>
            Delete
          </Button>
        )
      }
      onClose={onClose}
    >
      <Fields>
        <TextField
          label="Order"
          letters={4}
          inputMode="numeric"
          value={mine.ScreenGroupOrder}
          fault={faults.ScreenGroupOrder}
          onChange={take("ScreenGroupOrder")}
        />
        <ChoiceField
          label="Grade Level"
          value={mine.GradeLevel}
          choices={choicesOf(gradeWords)}
          onChange={take("GradeLevel")}
        />
        {!person && (
          <DateField
            label="Birthdate"
            value={mine.Birthdate}
            fault={faults.Birthdate}
            onChange={(day, fault) => {
              take("Birthdate")(day, fault);
              // The age of the one before isn't this one's: the birth date says it.
              if (day && num === null && mine.Age === stored.fields.Age) form.set({ Age: "" });
            }}
          />
        )}
        <TextField
          label="Age"
          letters={4}
          inputMode="numeric"
          value={mine.Age}
          fault={faults.Age}
          hint="Empty: from the birth date"
          onChange={take("Age")}
        />
        <ChoiceField label="Sex" value={mine.Gender} choices={choicesOf(sexWords)} onChange={take("Gender")} />
        <ChoiceField
          label="Race/Ethnicity"
          value={mine.RaceOld}
          choices={choicesOf(raceWords)}
          onChange={take("RaceOld")}
        />
        <ChoiceField
          label="Urgency"
          value={mine.Urgency}
          choices={choicesOf(urgencyWords)}
          onChange={take("Urgency")}
        />
      </Fields>
      {hasTeeth && (
        <Section title="Findings">
          <Fields>
            {findings.map(([field, name]) => (
              <ChoiceField key={field} label={name} value={mine[field]} choices={yesNo} onChange={take(field)} />
            ))}
          </Fields>
        </Section>
      )}
      <NoteField label="Comments" fault={faults.Comments} value={mine.Comments} onChange={take("Comments")} />
      {person && <p className={styles.quiet}>The birth date comes from the patient.</p>}
    </Panel>
  );
}

export const whoOf = ({ Name, Withheld }: Person): string =>
  Name ? nameOf(Name) : Withheld ? "A patient of another clinic" : "A patient who is gone";
