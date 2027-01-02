// SPDX-License-Identifier: AGPL-3.0-or-later
// New Rx and Edit Rx: one panel in place of two windows. A template fills in the rest; what the practice's list says about the drug and this
// patient shows at once, and is asked about before anything is saved.
import { useEffect, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { useMaySeeAlerts } from "../../app/alertsShown";
import { useAutomations } from "../../app/automations/useAutomations";
import { useClinics } from "../../app/clinics";
import { useApi } from "../../app/data";
import { FromForms } from "../../app/FromForms";
import { type FormWaits, isAny, useFormWaits, waitsNotShown } from "../../app/healthWaiting";
import { Link } from "../../app/Link";
import { isPrefOn, type Lists, prefOf, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { useOpening } from "../../app/opening";
import { useUnsaved } from "../../app/panel";
import type { PanelProps } from "../../app/panels";
import { nameOf, usePatients } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button, blockedText } from "../../ui/Button";
import { Facts } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { useAsk } from "../../ui/Dialog";
import { useToday } from "../../ui/dates";
import { CheckField, Fields, NoteField, TextField } from "../../ui/Field";
import { useKeys } from "../../ui/keys";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Panel } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Failed, Loading } from "../../ui/States";
import type { Numbering } from "../../ui/tooth-chart/teeth";
import { AuditTrail } from "./AuditTrail";
import { type Allergies, comparesFamilies, question } from "./allergies";
import { DrugField } from "./DrugField";
import styles from "./Prescriptions.module.css";
import {
  alertWords,
  asksForProcedure,
  type Faults,
  faultsOf,
  filledBy,
  linesOf,
  longest,
  ownWords,
  prescribers,
  procedureText,
  type RxFields,
  type SendStatus,
  shownAlerts,
  sigFault,
  statusNames,
  type Template,
  uncheckedWords,
  usualPrescriber,
  type Window,
} from "./rx";
import { notAllowed, useAllergies } from "./useAllergies";
import type { Seen } from "./useAskedThere";
import { usePrinting } from "./usePrinting";
import { useRx, useWindow } from "./useRx";

const listNames = [
  "Providers",
  "ProviderClinicLinks",
  "Pharmacies",
  "Clinics",
  "Prefs",
  "ProcedureCodes",
  "Medications",
] as const;
type RxLists = Lists<(typeof listNames)[number]>;
const numberings: readonly Numbering[] = ["universal", "fdi", "haderup", "palmer"];
const noTemplates: readonly Template[] = [];

export function RxPanel({ inputs, onClose }: PanelProps<"prescriptions">) {
  const { PatNum, RxNum } = inputs;
  const opening = useOpening(PatNum);
  const isOn = opening.isOpen;
  const shown = useWindow(RxNum ? { RxNum } : { PatNum }, isOn);
  const { lists, error: listError, refetch } = useLists(...listNames);
  const { isKnown } = useRights();
  const me = useApi("getAuthMe", {}).data?.data;
  const templates = useApi(
    "listRxDefs",
    { Query: { Limit: 1000 } },
    { isOn: isOn && !RxNum, old: { types: ["rxdef.*"] } },
  );
  const wantsDea = lists !== undefined && isPrefOn(lists.Prefs, "RxHideProvsWithoutDEA");
  const numbers = useApi(
    "listProviderClinics",
    { Query: { Limit: 1000 } },
    { isOn: isOn && wantsDea, old: { types: ["providerclinic.*", "provider.*"] } },
  );
  const window = shown.data?.data;
  const error = opening.error ?? shown.error ?? listError ?? templates.error ?? numbers.error;
  const isReady = lists && me && isKnown && (RxNum || templates.data) && (!wantsDea || numbers.data);
  const status = (shown.error as { status?: number } | null)?.status;
  if (window && isReady && status !== 403 && status !== 404)
    return (
      <Edit
        shown={window}
        PatNum={PatNum}
        lists={lists}
        own={me.User?.ProvNum || null}
        templates={templates.data?.data.Items ?? noTemplates}
        numbers={wantsDea ? (numbers.data?.data.Items ?? []) : null}
        onClose={onClose}
      />
    );
  const trouble = error ? troubleOf(error) : null;
  const retry = () => {
    if (opening.error) opening.retry();
    if (shown.error) void shown.refetch();
    if (listError) refetch();
    if (templates.error) void templates.refetch();
    if (numbers.error) void numbers.refetch();
  };
  return (
    <Panel title={RxNum ? "Edit Rx" : "New Rx"} onClose={onClose}>
      {trouble ? (
        <Failed
          title={status === 404 ? "This prescription no longer exists." : trouble.title}
          request={trouble.request}
          onRetry={retry}
        >
          {status !== 404 && <p>{trouble.text}</p>}
        </Failed>
      ) : (
        <Loading>Reading the prescription</Loading>
      )}
    </Panel>
  );
}

/** What one still has to know oneself. */
const compared = comparesFamilies
  ? "Names and some related drugs are compared. Whether another drug is related to one of these you have to know."
  : "Only names are compared. Whether a drug is of the same family as one of these you have to know.";
/**
 * In the head of the panel, so that it stays in view whatever one scrolls or types, and whole. That nobody has asked yet is something else than that
 * there are none, and it is never said that a drug is safe.
 */
function OfPatient({
  allergies,
  waits,
  error,
  onRetry,
}: {
  allergies: Allergies | null;
  /** What the patient has said on forms, and nobody has looked at yet. */
  waits: FormWaits;
  error: unknown;
  onRetry: () => void;
}) {
  const warned = (text: string) => <strong className={styles.allergies}>{text}</strong>;
  const quiet = (text: string) => <span className={styles.noAllergies}>{text}</span>;
  const onForms = <FromForms of={waits} only="Allergies" />;
  if (error instanceof ApiError && error.status === 403) return warned(`${notAllowed} Ask about them.`);
  if (!allergies)
    return error ? (
      <>
        {warned("The allergies couldn't be read.")}
        <Button kind="link" onPress={onRetry}>
          Retry
        </Button>
      </>
    ) : (
      quiet("Reading the allergies")
    );
  if (allergies.all.length > 0)
    return (
      <>
        {warned(`Allergies: ${allergies.all.map(({ text }) => text).join(", ")}`)}
        {quiet(compared)}
        {onForms}
      </>
    );
  if (isAny(waits.of.Allergies) || waits.is === "failed") return onForms;
  if (waits.is === "looking") return quiet("Reading the allergies");
  if (!allergies.isNone) return warned("Allergies not recorded. Ask the patient.");
  return waits.is === "hidden"
    ? quiet(`No known allergies in the chart. ${waitsNotShown}`)
    : quiet("No known allergies");
}

function Edit({
  shown,
  PatNum,
  lists,
  own,
  templates,
  numbers,
  onClose,
}: {
  shown: Window;
  PatNum: number;
  lists: RxLists;
  own: number | null;
  templates: readonly Template[];
  /** The numbers of the providers, where only those with a DEA number are offered. */
  numbers: readonly { ProvNum?: number | null; ClinicNum?: number | null; DEANum?: string }[] | null;
  onClose: () => void;
}) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const rights = useRights();
  const { Prefs, Providers, Pharmacies, ProcedureCodes } = lists;
  const clinics = useClinics(lists);
  const isEhr = isPrefOn(Prefs, "ShowFeatureEhr");
  const hasProcedures = isPrefOn(Prefs, "RxHasProc");
  const hasClinics = prefOf(Prefs, "EasyNoClinics") === "0";

  const choicesAt = (ClinicNum: number | null, stored: number | null) => {
    const withDea =
      numbers &&
      new Set(
        numbers
          .filter((one) => one.DEANum && (!one.ClinicNum || one.ClinicNum === ClinicNum))
          .map((one) => one.ProvNum ?? 0),
      );
    return prescribers({ lists, hasClinics, ClinicNum, own, stored, withDea });
  };
  /** Once: what it begins with doesn't change under what is typed. */
  const [first] = useState(() => ({
    ProvNum: usualPrescriber(choicesAt(shown.PatientClinicNum, null), own, shown.PriProv),
  }));
  const one = useRx(shown, first, today);
  const { rx, mine, set, window, isUnsaved } = one;
  useUnsaved(isUnsaved);
  const wasNew = shown.RxPat === null;
  const why = blockedText(rights.missing(wasNew ? "RxCreate" : "RxEdit"));
  const readOnly = why !== undefined;
  const providers = choicesAt(mine.ClinicNum, rx?.ProvNum || null);
  const isOrderEntry = isEhr && !rx && Providers.some((him) => him.ProvNum === own && !him.IsSecondary);

  const [template, setTemplate] = useState<Template | null>(null);
  const RxDefNum = template?.RxDefNum ?? 0;
  const alerts = useApi(
    "listRxAlertMatches",
    { Path: { RxDefNum }, Query: { PatNum } },
    {
      isOn: RxDefNum !== 0 && !rx,
      old: { types: ["rxalert.*", "allergy.*", "disease.*", "medicationpat.*"] },
    },
  );
  const isHighOnly = isPrefOn(Prefs, "EhrRxAlertHighSeverity");
  const checking = useAllergies(PatNum);
  const waits = useFormWaits(PatNum, useMaySeeAlerts().maySee === true);
  const ofPatientNow = checking.history && ownWords(checking.history);
  /** A number goes only with the name that it was given for. */
  const drugNow = {
    name: mine.Drug,
    RxCui: mine.Drug === rx?.Drug ? rx?.RxCui : mine.Drug === template?.Drug ? template?.RxCui : null,
  };
  const match = readOnly ? "" : checking.wordsFor(drugNow);
  const warnings = template && !rx ? alertWords(alerts.data?.data.Items ?? [], isHighOnly, ofPatientNow) : [];
  /** What a person has read about this drug and this patient, and gone on. Anything else is asked about again. */
  const accepted = useRef(new Set<string>());

  const [trouble, setTrouble] = useState("");
  const [faults, setFaults] = useState<Faults>({});
  const [dateFault, setDateFault] = useState<string | null>(null);
  const [isTrail, setTrail] = useState(false);
  const automations = useAutomations({ screens: () => [], readAgain: () => {} });
  const printing = usePrinting(PatNum, mine.ClinicNum, checking);
  const drug = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (wasNew) drug.current?.focus();
  }, [wasNew]);
  const patient = usePatients([PatNum]).rows?.[0];
  const isBusy = one.isSaving || printing.isPrinting;

  const change = (next: Partial<RxFields>) => {
    set(next);
    setTrouble("");
    setFaults((before) => ({ ...before, ...Object.fromEntries(Object.keys(next).map((field) => [field, null])) }));
  };
  const pick = (next: Template) => {
    setTemplate(next);
    change(filledBy(next, asksForProcedure(lists, mine.ClinicNum)));
  };
  const blank = () => {
    if (template) change(filledBy({}, asksForProcedure(lists, mine.ClinicNum)));
    setTemplate(null);
    drug.current?.focus();
  };

  /** Whether somebody has read what is known about this drug and this patient, and goes on: then what it was. */
  const mayGoOn = async (): Promise<Seen | null> => {
    // The drug of a stored one was asked about when it was entered here.
    if (rx && (rx.Drug ?? "") === mine.Drug) return { AllergiesSeen: [], RxAlertsSeen: [] };
    // As they are at this moment: a colleague may have entered one just now.
    const read = await checking.read();
    if ("trouble" in read) {
      setTrouble(`${read.trouble} Nothing is saved yet; try it again.`);
      return null;
    }
    const answer = template && !rx ? (alerts.data ?? (await alerts.refetch({ cancelRefetch: false })).data) : null;
    if (template && !rx && !answer) {
      setTrouble("The alerts of this template couldn't be read. Nothing is saved yet; try it again.");
      return null;
    }
    const { history } = read;
    const ofPatient = history && ownWords(history);
    const now = checking.wordsFor(drugNow, history);
    const unchecked = history ? uncheckedWords(ofPatient) : `${notAllowed} Ask about them before you prescribe.`;
    const words = [
      ...(now ? [question(now)] : []),
      ...(unchecked ? [unchecked] : []),
      ...alertWords(answer?.data.Items ?? [], isHighOnly, ofPatient),
    ];
    const asked = JSON.stringify([mine.Drug, words]);
    const seen = {
      AllergiesSeen: checking.matched(drugNow, history),
      RxAlertsSeen: shownAlerts(answer?.data.Items ?? [], isHighOnly).map((one) => one.RxAlertNum),
    };
    if (words.length === 0 || accepted.current.has(asked)) return seen;
    const isYes = await ask({
      title: now ? "Allergy" : "Alert",
      text: words.map((text) => <p key={text}>{text}</p>),
      yes: now ? "Prescribe it anyway" : "Continue anyway",
      no: now ? "No" : "Go back",
      isCareful: true,
    });
    if (isYes) {
      accepted.current.add(asked);
      checking.accept(now ? [now] : history ? [] : [notAllowed]);
    }
    return isYes ? seen : null;
  };
  /** What is stored now, or nothing when it isn't. */
  const store = async () => {
    if (isBusy) return undefined;
    setTrouble("");
    const found = { ...faultsOf(mine, rx !== undefined && !rx.RxDate), ...(dateFault && { RxDate: dateFault }) };
    setFaults(found);
    if (Object.values(found).some(Boolean)) {
      setTrouble("Please fix data entry errors first.");
      return undefined;
    }
    if (isEhr && !rx && !template) {
      setTrouble("Please select Rx first.");
      return undefined;
    }
    const seen = await mayGoOn();
    if (!seen) return undefined;
    const saved = await one.save(template ? RxDefNum : null, (await checking.isAskedThere()) ? seen : null);
    if (!("trouble" in saved)) return saved;
    setTrouble(saved.trouble);
    return undefined;
  };
  const afterNew = () => automations.run(PatNum, [{ Trigger: "RxCreate" }]);
  const save = async () => {
    const stored = await store();
    if (!stored) return;
    tell({ kind: "done", text: `${stored.rx.Drug || "The prescription"}: saved.` });
    if (stored.isNew) await afterNew();
    onClose();
  };
  const saveAndPrint = async () => {
    const stored = await store();
    if (!stored) return;
    const isPrinted = await printing.print([stored.rx]);
    if (stored.isNew) await afterNew();
    if (isPrinted) onClose();
  };
  const remove = async () => {
    const isYes = await ask({
      title: "Delete Prescription?",
      text: "It stays in the patient's medications. Nothing brings the prescription back.",
      yes: "Delete",
      isDanger: true,
    });
    if (!isYes) return;
    const fault = await one.remove();
    if (fault) setTrouble(fault.trouble);
    else {
      tell({ kind: "done", text: "The prescription is deleted." });
      onClose();
    }
  };
  useKeys(readOnly ? [] : [{ keys: "Ctrl+S", does: "Save", run: () => void save() }]);

  if (isTrail && rx?.RxNum)
    return <AuditTrail PatNum={PatNum} RxNum={rx.RxNum} onBack={() => setTrail(false)} onClose={onClose} />;

  const blocked = why ? { why } : {};
  const more: MenuEntries = [
    {
      text: "Pat Instr.",
      icon: "print",
      ...(!rx && blocked),
      onSelect: async () => {
        const stored = readOnly && rx ? { rx, isNew: false } : await store();
        if (!stored) return;
        await printing.printInstructions(stored.rx);
        if (stored.isNew) await afterNew();
      },
    },
    {
      text: "Send Status",
      note: statusNames[mine.SendStatus],
      ...blocked,
      entries: (Object.keys(statusNames) as SendStatus[]).map((status) => ({
        text: statusNames[status],
        isChecked: status === mine.SendStatus,
        onSelect: () => change({ SendStatus: status }),
      })),
    },
    ...(rx
      ? ([
          { text: "Audit Trail", icon: "history", onSelect: () => setTrail(true) },
          "line",
          {
            text: "Delete",
            icon: "delete",
            isDanger: true,
            ...blockedOf(rights.missing("RxEdit")),
            onSelect: () => void remove(),
          },
        ] as const)
      : []),
  ];
  const text = (field: "Disp" | "Refills" | "Notes" | "DosageCode", label: string, isWide = false) => (
    <TextField
      label={label}
      isWide={isWide}
      value={mine[field]}
      maxLength={longest[field]}
      readOnly={readOnly}
      onChange={(value) => change({ [field]: value })}
    />
  );
  const choices = providers.map(({ ProvNum, Abbr, FName, LName, IsHidden }) => ({
    value: ProvNum,
    short: Abbr,
    text: [FName, LName].filter(Boolean).join(" ") || Abbr,
    isHidden: IsHidden,
  }));
  return (
    <Panel
      title={rx ? "Edit Rx" : "New Rx"}
      about={
        <>
          {patient && nameOf(patient)}
          <OfPatient allergies={checking.allergies} waits={waits} error={checking.error} onRetry={checking.retry} />
        </>
      }
      isUnsaved={isUnsaved}
      message={
        (why || trouble || one.clashes.length > 0) && (
          <>
            {why && <Bar kind="info">{why}</Bar>}
            {trouble && <Bar kind="danger">{trouble}</Bar>}
            {one.clashes.length > 0 && (
              <Bar kind="warning">
                {`Someone else has changed ${one.clashes.join(", ")} just now. What you typed still stands here beside it; only who saves it again puts it in place of theirs.`}
              </Bar>
            )}
          </>
        )
      }
      buttons={
        <>
          {!readOnly && !window.SheetNum && (
            <Button kind="primary" busy={isBusy} onPress={() => void saveAndPrint()}>
              Save and Print
            </Button>
          )}
          {!readOnly && (
            <Button kind={window.SheetNum ? "primary" : "plain"} busy={isBusy} onPress={() => void save()}>
              Save
            </Button>
          )}
          <span className={styles.space} />
          <MenuButton icon="more" iconOnly iconAfter={undefined} entries={more}>
            More for this prescription
          </MenuButton>
        </>
      }
      onClose={onClose}
    >
      <div className={styles.panel}>
        {match && <Bar kind="danger">{match}</Bar>}
        {warnings.map((words) => (
          <Bar
            key={words}
            kind="danger"
            actions={
              <Button kind="link" onPress={blank}>
                Choose another
              </Button>
            }
          >
            {words}
          </Bar>
        ))}
        {alerts.error && template && !rx ? (
          <Bar kind="warning" actions={<Button onPress={() => void alerts.refetch()}>Retry</Button>}>
            The alerts of this template couldn't be read.
          </Bar>
        ) : null}
        {isEhr && template && !rx && !rxNormOf(template, templates) && (
          <Bar
            kind="warning"
            actions={
              // Beside this page, so that what is typed here stays.
              rights.may("RxEdit") && (
                <Link to="/setup/chart/prescriptions" target="_blank" rel="noopener">
                  Edit RxNorm in Rx Template
                </Link>
              )
            }
          >
            The selected prescription is missing an RxNorm. Prescriptions without RxNorms cannot be exported in EHR
            documents.
          </Bar>
        )}
        {window.SheetNum && (
          <Bar kind="info" actions={<Link to={`/forms/${window.SheetNum}`}>View</Link>}>
            This Rx has already been printed.
          </Bar>
        )}
        <Fields>
          <DrugField
            ref={drug}
            value={mine.Drug}
            readOnly={readOnly}
            templates={rx ? noTemplates : templates}
            hint={hintOf(Boolean(rx), templates.length, template, isEhr)}
            onPick={pick}
            onBlank={isEhr ? undefined : blank}
            onChange={(Drug) => {
              // Another name, written anew, has nothing to do with the template any more.
              if (!Drug && template && !isEhr) setTemplate(null);
              change({ Drug });
            }}
          />
          <NoteField
            kind="Rx"
            label="Sig"
            rows={linesOf(mine.Sig, 2)}
            value={mine.Sig}
            readOnly={readOnly}
            fault={sigFault(mine.Sig)}
            onChange={(Sig) => change({ Sig })}
          />
          {text("Disp", "Disp")}
          {text("Refills", "Refills")}
          {hasProcedures && (
            <TextField
              label="Days of Supply"
              inputMode="decimal"
              value={mine.DaysOfSupply}
              fault={faults.DaysOfSupply}
              readOnly={readOnly}
              onChange={(DaysOfSupply) => change({ DaysOfSupply })}
            />
          )}
          <DateField
            label="Date"
            value={mine.RxDate}
            fault={faults.RxDate}
            readOnly={readOnly}
            onChange={(RxDate, fault) => {
              change({ RxDate });
              setDateFault(fault);
            }}
          />
          <PickField
            label="Provider"
            value={mine.ProvNum}
            choices={choices}
            readOnly={readOnly || isOrderEntry}
            hint={isOrderEntry ? "Computerized Provider Order Entry" : undefined}
            fault={choices.length === 0 ? "No providers available from clinic with a DEA#" : faults.ProvNum}
            onChange={(ProvNum) => change({ ProvNum })}
          />
          <PickField
            label="Pharmacy"
            value={mine.PharmacyNum}
            canBeNone
            choices={Pharmacies.map(({ PharmacyNum, StoreName, City }) => ({
              value: PharmacyNum,
              text: StoreName,
              about: City || undefined,
            }))}
            readOnly={readOnly}
            onChange={(PharmacyNum) => change({ PharmacyNum })}
          />
          {hasClinics && (
            <PickField
              label="Clinic"
              value={mine.ClinicNum}
              canBeNone
              none="Unassigned"
              choices={clinics?.choices(rx?.ClinicNum) ?? []}
              readOnly={readOnly}
              onChange={(ClinicNum) => {
                const there = choicesAt(ClinicNum, rx?.ProvNum || null);
                const isThere = there.some((him) => him.ProvNum === mine.ProvNum);
                change({ ClinicNum, ...(!isThere && { ProvNum: usualPrescriber(there, own, window.PriProv) }) });
              }}
            />
          )}
          <NoteField
            kind="Rx"
            label="Patient Instructions"
            rows={linesOf(mine.PatientInstruction, 2)}
            value={mine.PatientInstruction}
            readOnly={readOnly}
            onChange={(PatientInstruction) => change({ PatientInstruction })}
          />
          {text("Notes", "Notes (will not show on printout)", true)}
          {isEhr && text("DosageCode", "Dosage Code")}
          {hasProcedures && (
            <PickField
              label="Procedure"
              isWide
              value={mine.ProcNum || null}
              canBeNone
              none="none"
              choices={window.Procedures.map((procedure) => ({
                value: procedure.ProcNum,
                text: procedureText(
                  procedure,
                  ProcedureCodes,
                  numberings[Number(prefOf(Prefs, "UseInternationalToothNumbers"))] ?? "universal",
                ),
              }))}
              readOnly={readOnly}
              onChange={(ProcNum) => change({ ProcNum: ProcNum ?? 0 })}
            />
          )}
        </Fields>
        <div className={styles.checks}>
          <CheckField
            label="Controlled Substance"
            checked={mine.IsControlled}
            readOnly={readOnly}
            onChange={(IsControlled) => change({ IsControlled })}
          />
          {hasProcedures && (
            <CheckField
              label="Is Proc Required"
              checked={mine.IsProcRequired}
              readOnly={readOnly}
              onChange={(IsProcRequired) => change({ IsProcRequired })}
            />
          )}
        </div>
        {rx?.ErxPharmacyInfo && <Facts facts={[{ name: "Erx Pharmacy Info", value: rx.ErxPharmacyInfo }]} />}
      </div>
      {automations.dialog}
      {printing.paper}
    </Panel>
  );
}

const blockedOf = (blocked: Parameters<typeof blockedText>[0]) => {
  const why = blockedText(blocked);
  return why ? { why } : {};
};

/** As the list has it now: the template may have got one since it was chosen. */
const rxNormOf = (chosen: Template, templates: readonly Template[]) =>
  (templates.find((one) => one.RxDefNum === chosen.RxDefNum) ?? chosen).RxCui;

function hintOf(isStored: boolean, count: number, template: Template | null, isEhr: boolean): string | undefined {
  if (isStored) return undefined;
  if (template) return `From the template ${template.Drug}.`;
  const many = `${count} ${count === 1 ? "template" : "templates"}`;
  if (isEhr) return `Choose one of ${many}.`;
  return count > 0 ? `A template or your own words. ${many}.` : "In your own words. The practice has no templates yet.";
}
