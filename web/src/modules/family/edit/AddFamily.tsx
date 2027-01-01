// SPDX-License-Identifier: AGPL-3.0-or-later
// Add family: up to five at once, what they share, and up to two insurances. Nothing is made before Save.
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import type { ListRows } from "../../../app/lists";
import { familyBegun, familyTaken } from "../../../app/newFamily";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button, blockedText } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { readDate, shortDate, useToday } from "../../../ui/dates";
import { ChoiceField, NoteField, TextField } from "../../../ui/Field";
import { useKeys } from "../../../ui/keys";
import { MenuButton } from "../../../ui/Menu";
import { PickField, PickManyField } from "../../../ui/PickField";
import { PickPlan } from "../plan/PickPlan";
import {
  changeLine,
  type FamilyDraft,
  type FamilyRequired,
  type Insurance,
  inFull,
  type Line,
  lineCount,
  newFamily,
  requiredOfFamily,
  runFamilySave,
  similarCarriers,
  withPlan,
} from "./add-family";
import { beginning, clinics, definitions, genders, positions, providers, statuses, yesNo } from "./choices";
import styles from "./Edit.module.css";
import { Suggestions } from "./EditField";
import { troubleText } from "./form";
import { type EditLists, isOn, regionOf } from "./lists";
import { useOwnClinics } from "./own-clinics";
import { ageFrom } from "./required";
import { inLines } from "./said";
import { missingQuestion } from "./steps";
import { leaveSsn, typed } from "./typing";
import { NewZip, useZip, ZipField } from "./ZipField";

type Carrier = ListRows["Carriers"];

/** What the parts of the page share. */
interface Shared {
  family: FamilyDraft;
  lists: EditLists;
  change: (family: FamilyDraft) => void;
  tiesOf: (
    where: FamilyRequired["where"],
    field: string,
    line?: number,
  ) => { required: boolean; fault?: string | undefined };
}

/** What the window calls each line. */
const lineNames = ["Guarantor", "2", "Child", "Child", "Child"] as const;
const atFirst = 3;

export function AddFamily({
  lists,
  worksIn,
  carriers,
  onCancel,
  onSaved,
}: {
  lists: EditLists;
  /** The clinic in which the family begins. */
  worksIn: number;
  carriers: readonly Carrier[];
  onCancel: () => void;
  /** The form is still there, and has nothing any more that isn't saved. */
  onSaved: (guarantor: number, wantsComm: boolean) => void;
}) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const { missing } = useRights();
  const [first] = useState(() => newFamily(worksIn, lists, familyBegun()));
  useEffect(familyTaken, []);
  const [family, setFamily] = useState(first);
  const [count, setCount] = useState(atFirst);
  const [wantsComm, setWantsComm] = useState(false);
  const [hasSecond, setHasSecond] = useState(false);
  /** The insurance for which the list of plans stands in the place of its card. */
  const [picking, setPicking] = useState<0 | 1 | null>(null);
  const [fault, setFault] = useState("");
  const [saysMissing, setSaysMissing] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const isBusy = useRef(false);
  const add = useSave("addFamily", { record: "the family" });
  const cover = useSave("coverPatients", { record: "the insurance" });
  useUnsaved(family !== first);

  const required = useMemo(() => requiredOfFamily(family, today, lists), [family, today, lists]);
  const shared: Shared = {
    family,
    lists,
    change: (next) => {
      setFault("");
      setFamily(next);
    },
    tiesOf: (where, field, line) => {
      const one = required.find(
        (row) => row.where === where && row.field === field && (row.where !== "line" || row.line === line),
      );
      return { required: one !== undefined, fault: saysMissing ? one?.missing : undefined };
    },
  };

  const save = async () => {
    if (isBusy.current) return;
    isBusy.current = true;
    setSaving(true);
    setFault("");
    try {
      const outcome = await runFamilySave(family, today, lists, {
        ask: async ({ title = "Save family?", ...question }) => {
          const isYes = await ask({ title, ...question, text: inLines(question.text) });
          if (!isYes && question.text === missingQuestion) setSaysMissing(true);
          return isYes;
        },
        add: (Body) => add.save({ Body }),
        cover: (Body) => cover.save({ Body }),
      });
      if (outcome.kind === "saved") {
        // The notes say themselves that the family was added.
        if (outcome.notes.length > 0) tell({ kind: "danger", text: outcome.notes.join("\n") });
        else tell({ kind: "done", text: "The family was added." });
        onSaved(outcome.guarantor, wantsComm);
        return;
      }
      if (outcome.fault) setFault([outcome.fault.title, outcome.fault.text].filter(Boolean).join(". "));
    } catch (error) {
      setFault(troubleText(error));
    } finally {
      isBusy.current = false;
      setSaving(false);
    }
  };
  const lock = missing("PatientEdit");
  useKeys(blockedText(lock) ? [] : [{ keys: "Ctrl+S", does: "Save", run: () => void save() }]);

  return (
    <div className={styles.page}>
      <PageHead
        title="Add family"
        actions={
          <>
            <span className={styles.quiet}>* Indicates Required Field</span>
            <Button onPress={onCancel}>Cancel</Button>
            <Button kind="primary" busy={isSaving} onPress={() => void save()} {...lock}>
              {isSaving ? "Saving" : "Save"}
            </Button>
            <MenuButton
              icon="more"
              iconOnly
              entries={[
                { text: wantsComm ? "No commlog" : "Comm", icon: "chat", onSelect: () => setWantsComm(!wantsComm) },
              ]}
            >
              More for this page
            </MenuButton>
          </>
        }
      />
      {fault && <Bar kind="danger">{inLines(fault)}</Bar>}
      {wantsComm && <Bar kind="info">Once the family is saved, a new commlog of the guarantor opens.</Bar>}
      <Card
        title="Family members"
        icon="family"
        actions={
          count < lineCount && (
            <Button icon="add" onPress={() => setCount(count + 1)}>
              Child
            </Button>
          )
        }
      >
        <div className={styles.lines}>
          {family.lines.slice(0, count).map((line, at) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the lines keep their places
            <LineFields key={at} {...shared} line={line} at={at} />
          ))}
        </div>
      </Card>
      <div className={styles.pair}>
        <Address {...shared} onFault={setFault} />
        <Billing {...shared} />
      </div>
      {([0, 1] as const)
        .filter((which) => which === 0 || hasSecond)
        .map((which) =>
          picking === which ? (
            <PickPlan
              key={which}
              begin={{
                EmpName: family.insurances[which].EmployerName,
                CarrierName: family.insurances[which].CarrierName,
              }}
              onPick={(plan) => {
                shared.change(withPlan(family, which, plan));
                setPicking(null);
              }}
              onCancel={() => setPicking(null)}
            />
          ) : (
            <InsuranceCard
              key={which}
              {...shared}
              which={which}
              carriers={carriers}
              actions={
                <>
                  <Button onPress={() => setPicking(which)}>Pick From List</Button>
                  {which === 0 && !hasSecond && (
                    <Button icon="add" onPress={() => setHasSecond(true)}>
                      Insurance 2
                    </Button>
                  )}
                </>
              }
            />
          ),
        )}
    </div>
  );
}

/** One member. The names of the fields stand once above all lines, where there is room for one line each. */
function LineFields({ family, lists, change, tiesOf, line, at }: Shared & { line: Line; at: number }) {
  const today = useToday();
  const region = regionOf(lists);
  const isWide = useMedia("(min-width: 70rem)");
  const [hasMore, setHasMore] = useState(false);
  const [fault, setFault] = useState("");
  const put = (changes: Partial<Line>) => change(changeLine(family, at, changes, lists));
  const labelHidden = isWide && at > 0;
  const name = lineNames[at] ?? "Child";
  const born = readDate(line.Birthdate, today).value;
  const years = born ? ageFrom(born, today) : "";
  const text = (field: "LName" | "FName" | "WirelessPhone" | "Email", label: string, isHidden = labelHidden) => (
    <TextField
      label={label}
      labelHidden={isHidden}
      value={line[field]}
      onChange={(value) => put({ [field]: typed(field, value, region) })}
      {...tiesOf("line", field, at)}
    />
  );
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset can't be a grid everywhere
    <div role="group" aria-label={name === "Child" ? `Child ${at - 1}` : name} className={styles.line}>
      <strong className={styles.lineName}>{name}</strong>
      <div className={styles.lineFields}>
        {text("LName", "Last Name")}
        {text("FName", "First Name")}
        <ChoiceField
          label="Gender"
          labelHidden={labelHidden}
          value={line.Gender || null}
          none=" "
          choices={genders}
          onChange={(Gender) => put({ Gender })}
          {...tiesOf("line", "Gender", at)}
        />
        <ChoiceField
          label="Position"
          labelHidden={labelHidden}
          value={line.Position}
          choices={positions}
          onChange={(Position) => put({ Position })}
        />
        <DateField
          label="Birthdate"
          labelHidden={labelHidden}
          value={born}
          {...(years && { hint: `Age ${years}` })}
          onChange={(value, wrong) => put({ Birthdate: wrong === null ? shortDate(value) : "?" })}
          {...tiesOf("line", "Birthdate", at)}
        />
        {text("WirelessPhone", "Wireless Phone")}
        <ChoiceField
          label="Text OK"
          labelHidden={labelHidden}
          value={line.TxtMsgOk}
          choices={yesNo}
          onChange={(TxtMsgOk) => put({ TxtMsgOk })}
          {...tiesOf("line", "TxtMsgOk", at)}
        />
      </div>
      <Button
        kind="subtle"
        icon={hasMore ? "up" : "down"}
        iconOnly
        aria={{ "aria-expanded": hasMore }}
        onPress={() => setHasMore(!hasMore)}
      >
        {`More fields for ${name === "Child" ? `child ${at - 1}` : name === "2" ? "member 2" : "the guarantor"}`}
      </Button>
      {hasMore && (
        <div className={styles.more}>
          {at > 0 && text("Email", "E-mail Address", false)}
          <TextField
            label={region === "CA" ? "SIN" : "SS#"}
            value={line.SSN}
            onChange={(SSN) => {
              setFault("");
              put({ SSN });
            }}
            onBlur={() => {
              const left = leaveSsn(line.SSN, "", region);
              if (left.text !== line.SSN) put({ SSN: left.text });
              setFault(left.fault ?? "");
            }}
            {...tiesOf("line", "SSN", at)}
            {...(fault && { fault })}
          />
          <ChoiceField
            label="Status"
            value={line.PatStatus}
            choices={statuses(line.PatStatus)}
            onChange={(PatStatus) => put({ PatStatus })}
          />
          {at > 0 && <BillingFields {...{ family, lists, change, tiesOf, line, at }} />}
        </div>
      )}
    </div>
  );
}

/** Of the guarantor they go to all others, each of whom can have another one. */
function BillingFields({ family, lists, change, tiesOf, line, at }: Shared & { line: Line; at: number }) {
  const put = (changes: Partial<Line>) => change(changeLine(family, at, changes, lists));
  const hasToChoose = isOn(lists, "PriProvDefaultToSelectProv");
  const { mayChoose } = useOwnClinics();
  return (
    <>
      <PickField
        label="Primary Provider"
        value={line.PriProv || null}
        none="Select Provider"
        canBeNone={hasToChoose}
        choices={providers(lists, line.ClinicNum, line.PriProv)}
        onChange={(PriProv) => put({ PriProv: PriProv ?? 0 })}
        {...tiesOf("line", "PriProv", at)}
      />
      <PickField
        label="Secondary Provider"
        value={line.SecProv || null}
        none="None"
        canBeNone
        choices={providers(lists, line.ClinicNum, line.SecProv)}
        onChange={(SecProv) => put({ SecProv: SecProv ?? 0 })}
        {...tiesOf("line", "SecProv", at)}
      />
      <PickField
        label="Billing Type"
        value={line.BillingType || null}
        choices={definitions(lists, "BillingTypes", line.BillingType)}
        onChange={(BillingType) => put({ BillingType: BillingType ?? 0 })}
        {...tiesOf("line", "BillingType", at)}
      />
      {!isOn(lists, "EasyNoClinics") && (
        <PickField
          label="Clinic"
          value={line.ClinicNum || null}
          none="Unassigned"
          canBeNone
          choices={clinics(lists, line.ClinicNum, mayChoose)}
          onChange={(ClinicNum) => put({ ClinicNum: ClinicNum ?? 0 })}
          {...tiesOf("line", "ClinicNum", at)}
        />
      )}
    </>
  );
}

function Address({ family, lists, change, tiesOf, onFault }: Shared & { onFault: (text: string) => void }) {
  const { shared, lines } = family;
  const region = regionOf(lists);
  const put = (changes: Partial<FamilyDraft["shared"]>) => change({ ...family, shared: { ...shared, ...changes } });
  const zip = useZip(shared, lists.ZipCodes, put);
  const text = (field: "Address" | "Address2" | "City" | "State" | "HmPhone", label: string) => (
    <TextField
      label={label}
      value={shared[field]}
      onChange={(value) => put({ [field]: typed(field, value, region) })}
      {...tiesOf("shared", field)}
    />
  );
  return (
    <Card title="Address and Phone" icon="letter">
      <div className={styles.sized}>
        <div className={styles.grid}>
          <div className={styles.half}>{text("Address", "Address")}</div>
          <div className={styles.half}>{text("Address2", "Address2")}</div>
          <ZipField
            label={region === "CA" ? "Postal Code" : region === "GB" ? "Postcode" : "Zip"}
            now={shared}
            all={lists.ZipCodes}
            onChange={put}
            zip={zip}
            onFault={onFault}
            {...tiesOf("shared", "Zip")}
          />
          {text("City", "City")}
          {region !== "GB" && text("State", region === "CA" ? "Province" : "ST")}
          {text("HmPhone", "Home Phone")}
          <div className={styles.half}>
            <TextField
              label="E-mail Address"
              hint="Of the guarantor. No two patients have the same."
              value={lines[0]?.Email ?? ""}
              onChange={(Email) => change(changeLine(family, 0, { Email }, lists))}
              {...tiesOf("line", "Email", 0)}
            />
          </div>
          <div className={styles.half}>
            <NoteField
              kind="PatAddressNote"
              label="Address and Phone Notes"
              value={shared.AddrNote}
              rows={1}
              onChange={(AddrNote) => put({ AddrNote })}
              {...tiesOf("shared", "AddrNote")}
            />
          </div>
        </div>
        <NewZip now={shared} zip={zip} all={lists.ZipCodes} region={region} onChange={put} />
      </div>
    </Card>
  );
}

function Billing(shared: Shared) {
  const { family, lists, change, tiesOf } = shared;
  const [line] = family.lines;
  const now = family.referral?.ReferralNum ?? null;
  const { missing } = useRights();
  const lock = missing("RefAttachAdd");
  const openPanel = useOpenPanel();
  const refer = (ReferralNum: number | null) =>
    change({ ...latest.current, referral: ReferralNum ? { ReferralNum } : undefined });
  /** As it is when the panel over it is done. */
  const latest = useRef(family);
  latest.current = family;
  const isThere = now !== null && lists.Referrals.some((one) => one.ReferralNum === now);
  const lastThere = useRef<number | null>(null);
  useEffect(() => {
    // Somebody has deleted it meanwhile, here or elsewhere. A new one comes into the list only after it is chosen.
    if (isThere) lastThere.current = now;
    else if (now !== null && lastThere.current === now) change({ ...latest.current, referral: undefined });
  }, [isThere, now, change]);
  const select = () => {
    const onPick = ({ ReferralNum }: { ReferralNum: number }) => refer(ReferralNum);
    void openPanel("referrals", { onPick }, { comesBack: true, keepsPage: true });
  };
  const sources = lists.Referrals.filter(
    (one) => one.ReferralNum === now || (!one.IsHidden && (one.IsPreferred || !isOn(lists, "ShowPreferedReferrals"))),
  ).map((one) => ({
    value: one.ReferralNum,
    text: [one.LName, one.FName].filter(Boolean).join(", ") || one.BusinessName,
    about: one.PatNum ? "Patient" : one.IsDoctor ? "Doctor" : undefined,
  }));
  return (
    <Card title="Billing" icon="account">
      <div className={styles.sized}>
        <div className={styles.grid}>
          {line && <BillingFields {...shared} line={line} at={0} />}
          <div className={`${styles.half} ${styles.beside}`}>
            <PickField
              label="Referred From"
              value={now}
              none="None"
              canBeNone
              choices={sources}
              onChange={refer}
              readOnly={blockedText(lock) !== undefined}
              {...tiesOf("shared", "ReferredFrom")}
            />
            <Button kind="subtle" onPress={select} {...lock}>
              Select Referral
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

type InsuranceText = "SubscriberID" | "CarrierName" | "CarrierPhone" | "EmployerName" | "GroupName" | "GroupNum";
/** So many letters have room. */
const longestOf: Record<InsuranceText, number> = {
  ...{ SubscriberID: 20, CarrierName: 50, CarrierPhone: 30 },
  ...{ EmployerName: 40, GroupName: 50, GroupNum: 20 },
};
const written = (field: InsuranceText, text: string, region: string): string => {
  if (field === "CarrierPhone") return typed("WkPhone", text, region);
  const isName = field === "CarrierName" || field === "EmployerName";
  return isName && text.length === 1 ? text.toUpperCase() : text;
};

function InsuranceCard({
  family,
  lists,
  change,
  tiesOf,
  which,
  carriers,
  actions,
}: Shared & { which: 0 | 1; carriers: readonly Carrier[]; actions: ReactNode }) {
  const one = family.insurances[which];
  const region = regionOf(lists);
  const { missing } = useRights();
  const { needs } = missing("InsPlanEdit");
  const put = (changes: Partial<Insurance>) => {
    const next = { ...one, ...changes };
    change({ ...family, insurances: which === 0 ? [next, family.insurances[1]] : [family.insurances[0], next] });
  };
  // Required Fields speak of the first one only.
  const ties = (field: keyof Insurance) => (which === 0 ? tiesOf("insurance", field) : {});
  const similar = similarCarriers(carriers, one);
  const named = family.lines.flatMap(({ LName, FName }, at) =>
    LName || FName ? [{ value: at + 1, text: [FName, LName].filter(Boolean).join(" ") }] : [],
  );
  const text = (field: InsuranceText, label: string) => (
    <TextField
      label={label}
      value={one[field]}
      maxLength={longestOf[field]}
      readOnly={needs !== undefined && field !== "SubscriberID"}
      onChange={(value) => put({ [field]: written(field, value, region) })}
      {...ties(field)}
    />
  );
  const covered = family.lines.flatMap((line, at) => (line.isCovered[which] ? [at + 1] : []));
  const setCovered = (chosen: ReadonlySet<number>) => {
    const isCovered = (line: Line, at: number): Line["isCovered"] =>
      which === 0 ? [chosen.has(at + 1), line.isCovered[1]] : [line.isCovered[0], chosen.has(at + 1)];
    const [first] = family.lines;
    // The guarantor takes everybody along, both ways.
    if (first && first.isCovered[which] !== chosen.has(1))
      return change(changeLine(family, 0, { isCovered: isCovered(first, 0) }, lists));
    change({ ...family, lines: family.lines.map((line, at) => ({ ...line, isCovered: isCovered(line, at) })) });
  };
  return (
    <Card title={`Insurance ${which + 1}`} icon="insurance" actions={actions}>
      <div className={styles.sized}>
        {needs && (
          <p className={styles.quiet}>
            {`One of the practice's plans can be picked from the list. To type one here you need the permission "${needs}".`}
          </p>
        )}
        <div className={styles.grid}>
          <PickField
            label="Subscriber"
            value={one.subscriber || null}
            none="None"
            canBeNone
            choices={named}
            onChange={(subscriber) => put({ subscriber: subscriber ?? 0 })}
            {...ties("subscriber")}
          />
          {text("SubscriberID", "Subscriber ID")}
          <div className={styles.field}>
            {text("CarrierName", "Carrier")}
            {!needs && (
              <Suggestions
                names={[...new Set(similar.map(inFull))]}
                onChoose={(name) => {
                  const row = similar.find((carrier) => inFull(carrier) === name);
                  if (!row) return;
                  const { CarrierNum, CarrierName, Phone } = row;
                  put({ CarrierName, CarrierPhone: Phone, carrier: { CarrierNum, CarrierName, Phone } });
                }}
              />
            )}
          </div>
          {text("CarrierPhone", "Phone")}
          <div className={styles.field}>
            {text("EmployerName", "Employer")}
            <Suggestions
              names={
                needs
                  ? []
                  : beginning(
                      lists.Employers.map((row) => row.EmpName),
                      one.EmployerName,
                    )
              }
              onChoose={(EmployerName) => put({ EmployerName })}
            />
          </div>
          {text("GroupName", "Group Name")}
          {text("GroupNum", region === "CA" ? "Plan Number" : "Group Num")}
          <PickManyField
            label="For"
            things="members"
            none="Nobody"
            choices={named}
            values={new Set(covered)}
            onChange={setCovered}
          />
        </div>
      </div>
    </Card>
  );
}
