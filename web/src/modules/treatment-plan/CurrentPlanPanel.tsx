// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel of an active, inactive or new plan: its words, and which of the patient's planned procedures are on it. Nothing of it is saved
// before Save.
import { type ReactNode, useMemo, useState } from "react";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useUnsaved } from "../../app/panel";
import { useOpenPanel } from "../../app/panels";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Fields, NoteField, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import type { MenuEntries } from "../../ui/Menu";
import { Panel, Section } from "../../ui/Panel";
import { Segments } from "../../ui/Segments";
import { currentPlanActions } from "./actions";
import type { EditWindow } from "./answers";
import { draftOf, headingFault, isActiveDraft, isPlanChanged, makeActive, onPlan, takeOff, takeOn } from "./editing";
import type { Lists } from "./lists";
import { type PlanProcedure, procedureLists } from "./plans";
import { gone, Read, Trouble } from "./Read";
import { useLists } from "./reading";
import { type DraftConflict, usePlanSaves } from "./saves";
import type { NotDone } from "./sending";
import styles from "./TreatmentPlan.module.css";

const plain: readonly Column<PlanProcedure>[] = [
  { id: "status", head: "Status", width: 48, text: (row) => row.status },
  { id: "tooth", head: "Tth", width: 36, text: (row) => row.tooth },
  { id: "area", head: "Surf", width: 48, text: (row) => row.area },
  { id: "code", head: "Code", width: 56, text: (row) => row.code },
  { id: "description", head: "Description", width: 110, grow: 1, isWrapped: true, text: (row) => row.description },
  { id: "plans", head: "TPs", width: 36, align: "center", text: (row) => String(row.plans) },
  { id: "appointments", head: "Apt", width: 40, align: "center", text: (row) => row.appointments },
];
const procedureKey = (row: PlanProcedure) => row.ProcNum;

function ProcedureList({
  title,
  about,
  rows,
  action,
  menu,
}: {
  title: string;
  about: string;
  rows: readonly PlanProcedure[];
  /** What the button of each row does. */
  action: { text: string; run: (ProcNums: readonly number[]) => void } | null;
  menu: (rows: readonly PlanProcedure[]) => MenuEntries;
}) {
  const [filter, setFilter] = useState("");
  const wanted = filter.trim().toLowerCase();
  const fits = rows.filter((row) =>
    [row.tooth, row.code, row.description].some((text) => text.toLowerCase().includes(wanted)),
  );
  const columns = useMemo(
    (): readonly Column<PlanProcedure>[] =>
      action
        ? [
            ...plain,
            {
              id: "action",
              head: "Change",
              width: 92,
              text: () => "",
              show: (row) => <Button onPress={() => action.run([row.ProcNum])}>{action.text}</Button>,
            },
          ]
        : plain,
    [action],
  );
  return (
    <Section title={title} actions={<span className={styles.quiet}>{about}</span>}>
      {rows.length > 8 && (
        <TextField
          label={`Filter ${title}`}
          labelHidden
          type="search"
          placeholder="Filter by tooth, code or description"
          value={filter}
          onChange={setFilter}
        />
      )}
      <div className={`${styles.list} ${fits.length === 0 ? styles.none : ""}`}>
        <Grid
          label={title}
          rows={fits}
          columns={columns}
          rowKey={procedureKey}
          selection="many"
          menu={menu}
          actions={(these) =>
            action && <Button onPress={() => action.run(these.map((row) => row.ProcNum))}>{action.text}</Button>
          }
          empty={rows.length > 0 ? "Nothing fits the filter." : "None."}
        />
      </div>
    </Section>
  );
}

export function CurrentPlanPanel({
  PatNum,
  TreatPlanNum,
  onCreated,
  onClose,
}: {
  PatNum: number;
  /** null: a new one. */
  TreatPlanNum: number | null;
  onCreated?: (TreatPlanNum: number) => void;
  onClose: () => void;
}) {
  const answer = useApi(
    "getTreatPlanEdit",
    { Path: { PatNum }, ...(TreatPlanNum !== null && { Query: { TreatPlanNum } }) },
    { shown: { PatNums: [PatNum] } },
  );
  const { lists, error, retry } = useLists();
  const window = answer.data?.data;
  if (window && lists)
    return (
      <CurrentPlan
        window={window}
        lists={lists}
        isGone={answer.error !== null && answer.error !== undefined}
        onCreated={onCreated}
        onClose={onClose}
      />
    );
  return (
    <Panel title={TreatPlanNum === null ? "New TP" : "Current Treatment Plan"} onClose={onClose}>
      <Read
        data={undefined}
        error={answer.error ?? error}
        retry={() => {
          void answer.refetch();
          if (error) retry();
        }}
        gone={gone}
      >
        {() => null}
      </Read>
    </Panel>
  );
}

function CurrentPlan({
  window,
  lists,
  isGone,
  onCreated,
  onClose,
}: {
  window: EditWindow;
  lists: Lists;
  isGone: boolean;
  onCreated: ((TreatPlanNum: number) => void) | undefined;
  onClose: () => void;
}) {
  const { PatNum, TreatPlan } = window;
  const isNew = TreatPlan === null;
  const rights = useRights();
  const tell = useTell();
  const openPanel = useOpenPanel();
  const saves = usePlanSaves(PatNum);
  const [opened, setOpened] = useState(() => draftOf(window, lists.planNote));
  const [draft, setDraft] = useState(opened);
  const [trouble, setTrouble] = useState<NotDone | DraftConflict | null>(null);
  const [told, setTold] = useState("");
  const isActive = isActiveDraft(window, draft);
  const isUnassigned = !isNew && TreatPlan.TreatPlanNum === window.TreatPlanNumUnassigned && !isActive;
  const isChanged = isPlanChanged(opened, draft);
  useUnsaved(isChanged);
  const may = currentPlanActions({ isActive, isNew, isUnassigned }, rights);
  const both = useMemo(() => procedureLists(window, lists, onPlan(window, draft)), [window, lists, draft]);
  const change = (next: Partial<typeof draft>) => setDraft({ ...draft, ...next });
  const fault = headingFault(draft.Heading);

  const save = async () => {
    if (may.save.needs || may.save.why || fault) return false;
    const done = isNew
      ? await saves.createPlan(draft)
      : await saves.saveDraft(TreatPlan.TreatPlanNum ?? 0, opened, draft);
    if (done.is === "done" || done.is === "nothing") {
      if (isNew && done.is === "done") onCreated?.(done.data as number);
      if (done.is === "done") tell({ kind: "done", text: isNew ? "The plan is made" : "The plan is saved" });
      onClose();
      return true;
    }
    setTrouble(done);
    return false;
  };
  const remove = async () => {
    if (isNew) return;
    const { TreatPlanNum = 0, Heading = "", TPStatus = "Inactive" } = TreatPlan;
    const done = await saves.deletePlan({ TreatPlanNum, Heading, TPStatus }, window.TreatPlanETag);
    if (done.is === "done") onClose();
    else if (done.is !== "nothing") setTrouble(done);
  };

  const off = useMemo(
    () => ({
      text: "Take Off",
      run: (ProcNums: readonly number[]) => {
        const next = takeOff(window, draft, ProcNums);
        setTold(next.why);
        setDraft(next.draft);
      },
    }),
    [window, draft],
  );
  const on = useMemo(
    () => ({
      text: "Add",
      run: (ProcNums: readonly number[]) => {
        setTold("");
        setDraft(takeOn(draft, ProcNums));
      },
    }),
    [draft],
  );
  const visits = (these: readonly PlanProcedure[]): MenuEntries => {
    const row = window.Procedures.find((one) => one.ProcNum === these[0]?.ProcNum);
    const visit = (text: string, AptNum: number | null | undefined, none: string) => ({
      text,
      why: these.length !== 1 ? "Select one procedure." : AptNum ? undefined : none,
      onSelect: () => AptNum && void openPanel("appointment", { AptNum }, { comesBack: true }),
    });
    return [
      visit("Go To Appointment", row?.AptNum, "It is on no appointment."),
      visit("Go To Planned Appointment", row?.PlannedAptNum, "It is on no planned appointment."),
    ];
  };

  const message: ReactNode = isGone ? (
    <Bar kind="warning">{gone}</Bar>
  ) : trouble?.is === "conflict" ? (
    <Bar
      kind="warning"
      actions={
        <>
          <Button
            onPress={() => {
              // One's own goes over theirs, which one has seen now.
              setOpened({ ...opened, ...trouble.theirs });
              setTrouble(null);
            }}
          >
            Keep mine
          </Button>
          <Button
            onPress={() => {
              setOpened({ ...opened, ...trouble.theirs });
              setDraft({ ...draft, ...trouble.theirs });
              setTrouble(null);
            }}
          >
            Take theirs
          </Button>
        </>
      }
    >
      {`${trouble.text} It is now: ${[trouble.theirs.Heading, trouble.theirs.TPType, trouble.theirs.Note].filter(Boolean).join(" · ")}`}
    </Bar>
  ) : trouble ? (
    <Trouble of={trouble} />
  ) : told ? (
    <Bar kind="info" onClose={() => setTold("")}>
      {told}
    </Bar>
  ) : undefined;

  return (
    <Panel
      title={isNew ? "New TP" : "Current Treatment Plan"}
      about={!isNew && `${TreatPlan.Heading}, ${isUnassigned ? "for procedures on no other plan" : TreatPlan.TPStatus}`}
      isWide
      message={message}
      isUnsaved={isChanged}
      isSaving={saves.isSaving}
      {...(!may.save.needs && !may.save.why && { onSave: save })}
      onClose={onClose}
      buttons={
        <>
          <Button {...may.makeActive} onPress={() => setDraft(makeActive(window, draft))}>
            Make Active Treatment Plan
          </Button>
          {!isNew && (
            <Button kind="danger" {...may.remove} onPress={() => void remove()}>
              Delete
            </Button>
          )}
        </>
      }
    >
      {!isUnassigned && (
        <Fields>
          <TextField
            label="Heading"
            value={draft.Heading}
            maxLength={255}
            fault={fault}
            onChange={(Heading) => change({ Heading })}
          />
          <NoteField kind="TreatPlan" label="Note" value={draft.Note} rows={3} onChange={(Note) => change({ Note })} />
        </Fields>
      )}
      {!isUnassigned && (
        <div className={styles.planType}>
          <span>Plan Type</span>
          <Segments
            label="Plan Type"
            value={draft.TPType}
            segments={[
              { value: "Insurance", text: "Insurance" },
              { value: "Discount", text: "Discount" },
            ]}
            onChange={(TPType) => change({ TPType })}
          />
        </div>
      )}
      <ProcedureList
        title={isUnassigned ? "Unassigned Procedures" : "Treatment Planned Procedures"}
        about={`${both.isOn.length} on this plan`}
        rows={both.isOn}
        action={isUnassigned ? null : off}
        menu={visits}
      />
      {!isUnassigned && (
        <ProcedureList
          title="Available Procedures"
          about={`${both.isAvailable.length} on other plans`}
          rows={both.isAvailable}
          action={on}
          menu={visits}
        />
      )}
      <p className={styles.quiet}>
        Apt: S scheduled, U unscheduled, C complete, B broken, P planned. TPs: on how many plans.
      </p>
    </Panel>
  );
}
