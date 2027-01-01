// SPDX-License-Identifier: AGPL-3.0-or-later
// The sheet of a screening, opened from its group: once it is saved, the screening is made from it, and what was marked and ticked is entered
// in the patient's chart (FormScreenGroupEdit, Screens.ProcessScreenChart, ScreeningApi).
import { useState } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import type { InAddress } from "../../../app/address";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { useSave } from "../../../app/saving";
import type { Opened } from "./draft";
import { numberIn } from "./numberIn";
import { listOf, withChosen } from "./paper";
import { nameOfTicked, type Ticked } from "./sealants";

/** What the address says of it, in numbers. */
export interface ScreeningOf {
  ScreenGroupNum: number;
  /** The person on the group's list; null for somebody without a name. */
  ScreenPatNum: number | null;
  /** Who does it. */
  ProvNum: number | null;
}
export function screeningIn(address: InAddress): ScreeningOf | null {
  const ScreenGroupNum = numberIn(address.ScreenGroupNum);
  if (!ScreenGroupNum) return null;
  return { ScreenGroupNum, ScreenPatNum: numberIn(address.ScreenPatNum), ProvNum: numberIn(address.ProvNum) };
}

export const groupAddress = ({ ScreenGroupNum }: ScreeningOf): string => `/public-health?group=${ScreenGroupNum}`;
/** The group goes on by itself with whoever comes after this one. */
export const nextAddress = (one: ScreeningOf): string => `${groupAddress(one)}&after=${one.ScreenPatNum ?? "nobody"}`;

/** Of somebody without a name sex and race begin as unknown, whatever the layout has chosen. */
export const asNobody = (opened: Opened): Opened => ({
  ...opened,
  fields: opened.fields.map((one) =>
    one.FieldType === "ComboBox" &&
    ["Gender", "Race/Ethnicity"].includes(one.FieldName) &&
    listOf(one.FieldValue).choices.length > 0
      ? { ...one, FieldValue: withChosen(one.FieldValue, "Unknown") }
      : one,
  ),
});

type Planned = Pick<Schemas["Procedure"], "ProcNum" | "ToothNum" | "Surf">;
const isSamePlace = ({ ToothNum, Surf }: Planned, one: Ticked): boolean =>
  ToothNum === one.ToothNum && (Surf ?? "").toUpperCase() === one.Surf;

interface Refused {
  name: string;
  why: string;
}
/** By the reason, as most often one holds for all. */
export function refusedText(all: readonly Refused[]): string {
  const reasons = [...new Set(all.map(({ why }) => why))];
  return [
    "The screening is saved, but these procedures were not entered in the chart. Enter them there:",
    ...reasons.map((why) => {
      const names = all.filter((one) => one.why === why).map(({ name }) => name);
      return `${names.join(", ")}: ${why}`;
    }),
  ].join("\n");
}
const wordsOf = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text]
    .map((one) => one.replace(/\.$/, ""))
    .filter(Boolean)
    .join(". ");
};

/** What is still to be done for one saved sheet. */
interface Due {
  SheetNum: number;
  PatNum: number | null;
  ticked: readonly Ticked[];
}

export function useScreening(of: ScreeningOf | null) {
  const tell = useTell();
  const make = useSave("saveScreenFromSheet", { record: "the screening" });
  const enter = useSave("createProcedures", { record: "the procedure" });
  const change = useSave("changeProcedureStatuses");
  const [isGoing, setGoing] = useState(false);
  /** The sheet is saved, and its screening isn't: nothing else is done with the sheet before. */
  const [failed, setFailed] = useState<(Due & { why: string }) | null>(null);

  /** Each by itself, so that one that is refused keeps no other out. A planned one is completed where it is, and never planned twice. */
  const chart = async (
    PatNum: number,
    ticked: readonly Ticked[],
    ProvNum: number | null,
  ): Promise<readonly Refused[]> => {
    let planned: Planned[] = [];
    if (ticked.some(({ ToothNum }) => ToothNum)) {
      try {
        const { data } = await ask("listProcedures", { Query: { PatNum, ProcStatus: "TP" } });
        planned = data.Items.toSorted((one, other) => (one.ProcNum ?? 0) - (other.ProcNum ?? 0));
      } catch (error) {
        // Without it a sealant could be planned a second time.
        const why = wordsOf(error);
        return ticked.map((one) => ({ name: nameOfTicked(one), why }));
      }
    }
    const refused: Refused[] = [];
    for (const one of ticked) {
      const { ProcCode, ProcStatus, ToothNum, Surf } = one;
      const there = ToothNum ? planned.find((each) => isSamePlace(each, one)) : undefined;
      if (there && ProcStatus === "TP") continue;
      const own = { ...(ProvNum && { ProvNum }) };
      const answer = there
        ? await change.save({
            Body: { ProcNums: [there.ProcNum ?? 0], ProcStatus: "C", Source: "Screening", ...own },
          })
        : await enter.save({
            Body: {
              PatNum,
              Source: "Screening",
              Entries: [{ ProcCode, ProcStatus, ...own, ...(ToothNum && { ToothNum, Surf }) }],
            },
          });
      if (!answer.ok) refused.push({ name: nameOfTicked(one), why: wordsOf(answer.error) });
      else if (there) planned = planned.filter((each) => each !== there);
      else if (ProcStatus === "TP") planned = [...planned, ...answer.data.Items];
    }
    return refused;
  };

  /** Null as long as the screening isn't there. What the chart refused is told already, and holds nothing up. */
  const finish = async (due: Due): Promise<{ isTold: boolean } | null> => {
    if (!of) return null;
    let isTold = false;
    setGoing(true);
    const { SheetNum, PatNum, ticked } = due;
    const { ScreenPatNum, ProvNum } = of;
    const made = await make.save({ Body: { SheetNum, ...(ScreenPatNum && { ScreenPatNum }) } });
    setFailed(made.ok ? null : { SheetNum, PatNum, ticked, why: wordsOf(made.error) });
    if (made.ok && PatNum !== null && ticked.length > 0) {
      const refused = await chart(PatNum, ticked, ProvNum);
      isTold = refused.length > 0;
      if (isTold) tell({ kind: "danger", text: refusedText(refused) });
    }
    setGoing(false);
    return made.ok ? { isTold } : null;
  };
  return { isGoing, failed, finish, retry: async () => (failed ? finish(failed) : null) };
}
