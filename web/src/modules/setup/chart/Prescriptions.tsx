// SPDX-License-Identifier: AGPL-3.0-or-later
// Rx Setup (FormRxSetup.cs, FormRxCombine.cs, FormRxDefEdit.cs, FormRxAlertEdit.cs): ready-made prescriptions and their alerts.

import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { isPrefOn, type Lists, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { type Screen, useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { CheckField, SwitchField, TextField } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { MarkedBar } from "../../../ui/MarkedBar";
import { PickField } from "../../../ui/PickField";
import { faultText, useListsAgain, useSaid, versionShown } from "../asking";
import { CodeField } from "../clinical/CodeField";
import { changedSince, isLike, useNewest } from "../draft";
import tick from "../lists/Lists.module.css";
import { Rows } from "../lists/Rows";
import { Opened } from "../Opened";
import { RecordPanel } from "../RecordPanel";
import styles from "./Chart.module.css";
import { type Alert, bodyOf, draftOf, mismatches, type RxDef, type RxDraft } from "./rx";

type Practice = Lists<"Prefs" | "DiseaseDefs" | "Medications">;
type AllergyDef = Schemas["AllergyDef"];
const inputs = { Query: { Limit: 1000 } };
const screens: readonly Screen[] = [{ name: "listRxDefs", inputs }];
const setting = "RxHasProc";

export function Prescriptions() {
  const { lists, error, refetch } = useLists("Prefs", "DiseaseDefs", "Medications");
  const answer = useApi("listRxDefs", inputs, { old: { types: ["rxdef.*"] } });
  const allergies = useApi("listAllergyDefs", inputs, { old: { types: ["allergydef.*"] } });
  const { missing, may } = useRights();
  const { open, close } = useSidePanel();
  const erase = useSave("deleteRxDef");
  const merge = useSave("mergeRxDefs");
  const preference = useSave("savePreferences");
  const ask = useAsk();
  const choose = useChoose();
  const said = useSaid();
  const tell = useTell();
  const again = useListsAgain();
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const rows = answer.data?.data.Items;
  const newest = useNewest(rows ?? []);
  const some = (rows ?? []).filter(({ RxDefNum = 0 }) => marked.has(RxDefNum));
  const mark = (key: number) => {
    const next = new Set(marked);
    if (!next.delete(key)) next.add(key);
    setMarked(next);
  };
  /** With its alerts, which the list doesn't show. */
  const versionOf = ({ RxDefNum = 0, ...row }: RxDef) =>
    versionShown<object>(() => askApi("getRxDefWhole", { Path: { RxDefNum } }), row);
  const remove = async (row: RxDef, etag: string | null): Promise<string | null> => {
    const saved = await erase.save({ Path: { RxDefNum: row.RxDefNum ?? 0 } }, { etag, screens });
    return saved.ok ? null : faultText(saved.error);
  };
  const duplicate = () => {
    const [one] = some;
    if (!one || !lists) return;
    // Its alerts aren't copied.
    void open(
      <RxPanel
        key={`like ${one.RxDefNum}`}
        {...{ lists, allergies: allergies.data?.data.Items ?? [] }}
        first={draftOf(one)}
        readOnly={false}
        onClose={close}
      />,
    );
  };
  const combine = async () => {
    const chosen = await choose({
      title: "Combine all these prescriptions into a single prescription?",
      text: "This will remove all other prescriptions leaving you with one. Which one stays?",
      choices: some.map((one) => ({
        value: String(one.RxDefNum),
        label: [one.Drug, one.Sig, one.Disp, `${one.Refills || 0} refills`].filter(Boolean).join(", "),
      })),
    });
    const kept = some.find(({ RxDefNum }) => String(RxDefNum) === chosen);
    if (!kept?.RxDefNum) return;
    const others = some.filter((one) => one !== kept);
    const different = mismatches(kept, others);
    const text = `Mismatched data has been detected between selected prescriptions: ${different.join(", ")}. Would you like to continue combining prescriptions anyway?`;
    if (different.length > 0 && !(await ask({ title: "Mismatched data", text, yes: "Combine", isCareful: true })))
      return;
    const RxDefNumsFrom = others.flatMap(({ RxDefNum }) => RxDefNum ?? []);
    const now = newest();
    if (!some.every((one) => now.some((other) => isLike(other, one))))
      return tell({ kind: "danger", text: changedSince });
    const saved = await merge.save({ Body: { RxDefNumsFrom, RxDefNumInto: kept.RxDefNum } }, { screens });
    if (!saved.ok) return tell({ kind: "danger", text: faultText(saved.error) });
    setMarked(new Set());
    tell({ kind: "done", text: `They are one prescription now: ${kept.Drug}.` });
  };
  const require = async (isOn: boolean) => {
    const ValueOld = prefOf(lists?.Prefs ?? [], setting) || null;
    said(await preference.save({ Body: { Items: [{ PrefName: setting, ValueString: isOn ? "1" : "0", ValueOld }] } }));
    again("Prefs");
  };
  return (
    <>
      <Rows<RxDef, RxDraft>
        title="Rx Setup"
        where="Setup > Chart"
        one="prescription"
        about="Ready-made prescriptions. Tick two or more to combine them."
        rows={lists && allergies.data && rows}
        error={error ?? answer.error ?? allergies.error}
        onRetry={() => {
          refetch();
          void answer.refetch();
          void allergies.refetch();
        }}
        allowed={missing("Setup")}
        rowKey={(row) => row.RxDefNum ?? 0}
        nameOf={(row) => row.Drug ?? ""}
        nameAt={1}
        wordsOf={({ Drug = "", Sig = "", Notes = "" }) => [Drug, Sig, Notes]}
        columns={[
          {
            id: "mark",
            head: "Select",
            width: "4rem",
            kind: "show",
            show: (row) => (
              <input
                type="checkbox"
                className={tick.tick}
                aria-label={`Select ${row.Drug}`}
                checked={marked.has(row.RxDefNum ?? 0)}
                onChange={() => mark(row.RxDefNum ?? 0)}
              />
            ),
          },
          { id: "drug", head: "Drug", kind: "show", show: (row) => row.Drug },
          {
            id: "controlled",
            head: "Controlled",
            kind: "show",
            isExtra: true,
            show: (row) =>
              row.IsControlled && (
                <>
                  <Icon name="check" />
                  <span className="only-read">Controlled</span>
                </>
              ),
          },
          { id: "sig", head: "Sig", kind: "show", show: (row) => row.Sig },
          { id: "disp", head: "Disp", kind: "show", show: (row) => row.Disp },
          { id: "refills", head: "Refills", kind: "show", isExtra: true, show: (row) => row.Refills },
          { id: "notes", head: "Notes", kind: "show", isExtra: "wide", show: (row) => row.Notes },
        ]}
        remove={remove}
        versionOf={versionOf}
        removeText="This does not damage any patient records."
        panelOf={(row, eraseAsked) => {
          if (!lists) return null;
          const own = { lists, allergies: allergies.data?.data.Items ?? [], readOnly: !may("Setup"), onClose: close };
          const key = row?.RxDefNum;
          if (!key) return <RxPanel {...own} first={draftOf({})} />;
          return (
            <Opened
              name="getRxDefWhole"
              inputs={{ Path: { RxDefNum: key } }}
              title="Edit Rx Template"
              about={row.Drug ?? ""}
              onClose={close}
            >
              {(whole, etag) => (
                <RxPanel {...own} first={draftOf(whole, whole.Alerts)} now={{ key, etag, erase: eraseAsked }} />
              )}
            </Opened>
          );
        }}
      >
        {answer.data?.data.Next && <p className={tick.quiet}>These are the first 1000.</p>}
      </Rows>
      {lists && (
        <Card title="Procedures" level={3}>
          <SwitchField
            label="Procedure code required on some prescriptions"
            checked={isPrefOn(lists.Prefs, setting)}
            why={may("Setup") ? undefined : "You may look at it only."}
            onChange={(isOn) => void require(isOn)}
          />
        </Card>
      )}
      {some.length > 0 && (
        <MarkedBar count={some.length} onClear={() => setMarked(new Set())}>
          <Button
            busy={merge.isSaving}
            {...missing("RxMerge")}
            {...(some.length < 2 && { why: "Tick two or more" })}
            onPress={() => void combine()}
          >
            Combine
          </Button>
          <Button {...missing("Setup")} {...(some.length > 1 && { why: "Only one at a time" })} onPress={duplicate}>
            Duplicate
          </Button>
        </MarkedBar>
      )}
    </>
  );
}

function RxPanel({
  lists,
  allergies,
  first,
  now,
  readOnly,
  onClose,
}: {
  lists: Practice;
  allergies: readonly AllergyDef[];
  first: RxDraft;
  /** Without it, a new one. */
  now?: { key: number; etag: string | null; erase: () => Promise<string | null | undefined> };
  readOnly: boolean;
  onClose: () => void;
}) {
  const { save, isSaving } = useSave("saveRxDef");
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const isInUs = (prefOf(lists.Prefs, "LanguageAndRegion") || "en-US").endsWith("US");
  const store = async (draft: RxDraft) => {
    const text =
      "RxNorm was not picked. RxNorm uniquely identifies drugs in the United States and helps you keep your medications organized. RxNorm is used to send information to and from eRx if you are using or plan to use eRx.";
    if (isInUs && draft.RxCui === 0 && !(await ask({ title: "Without an RxNorm?", text, yes: "Save without it" })))
      return undefined;
    // newest: the panel gets what it was opened with, and keeps that
    const saved = await save({ Body: bodyOf(draft, now?.key ?? null) }, { etag: now?.etag ?? null, screens });
    return saved.ok ? null : faultText(saved.error);
  };
  const erase = async () => {
    const wrong = await now?.erase();
    if (wrong === null) onClose();
    else if (wrong) setFault(wrong);
  };
  return (
    <RecordPanel<RxDraft>
      title={now ? "Edit Rx Template" : "Add Rx Template"}
      first={first}
      readOnly={readOnly}
      faultOf={() => null}
      onSave={store}
      isSaving={isSaving}
      onClose={onClose}
      buttons={() =>
        now &&
        !readOnly && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={(draft) => [
        { kind: "text", name: "Drug", label: "Drug", maxLength: 255 },
        {
          kind: "own",
          label: "rxnorm",
          isOff: !isInUs,
          show: (_, set) => (
            <CodeField
              label="RxNorm"
              system="rxnorm"
              value={draft.RxCui ? String(draft.RxCui) : ""}
              readOnly={readOnly}
              onChange={(code) => set({ RxCui: Number(code) || 0 })}
            />
          ),
        },
        { kind: "switch", name: "IsControlled", label: "Controlled Substance" },
        {
          kind: "switch",
          name: "IsProcRequired",
          label: "Is Proc Required",
          isOff: !isPrefOn(lists.Prefs, setting),
        },
        { kind: "note", name: "Sig", label: "Sig", rows: 2 },
        { kind: "text", name: "Disp", label: "Disp", maxLength: 255 },
        { kind: "text", name: "Refills", label: "Refills", maxLength: 30 },
        { kind: "note", name: "PatientInstruction", label: "Patient Instructions", rows: 3 },
        { kind: "note", name: "Notes", label: "Notes (will not show on printout)", rows: 2 },
        {
          kind: "own",
          label: "alerts",
          show: (_, set) => (
            <Alerts {...{ lists, allergies, readOnly }} alerts={draft.alerts} onChange={(alerts) => set({ alerts })} />
          ),
        },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
    </RecordPanel>
  );
}

function Alerts({
  lists,
  allergies,
  alerts,
  readOnly,
  onChange,
}: {
  lists: Practice;
  allergies: readonly AllergyDef[];
  alerts: readonly Alert[];
  readOnly: boolean;
  onChange: (alerts: readonly Alert[]) => void;
}) {
  const choices = {
    DiseaseDefNum: lists.DiseaseDefs.map((one) => ({
      value: one.DiseaseDefNum,
      text: one.DiseaseName,
      isHidden: one.IsHidden,
    })),
    MedicationNum: lists.Medications.map((one) => ({ value: one.MedicationNum, text: one.MedName })),
    AllergyDefNum: allergies.map(({ AllergyDefNum = 0, Description = "", IsHidden = false }) => ({
      value: AllergyDefNum,
      text: Description,
      isHidden: IsHidden,
    })),
  };
  const words = {
    DiseaseDefNum: "If the patient already has this Problem",
    MedicationNum: "If the patient is already taking this medication",
    AllergyDefNum: "If the patient already has this Allergy",
  };
  const put = (alert: Alert, change: Partial<Alert>) =>
    onChange(alerts.map((one) => (one === alert ? { ...one, ...change } : one)));
  const add = (kind: Alert["kind"], of: number | null) => {
    if (of === null) return;
    const key = Math.min(0, ...alerts.map((one) => one.key)) - 1;
    onChange([...alerts, { key, kind, of, NotificationMsg: "", IsHighSignificance: false }]);
  };
  const adder = (kind: Alert["kind"], label: string) => (
    <PickField
      label={label}
      value={null}
      none="Choose one"
      showHidden="Show hidden"
      choices={choices[kind].filter(({ value }) => !alerts.some((one) => one.kind === kind && one.of === value))}
      onChange={(of) => add(kind, of)}
    />
  );
  return (
    <section aria-label="Alerts" className={styles.picked}>
      <h3>Alerts</h3>
      {alerts.map((alert) => {
        const name = choices[alert.kind].find(({ value }) => value === alert.of)?.text ?? "No longer in the list";
        return (
          <fieldset key={alert.key} className={styles.alert} aria-label={name}>
            <p>
              {words[alert.kind]}: <strong>{name}</strong>
            </p>
            <TextField
              label="Custom message, instead of the usual one"
              value={alert.NotificationMsg}
              maxLength={255}
              readOnly={readOnly}
              onChange={(NotificationMsg) => put(alert, { NotificationMsg })}
            />
            <div className={styles.several}>
              <CheckField
                label="Is High Significance"
                checked={alert.IsHighSignificance}
                readOnly={readOnly}
                onChange={(IsHighSignificance) => put(alert, { IsHighSignificance })}
              />
              {!readOnly && (
                <Button kind="subtle" onPress={() => onChange(alerts.filter((one) => one !== alert))}>
                  {`Take ${name} away`}
                </Button>
              )}
            </div>
          </fieldset>
        );
      })}
      {!readOnly && (
        <div className={styles.adders}>
          {adder("DiseaseDefNum", "Add Problem")}
          {adder("MedicationNum", "Add Medication")}
          {adder("AllergyDefNum", "Add Allergy")}
        </div>
      )}
    </section>
  );
}
