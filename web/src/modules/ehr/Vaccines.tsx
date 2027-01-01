// SPDX-License-Identifier: AGPL-3.0-or-later
// Vaccines: what the patient was given, or why not, with the observations about it. A vaccine and its observations are one save.
import { useState } from "react";
import { ApiError } from "../../api/client";
import { useInPractice, useNow, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { prefOf, useLists } from "../../app/lists";
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { useSession } from "../../app/session";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { shortDate } from "../../ui/dates";
import { CheckField, ChoiceField, Fields, NoteField, TextField } from "../../ui/Field";
import { Section } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import styles from "./Ehr.module.css";
import {
  actions,
  administrationNotes,
  choicesOf,
  codeSystems,
  completions,
  groupNames,
  isOverTheirs,
  type Observation,
  type ObservationRow,
  observationFault,
  observationOf,
  observationRows,
  observationsBody,
  overNewer,
  questions,
  refusals,
  routes,
  sites,
  spaced,
  type Vaccine,
  vaccineText,
  valueTypes,
} from "./ehr";
import { ProviderField, WhenField } from "./fields";
import { PartCard } from "./PartCard";
import { NotYet, RecordPanel } from "./RecordPanel";
import { wordsFor } from "./words";

const title = "Vaccine Edit";
const none: readonly never[] = [];
export interface About {
  ClinicNum: number | null;
  Age: number | null;
}

export function Vaccines({ PatNum, about }: { PatNum: number; about: About }) {
  const { open, close } = useSidePanel();
  const { lists } = useLists("VaccineDefs");
  const inPractice = useInPractice();
  const answer = useApi(
    "listVaccinePats",
    { Query: { PatNum, Limit: 1000 } },
    { old: { types: ["vaccinepat.*", "vaccinedef.*"] } },
  );
  const rows = (answer.data?.data.Items ?? none).toSorted((one: Vaccine, other: Vaccine) =>
    (one.DateTimeStart ?? "").localeCompare(other.DateTimeStart ?? ""),
  );
  const nameOf = (one: Vaccine) => vaccineText(one, lists?.VaccineDefs ?? none);
  const openOne = (VaccinePatNum: number | null) =>
    void open(
      <VaccinePanel
        PatNum={PatNum}
        about={about}
        VaccinePatNum={VaccinePatNum}
        onChanged={() => void answer.refetch({ cancelRefetch: false })}
        onClose={close}
      />,
      { name: `vaccine ${VaccinePatNum ?? "new"}` },
    );
  return (
    <PartCard<Vaccine>
      title="Vaccines"
      answer={answer}
      rows={lists ? rows : none}
      keyOf={(one) => one.VaccinePatNum ?? 0}
      nameOf={nameOf}
      onOpen={(one) => openOne(one.VaccinePatNum ?? 0)}
      add={{ onPress: () => openOne(null) }}
      empty="No vaccines are entered yet."
      columns={[
        {
          head: "Date",
          show: (one) => (one.DateTimeStart ? shortDate(inPractice(one.DateTimeStart).day) : "No date"),
        },
        { head: "Vaccine", show: nameOf },
      ]}
    >
      <ShareOk PatNum={PatNum} />
    </PartCard>
  );
}

/** "Patient allows exporting to other EHRs". */
function ShareOk({ PatNum }: { PatNum: number }) {
  const Path = { PatNum };
  const answer = useApi("getEhrPatient", { Path }, { old: { types: ["ehrpatient.*", "patient.updated"], PatNum } });
  const update = useSave("updateEhrPatient");
  const { missingAny } = useRights();
  const [trouble, setTrouble] = useState("");
  const value = answer.data?.data.VacShareOk ?? null;
  return (
    <div className={styles.foot}>
      <ChoiceField
        label="Patient allows exporting to other EHRs"
        value={value}
        none="Not read yet"
        choices={choicesOf(["Unknown", "Yes", "No"] as const)}
        readOnly={!answer.data || update.isSaving || missingAny(["ChartModule", "PatientEdit"]).needs !== undefined}
        onChange={(VacShareOk) =>
          void (async () => {
            // newest: nothing is typed for it, the row is what one sees
            const saved = await update.save({ Path, Body: { VacShareOk } }, { etag: answer.data?.etag });
            setTrouble(saved.ok ? "" : wordsFor(saved.error));
            await answer.refetch({ cancelRefetch: false });
          })()
        }
      />
      {trouble && <Bar kind="danger">{trouble}</Bar>}
    </div>
  );
}

const moment = (time: string | null | undefined) => time ?? null;

function VaccinePanel({
  PatNum,
  about,
  VaccinePatNum,
  onChanged,
  onClose,
}: {
  PatNum: number;
  about: About;
  VaccinePatNum: number | null;
  onChanged: () => void;
  onClose: () => void;
}) {
  const isNew = VaccinePatNum === null;
  const Path = { VaccinePatNum: VaccinePatNum ?? 0 };
  const now = useNow();
  const timeAt = useTimeAt();
  const [began] = useState(() => timeAt(now.day, now.minutes));
  const { User } = useSession().session;
  const { lists, error } = useLists(
    "VaccineDefs",
    "DrugManufacturers",
    "DrugUnits",
    "Providers",
    "Clinics",
    "Prefs",
    "Userods",
  );
  const answer = useApi(
    "getVaccinePatWhole",
    { Path },
    { isOn: !isNew, old: { types: ["vaccinepat.*", "vaccineobs.*"], PatNum } },
  );
  const save = useSave("saveVaccinePat");
  const remove = useSave("deleteVaccinePat");
  const [edited, setEdited] = useState<{ at: number | null } | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<number>>(new Set());
  const [hint, setHint] = useState("");
  const one = answer.data?.data;
  /** What is done with the observations, and which there were then. */
  const [kept, hold] = useState<{ rows: readonly ObservationRow[]; base: readonly Observation[] } | null>(null);
  if ((!isNew && !one) || !lists)
    return (
      <NotYet title={title} error={answer.error ?? error} onRetry={() => void answer.refetch()} onClose={onClose} />
    );
  const clinic = lists.Clinics.find((each) => each.ClinicNum === about.ClinicNum);
  const place = clinic
    ? { FilledCity: clinic.City ?? "", FilledST: clinic.State ?? "" }
    : { FilledCity: prefOf(lists.Prefs, "PracticeCity"), FilledST: prefOf(lists.Prefs, "PracticeST") };
  const current = one?.Observations ?? none;
  const rows = kept ? overNewer(kept.rows, kept.base, current) : observationRows(current);
  const setKept = (next: readonly ObservationRow[]) => hold({ rows: next, base: current });
  const names = groupNames(rows);
  const userName = isNew
    ? User.UserName
    : (lists.Userods.find((each) => each.UserNum === one?.UserNum)?.UserName ?? "");

  const free = Math.max(0, ...rows.map((row) => row.group)) + 1;
  const group = () => {
    const first = [...ticked].sort((a, b) => a - b)[0];
    if (first === undefined || ticked.size < 2) return setHint("Two or more observations must be selected.");
    setHint("");
    const to = rows[first]?.group ?? 0;
    setKept(rows.map((row, at) => (ticked.has(at) ? { ...row, group: to } : row)));
    setTicked(new Set());
  };
  const ungroup = () => {
    if (ticked.size === 0) return setHint("At least one observation must be selected.");
    setHint("");
    setKept(rows.map((row, at) => (ticked.has(at) ? { ...row, group: free + at } : row)));
    setTicked(new Set());
  };

  const keep = (next: readonly ObservationRow[]) => {
    setKept(next);
    setTicked(new Set());
    setEdited(null);
  };

  return (
    <RecordPanel
      title={title}
      isWide
      isNew={isNew}
      answer={answer}
      hasMore={kept !== null}
      fieldsOf={(one) => ({
        VaccineDefNum: one?.VaccineDefNum || null,
        DateTimeStart: one ? moment(one.DateTimeStart) : began,
        DateTimeEnd: one ? moment(one.DateTimeEnd) : began,
        AdministeredAmt: one?.AdministeredAmt ? String(one.AdministeredAmt) : "",
        DrugUnitNum: one?.DrugUnitNum || null,
        LotNumber: one?.LotNumber ?? "",
        DateExpire: one?.DateExpire ?? null,
        RefusalReason: one?.RefusalReason ?? ("None" as const),
        CompletionStatus: one?.CompletionStatus ?? ("Complete" as const),
        Note: one?.Note ?? "",
        FilledCity: one ? (one.FilledCity ?? "") : place.FilledCity,
        FilledST: one ? (one.FilledST ?? "") : place.FilledST,
        ProvNumOrdering: one?.ProvNumOrdering || null,
        ProvNumAdminister: one?.ProvNumAdminister || null,
        AdministrationRoute: one?.AdministrationRoute ?? ("None" as const),
        AdministrationSite: one?.AdministrationSite ?? ("None" as const),
        AdministrationNoteCode: one?.AdministrationNoteCode ?? ("NewRecord" as const),
        ActionCode: one?.ActionCode ?? ("Add" as const),
      })}
      notYet={edited && "Finish the observation first."}
      check={(mine) => {
        const isGiven = mine.CompletionStatus !== "NotAdministered";
        const isInList = lists.VaccineDefs.some((each) => each.VaccineDefNum === mine.VaccineDefNum);
        return {
          VaccineDefNum: isGiven && !isInList ? "Please select a vaccine." : null,
          Note: !isGiven && !mine.Note ? "Please enter documentation in the note." : null,
          AdministeredAmt:
            mine.AdministeredAmt && !/^\d*\.?\d+$/.test(mine.AdministeredAmt) ? "Please enter a valid amount." : null,
        };
      }}
      send={async (mine, changes, etag) => {
        if (kept && isOverTheirs(kept.rows, kept.base, current)) {
          // Said once, as a refusal. What stands here then lies over theirs, and goes when somebody saves it again.
          setKept(rows);
          const problem = { type: "", title: "Changed", status: 412, code: "precondition_failed" };
          return { ok: false, error: new ApiError(problem, null) };
        }
        const { AdministeredAmt, ...others } = isNew ? mine : changes;
        // One that isn't administered has no vaccine.
        const isGiven = mine.CompletionStatus !== "NotAdministered";
        return save.save(
          {
            Body: {
              ...(isNew ? { PatNum } : Path),
              ...others,
              ...(!isGiven && (isNew || one?.VaccineDefNum) && { VaccineDefNum: null }),
              ...(AdministeredAmt !== undefined && { AdministeredAmt: Number(AdministeredAmt || 0) }),
              Observations: observationsBody(rows),
            },
          },
          isNew ? {} : { etag },
        );
      }}
      remove={{
        text: "The vaccine is deleted with its observations.",
        send: (etag) => remove.save({ Path }, { etag }),
      }}
      onChanged={onChanged}
      onClose={onClose}
    >
      {({ mine, faults, set, take }, readOnly) => {
        const isGiven = mine.CompletionStatus !== "NotAdministered";
        const def = lists.VaccineDefs.find((each) => each.VaccineDefNum === mine.VaccineDefNum);
        const maker = lists.DrugManufacturers.find((each) => each.DrugManufacturerNum === def?.DrugManufacturerNum);
        const isSmall = about.Age !== null && about.Age > 0 && about.Age < 3;
        return (
          <>
            <Fields>
              <ChoiceField
                label="Completion Status"
                value={mine.CompletionStatus}
                choices={choicesOf(completions)}
                readOnly={readOnly}
                onChange={(CompletionStatus) => set({ CompletionStatus })}
              />
              <ChoiceField
                label="Refusal Reason"
                value={mine.RefusalReason}
                choices={choicesOf(refusals)}
                readOnly={readOnly}
                onChange={(RefusalReason) => set({ RefusalReason })}
              />
              {isGiven && (
                <ChoiceField
                  label="Vaccine Def"
                  isWide
                  value={def?.VaccineDefNum ?? null}
                  fault={faults.VaccineDefNum}
                  none="Choose a vaccine"
                  choices={lists.VaccineDefs.map((each) => ({
                    value: each.VaccineDefNum,
                    text: `${each.CVXCode} - ${each.VaccineName}`,
                  }))}
                  readOnly={readOnly}
                  onChange={(VaccineDefNum) => set({ VaccineDefNum })}
                />
              )}
              {isGiven && (
                <TextField
                  label="Manufacturer"
                  isWide
                  value={maker ? `${maker.ManufacturerCode} - ${maker.ManufacturerName}` : ""}
                  readOnly
                  onChange={() => {}}
                />
              )}
              <NoteField
                label="Note"
                hint={
                  isSmall
                    ? "Document reason not given here. Reason can include a contraindication due to a specific allergy, adverse effect, intolerance, or specific disease."
                    : "Document reason not given here. Reason can include a specific allergy, adverse effect, intolerance, declined, specific disease, etc."
                }
                value={mine.Note}
                fault={faults.Note}
                readOnly={readOnly}
                onChange={(Note) => set({ Note })}
              />
            </Fields>
            <Fields>
              <WhenField
                label="Date Time Start"
                value={mine.DateTimeStart}
                readOnly={readOnly}
                fault={faults.DateTimeStart}
                onChange={take("DateTimeStart")}
              />
              <WhenField
                label="Date Time Stop"
                value={mine.DateTimeEnd}
                readOnly={readOnly}
                fault={faults.DateTimeEnd}
                onChange={take("DateTimeEnd")}
              />
              <TextField
                label="Amount"
                value={mine.AdministeredAmt}
                fault={faults.AdministeredAmt}
                inputMode="decimal"
                readOnly={readOnly}
                onChange={(AdministeredAmt) => set({ AdministeredAmt })}
              />
              <PickField
                label="Units"
                value={mine.DrugUnitNum}
                canBeNone
                none="none"
                choices={lists.DrugUnits.map((each) => ({ value: each.DrugUnitNum, text: each.UnitIdentifier }))}
                readOnly={readOnly}
                onChange={(DrugUnitNum) => set({ DrugUnitNum })}
              />
              <TextField
                label="Lot Number"
                value={mine.LotNumber}
                readOnly={readOnly}
                onChange={(LotNumber) => set({ LotNumber })}
              />
              <DateField
                label="Date Expiration"
                value={mine.DateExpire}
                readOnly={readOnly}
                fault={faults.DateExpire}
                onChange={take("DateExpire")}
              />
              <ProviderField
                label="Ordering Provider"
                value={mine.ProvNumOrdering}
                providers={lists.Providers}
                canBeNone
                readOnly={readOnly}
                onChange={(ProvNumOrdering) => set({ ProvNumOrdering })}
              />
              <ProviderField
                label="Administering Provider"
                value={mine.ProvNumAdminister}
                providers={lists.Providers}
                canBeNone
                readOnly={readOnly}
                onChange={(ProvNumAdminister) => set({ ProvNumAdminister })}
              />
              <ChoiceField
                label="Administration Route"
                value={mine.AdministrationRoute}
                choices={choicesOf(routes)}
                readOnly={readOnly}
                onChange={(AdministrationRoute) => set({ AdministrationRoute })}
              />
              <ChoiceField
                label="Administration Site"
                value={mine.AdministrationSite}
                choices={choicesOf(sites)}
                readOnly={readOnly}
                onChange={(AdministrationSite) => set({ AdministrationSite })}
              />
              <ChoiceField
                label="Administration Note"
                value={mine.AdministrationNoteCode}
                choices={choicesOf(administrationNotes)}
                readOnly={readOnly}
                onChange={(AdministrationNoteCode) => set({ AdministrationNoteCode })}
              />
              <ChoiceField
                label="Action"
                value={mine.ActionCode}
                choices={choicesOf(actions)}
                readOnly={readOnly}
                onChange={(ActionCode) => set({ ActionCode })}
              />
              <TextField
                label="City Where Filled"
                value={mine.FilledCity}
                readOnly={readOnly}
                onChange={(FilledCity) => set({ FilledCity })}
              />
              <TextField
                label="State Where Filled"
                value={mine.FilledST}
                readOnly={readOnly}
                onChange={(FilledST) => set({ FilledST })}
              />
              <TextField label="User" value={userName} readOnly onChange={() => {}} />
            </Fields>
            {edited ? (
              <ObservationForm
                row={edited.at === null ? undefined : rows[edited.at]}
                onCancel={() => setEdited(null)}
                onKeep={(changes) =>
                  keep(
                    edited.at === null
                      ? [...rows, { stored: undefined, changes, group: free }]
                      : rows.map((row, at) => (at === edited.at ? { ...row, changes } : row)),
                  )
                }
                onRemove={() => keep(rows.filter((_, at) => at !== edited.at))}
              />
            ) : (
              <Section title="Observations">
                {rows.length === 0 && <p>No observations yet.</p>}
                <ul className={styles.observations}>
                  {rows.map((row, at) => {
                    const { IdentifyingCode = "DatePublished", ValReported = "", UcumCode } = observationOf(row);
                    const text = `${spaced(IdentifyingCode)}: ${[ValReported, UcumCode].filter(Boolean).join(" ")}`;
                    return (
                      // biome-ignore lint/suspicious/noArrayIndexKey: a new one has nothing else
                      <li key={at} className={styles.line}>
                        <CheckField
                          label={`Select ${text}`}
                          labelHidden
                          checked={ticked.has(at)}
                          onChange={(isOn) =>
                            setTicked((before) => {
                              const next = new Set(before);
                              if (isOn) next.add(at);
                              else next.delete(at);
                              return next;
                            })
                          }
                        />
                        <button type="button" className={styles.open} onClick={() => setEdited({ at })}>
                          {text}
                        </button>
                        <span className={styles.quiet}>{names[at]}</span>
                      </li>
                    );
                  })}
                </ul>
                {hint && <p role="alert">{hint}</p>}
                <div className={styles.line}>
                  <Button icon="add" onPress={() => setEdited({ at: null })}>
                    Add
                  </Button>
                  {rows.length > 0 && (
                    <>
                      <Button onPress={group}>Group</Button>
                      <Button onPress={ungroup}>Ungroup</Button>
                    </>
                  )}
                </div>
              </Section>
            )}
          </>
        );
      }}
    </RecordPanel>
  );
}

const startsAs = {
  IdentifyingCode: "DatePublished",
  ValType: "Coded",
  ValCodeSystem: "CVX",
  ValReported: "",
  UcumCode: "",
  DateObs: null,
  MethodCode: "",
} as const;

/** "Edit Vaccine Observation": kept with the vaccine, and saved with it. */
function ObservationForm({
  row,
  onKeep,
  onRemove,
  onCancel,
}: {
  row: ObservationRow | undefined;
  onKeep: (changes: Partial<Observation>) => void;
  onRemove: () => void;
  onCancel: () => void;
}) {
  const [changes, setChanges] = useState<Partial<Observation>>(row ? row.changes : startsAs);
  const [dateFault, setDateFault] = useState<string | null>(null);
  const [trouble, setTrouble] = useState("");
  const ucums = useApi("listUcums", { Query: { Limit: 1000 } }, { old: { types: ["codesystem.updated"] } });
  const mine = { ...startsAs, ...row?.stored, ...changes };
  const set = (change: Partial<Observation>) => {
    setChanges((before) => ({ ...before, ...change }));
    setTrouble("");
  };
  const units = (ucums.data?.data.Items ?? none).flatMap((one) => one.UcumCode || []);
  const keep = () => {
    const fault = dateFault ? "Please fix data entry errors first." : observationFault(mine);
    if (fault) return setTrouble(fault);
    // Units belong to a number only.
    onKeep(mine.ValType === "Numeric" || !mine.UcumCode ? changes : { ...changes, UcumCode: "" });
  };
  return (
    <Section title="Edit Vaccine Observation">
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      <Fields>
        <ChoiceField
          label="Observation Question"
          value={mine.IdentifyingCode}
          choices={choicesOf(questions)}
          onChange={(IdentifyingCode) => set({ IdentifyingCode })}
        />
        <ChoiceField
          label="Value Type"
          value={mine.ValType}
          choices={choicesOf(valueTypes)}
          onChange={(ValType) => set({ ValType })}
        />
        {mine.ValType === "Coded" && (
          <ChoiceField
            label="Value Code System"
            value={mine.ValCodeSystem}
            choices={codeSystems.map((value) => ({ value, text: value }))}
            onChange={(ValCodeSystem) => set({ ValCodeSystem })}
          />
        )}
        <TextField label="Value" value={mine.ValReported} onChange={(ValReported) => set({ ValReported })} />
        {mine.ValType === "Numeric" && (
          <PickField
            label="Value Units"
            value={mine.UcumCode || null}
            none={ucums.data && units.length === 0 ? "UCUM isn't imported" : "none"}
            choices={units.map((value) => ({ value, text: value }))}
            onChange={(UcumCode) => set({ UcumCode: UcumCode ?? "" })}
          />
        )}
        <DateField
          label="Date Observed"
          value={mine.DateObs}
          onChange={(DateObs, fault) => {
            set({ DateObs });
            setDateFault(fault);
          }}
        />
        {mine.IdentifyingCode === "FundPgmEligCat" && (
          <TextField label="Method Code" value={mine.MethodCode} onChange={(MethodCode) => set({ MethodCode })} />
        )}
      </Fields>
      <div className={styles.line}>
        <Button onPress={keep}>Keep</Button>
        <Button onPress={onCancel}>Cancel</Button>
        {row && (
          <Button kind="subtle" icon="delete" onPress={onRemove}>
            Delete
          </Button>
        )}
      </div>
    </Section>
  );
}
