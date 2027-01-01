// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's eForms (FrmEFormDefs): add, copy, and when each is due. What one of them is, its panel says.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ask as read } from "../../../api/client";
import { useApi } from "../../../app/data";
import { keep } from "../../../app/exports";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { type Saved, useSave } from "../../../app/saving";
import { faultText, useListsAgain } from "../asking";
import { Rows } from "../lists/Rows";
import { RecordPanel } from "../RecordPanel";
import styles from "./EForms.module.css";
import {
  addressOf,
  blank,
  copyOf,
  type Def,
  dueTexts,
  type FormType,
  inOrder,
  nameFault,
  nameOf,
  typeName,
  types,
} from "./eforms";
import { ForAll } from "./ForAll";
import { FormPanel } from "./FormPanel";
import { toXml } from "./file";
import { useImport } from "./useImport";

const where = "Setup > Forms and Notes";

export function EForms() {
  const { lists, error, refetch } = useLists("EFormDefs", "AppointmentTypes");
  const { missing } = useRights();
  const copying = useCopy();
  const { history } = useRouter();
  const importing = useImport(missing("Setup"));
  const tell = useTell();
  const write = async (def: Def) => {
    try {
      const { data } = await read("getEFormDefWhole", { Path: { EFormDefNum: def.EFormDefNum } });
      keep(`${nameOf(def)}.xml`, toXml(data), "application/xml", { isBare: true });
    } catch (error) {
      tell({ kind: "danger", text: faultText(error) });
    }
  };
  const rows = useMemo(() => lists && inOrder(lists.EFormDefs), [lists]);
  // A server without rules, or one that doesn't give them, has the list all the same.
  const rules = useApi("listFormsRules", { Query: { Limit: 1000 } }, { old: { types: ["forms.rule.*"] } });
  const due = useMemo(() => {
    const all = rules.data?.data.Items;
    const visitName = (number: number) =>
      lists?.AppointmentTypes.find((one) => one.AppointmentTypeNum === number)?.AppointmentTypeName ??
      `appointment type ${number}`;
    return (def: Def) => all && dueTexts(all, def.EFormDefNum, visitName);
  }, [rules.data, lists]);
  return (
    <>
      <Rows<Def, Def>
        title="eForms"
        where={where}
        one="eForm"
        about="Forms that patients fill on a screen. Forms that are filled stay as they are, whatever is changed here; those that patients have begun in their own app change with it. Edit opens one: what it asks, what stands where, and when it shows. Labels with a look of their own, lists and insurance are changed in the Windows app, which also adds the forms that come with the program."
        rows={rows}
        error={error}
        onRetry={refetch}
        allowed={missing("Setup")}
        actions={importing.button}
        sieve={importing.note && <div className={styles.note}>{importing.note}</div>}
        rowKey={({ EFormDefNum }) => EFormDefNum}
        nameOf={nameOf}
        wordsOf={({ Description, FormType }) => [Description, typeName(FormType)]}
        columns={[
          { id: "name", head: "Description", kind: "show", show: nameOf },
          { id: "type", head: "Type", width: "10rem", kind: "show", show: ({ FormType }) => typeName(FormType) },
          { id: "due", head: "Due when", kind: "show", isExtra: true, show: (def) => due(def)?.join("; ") },
        ]}
        menuOf={(def) => [
          { text: "Edit", onSelect: () => history.push(addressOf(def.EFormDefNum)) },
          {
            text: "Copy",
            ...(copying.isCopying && { why: "Another one is copied right now." }),
            ...missing("Setup"),
            onSelect: () => void copying.copy(def),
          },
          { text: "Export", onSelect: () => void write(def) },
        ]}
        panelOf={(def) =>
          def ? <FormPanel def={def} due={due(def)} isDueUnread={Boolean(rules.error)} {...copying} /> : <NewForm />
        }
      />
      <ForAll />
    </>
  );
}

function NewForm() {
  const { save, isSaving } = useSave("saveEFormDef");
  const { close } = useSidePanel();
  const again = useListsAgain();
  return (
    <RecordPanel<{ Description: string; FormType: FormType }>
      title="Add eForm"
      about="A blank one. Its questions are added on its page."
      first={{ Description: "", FormType: "PatientForm" }}
      fields={() => [
        { kind: "text", name: "Description", label: "Description", required: true, letters: 40 },
        {
          kind: "choice",
          name: "FormType",
          label: "Type",
          hint: "It changes nothing so far",
          choices: Object.entries(types).map(([value, text]) => ({ value, text })),
        },
      ]}
      faultOf={({ Description }) => nameFault(Description)}
      isSaving={isSaving}
      onSave={async ({ Description, FormType }) => {
        const saved = await save({ Body: blank(Description.trim(), FormType) });
        if (!saved.ok) return faultText(saved.error);
        again("EFormDefs", "EFormFieldDefs");
        return null;
      }}
      onClose={close}
    />
  );
}

export interface Copying {
  copy: (def: Def) => Promise<boolean>;
  isCopying: boolean;
}

/** It lives with the page: when an answer was lost, the same copy is asked for again and no third one is made. */
function useCopy(): Copying {
  const { save, isSaving } = useSave("saveEFormDef");
  const [isReading, setReading] = useState(false);
  const again = useListsAgain();
  const tell = useTell();
  return {
    copy: async (def) => {
      setReading(true);
      let saved: Saved<"saveEFormDef">;
      try {
        const { data } = await read("getEFormDefWhole", { Path: { EFormDefNum: def.EFormDefNum } });
        saved = await save({ Body: copyOf(data) });
      } catch (error) {
        saved = { ok: false, error };
      }
      setReading(false);
      if (!saved.ok) {
        tell({ kind: "danger", text: faultText(saved.error) });
        return false;
      }
      again("EFormDefs", "EFormFieldDefs");
      tell({ kind: "done", text: `${nameOf(def)} is copied as ${nameOf(saved.data.EFormDef)}.` });
      return true;
    },
    isCopying: isSaving || isReading,
  };
}
