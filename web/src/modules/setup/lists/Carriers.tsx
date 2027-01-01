// SPDX-License-Identifier: AGPL-3.0-or-later
// Insurance carriers (FormCarriers.cs, FormCarrierEdit.cs, FormCarrierCombine.cs).
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { defsOf, isPrefOn, type Lists, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { type Screen, useSave } from "../../../app/saving";
import { useSettled } from "../../../app/usePatientSearch";
import { Button } from "../../../ui/Button";
import { useAsk, useChoose } from "../../../ui/Dialog";
import { CheckField, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { MarkedBar } from "../../../ui/MarkedBar";
import { faultText, useListsAgain } from "../asking";
import { codeOf } from "../codes";
import { Opened } from "../Opened";
import { RecordPanel } from "../RecordPanel";
import { type Carrier, carrierFault, changeOf, type Draft, draftOf, mismatches, preAuthOf } from "./carrier";
import styles from "./Lists.module.css";
import { Rows } from "./Rows";

type Shown = Schemas["CarrierShown"];
type Practice = Lists<"Defs" | "Prefs" | "ProcedureCodes">;

const start = { CarrierName: "", Phone: "", ElectID: "", WithHidden: false };

export function Carriers() {
  const { lists, error, refetch } = useLists("Defs", "Prefs", "ProcedureCodes");
  const { missing, may } = useRights();
  const { close } = useSidePanel();
  const [sieve, setSieve] = useState(start);
  const settled = useSettled(sieve);
  const inputs = {
    Query: {
      Limit: 1000,
      ...Object.fromEntries(Object.entries(settled).filter(([, value]) => value)),
    },
  };
  const answer = useApi("listCarriersShown", inputs, { keepsLast: true });
  const screens: readonly Screen[] = [{ name: "listCarriersShown", inputs }];
  const erase = useSave("deleteCarrier");
  const combine = useSave("combineCarriers");
  const again = useListsAgain();
  const ask = useAsk();
  const choose = useChoose();
  const tell = useTell();
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const rows = answer.data?.data.Items;
  const some = (rows ?? []).filter(({ CarrierNum }) => marked.has(CarrierNum));
  const set = (change: Partial<typeof start>) => setSieve({ ...sieve, ...change });
  const mark = (key: number) => {
    const next = new Set(marked);
    if (!next.delete(key)) next.add(key);
    setMarked(next);
  };
  const remove = async (row: Shown): Promise<string | null> => {
    const saved = await erase.save({ Path: { CarrierNum: row.CarrierNum } }, { etag: row.ETag, screens });
    again("Carriers");
    return saved.ok ? null : faultText(saved.error);
  };
  const join = async () => {
    const chosen = await choose({
      title: "Combine all these carriers into a single carrier?",
      text: "This will affect all patients using these carriers, and it can't be undone. Which one stays?",
      choices: some.map((one) => ({
        value: String(one.CarrierNum),
        label: [one.CarrierName, one.Phone, one.Address, one.City, one.ElectID].filter(Boolean).join(", "),
      })),
    });
    const kept = some.find(({ CarrierNum }) => String(CarrierNum) === chosen);
    if (!kept) return;
    const Path = { CarrierNum: kept.CarrierNum };
    const read = (one: Shown) => askApi("getCarrier", { Path: { CarrierNum: one.CarrierNum } });
    try {
      const whole = (await Promise.all([kept, ...some.filter((one) => one !== kept)].map(read))).map(
        ({ data }) => data,
      );
      const [first, ...others] = whole as Carrier[];
      const different = first ? mismatches(first, others) : [];
      const text = `These differ between the selected carriers: ${different.join(", ")}. What ${kept.CarrierName} has stays. Would you like to continue combining carriers anyway?`;
      if (different.length > 0 && !(await ask({ title: "Mismatched data", text, yes: "Combine", isCareful: true })))
        return;
    } catch (error) {
      return tell({ kind: "danger", text: `${faultText(error)}. Somebody may have combined or deleted one of them.` });
    }
    const saved = await combine.save(
      { Path, Body: { CarrierNums: some.filter((one) => one !== kept).map((one) => one.CarrierNum) } },
      { screens },
    );
    again("Carriers");
    if (!saved.ok) return tell({ kind: "danger", text: faultText(saved.error) });
    setMarked(new Set());
    const left = saved.data.Refused.map(({ CarrierNum, Reason }) => {
      const name = some.find((one) => one.CarrierNum === CarrierNum)?.CarrierName ?? CarrierNum;
      return `${name} is still there: ${Reason}`;
    });
    const done = `They are one carrier now: ${kept.CarrierName}. ${saved.data.PlansMoved} plans have another carrier.`;
    tell({ kind: left.length > 0 ? "danger" : "done", text: [done, ...left].join(" ") });
  };
  return (
    <>
      <Rows<Shown, Draft>
        title="Insurance Carriers"
        one="carrier"
        rows={lists && rows}
        count={answer.data?.data.Count}
        error={error ?? answer.error}
        onRetry={() => {
          refetch();
          void answer.refetch();
        }}
        allowed={missing("CarrierCreate")}
        allowedDelete={missing("CarrierEdit")}
        rowKey={(row) => row.CarrierNum}
        nameOf={(row) => row.CarrierName}
        nameAt={1}
        isQuiet={(row) => row.IsHidden}
        columns={[
          {
            id: "mark",
            head: "Select",
            width: "4rem",
            kind: "show",
            show: (row) => (
              <input
                type="checkbox"
                className={styles.tick}
                aria-label={`Select ${row.CarrierName}`}
                checked={marked.has(row.CarrierNum)}
                onChange={() => mark(row.CarrierNum)}
              />
            ),
          },
          { id: "name", head: "Carrier Name", kind: "show", show: (row) => row.CarrierName },
          {
            id: "phone",
            head: "Phone",
            kind: "show",
            show: (row) => <span className={styles.phone}>{row.Phone}</span>,
          },
          { id: "address", head: "Address", kind: "show", isExtra: "wide", show: (row) => row.Address },
          { id: "city", head: "City", kind: "show", isExtra: true, show: (row) => row.City },
          { id: "state", head: "ST", kind: "show", isExtra: true, show: (row) => row.State },
          { id: "zip", head: "Zip", kind: "show", isExtra: "wide", show: (row) => row.Zip },
          {
            id: "elect",
            head: "ElectID",
            kind: "show",
            show: (row) => row.ElectID || (!row.IsHidden && <Mark kind="attention">missing</Mark>),
          },
          { id: "plans", head: "Plans", kind: "show", show: (row) => row.PlanCount },
          ...(settled.WithHidden
            ? ([
                {
                  id: "hidden",
                  head: "Hidden",
                  kind: "show",
                  show: (row: Shown) => row.IsHidden && <Mark>Hidden</Mark>,
                },
              ] as const)
            : []),
        ]}
        sieve={
          <>
            <TextField
              label="Carrier"
              type="search"
              letters={20}
              value={sieve.CarrierName}
              onChange={(CarrierName) => set({ CarrierName })}
            />
            <TextField
              label="Phone"
              type="search"
              letters={12}
              value={sieve.Phone}
              onChange={(Phone) => set({ Phone })}
            />
            <TextField
              label="ElectID"
              type="search"
              letters={9}
              value={sieve.ElectID}
              onChange={(ElectID) => set({ ElectID })}
            />
            <CheckField label="Show Hidden" checked={sieve.WithHidden} onChange={(WithHidden) => set({ WithHidden })} />
          </>
        }
        remove={remove}
        removeText="Not while an insurance plan uses it, or the history of sent claims names it. Then it can be hidden instead."
        panelOf={(row, removeAsked) => {
          if (!lists) return null;
          const own = { lists, screens, onClose: close };
          if (!row)
            return (
              <CarrierPanel
                {...own}
                first={draftOf({ CarrierName: sieve.CarrierName, Phone: sieve.Phone })}
                readOnly={false}
                onAdded={({ CarrierName, Phone }) => setSieve({ ...start, CarrierName, Phone })}
              />
            );
          const at = { Path: { CarrierNum: row.CarrierNum } };
          return (
            <Opened name="getCarrier" inputs={at} title="Edit Carrier" about={row.CarrierName} onClose={close}>
              {(whole, etag) => (
                <CarrierPanel
                  {...own}
                  carrier={whole as Carrier}
                  etag={etag}
                  first={draftOf(whole as Carrier)}
                  readOnly={!may("CarrierEdit")}
                  remove={removeAsked}
                />
              )}
            </Opened>
          );
        }}
      >
        {answer.data?.data.Next && <p>There are more. Type a part of the name or the phone number.</p>}
      </Rows>
      {some.length > 0 && (
        <MarkedBar count={some.length} onClear={() => setMarked(new Set())}>
          <Button
            kind="primary"
            busy={combine.isSaving}
            {...(some.length < 2 ? { why: "Select two or more." } : missing("InsCarrierCombine"))}
            onPress={() => void join()}
          >
            Combine
          </Button>
        </MarkedBar>
      )}
    </>
  );
}

const sending = [
  { value: "SendElect", text: "Send Claims Electronically" },
  { value: "NoSendElect", text: "Don't Send Claims Electronically" },
  { value: "NoSendSecondaryElect", text: "Don't Send Secondary Claims Electronically" },
];
const paidAt = [
  { value: "Default", text: "Default" },
  { value: "ClaimLevel", text: "Claim Level" },
  { value: "ProcedureLevel", text: "Procedure Level" },
  { value: "Both", text: "Both" },
];
const automation = [
  { value: "UseGlobal", text: "Use Global Preference" },
  { value: "ReviewAll", text: "Review All" },
  { value: "SemiAutomatic", text: "Semi-automatic" },
  { value: "FullyAutomatic", text: "Fully-automatic" },
];

function CarrierPanel({
  carrier,
  etag = null,
  first,
  lists,
  screens,
  readOnly,
  remove,
  onAdded,
  onClose,
}: {
  carrier?: Carrier;
  etag?: string | null;
  first: Draft;
  lists: Practice;
  screens: readonly Screen[];
  readOnly: boolean;
  remove?: () => Promise<string | null | undefined>;
  onAdded?: (carrier: Draft) => void;
  onClose: () => void;
}) {
  const create = useSave("createCarrier");
  const update = useSave("updateCarrier");
  const again = useListsAgain();
  const ask = useAsk();
  const [fault, setFault] = useState<string | null>(null);
  const groups = defsOf(lists.Defs, "CarrierGroupNames").map(({ DefNum, ItemName }) => ({
    value: DefNum,
    text: ItemName,
  }));
  const isConsolidated = isPrefOn(lists.Prefs, "OrthoInsPayConsolidated") ? "On" : "Off";
  const save = async (draft: Draft): Promise<string | null | undefined> => {
    const { unknown } = preAuthOf(draft.PreAuthCodes, (code) => codeOf(lists.ProcedureCodes, code) !== undefined);
    if (draft.PreAuthCodes !== first.PreAuthCodes && unknown.length > 0) {
      const text = `These procedure codes do not exist yet: ${unknown.join(", ")}. Save them in the preauthorization list anyway?`;
      if (!(await ask({ title: "Unknown codes", text, yes: "Save anyway" }))) return undefined;
    }
    const saved = carrier
      ? await update.save({ Path: { CarrierNum: carrier.CarrierNum }, Body: changeOf(draft, first) }, { etag, screens })
      : await create.save({ Body: { ...changeOf(draft, draftOf({})), CarrierName: draft.CarrierName } }, { screens });
    if (!saved.ok) return faultText(saved.error);
    again("Carriers");
    onAdded?.(draft);
    return null;
  };
  const erase = async () => {
    const wrong = await remove?.();
    if (wrong === null) onClose();
    else if (wrong) setFault(wrong);
  };
  return (
    <RecordPanel<Draft>
      title={carrier ? "Edit Carrier" : "Add Carrier"}
      about={carrier && `Carrier ID ${carrier.CarrierNum}`}
      first={first}
      readOnly={readOnly}
      faultOf={(draft) => carrierFault(draft, first)}
      onSave={save}
      isSaving={create.isSaving || update.isSaving}
      onClose={onClose}
      buttons={() =>
        remove &&
        !readOnly && (
          <Button kind="danger" onPress={() => void erase()}>
            Delete
          </Button>
        )
      }
      fields={() => [
        { kind: "text", name: "CarrierName", label: "Carrier Name", required: true, capitals: 1 },
        { kind: "text", name: "Phone", label: "Phone" },
        { kind: "text", name: "Address", label: "Address", capitals: 1 },
        { kind: "text", name: "Address2", label: "Address2", capitals: 1 },
        { kind: "text", name: "City", label: "City", capitals: 1 },
        { kind: "text", name: "State", label: "ST", capitals: 2 },
        { kind: "text", name: "Zip", label: "Zip" },
        { kind: "text", name: "ElectID", label: "Electronic ID" },
        { kind: "text", name: "TIN", label: "Tax ID", hint: "00-0000000" },
        {
          kind: "record",
          name: "CarrierGroupName",
          label: "Carrier Group",
          choices: groups,
          isOff: groups.length === 0,
        },
        { kind: "color", name: "ApptTextBackColor", label: "Appt Text Back Color", mayBeNone: true },
        { kind: "own", label: "claims", show: () => <h3>Claims and payments</h3> },
        { kind: "choice", name: "NoSendElect", label: "Send Electronically", choices: sending, isWide: true },
        {
          kind: "choice",
          name: "CobInsPaidBehaviorOverride",
          label: "Send Paid By Other Insurance At",
          choices: paidAt,
        },
        { kind: "choice", name: "EraAutomationOverride", label: "ERA Automation", choices: automation },
        {
          kind: "choice",
          name: "OrthoInsPayConsolidate",
          label: "Consolidate Ortho Ins Payments",
          choices: [
            { value: "Global", text: `Use Global Preference (${isConsolidated})` },
            { value: "ForceConsolidateOn", text: "On" },
            { value: "ForceConsolidateOff", text: "Off" },
          ],
        },
        {
          kind: "choice",
          name: "coinsurance",
          label: "Import Benefit Coinsurance",
          isWide: true,
          choices: [
            { value: "patient", text: "Carrier sends patient % (default)" },
            { value: "insurance", text: "Carrier sends insurance %" },
          ],
        },
        { kind: "switch", name: "isTrusted", label: "Is trusted for real-time eligibility" },
        { kind: "switch", name: "IsHidden", label: "Hidden" },
        {
          kind: "note",
          name: "PreAuthCodes",
          label: "Procedures requiring preauthorization",
          hint: "Codes and ranges with commas between them, without spaces.",
          rows: 2,
        },
      ]}
    >
      {fault && <p role="alert">{fault}</p>}
      {carrier && <UsedBy Kind="Carrier" Num={carrier.CarrierNum} />}
    </RecordPanel>
  );
}

const useWords: Partial<Record<Schemas["RecordUseKind"], string>> = {
  Subscribers: "Ins Plan Subscribers",
  Patients: "Patients",
};

/** Who has it: how many, and their names when one asks. */
export function UsedBy({ Kind, Num }: { Kind: "Carrier" | "Medication" | "Referral"; Num: number }) {
  const [isOpen, setOpen] = useState(false);
  const answer = useApi("listRecordUses", { Query: { Kind, Num } }, { old: { types: [] } });
  const few = 3;
  return (
    <section aria-label="In Use By">
      <h3>In Use By</h3>
      {answer.error && <p>{faultText(answer.error)}</p>}
      {answer.data?.data.Uses.map(({ Use, Count, Items, HasMore }) => {
        const names = Items.map(
          ({ LName, FName, CarrierName }) => `${LName}, ${FName}${CarrierName ? ` (${CarrierName})` : ""}`,
        );
        const shown = isOpen ? names : names.slice(0, few);
        return (
          <div key={Use}>
            <p>{`${useWords[Use] ?? Use}: ${Count}`}</p>
            {shown.length > 0 && (
              <ul className={styles.users}>
                {shown.map((name, at) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: two patients can have the same name
                  <li key={`${name} ${at}`}>{name}</li>
                ))}
              </ul>
            )}
            {isOpen && HasMore && <p>{`The first ${names.length} are here.`}</p>}
          </div>
        );
      })}
      {answer.data?.data.Uses.some(({ Items }) => Items.length > few) && (
        <Button kind="link" onPress={() => setOpen(!isOpen)}>
          {isOpen ? "Show fewer" : "Show all"}
        </Button>
      )}
    </section>
  );
}
