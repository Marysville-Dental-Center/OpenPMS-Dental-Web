// SPDX-License-Identifier: AGPL-3.0-or-later
// Add Multiple Adjustments beside the account: procedures are ticked, one form adds an adjustment to each, and all are saved together.
import { useMemo, useRef, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { defsOf, prefOf } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { isCancelled, useSaveAsking } from "../../../app/questions";
import { useRights } from "../../../app/rights";
import { isInDoubt, useSave } from "../../../app/saving";
import { toothShown } from "../../../app/teeth";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { CheckField, Fields, NoteField, TextField } from "../../../ui/Field";
import { MoneyField } from "../../../ui/MoneyField";
import { showMoney, toCents } from "../../../ui/money";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading, Locked } from "../../../ui/States";
import { wordsOf } from "../claims/FinalizePayment";
import type { Lists } from "../lists";
import { date } from "../words";
import { useNeeded } from "./Adjustment";
import styles from "./adjustment.module.css";
import {
  type Charge,
  type Credits,
  type Entry,
  entryFault,
  formFault,
  type Item,
  itemsFor,
  manyBody,
  type ProcedureRow,
  procedureRows,
  updated,
  type Way,
} from "./many";
import { defaultPercent, excludedTypes, isDenied, type Rows, signOf, typesOf } from "./rules";

const title = "Add Multiple Adjustments";
const filters: readonly { value: Credits; text: string; hint: string }[] = [
  { value: "All", text: "Include all", hint: "Include all credits" },
  { value: "Allocated", text: "Only allocated", hint: "Only allocated credits" },
  { value: "None", text: "Exclude all", hint: "Exclude all credits" },
];
const ways: readonly { value: Way; text: string; hint?: string }[] = [
  { value: "fixed", text: "Fixed Amount" },
  { value: "remaining", text: "% of Remaining", hint: "Percent of Remaining Balance" },
  { value: "fee", text: "% of Fee", hint: "Percent of Fee" },
];

interface Given {
  PatNum: number;
  who: string;
  /** What was selected in the account: ticked, and always in the list. */
  ProcNums: readonly number[];
  screens: () => NonNullable<Parameters<ReturnType<typeof useSave<"createAdjustments">>["save"]>[1]>["screens"];
  onClose: () => void;
}

export function ManyAdjustments(given: Given) {
  const { PatNum, onClose } = given;
  const { missingAny, isKnown } = useRights();
  const blocked = missingAny(["AdjustmentCreate", "AdjustmentEditZero"]);
  const isOn = isKnown && !blocked.needs && !blocked.why;
  const needed = useNeeded();
  const Query = { Scope: "Patient" as const, Planned: false, InsuranceOverpaid: true };
  const charges = useApi("getAccountCharges", { Path: { PatNum }, Query }, { isOn, keepsLast: true });
  const window = useApi("getNewAdjustmentEdit", { Query: { PatNum } }, { isOn });
  const error = charges.error ?? window.error ?? needed.error;
  if (charges.data && window.data && needed.lists && needed.rows)
    return (
      <Form
        {...given}
        charges={charges.data.data.Charges}
        window={window.data.data}
        lists={needed.lists}
        rows={needed.rows}
      />
    );
  return (
    <Panel title={title} isWide onClose={onClose}>
      {isKnown && !isOn ? (
        <Locked {...blocked} />
      ) : error ? (
        <Failed
          title="What is left on the procedures cannot be shown now."
          onRetry={() => {
            needed.refetch();
            void charges.refetch();
            void window.refetch();
          }}
        >
          <p>{wordsOf(error)}</p>
        </Failed>
      ) : (
        <Loading />
      )}
    </Panel>
  );
}

function Form({
  PatNum,
  who,
  ProcNums,
  charges,
  window,
  lists,
  rows,
  screens,
  onClose,
}: Given & {
  charges: readonly Charge[];
  window: Schemas["AdjustmentEditWindow"];
  lists: Lists;
  rows: Rows;
}) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const rights = useRights();
  const saveAsking = useSaveAsking();
  const { save: create } = useSave("createAdjustments", { record: "the adjustments" });
  const me = useApi("getAuthMe", {}).data?.data.User;
  const rigorous = prefOf(rows.Prefs, "RigorousAdjustments");

  const [credits, setCredits] = useState<Credits>(rigorous === "2" ? "All" : "Allocated");
  const [items, setItems] = useState<readonly Item[]>([]);
  const [chosen, setChosen] = useState<ReadonlySet<number>>(() => new Set(ProcNums));
  /** Adjustments of the list, for Update. */
  const [picked, setPicked] = useState<ReadonlySet<number>>(() => new Set());
  const [entry, setEntry] = useState<Omit<Entry, "type"> & { type: number | null }>({
    type: null,
    way: "fixed",
    amount: null,
    percent: "",
    day: today,
    ProvNum: 0,
    ClinicNum: 0,
    note: "",
  });
  const [wrong, setWrong] = useState({ day: false, amount: false });
  const [message, setMessage] = useState<{ text: string; isDoubt: boolean } | null>(null);
  const [isSaving, setSaving] = useState(false);
  const isTyped = entry.type !== null || entry.amount !== null || entry.percent !== "" || entry.note !== "";
  const isDone = useRef(false);
  useUnsaved((items.length > 0 || isTyped) && !isDone.current);

  const clinicList = useClinics(rows);
  const defs = defsOf(rows.Defs, "AdjTypes", { withHidden: true });
  const guarantor = window.Patients.find((one) => one.PatNum === one.Guarantor) ?? window.Patients[0];
  const excluded = excludedTypes(rows, guarantor?.ClinicNum ?? null);
  const asksExcluded = window.IsGuarantorInCollections && excluded.size > 0;
  const [onlyExcluded, setOnlyExcluded] = useState(asksExcluded);
  const types = typesOf(defs, {
    isDenied: (type) => isDenied(type, me?.UserGroupNums ?? [], rows.GroupPermissions),
    excluded,
    onlyExcluded,
    stored: null,
  });
  const typeOf = (number: number | null) => defs.find((one) => one.DefNum === number);
  const patient = window.Patients.find((one) => one.PatNum === PatNum);

  const table = useMemo(
    () => procedureRows(charges, { PatNum, credits, items, always: ProcNums }),
    [charges, PatNum, credits, items, ProcNums],
  );
  const loose = items.filter((one) => one.ProcNum === null);
  const ticked = table.filter((one) => chosen.has(one.ProcNum));

  const change = (more: Partial<typeof entry>) => {
    setMessage(null);
    setEntry((now) => ({ ...now, ...more }));
  };
  const say = (text: string) => setMessage({ text, isDoubt: false });

  const at = { today, prefs: rows.Prefs };
  const own = { ProvNum: patient?.PriProv ?? null, ClinicNum: patient?.ClinicNum ?? null };
  const typedNow = (): Entry => ({
    ...entry,
    type: typeOf(entry.type),
    ...(wrong.day && { day: null }),
    ...(wrong.amount && { amount: null }),
  });
  /** What the form makes now, with what is in the list already. Null when something has to be put right, which then is said. */
  const made = async (): Promise<readonly Item[] | null> => {
    const typed = typedNow();
    const fault = entryFault(typed, ticked, at);
    if (fault) {
      say(fault);
      return null;
    }
    const tooOld = ticked.some((one) =>
      blockedText(rights.missing("ProcCompleteAddAdj", { day: one.charge.Date ?? undefined })),
    );
    if (tooOld) {
      say("Not allowed to add adjustments to completed procedures exceeding date limitation.");
      return null;
    }
    const how = prefOf(rows.Prefs, "AdjustmentBlockNegativeExceedingPatPortion");
    const { added, over, nothingLeft } = itemsFor(typed, ticked, {
      items,
      patient: own,
      asksOver: how !== "2",
    });
    if (nothingLeft) say("Nothing remains on the selected procedures, so no adjustment was added.");
    const isAdded =
      over.length > 0 &&
      how !== "1" &&
      (await ask({
        title: "Overpaid Procedure Warning",
        text: `Remaining amount on ${over.length} procedure(s) is negative. Continue?`,
        yes: "Yes",
        no: "No",
      }));
    if (over.length > 0 && how === "1")
      say(`Could not create a negative adjustment exceeding the remaining amount on ${over.length} procedure(s).`);
    return [...items, ...added, ...(isAdded ? over : [])];
  };
  const add = async () => {
    setMessage(null);
    const next = await made();
    if (next) setItems(next);
  };
  const pick = (item: Item, is: boolean) => {
    const next = new Set(picked);
    if (is) next.add(item.key);
    else next.delete(item.key);
    setPicked(next);
    // The note of the first one comes along, so that Update doesn't take it away.
    const first = items.find((one) => next.has(one.key));
    if (is && first) change({ note: first.note });
  };
  const update = () => {
    setMessage(null);
    const typed = typedNow();
    const fault = formFault(typed, at);
    if (fault) return say(fault);
    const onlyZero = blockedText(rights.missing("AdjustmentCreate", { day: typed.day ?? undefined })) !== undefined;
    const next = updated(typed, picked, { items, table, patient: own, onlyZero });
    setItems(next.items);
    if (next.isHeld) say("Adjustment amount has to be 0.00 due to security permission.");
  };
  const takeOut = (keys: ReadonlySet<number>) => {
    setItems(items.filter((one) => !keys.has(one.key)));
    setPicked(new Set([...picked].filter((key) => !keys.has(key))));
  };
  const save = async () => {
    if (isSaving) return false;
    setMessage(null);
    // With nothing in the list what stands in the form is added first.
    const all = items.length > 0 ? items : await made();
    if (!all || all.length === 0) return false;
    setItems(all);
    const isShort = all.some(
      (one) => one.amount !== 0 && blockedText(rights.missing("AdjustmentCreate", { day: one.day })),
    );
    if (isShort) {
      say("Amount has to be 0.00 due to security permission.");
      return false;
    }
    setSaving(true);
    const { saved } = await saveAsking<"createAdjustments">((Answers) =>
      create({ Body: { ...manyBody(PatNum, all, credits), Answers } }, { screens: screens() ?? [] }),
    );
    setSaving(false);
    if (!saved.ok) {
      const { error } = saved;
      if (!isCancelled(error))
        setMessage({
          text: isInDoubt(error)
            ? "No answer came, so the adjustments may be saved already. Press Save again: they are saved only once."
            : wordsOf(error),
          isDoubt: isInDoubt(error),
        });
      return false;
    }
    isDone.current = true;
    tell({ kind: "done", text: all.length === 1 ? "1 adjustment saved." : `${all.length} adjustments saved.` });
    onClose();
    return true;
  };

  const isKept = rigorous === "0";
  const providers = [
    { value: 0, text: "Inherit" },
    ...lists
      .all("Providers")
      .filter((one) => !one.IsHidden)
      .toSorted((one, other) => one.ItemOrder - other.ItemOrder)
      .map((one) => ({ value: one.ProvNum, text: one.Abbr })),
  ];
  // Inherit is there for everybody: also for who is limited to some clinics.
  const clinics = [
    { value: 0, text: "Inherit" },
    ...(clinicList?.shown ?? []).map((one) => ({ value: one.ClinicNum, text: one.Abbr })),
  ];
  const typeChoices = [...types.add, ...types.subtract].map((one) => ({
    value: one.DefNum,
    text: `${signOf(one) < 0 ? "Subtraction" : "Addition"}: ${one.ItemName}`,
  }));
  const pickType = (type: number | null) => {
    const percent = defaultPercent(typeOf(type));
    change({ type, ...(percent !== null && { way: "fee" as const, percent, amount: null }) });
  };
  const nameOf = ({ charge }: ProcedureRow) =>
    [
      charge.Procedure?.ToothNum && `#${toothShown(charge.Procedure.ToothNum, lists.numbering)}`,
      lists.code(charge.Procedure?.CodeNum)?.ProcCode,
    ]
      .filter(Boolean)
      .join(" ");
  const called = (item: Item) => `${typeOf(item.type)?.ItemName ?? "adjustment"} ${showMoney(item.amount)}`;
  const columns = lists.hasClinics ? 9 : 8;
  const line = (item: Item, after: number | null) => (
    <tr key={`item ${item.key}`} className={styles.added}>
      <td>
        <div className={styles.both}>
          <CheckField
            label={called(item)}
            labelHidden
            checked={picked.has(item.key)}
            onChange={(is) => pick(item, is)}
          />
          <Button icon="delete" iconOnly kind="subtle" onPress={() => takeOut(new Set([item.key]))}>
            {`Delete ${called(item)}`}
          </Button>
        </div>
      </td>
      <td>{date(item.day)}</td>
      <td>{lists.provider(item.ProvNum)}</td>
      {lists.hasClinics && <td>{lists.clinic(item.ClinicNum)?.Abbr}</td>}
      <td>{typeOf(item.type)?.ItemName}</td>
      <td />
      <td />
      <td className={styles.number}>{showMoney(item.amount)}</td>
      <td className={styles.number}>{after === null ? "" : showMoney(after)}</td>
    </tr>
  );
  return (
    <Panel
      title={title}
      about={who}
      isWide
      onClose={onClose}
      isUnsaved={items.length > 0 || isTyped}
      isSaving={isSaving}
      onSave={save}
      message={
        message && (
          <Bar kind={message.isDoubt ? "warning" : "danger"} onClose={() => setMessage(null)}>
            {message.text}
          </Bar>
        )
      }
    >
      <div className={styles.form}>
        <Segments label="Credit Filter" value={credits} segments={filters} onChange={setCredits} />
        <div className={styles.scroll}>
          <table className={styles.many} aria-label="Procedures">
            <thead>
              <tr>
                <th scope="col">
                  <span className="only-read">Chosen</span>
                </th>
                {["Date", "Provider", ...(lists.hasClinics ? ["Clinic"] : []), "Type"].map((one) => (
                  <th key={one} scope="col">
                    {one}
                  </th>
                ))}
                {["Fee", "Rem Before", "Adj Amt", "Rem After"].map((one) => (
                  <th key={one} scope="col" className={styles.number}>
                    {one}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.length === 0 && (
                <tr>
                  <td colSpan={columns}>No completed procedure with something left.</td>
                </tr>
              )}
              {table.flatMap((row) => {
                const name = `${date(row.charge.Date)} ${nameOf(row)}`;
                let after = row.before;
                return [
                  <tr key={`procedure ${row.ProcNum}`}>
                    <td>
                      <CheckField
                        label={name}
                        labelHidden
                        checked={chosen.has(row.ProcNum)}
                        onChange={(is) => {
                          const next = new Set(chosen);
                          if (is) next.add(row.ProcNum);
                          else next.delete(row.ProcNum);
                          setChosen(next);
                        }}
                      />
                    </td>
                    <td>{date(row.charge.Date)}</td>
                    <td>{lists.provider(row.charge.ProvNum)}</td>
                    {lists.hasClinics && <td>{lists.clinic(row.charge.ClinicNum)?.Abbr}</td>}
                    <td>{nameOf(row)}</td>
                    <td className={styles.number}>{showMoney(toCents(row.charge.AmountOriginal))}</td>
                    <td className={styles.number}>{showMoney(row.before)}</td>
                    <td />
                    <td />
                  </tr>,
                  ...row.items.map((item) => {
                    after += item.amount;
                    return line(item, after);
                  }),
                ];
              })}
              {loose.length > 0 && (
                <tr>
                  <td />
                  <td colSpan={columns - 1}>Unassigned</td>
                </tr>
              )}
              {loose.map((item) => line(item, null))}
            </tbody>
          </table>
        </div>
        {asksExcluded && (
          <CheckField
            label="Only TSI excluded adjustment types"
            checked={onlyExcluded}
            onChange={(only) => {
              setOnlyExcluded(only);
              change({ type: null });
            }}
          />
        )}
        <Segments
          label="Adjust Per Procedure"
          value={entry.way}
          segments={ways}
          onChange={(way) => {
            setWrong((now) => ({ ...now, amount: false }));
            change({ way, ...(way === "fixed" ? { percent: "" } : { amount: null }) });
          }}
        />
        <Fields>
          <PickField label="Type" required value={entry.type} choices={typeChoices} onChange={pickType} />
          {entry.way === "fixed" ? (
            <MoneyField
              label="Amount"
              required
              value={entry.amount}
              onChange={(amount, fault) => {
                setWrong((now) => ({ ...now, amount: fault !== null }));
                change({ amount });
              }}
            />
          ) : (
            <TextField
              label="Percent"
              required
              align="right"
              inputMode="decimal"
              value={entry.percent}
              onChange={(percent) => change({ percent })}
            />
          )}
          <DateField
            label="Date"
            required
            value={entry.day}
            onChange={(day, fault) => {
              setWrong((now) => ({ ...now, day: fault !== null }));
              change({ day });
            }}
          />
          <PickField
            label="Provider"
            value={entry.ProvNum}
            choices={providers}
            readOnly={isKept}
            onChange={(ProvNum) => change({ ProvNum: ProvNum ?? 0 })}
          />
          {lists.hasClinics && (
            <PickField
              label="Clinic"
              value={entry.ClinicNum}
              choices={clinics}
              readOnly={isKept}
              onChange={(ClinicNum) => change({ ClinicNum: ClinicNum ?? 0 })}
            />
          )}
        </Fields>
        <NoteField kind="Adjustment" label="Note" rows={2} value={entry.note} onChange={(note) => change({ note })} />
        <div className={styles.both}>
          <Button icon="add" onPress={() => void add()}>
            {ticked.length > 1 ? `Add to ${ticked.length} procedures` : "Add"}
          </Button>
          <Button
            why={picked.size === 0 ? "Tick the adjustments in the list that are to take what stands here." : undefined}
            onPress={update}
          >
            {picked.size > 1 ? `Update ${picked.size} adjustments` : "Update"}
          </Button>
          <Button
            why={picked.size === 0 ? "Tick the adjustments in the list that are to be taken out." : undefined}
            onPress={() => takeOut(picked)}
          >
            {picked.size > 1 ? `Delete ${picked.size} adjustments` : "Delete"}
          </Button>
        </div>
      </div>
    </Panel>
  );
}
