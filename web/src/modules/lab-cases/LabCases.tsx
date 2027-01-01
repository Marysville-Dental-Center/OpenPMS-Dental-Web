// SPDX-License-Identifier: AGPL-3.0-or-later
// All lab cases by the day of the visit (docs/pages/lab-cases.md). What came from the laboratory is marked here in one click.
import { useRouter } from "@tanstack/react-router";
import { useMemo, useRef, useState } from "react";
import { ask } from "../../api/client";
import type { Operations } from "../../api/types";
import { useAddress } from "../../app/address";
import { useInPractice, useNow, useTimeAt } from "../../app/clock";
import { useApi } from "../../app/data";
import { wordsFor } from "../../app/form";
import { prefOf, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { daysOnPaper, PrintList } from "../../app/PrintList";
import { useOpenPanel } from "../../app/panels";
import { usePatient } from "../../app/patient";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { isInDoubt, useSave } from "../../app/saving";
import { upright, useMedia } from "../../app/useMedia";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { useToday } from "../../ui/dates";
import type { Column } from "../../ui/grid/arrange";
import { Grid, type GridHandle } from "../../ui/grid/Grid";
import { Mark, Status } from "../../ui/Mark";
import { MenuButton, type MenuEntry } from "../../ui/Menu";
import { PickField } from "../../ui/PickField";
import { Segments } from "../../ui/Segments";
import { Failed, Loading } from "../../ui/States";
import { dueShort } from "./CaseBody";
import {
  inView,
  isMissing,
  momentOf,
  momentText,
  nextStep,
  patientName,
  type Shown,
  stateOf,
  statusText,
  type View,
  views,
  wayToVisit,
} from "./cases";
import styles from "./LabCase.module.css";
import { allowed, during, productsBody, useIsSaving } from "./useCase";

const viewIn: Record<string, View> = { all: "All", none: "Without a visit" };
const inAddress: Record<View, string | undefined> = { Open: undefined, All: "all", "Without a visit": "none" };
const keyOf = (row: Shown) => row.LabCaseNum;
const noDays: readonly Shown[] = [];

export function LabCases() {
  const router = useRouter();
  const today = useToday();
  const now = useNow();
  const inPractice = useInPractice();
  const timeAt = useTimeAt();
  const tell = useTell();
  const openPanel = useOpenPanel();
  const { select } = usePatient();
  const blocked = useRights().missingAny(allowed);
  const [address, setAddress] = useAddress();
  const view = viewIn[address.view ?? ""] ?? "Open";
  const from = address.from ?? null;
  const to = address.to ?? null;
  const laboratory = Number(address.lab) || null;
  const clinic = address.clinic === undefined ? null : Number(address.clinic);
  const { lists } = useLists("Clinics", "Prefs");
  const hasClinics = lists !== undefined && prefOf(lists.Prefs, "EasyNoClinics") === "0";
  const clinics = hasClinics ? lists.Clinics.filter((one) => !one.IsHidden) : [];

  const Query = {
    ...(from && { DateFrom: from }),
    ...(to && { DateTo: to }),
    WithCompleted: view === "All",
    WithUnattached: true,
    ...(clinic !== null && { ClinicNums: [clinic] }),
  };
  const isSaving = useIsSaving();
  const answer = useApi("listLabCasesShown", { Query }, { keepsLast: true, isOn: !isSaving });
  const all: readonly Shown[] = answer.data?.data.Items ?? noDays;
  // When each is due an older server doesn't say in the list itself.
  const isOn = !blocked.needs && !blocked.why && all.some((row) => row.DateTimeDue === undefined);
  const open = useApi(
    "listLabCases",
    { Query: { Open: true, Limit: 1000 } },
    { isOn: isOn && !isSaving, old: { types: ["labcase.*"] } },
  );
  const openOnes = open.data?.data.Items;
  const dueOf = useMemo(() => {
    const due = new Map(openOnes?.map((one) => [one.LabCaseNum, one.DateTimeDue ?? null]));
    return (row: Shown): string | null =>
      row.DateTimeDue === undefined ? (due.get(row.LabCaseNum) ?? null) : row.DateTimeDue;
  }, [openOnes]);

  const rows = useMemo(
    () => inView(all, view).filter((row) => laboratory === null || row.LaboratoryNum === laboratory),
    [all, view, laboratory],
  );
  const laboratories = useMemo(() => {
    const names = new Map(all.map((row) => [row.LaboratoryNum ?? 0, row.LaboratoryName]));
    return [...names].filter(([value]) => value).map(([value, text]) => ({ value, text }));
  }, [all]);
  const unattached = inView(all, "Without a visit").length;

  const { save } = useSave("saveLabCase");
  const [busy, setBusy] = useState<ReadonlySet<number>>(new Set());
  /** Steps whose answer was lost, by case and field. The same step again is the very same save, with its time, so that it is done once. */
  const lost = useRef(new Map<string, { Body: Operations["saveLabCase"]["Body"]; etag: string | undefined }>());
  /** One step, with what is stored at this moment: the list has no version of the whole case. */
  const mark = async (row: Shown, field: "DateTimeSent" | "DateTimeRecd" | "DateTimeChecked", time: string | null) => {
    const { LabCaseNum } = row;
    const who = patientName(row);
    const step = `${LabCaseNum} ${field} ${time === null ? "back" : "done"}`;
    setBusy((before) => new Set([...before, LabCaseNum]));
    try {
      let one = lost.current.get(step);
      if (!one) {
        const { data } = await ask("getLabCaseEdit", { Path: { LabCaseNum } });
        const { LabCase } = data;
        if (time !== null && LabCase[field]) {
          tell({ kind: "info", text: `${who}: somebody else has marked this already.` });
          void answer.refetch();
          return;
        }
        const Products = productsBody(LabCase.Products ?? [], LabCase.Products ?? []);
        // newest: read for this very step
        one = { Body: { LabCaseNum, [field]: time, Products }, etag: LabCase.ETag };
      }
      const { Body, etag } = one;
      const screens = [{ name: "listLabCasesShown", inputs: { Query } }] as const;
      const saved = await during(() => save({ Body }, { etag, screens }));
      if (!saved.ok && isInDoubt(saved.error)) lost.current.set(step, one);
      else lost.current.delete(step);
      if (!saved.ok) void answer.refetch();
      if (!saved.ok) tell({ kind: "danger", text: wordsFor(saved.error) });
      else if (time === null) tell({ kind: "done", text: `${who}: taken back.` });
      else {
        const { text } = stateOf({ [field]: time });
        tell({ kind: "done", text: `${who}: ${text}.`, undo: () => void mark(row, field, null) });
      }
    } catch (error) {
      tell({ kind: "danger", text: wordsFor(error) });
    } finally {
      setBusy((before) => new Set([...before].filter((number) => number !== LabCaseNum)));
    }
  };

  const openOne = (row: Shown) => void openPanel("lab-case", { LabCaseNum: row.LabCaseNum });
  const menu = ([row]: readonly Shown[]): readonly MenuEntry[] => {
    if (!row) return [];
    const way = wayToVisit(row);
    return [
      { text: "Open", icon: "edit", onSelect: () => openOne(row) },
      {
        text: "Go to Appointment",
        icon: "appointments",
        ...("why" in way && { why: way.why }),
        onSelect: () => "to" in way && router.history.push(way.to),
      },
      {
        text: "Go to patient",
        icon: "person",
        ...(!row.PatNum && { why: "The patient is gone." }),
        onSelect: () => void select(row.PatNum).then(() => router.history.push(`/patients/${row.PatNum}`)),
      },
    ];
  };

  const columns = useMemo<readonly Column<Shown>[]>(() => {
    // Of a planned one only the day means anything, and mostly it has none.
    const visit = (row: Shown) => {
      if (row.AptStatus === "UnschedList") return "Unscheduled";
      if (row.AptStatus === "Planned") return ["Planned", dueShort(row.AptDateTime)].filter(Boolean).join(" ");
      return momentText(momentOf(row.AptDateTime, inPractice));
    };
    const stateText = (row: Shown) => {
      const { text, time } = stateOf(row);
      return [text, dueShort(time)].filter(Boolean).join(" ");
    };
    return [
      {
        id: "visit",
        head: "Appt Date Time",
        width: 146,
        text: visit,
        sortBy: (row) => row.AptDateTime ?? "",
      },
      { id: "aptStatus", head: "Appt Status", width: 92, text: statusText, isExtra: true },
      { id: "patient", head: "Patient", width: 150, grow: 2, text: patientName },
      { id: "procedures", head: "Procedures", width: 110, grow: 2, text: (row) => row.ProcDescript },
      {
        id: "due",
        head: "Due",
        width: 84,
        text: (row) => dueShort(dueOf(row)),
        sortBy: (row) => dueOf(row) ?? "",
      },
      {
        id: "status",
        head: "Status",
        width: 196,
        text: stateText,
        show: (row) => (
          <span className={styles.pair}>
            <Status kind={stateOf(row).kind}>{stateText(row)}</Status>
            {isMissing(row, today) && <Mark kind="attention">Not here</Mark>}
          </span>
        ),
      },
      {
        id: "lab",
        head: "Lab",
        width: 92,
        grow: 1,
        text: (row) => row.LaboratoryName,
        hint: (row) => row.LaboratoryPhone,
      },
      { id: "phone", head: "Lab Phone", width: 116, text: (row) => row.LaboratoryPhone, isExtra: true },
      {
        id: "instructions",
        head: "Instructions",
        width: 120,
        grow: 1,
        isExtra: true,
        text: (row) => row.Instructions,
        hint: (row) => row.Instructions,
      },
    ];
  }, [dueOf, today, inPractice]);

  /** The step that comes next: a button, and so without words for the paper. */
  const next: Column<Shown> = {
    id: "next",
    head: "Next step",
    width: 100,
    text: () => "",
    show: (row) => {
      const step = nextStep(row);
      if (!step) return null;
      const press = () => void mark(row, step.field, timeAt(now.day, now.minutes));
      return (
        <span className={styles.pair}>
          <Button {...blocked} busy={busy.has(row.LabCaseNum)} onPress={press}>
            {step.name}
          </Button>
        </span>
      );
    },
  };

  // On a tablet the steps stand beside the patient: they are what one ticks beside the delivery box.
  const isUpright = useMedia(upright);
  const of = (...ids: string[]) => columns.filter(({ id }) => ids.includes(id));
  const first = isUpright ? of("visit", "patient", "status") : columns.slice(0, 6);
  const shown = [...first, next, ...columns.filter((one) => !first.includes(one))];

  const grid = useRef<GridHandle>(null);
  const isCut = (answer.data?.data.Count ?? 0) > all.length;
  const onPaper = [
    daysOnPaper(from, to),
    view === "All" ? "" : view,
    laboratories.find((one) => one.value === laboratory)?.text ?? "",
    clinics.find((one) => one.ClinicNum === clinic)?.Abbr ?? "",
    isCut ? `The first ${all.length} only.` : "",
  ].filter(Boolean);
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const retry = () => void answer.refetch();

  return (
    <div className={styles.list}>
      <PageHead
        title="Lab Cases"
        actions={
          <>
            <PrintList
              grid={grid}
              log={{ Kind: "LabCases" }}
              title="Lab Cases"
              about={onPaper}
              isAcross
              isRead={answer.data !== undefined && !answer.isPlaceholderData}
            />
            <MenuButton
              icon="more"
              iconOnly
              iconAfter={undefined}
              entries={[
                { text: "Refresh", onSelect: retry },
                { text: "Laboratories", onSelect: () => router.history.push("/lists/laboratories") },
              ]}
            >
              More for lab cases
            </MenuButton>
          </>
        }
      >
        <Segments
          label="Which lab cases"
          value={view}
          segments={views.map((value) => ({
            value,
            text: value === "Without a visit" && unattached ? `${value} ${unattached}` : value,
          }))}
          onChange={(value) => setAddress({ view: inAddress[value] })}
        />
      </PageHead>
      <div className={styles.filters}>
        <DateField
          label="From"
          value={from}
          onChange={() => {}}
          onDone={(day) => setAddress({ from: day ?? undefined })}
        />
        <DateField label="To" value={to} onChange={() => {}} onDone={(day) => setAddress({ to: day ?? undefined })} />
        <PickField
          label="Lab"
          none="All"
          canBeNone
          value={laboratory}
          choices={laboratories}
          onChange={(value) => setAddress({ lab: value ? String(value) : undefined })}
        />
        {clinics.length > 0 && (
          <PickField
            label="Clinic"
            none="All"
            canBeNone
            value={clinic}
            choices={clinics.map((one) => ({ value: one.ClinicNum, text: one.Abbr }))}
            onChange={(value) => setAddress({ clinic: value === null ? undefined : String(value) })}
          />
        )}
      </div>
      {trouble && answer.data && (
        <Bar kind="danger" actions={<Button onPress={retry}>Retry</Button>}>
          {`${trouble.title}. What you see may have changed since.`}
        </Bar>
      )}
      {isCut && <Bar kind="warning">{`These are the first ${all.length}. Choose fewer days to see the others.`}</Bar>}
      {answer.data ? (
        <div className={styles.grid} aria-busy={answer.isPlaceholderData}>
          <Grid
            handle={grid}
            label="Lab cases"
            rows={rows}
            columns={shown}
            rowKey={keyOf}
            onOpen={openOne}
            menu={menu}
            empty={view === "Without a visit" ? "Every lab case has its visit." : "No lab cases for these days."}
          />
        </div>
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={retry}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading>Reading the lab cases</Loading>
      )}
    </div>
  );
}
