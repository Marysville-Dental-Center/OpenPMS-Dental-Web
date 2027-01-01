// SPDX-License-Identifier: AGPL-3.0-or-later
// Billing Options: whose statements are made, and what stands on them.

import { useMemo, useState } from "react";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { MenuButton } from "../../../ui/Menu";
import { PickManyField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Loading } from "../../../ui/States";
import { ifRead, useWrongFields } from "../../../ui/wrong";
import { useAsDefault } from "../asDefault";
import styles from "../Billing.module.css";
import { Table } from "../eras/EraClaimDetails";
import { clinicsAtFirst, type Words } from "../lists";
import { useGo, wordsFor } from "../parts";
import { prefOfStored, type Stored } from "./billingDefaults";
import { Defaults } from "./Defaults";
import * as rules from "./options";
import { failureText, isDone, nothingMade, progressText } from "./run";
import { goesOn, useRun } from "./useRun";

type Lists = NonNullable<ReturnType<typeof useLists<"InsFilingCodes" | "ClinicPrefs" | "Prefs">>["lists"]>;

interface Props {
  words: Words;
  /** Statements were made of these clinics; none: of all. */
  onCreated: (clinics: readonly number[]) => void;
}

export function BillingOptions({ words, onCreated }: Props) {
  const { lists } = useLists("InsFilingCodes", "ClinicPrefs", "Prefs");
  return lists ? <Choices words={words} lists={lists} onCreated={onCreated} /> : <Loading />;
}

const all = "all";
const days = [
  { value: "30", text: "Last 30 Days" },
  { value: "45", text: "45" },
  { value: "90", text: "90" },
  { value: all, text: "All Dates" },
];

function Choices({ words, lists, onCreated }: Props & { lists: Lists }) {
  const today = useToday();
  const go = useGo();
  const types = useMemo(() => words.defs("BillingTypes"), [words]);
  const known = {
    billingTypes: types.map(({ num }) => num),
    filingCodes: lists.InsFilingCodes.map(({ InsFilingCodeNum }) => InsFilingCodeNum),
  };
  const [options, setOptions] = useState<rules.Options>(() => {
    // FormBillingOptions:71: the clinic one works in with its own defaults, at the headquarters all.
    const clinics = [...clinicsAtFirst(words, "All")];
    const own = rules.filterFrom(rules.prefOfClinic(words.pref, lists.ClinicPrefs, clinics), known);
    return { ...rules.firstOptions(words.pref, known, today), ...own, clinics };
  });
  const set = (more: Partial<rules.Options>) => setOptions({ ...options, ...more });
  const [fault, setFault] = useState<rules.Fault | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [isCreating, setCreating] = useState(false);
  const { save } = useSave("createBillingStatements");
  const ownOf = (clinics: readonly number[]) => {
    const only = rules.defaultsOf(clinics);
    return only ? lists.ClinicPrefs.filter((one) => one.ClinicNum === only) : undefined;
  };
  const practiceDefaults = useAsDefault(lists.Prefs);
  const clinicDefaults = useAsDefault(ownOf(options.clinics));
  const savePractice = useSave("savePreferences").save;
  const saveClinic = useSave("setClinicPrefs").save;
  const tell = useTell();
  const { open } = useSidePanel();
  const { run, follow, stop } = useRun();
  const fields = useWrongFields();

  /** Another clinic has other defaults. What was chosen of the days and of who stands together stays. */
  const choose = (clinics: readonly number[]) => {
    const pref = rules.prefOfClinic(words.pref, lists.ClinicPrefs, clinics);
    set({ ...rules.filterFrom(pref, known), clinics, isByClinic: options.isByClinic && clinics.length > 1 });
    practiceDefaults.restart(lists.Prefs);
    clinicDefaults.restart(ownOf(clinics) ?? []);
  };
  const openDefaults = () => {
    const onSaved = (stored: Stored) => {
      const rows = (values: Readonly<Record<string, string | undefined>> = {}) =>
        Object.entries(values).flatMap(([PrefName, ValueString]) =>
          ValueString === undefined ? [] : [{ PrefName, ValueString }],
        );
      practiceDefaults.take(rows(stored.prefs));
      clinicDefaults.take(rows(stored.clinics.get(options.clinics[0] ?? 0)));
      setOptions((now) => rules.withDefaults(now, prefOfStored(stored, now.clinics), today));
    };
    void open(<Defaults words={words} onSaved={onSaved} />, { name: "defaults" });
  };
  const create = async () => {
    const found = rules.faultOf(options);
    setFault(found);
    const unread = fields.refuse();
    setWrong(unread);
    if (found || unread) return;
    setCreating(true);
    let isRunning = false;
    try {
      const started = await save({ Body: rules.bodyOf(options) });
      if (!started.ok) throw started.error;
      isRunning = true;
      const done = await follow(started.data);
      if (!done) return;
      if (done.Created > 0) {
        onCreated(options.clinics);
        return go(`/billing/statements?run=${done.RunNum}`);
      }
      setWrong(isDone(done) ? nothingMade : failureText(done));
    } catch (error) {
      setWrong([wordsFor(error), isRunning ? goesOn : "Look in the Billing List before you try again."].join(" "));
    } finally {
      setCreating(false);
    }
  };
  const ClinicNum = rules.defaultsOf(options.clinics);
  const saveDefaults = async () => {
    const found = rules.faultOf(options);
    setFault(found);
    setWrong(null);
    if (found) return;
    const changed = rules.defaultsToSave(options, practiceDefaults.begun, ClinicNum ? clinicDefaults.begun : undefined);
    const saved = ClinicNum
      ? await clinicDefaults.send(changed, (Items) => saveClinic({ Body: { ClinicNum, Items } }))
      : await practiceDefaults.send(changed, (Items) => savePractice({ Body: { Items } }));
    if (saved && !saved.ok) return setWrong(wordsFor(saved.error));
    tell({ kind: "done", text: "Settings saved." });
  };
  const check = (
    name: keyof rules.Options &
      (
        | "includeChanged"
        | "excludeBadAddresses"
        | "excludeInsPending"
        | "excludeUnsentProcs"
        | "excludeInactive"
        | "showNegative"
        | "ignoreInPerson"
        | "serviceDateView"
        | "sinceZero"
      ),
    label: string,
  ) => <CheckField label={label} checked={options[name]} onChange={(is) => set({ [name]: is })} />;
  const family = (name: "intermingled" | "singlePatient" | "superFamily", label: string) => (
    <CheckField
      label={label}
      checked={options[name]}
      onChange={(is) => setOptions(rules.together(options, name, is))}
    />
  );
  const chosenDays = rules.daysChosen(options, today);
  const isOwnMessage = options.isByClinic && options.clinics.length > 1;
  return (
    <div className={`${styles.page} ${styles.long}`}>
      <PageHead
        title="Billing Options"
        about="Choose whose statements are created"
        actions={
          <>
            <Button onPress={() => go("/billing/statements")}>Billing List</Button>
            <Button kind="primary" busy={isCreating} onPress={() => void create()}>
              Create List
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                { text: "Defaults", onSelect: openDefaults },
                {
                  text: "Save As Default",
                  onSelect: () => void saveDefaults(),
                  ...(ClinicNum === undefined && { why: "Choose one clinic, or all." }),
                },
              ]}
            >
              More for Billing Options
            </MenuButton>
          </>
        }
      />
      {isCreating && (
        <Bar kind="info" actions={run && <Button onPress={stop}>Stop</Button>}>
          {run ? progressText(run) : "Waiting to start"}
        </Bar>
      )}
      {wrong && (
        <Bar kind="warning" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      <div className={styles.halves}>
        <Card title="Filter">
          <div className={styles.fields}>
            {words.hasClinics && (
              <PickManyField
                label="Clinics"
                things="clinics"
                none="All clinics"
                choices={[...words.clinicChoices]}
                values={new Set(options.clinics)}
                onChange={(values) => choose([...values])}
              />
            )}
            <PickManyField
              label="Billing Types"
              things="types"
              none="All"
              choices={types.map(({ num, name }) => ({ value: num, text: name }))}
              values={options.billingTypes}
              onChange={(billingTypes) => set({ billingTypes })}
            />
            <ChoiceField
              label="Age of Account"
              value={options.age}
              choices={rules.ages}
              onChange={(age) => set({ age })}
            />
            <DateField
              label="Not billed since"
              hint="Empty: today"
              value={options.notBilledSince}
              onChange={ifRead((notBilledSince) => set({ notBilledSince }))}
            />
            <TextField
              label="Exclude if Balance is less than"
              align="right"
              inputMode="decimal"
              value={options.lessThan}
              fault={fault?.field === "lessThan" ? fault.text : undefined}
              onChange={(lessThan) => set({ lessThan })}
            />
            <ChoiceField
              label="Exclude Insurance Filing Codes"
              value={typeof options.filingCodes === "string" ? options.filingCodes : "Chosen"}
              choices={[
                { value: "None", text: "None" },
                { value: "All", text: "(all)" },
                { value: "Chosen", text: "Chosen ones" },
              ]}
              onChange={(value) => set({ filingCodes: value === "Chosen" ? new Set() : value })}
            />
            {typeof options.filingCodes !== "string" && (
              <PickManyField
                label="Filing Codes"
                things="codes"
                none="None"
                choices={lists.InsFilingCodes.map((one) => ({ value: one.InsFilingCodeNum, text: one.Descript }))}
                values={options.filingCodes}
                onChange={(filingCodes) => set({ filingCodes })}
              />
            )}
          </div>
          {options.clinics.length > 1 && (
            <CheckField
              label="Each clinic with its own defaults"
              checked={options.isByClinic}
              onChange={(isByClinic) => set({ isByClinic })}
            />
          )}
          {check("includeChanged", "Include accounts with payments or procedures since the last bill")}
          {check("excludeBadAddresses", "Exclude bad addresses (no zipcode)")}
          {check("excludeInsPending", "Exclude if insurance pending")}
          {options.excludeInsPending && (
            <TextField
              label="Pending for so many days"
              letters={5}
              inputMode="numeric"
              value={options.daysInsPending}
              fault={fault?.field === "daysInsPending" ? fault.text : undefined}
              onChange={(daysInsPending) => set({ daysInsPending })}
            />
          )}
          {check("excludeUnsentProcs", "Exclude if unsent procedures")}
          {check("excludeInactive", "Exclude inactive families")}
          {check("showNegative", "Show negative balances (credits)")}
          {check("ignoreInPerson", "Ignore walkout (InPerson) statements")}
        </Card>
        <Card title="What the statement shows">
          <Segments
            label="Days"
            value={chosenDays === null ? all : String(chosenDays ?? "")}
            segments={days}
            onChange={(value) => setOptions(rules.lastDays(options, today, value === all ? null : Number(value)))}
          />
          <div className={styles.fields}>
            <DateField
              label="Start Date"
              value={options.from}
              readOnly={options.sinceZero}
              onChange={ifRead((from) => set({ from }))}
            />
            <DateField
              label="End Date"
              value={options.to}
              readOnly={options.sinceZero}
              onChange={ifRead((to) => set({ to }))}
            />
          </div>
          {family("intermingled", "Intermingle family members")}
          {family("singlePatient", "Single patient only")}
          {words.isOn("ShowFeatureSuperfamilies") && family("superFamily", "Group by Super Family")}
          {check("sinceZero", "All transactions since zero or negative balance")}
          {check("serviceDateView", "Service Date View")}
          {isOwnMessage ? (
            <p className={styles.quiet}>Each clinic's own message stands on its statements.</p>
          ) : (
            <NoteField
              kind="Statement"
              label="General Message"
              hint="[InstallmentPlanTerms] is replaced by the family's installment plan."
              value={options.note}
              onChange={(note) => set({ note })}
            />
          )}
        </Card>
      </div>
      <Dunnings words={words} clinics={options.clinics} />
      <p className={styles.quiet}>
        To undo a billing, show the sent statements in the Billing List, mark them, and change their status back to
        unsent with Edit Selected.
      </p>
    </div>
  );
}

function Dunnings({ words, clinics }: { words: Words; clinics: readonly number[] }) {
  const answer = useApi("listDunnings", { Query: { Limit: 1000 } });
  const all = answer.data?.data.Items;
  const shown = rules.dunningsOf(all ?? [], clinics).map((one) => rules.dunningLine(one, words.def));
  return (
    <Card
      title="Dunning Messages"
      isFlush
      actions={<span className={styles.quiet}>Lower in the list takes precedence</span>}
    >
      {answer.error && !all ? (
        <p role="alert">{wordsFor(answer.error)}</p>
      ) : shown.length === 0 ? (
        <p className={styles.inset}>None.</p>
      ) : (
        <Table
          label="Which message goes to whom"
          heads={["Billing Type", "Aging", "Ins", "Message", "Bold Message", "Email"].map((text) => ({ text }))}
          rows={shown.map((one, at) => ({
            key: at,
            cells: [one.type, one.aging, one.insurance, one.message, one.bold, one.hasEmail ? "Yes" : ""],
          }))}
        />
      )}
    </Card>
  );
}
