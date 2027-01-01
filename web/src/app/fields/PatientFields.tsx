// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's own fields of a patient, for every page that shows them: Family, the Ortho Chart.
import type { ReactNode } from "react";
import { ApiError, ask as read } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useAsk } from "../../ui/Dialog";
import { useToday } from "../../ui/dates";
import { changedElsewhere } from "../begun";
import type { ListRows } from "../lists";
import { troubleOf } from "../problems";
import { isInDoubt, type Screen, useSave } from "../saving";
import { changeOf, choicesOf, kindOf } from "./changes";
import { type From, InPlace, InPlaceList, ReadOnly, type Sent } from "./InPlace";

type Def = ListRows["PatFieldDefs"];

export interface PatientFieldRow {
  key: string;
  name: string;
  /** Without one it is a field that the practice has renamed or removed: there is nothing to change any more. */
  def: Def | undefined;
  /** As one reads it. */
  shown: string;
  /** Where it is only read, and looks like more than its text. */
  look?: ReactNode;
}

interface Shared {
  PatNum: number;
  /** What the patient has. */
  stored: readonly Schemas["PatField"][];
  /** The list PatFieldPickItems. */
  items: readonly ListRows["PatFieldPickItems"][];
  /** The version of a field, where the page's read has it. Otherwise it is looked up before a save, and has to be what is shown here. */
  etagOf?: (PatFieldNum: number) => string | undefined;
  /** What is read again with the save. */
  screens: readonly Screen[];
  /** Somebody else has changed it: what stands here is old. */
  onOld: () => void;
}

export function PatientFields({ rows, ...shared }: Shared & { rows: readonly PatientFieldRow[] }) {
  return (
    <InPlaceList hasHint={rows.some(({ def }) => def && kindOf(def))}>
      {rows.map(({ key, name, def, shown, look }) =>
        def && kindOf(def) ? (
          <Row key={key} def={def} shown={shown} {...shared} />
        ) : (
          <ReadOnly key={key} name={name}>
            {look ?? shown}
          </ReadOnly>
        ),
      )}
    </InPlaceList>
  );
}

function Row({ def, shown, PatNum, stored, items, etagOf, screens, onOld }: Shared & { def: Def; shown: string }) {
  const today = useToday();
  const ask = useAsk();
  // Each field is a save of its own: a date beside it that can't be read keeps nothing back.
  const create = useSave("createPatField", { isAside: true });
  const update = useSave("updatePatField", { isAside: true });
  const remove = useSave("deletePatField");
  const own = stored.find((one) => one.FieldName === def.FieldName);
  const before = own?.FieldValue ?? "";
  const version = { own, etag: own?.PatFieldNum && etagOf?.(own.PatFieldNum) };

  const versionOf = async (PatFieldNum: number, begun: From<typeof version>) => {
    if (etagOf) return begun.version.etag || undefined;
    const { data, etag } = await read("getPatField", { Path: { PatFieldNum } });
    return (data.FieldValue ?? "") === begun.before ? (etag ?? undefined) : null;
  };
  const onSend = async (typed: string, begun: From<typeof version>): Promise<Sent> => {
    const change = changeOf(def, { PatNum, stored: begun.version.own, typed }, items, today);
    if (change.kind === "none") return { done: true } as const;
    if (change.kind === "fault") return { done: false, fault: change.fault };
    if (change.asks && !(await ask({ title: "Hidden value", text: change.asks, yes: "Continue" })))
      return { done: false };
    const old = (error: unknown) => {
      const { title, text } = troubleOf(error);
      // What a colleague has made of it stands beside what one typed.
      const isOld = error instanceof ApiError && [404, 409, 412].includes(error.status);
      if (isInDoubt(error) || isOld) onOld();
      return { done: false, fault: [title, text].filter(Boolean).join(". "), error } as const;
    };
    if (change.kind === "create") {
      // There was none when one began, and a colleague has entered one.
      if (own) return old(changedElsewhere);
      const saved = await create.save({ Body: change.body }, { screens });
      return saved.ok ? ({ done: true } as const) : old(saved.error);
    }
    const Path = { PatFieldNum: change.PatFieldNum };
    let etag: string | null | undefined;
    try {
      etag = await versionOf(change.PatFieldNum, begun);
    } catch (error) {
      return old(error);
    }
    if (etag === null) {
      return old(changedElsewhere);
    }
    const saved =
      change.kind === "update"
        ? await update.save({ Path, Body: change.body }, { etag, screens })
        : await remove.save({ Path }, { etag, screens });
    return saved.ok ? ({ done: true } as const) : old(saved.error);
  };
  return (
    <InPlace
      name={def.FieldName ?? ""}
      type={kindOf(def) ?? "Text"}
      before={before}
      version={version}
      shown={shown}
      choices={choicesOf(def.PatFieldDefNum, before, items).map((one) => one.Name ?? "")}
      isSaving={create.isSaving || update.isSaving || remove.isSaving}
      onSend={onSend}
    />
  );
}
