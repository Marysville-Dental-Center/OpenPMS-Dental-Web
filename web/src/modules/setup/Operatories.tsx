// SPDX-License-Identifier: AGPL-3.0-or-later
// Operatories (FormOperatories.cs, FormOperatoryEdit.cs): their order, one of them in a panel, and combining several into one.

import { useState } from "react";
import { ApiError, ask } from "../../api/client";
import { type Clinics, useClinics } from "../../app/clinics";
import { useApi } from "../../app/data";
import { defsOf, type Lists, useLists } from "../../app/lists";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useSaveAsking } from "../../app/questions";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { CheckField, ChoiceField } from "../../ui/Field";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { faultText, useSaid, versionFor } from "./asking";
import { changedSince, isLike, useNewest } from "./draft";
import { type EditColumn, EditList } from "./EditList";
import { type Conflicts, OperatoryConflicts } from "./OperatoryConflicts";
import { changesOf, draftOf, faultOf, inOrder, type Operatory, placesOf, providersFor, sharedOf } from "./operatory";
import { nextOrder } from "./order";
import { RecordPanel } from "./RecordPanel";
import styles from "./Setup.module.css";

type Practice = Lists<"Providers" | "ProviderClinicLinks" | "Clinics" | "Defs" | "Prefs">;
const all: Screen = { name: "getAllOperatorys", inputs: {} };
/** In the choice of a clinic. */
const everywhere = -1;
const noClinic = 0;

export function Operatories() {
  const answer = useApi("getAllOperatorys", {});
  const { lists, error, refetch } = useLists(
    "Providers",
    "ProviderClinicLinks",
    "Clinics",
    "Defs",
    "Prefs",
    "ApptViews",
    "ApptViewItems",
  );
  const clinics = useClinics(lists);
  const { missing } = useRights();
  const { open, close, panel } = useSidePanel();
  const [clinic, setClinic] = useState(everywhere);
  const [now, setNow] = useState<number | null>(null);
  const [conflicts, setConflicts] = useState<Conflicts | null>(null);
  const replace = useSave("replaceOperatorys");
  const said = useSaid();
  const items = answer.data?.data.Items;
  const wrong = items ? (lists ? null : error) : answer.error;
  if (!items || !lists || !clinics) {
    const trouble = wrong ? troubleOf(wrong) : null;
    return trouble ? (
      <Failed
        title={trouble.title}
        request={trouble.request}
        onRetry={() => {
          refetch();
          void answer.refetch();
        }}
      >
        <p>{trouble.text}</p>
      </Failed>
    ) : (
      <Loading />
    );
  }
  const allowed = missing("Setup");
  const hasClinics = clinics.isOn;
  const rows = items.filter((one) => clinic === everywhere || (one.ClinicNum || noClinic) === clinic);
  const provider = (number: number | null | undefined) =>
    lists.Providers.find(({ ProvNum }) => ProvNum === number)?.Abbr ?? "";
  const keyOf = (one: Operatory) => one.OperatoryNum ?? 0;
  const edit = (row?: Operatory) =>
    void open(
      <OperatoryPanel
        row={row}
        practice={lists}
        clinics={clinics}
        ClinicNum={clinic > noClinic ? clinic : null}
        place={nextOrder(items)}
        onClose={close}
      />,
    ).then((isOpen) => isOpen && setNow(row ? keyOf(row) : null));
  const order = async (keys: readonly number[]) => {
    const before = rows.map(keyOf);
    const shared = clinic === everywhere ? undefined : sharedOf(before, keys, lists);
    if (shared !== undefined) {
      const name = items.find((one) => keyOf(one) === shared)?.Abbrev || `#${shared}`;
      const text = `You cannot change the order here: ${name} also stands in an appointment view without a clinic. Choose All clinics to change it.`;
      return void said(text);
    }
    const numbers = placesOf(items.map(keyOf), keys);
    // newest: an order, of the rows that one sees
    said(await replace.save({ Body: { Items: inOrder(items, numbers) } }, { etag: answer.data?.etag, screens: [all] }));
  };
  const columns: readonly EditColumn<Operatory>[] = [
    { id: "name", head: "Op Name", kind: "show", show: (row) => row.OpName },
    { id: "abbr", head: "Abbrev", kind: "show", show: (row) => row.Abbrev },
    ...(hasClinics
      ? [
          {
            id: "clinic",
            head: "Clinic",
            kind: "show" as const,
            isExtra: true,
            show: (row: Operatory) => lists.Clinics.find(({ ClinicNum }) => ClinicNum === row.ClinicNum)?.Abbr,
          },
        ]
      : []),
    { id: "provider", head: "Provider", kind: "show", isExtra: true, show: (row) => provider(row.ProvDentist) },
    { id: "hygienist", head: "Hygienist", kind: "show", isExtra: true, show: (row) => provider(row.ProvHygienist) },
    { id: "hygiene", head: "Is Hygiene", kind: "show", isExtra: true, show: (row) => (row.IsHygiene ? "Yes" : "") },
    { id: "hidden", head: "Is Hidden", kind: "show", show: (row) => (row.IsHidden ? "Hidden" : "") },
  ];
  const list = (
    <Card
      title="Operatories"
      icon="tasks"
      actions={
        <>
          {hasClinics && (
            <ChoiceField
              label="Clinic"
              labelHidden
              value={clinic}
              choices={[
                { value: everywhere, text: "All clinics" },
                ...(clinics.isRestricted ? [] : [{ value: noClinic, text: "Without a clinic" }]),
                ...clinics.shown.map(({ ClinicNum, Abbr }) => ({
                  value: ClinicNum,
                  text: Abbr,
                })),
              ]}
              onChange={setClinic}
            />
          )}
          <Button
            {...allowed}
            onPress={() => {
              setConflicts(null);
              void open(<CombinePanel rows={items} onConflicts={setConflicts} onClose={close} />);
            }}
          >
            Combine
          </Button>
          <Button kind="primary" icon="add" {...allowed} onPress={() => edit()}>
            Add
          </Button>
        </>
      }
    >
      <p className={styles.quiet}>Setup &gt; Appointments &gt; Operatories</p>
      <EditList
        label="Operatories"
        rows={rows}
        columns={columns}
        rowKey={keyOf}
        nameOf={(row) => row.OpName ?? ""}
        now={panel ? now : null}
        isQuiet={(row) => row.IsHidden === true}
        onOpen={edit}
        onOrder={allowed.needs || allowed.why ? undefined : (keys) => void order(keys)}
      />
    </Card>
  );
  return (
    <>
      {conflicts && (
        <OperatoryConflicts
          key={conflicts.AptNums.join()}
          conflicts={conflicts}
          operatories={items}
          Providers={lists.Providers}
          onClose={() => setConflicts(null)}
        />
      )}
      {list}
    </>
  );
}

const inUse = "Operatory cannot be hidden if there are future appointments.";
/** Of those in clinics that one can't open nothing is seen in the book, so it is said how many they are. */
async function inUseText(OperatoryNum: number): Promise<string> {
  try {
    const { data } = await ask("listRecordUses", { Query: { Kind: "Operatory", Num: OperatoryNum, Limit: 1 } });
    const use = data.Uses.find(({ Use }) => Use === "FutureAppointments");
    return use?.CountElsewhere
      ? `${inUse} Future appointments: ${use.Count}. Of these, in clinics that you cannot open: ${use.CountElsewhere}.`
      : inUse;
  } catch {
    return inUse;
  }
}

function OperatoryPanel({
  row,
  practice,
  clinics,
  ClinicNum,
  place,
  onClose,
}: {
  row: Operatory | undefined;
  practice: Practice;
  clinics: Clinics;
  /** For a new one: the clinic whose operatories are shown. */
  ClinicNum: number | null;
  place: number;
  onClose: () => void;
}) {
  const { missing } = useRights();
  const create = useSave("createOperatory");
  const update = useSave("updateOperatory");
  const providers = useSave("updateOperatoryAppointmentProviders");
  const asking = useSaveAsking();
  const said = useSaid();
  const Path = { OperatoryNum: row?.OperatoryNum ?? 0 };
  const hasClinics = clinics.isOn;
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);

  const save = async (draft: ReturnType<typeof draftOf>): Promise<string | null> => {
    const Body = row && changesOf(draft, row);
    if (Body && Object.keys(Body).length === 0) return null;
    // The list has only one version for all of them.
    const version = Body && (await versionFor(() => ask("getOperatory", { Path }), row, Body));
    if (version?.fault) return version.fault;
    const saved =
      Body && version
        ? await update.save({ Path, Body }, { etag: version.etag, screens: [all] })
        : await create.save({ Body: { ...draft, ItemOrder: place } }, { screens: [all] });
    if (saved.ok) return null;
    return saved.error instanceof ApiError && saved.error.code === "in_use"
      ? inUseText(Path.OperatoryNum)
      : faultText(saved.error);
  };
  const updateAll = async () => {
    const { saved } = await asking((Answers) => providers.save({ Path, Body: { Answers } }));
    if (!saved.ok || !said(saved)) return said(saved);
    const { AptNumsChanged, AptNumsSkipped } = saved.data;
    const skipped =
      AptNumsSkipped.length > 0
        ? ` ${AptNumsSkipped.length} stayed as they are, because their provider ends before them.`
        : "";
    said({ ok: true }, `${AptNumsChanged.length} appointments were changed.${skipped}`);
    return true;
  };
  return (
    <RecordPanel
      title={row ? "Edit Operatory" : "New Operatory"}
      first={draftOf(row, ClinicNum)}
      faultOf={faultOf}
      onSave={save}
      isSaving={create.isSaving || update.isSaving}
      readOnly={readOnly}
      onClose={onClose}
      fields={(draft) => {
        const choices = (own: number | null) =>
          providersFor(practice.Providers, practice.ProviderClinicLinks, {
            ClinicNum: draft.ClinicNum,
            own,
            hasClinics,
          }).map(({ ProvNum, Abbr }) => ({ value: ProvNum, text: Abbr }));
        return [
          { kind: "text", name: "OpName", label: "Op Name", required: true },
          { kind: "text", name: "Abbrev", label: "Abbrev (max 5 char)", maxLength: 5 },
          {
            kind: "record",
            name: "ClinicNum",
            label: "Clinic",
            isOff: !hasClinics,
            // Whoever is limited to some clinics may choose those, and the one that is there stays.
            choices: clinics
              .rows(row?.ClinicNum)
              .filter(({ IsHidden, ClinicNum: number }) => !IsHidden || number === row?.ClinicNum)
              .map(({ ClinicNum: value, Abbr }) => ({ value, text: Abbr })),
          },
          {
            kind: "record",
            name: "OperatoryType",
            label: "Op Type",
            hint: "Not normally used",
            choices: defsOf(practice.Defs, "OperatoryTypes").map(({ DefNum, ItemName }) => ({
              value: DefNum,
              text: ItemName,
            })),
          },
          { kind: "record", name: "ProvDentist", label: "Provider", choices: choices(draft.ProvDentist) },
          { kind: "record", name: "ProvHygienist", label: "Hygienist", choices: choices(draft.ProvHygienist) },
          {
            kind: "switch",
            name: "IsHygiene",
            label: "Is Hygiene",
            hint: "The hygienist will be considered the main provider for this op.",
          },
          {
            kind: "switch",
            name: "SetProspective",
            label: "Set Prospective",
            hint: "Change status of patients in this operatory to Prospective.",
          },
          { kind: "switch", name: "IsHidden", label: "Is Hidden", hint: "Operatories cannot be deleted" },
        ];
      }}
      buttons={(isChanged) =>
        row && (
          <Button
            {...missing("AppointmentEdit")}
            {...(isChanged && { why: "Save the changes above first." })}
            busy={providers.isSaving}
            onPress={() => void updateAll()}
          >
            Update provs on future appts
          </Button>
        )
      }
    />
  );
}

/** What each is called where one is chosen by its name alone: of two with the same one also the abbreviation, and the number if that is no help. */
export function namesApart(rows: readonly Operatory[]): ReadonlyMap<number, string> {
  const isAlone = (text: string, of: (row: Operatory) => string) => rows.filter((row) => of(row) === text).length === 1;
  const plain = ({ OpName }: Operatory) => OpName?.trim() || "No name";
  const longer = (row: Operatory) => (row.Abbrev?.trim() ? `${plain(row)}, ${row.Abbrev.trim()}` : plain(row));
  return new Map(
    rows.map((row) => [
      row.OperatoryNum ?? 0,
      [plain, longer].map((of) => of(row)).find((text, at) => isAlone(text, at === 0 ? plain : longer)) ??
        `${longer(row)} (#${row.OperatoryNum})`,
    ]),
  );
}

/** Which ones, and which of them stays. The API counts the appointments and asks. */
function CombinePanel({
  rows,
  onConflicts,
  onClose,
}: {
  rows: readonly Operatory[];
  /** What would overlap: the page lists it in the panel's place. */
  onConflicts: (conflicts: Conflicts) => void;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<readonly number[]>([]);
  const [kept, setKept] = useState<number | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const merge = useSave("mergeOperatories");
  const newest = useNewest(useApi("getAllOperatorys", {}).data?.data.Items);
  const rowIn = (some: readonly Operatory[], key: number) => some.find(({ OperatoryNum }) => OperatoryNum === key);
  const asking = useSaveAsking();
  const said = useSaid();
  const sure = useAsk();
  const names = namesApart(rows);
  const into = kept !== null && chosen.includes(kept) ? kept : null;
  const combine = async () => {
    if (chosen.length < 2) return setFault("Choose two or more operatories.");
    if (into === null) return setFault("Choose the one to keep.");
    const text =
      "Combine all selected operatories into a single operatory? This will affect all appointments set in these operatories and could take a while to run.";
    if (!(await sure({ title: "Combine?", text, yes: "Combine", isCareful: true }))) return;
    const now = newest();
    if (now && !chosen.every((one) => isLike(rowIn(now, one), rowIn(rows, one)))) return setFault(changedSince);
    const { saved } = await asking((Answers) =>
      merge.save(
        { Body: { OperatoryNumInto: into, OperatoryNums: chosen.filter((one) => one !== into), Answers } },
        { screens: [all] },
      ),
    );
    if (saved.ok) {
      said({ ok: true }, `All appointments are in ${names.get(into)} now, and the others are hidden.`);
      return onClose();
    }
    const { error } = saved;
    if (error instanceof ApiError && error.code === "cancelled") return;
    if (error instanceof ApiError && error.code === "appointment_conflicts") {
      const { AptNums = [], count = AptNums.length } = error.problem;
      onConflicts({ AptNums, count });
      return onClose();
    }
    setFault(faultText(error));
  };
  return (
    <Panel
      title="Combine Operatories"
      message={fault && <Bar kind="danger">{fault}</Bar>}
      onClose={onClose}
      buttons={
        <Button kind="danger" busy={merge.isSaving} onPress={() => void combine()}>
          Combine
        </Button>
      }
    >
      <fieldset className={styles.ticks}>
        <legend>Which ones</legend>
        {rows.map(({ OperatoryNum = 0, IsHidden }) => (
          <CheckField
            key={OperatoryNum}
            label={`${names.get(OperatoryNum)}${IsHidden ? " (hidden)" : ""}`}
            checked={chosen.includes(OperatoryNum)}
            onChange={(isOn) => {
              setChosen(isOn ? [...chosen, OperatoryNum] : chosen.filter((one) => one !== OperatoryNum));
              setFault(null);
            }}
          />
        ))}
      </fieldset>
      <ChoiceField
        label="Keep this one"
        value={into}
        none="Choose one"
        choices={chosen.map((value) => ({ value, text: names.get(value) ?? "" }))}
        onChange={(next) => {
          setKept(next);
          setFault(null);
        }}
      />
      <p className={styles.quiet}>You cannot undo this. The others are hidden afterwards.</p>
    </Panel>
  );
}
