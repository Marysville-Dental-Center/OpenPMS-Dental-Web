// SPDX-License-Identifier: AGPL-3.0-or-later
// One of the practice's eForms: its name, what it is, and when it is due, which one sees before it is deleted.
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { Section } from "../../../ui/Panel";
import { Loading, Unread } from "../../../ui/States";
import { faultText, useListsAgain, useSaid } from "../asking";
import { RecordPanel } from "../RecordPanel";
import { languageName } from "../sheets/sheets";
import styles from "./EForms.module.css";
import { addressOf, type Def, holdingText, languagesOf, nameFault, nameOf, pagesOf, renamed, typeName } from "./eforms";
import type { Copying } from "./FormList";

const changedMeanwhile = "Someone else has changed this just now. Close it, look at it, and change it again.";
const space = (units: number | undefined) => (units === undefined || units < 0 ? "The practice's own" : String(units));

export function FormPanel({
  def,
  due,
  isDueUnread,
  copy,
  isCopying,
}: { def: Def; due: readonly string[] | undefined; isDueUnread: boolean } & Copying) {
  const { EFormDefNum } = def;
  const Path = { EFormDefNum };
  const whole = useApi("getEFormDefWhole", { Path }, { old: { types: ["eformdef.*", "eformfielddef.*"] } });
  const naming = useSave("saveEFormDef");
  const erasing = useSave("deleteEFormDef");
  const { missing, may } = useRights();
  const { close } = useSidePanel();
  const { history } = useRouter();
  const again = useListsAgain();
  const said = useSaid();
  const ask = useAsk();
  const [fault, setFault] = useState("");

  const rename = async (name: string): Promise<string | null> => {
    setFault("");
    if (name === def.Description) return null;
    try {
      const { data, etag } = await read("getEFormDefWhole", { Path });
      const now = data.EFormDef.Description;
      // The answer to the last try was lost, but the name is there.
      if (now !== name) {
        if (now !== def.Description) return changedMeanwhile;
        const saved = await naming.save({ Body: renamed(data, name) }, { etag });
        if (!saved.ok) return faultText(saved.error);
      }
    } catch (error) {
      return faultText(error);
    }
    again("EFormDefs");
    return null;
  };

  const remove = async () => {
    setFault("");
    const text = `${nameOf(def)}, with all its questions in every language. It can't be brought back. Forms that were filled from it stay as they are, but those that patients have begun in their own app are laid out by it.`;
    if (!(await ask({ title: "Delete this eForm?", text, yes: "Delete", isDanger: true }))) return;
    // As it is now: a colleague's newer questions aren't deleted unseen, as the panel shows each change by itself.
    const saved = await erasing.save({ Path }, { etag: whole.data?.etag ?? null });
    if (saved.ok) {
      again("EFormDefs", "EFormFieldDefs");
      said(saved, `${nameOf(def)} is deleted.`);
      close();
    } else {
      const { error } = saved;
      const UsedBy = error instanceof ApiError && error.code === "in_use" ? error.problem.UsedBy : undefined;
      setFault(Array.isArray(UsedBy) ? holdingText(UsedBy.map(String)) : faultText(error));
      void whole.refetch();
    }
  };

  const found = whole.data?.data;
  const needs = missing("Setup");
  const why = due?.length ? "A rule makes it due. Change that rule first." : found ? undefined : "It is still read.";
  return (
    <RecordPanel<{ Description: string }>
      title="eForm"
      about={typeName(def.FormType)}
      first={{ Description: def.Description }}
      readOnly={!may("Setup")}
      fields={() => [{ kind: "text", name: "Description", label: "Description", required: true, letters: 40 }]}
      faultOf={({ Description }) => nameFault(Description)}
      onSave={({ Description }) => rename(Description.trim())}
      isSaving={naming.isSaving}
      onClose={close}
      buttons={(isChanged) => {
        const first = isChanged ? { why: "Save or cancel the new description first." } : {};
        return (
          <>
            <Button
              {...first}
              onPress={() => {
                close();
                history.push(addressOf(EFormDefNum));
              }}
            >
              Edit
            </Button>
            <Button {...first} {...needs} busy={isCopying} onPress={() => void copy(def).then((is) => is && close())}>
              Copy
            </Button>
            <Button
              kind="danger"
              {...first}
              {...(why && { why })}
              {...needs}
              busy={erasing.isSaving}
              onPress={() => void remove()}
            >
              Delete
            </Button>
          </>
        );
      }}
    >
      {fault && <p role="alert">{fault}</p>}
      {found ? (
        <Facts
          facts={[
            { name: "Pages", value: String(pagesOf(found)) },
            { name: "Fields", value: String(found.Fields.filter((one) => one.FieldType !== "PageBreak").length) },
            { name: "Languages", value: ["Default", ...languagesOf(found).map(languageName)].join(", ") },
            { name: "Max Width", value: String(found.EFormDef.MaxWidth ?? "") },
            { name: "Labels Bold", value: found.EFormDef.ShowLabelsBold ? "Yes" : "No" },
            { name: "Space Below", value: space(found.EFormDef.SpaceBelowEachField) },
            { name: "Space to Right", value: space(found.EFormDef.SpaceToRightEachField) },
          ]}
        />
      ) : whole.error ? (
        <Unread onRetry={() => void whole.refetch()} />
      ) : (
        <Loading />
      )}
      <Section title="Due when">
        {due?.length ? (
          <ul className={styles.rules}>
            {due.map((text, at) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: two rules can read the same
              <li key={at}>{text}</li>
            ))}
          </ul>
        ) : (
          <p>
            {due ? "No rule makes it due." : isDueUnread ? "The rules couldn't be read." : "The rules are still read."}
          </p>
        )}
      </Section>
    </RecordPanel>
  );
}
