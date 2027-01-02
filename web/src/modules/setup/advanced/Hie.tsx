// SPDX-License-Identifier: AGPL-3.0-or-later
// HIE (FormHieSetup.cs): summaries of care that go by themselves into the folder of a health information exchange, by clinic.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useClinics } from "../../../app/clinics";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { timeText } from "../../../ui/dates";
import { Mark } from "../../../ui/Mark";
import { TimeField } from "../../../ui/TimeField";
import { ifRead } from "../../../ui/wrong";
import { faultText } from "../asking";
import { EditList } from "../EditList";
import { ListPage } from "../ListPage";
import { hmsOf, minutesIn } from "../manage/timeRules";
import { RecordPanel } from "../RecordPanel";
import { JobState, useJobs } from "./jobs";
import { useMoment } from "./times";

type Hie = Required<Schemas["HieClinic"]>;
interface Row {
  /** 0 is the practice. */
  clinic: number;
  name: string;
  hie: Hie | undefined;
}
interface Draft {
  IsEnabled: boolean;
  PathExportCCD: string;
  isMedicaidOnly: boolean;
  minutes: number | null;
}
const usual = 21 * 60;

/** A clinic begins as the practice is. */
export const draftOf = (own: Hie | undefined, practice: Hie | undefined): Draft => {
  const from = own ?? practice;
  return {
    IsEnabled: own?.IsEnabled ?? true,
    PathExportCCD: from?.PathExportCCD ?? "",
    isMedicaidOnly: from?.SupportedCarrierFlags.includes("Medicaid") ?? false,
    minutes: from ? (minutesIn(from.TimeOfDayExportCCD) ?? 0) : usual,
  };
};
export const hieFault = ({ IsEnabled, PathExportCCD, minutes }: Draft): string | null =>
  IsEnabled && !PathExportCCD.trim()
    ? "Export Path cannot be blank."
    : minutes === null
      ? "A valid time must be entered."
      : null;

export function HieSetup() {
  const { lists, error } = useLists("Clinics", "Prefs");
  const clinics = useClinics(lists);
  const answer = useApi("getAllHieClinics", {}, { old: { types: ["hieclinic.*"] } });
  const { missing } = useRights();
  const { open, close } = useSidePanel();
  const { save, isSaving } = useSave("replaceHieClinics");
  const check = useSave("checkHieExportFolder");
  const { jobs, features } = useJobs();
  const moment = useMoment();
  const ask = useAsk();
  const allowed = missing("Setup");
  const readOnly = Boolean(allowed.needs || allowed.why);
  const all = (answer.data?.data.Items ?? []) as readonly Hie[];
  const of = (clinic: number) => all.find(({ ClinicNum }) => (ClinicNum ?? 0) === clinic);
  const jobOf = ({ hie }: Row) =>
    jobs?.find(
      ({ JobType, Settings: { HieClinicNum } }) => JobType === "HieExport" && HieClinicNum === hie?.HieClinicNum,
    );
  const rows: readonly Row[] = [
    ...(clinics?.isRestricted ? [] : [{ clinic: 0, name: "Practice", hie: of(0) }]),
    ...(clinics?.isOn && lists
      ? clinics
          .rows()
          .filter(({ IsHidden, ClinicNum }) => !IsHidden || of(ClinicNum))
          .map(({ ClinicNum, Abbr }) => ({
            clinic: ClinicNum,
            name: Abbr,
            hie: of(ClinicNum),
          }))
      : []),
  ];
  const store = async ({ clinic, hie }: Row, draft: Draft): Promise<string | null | undefined> => {
    const PathExportCCD = draft.PathExportCCD.trim();
    if (draft.IsEnabled) {
      const tried = await check.save({ Body: { PathExportCCD } });
      const why = tried.ok ? (tried.data.Usable ? "" : (tried.data.Message ?? "")) : faultText(tried.error);
      const isGood = tried.ok && tried.data.Usable;
      const text = `The server can't write there, and nothing would be exported. ${why}`;
      if (!isGood && !(await ask({ title: "Save this folder?", text, yes: "Save anyway", isCareful: true })))
        return undefined;
    }
    const item = {
      HieClinicNum: hie?.HieClinicNum ?? null,
      ClinicNum: clinic || null,
      SupportedCarrierFlags: [draft.isMedicaidOnly ? ("Medicaid" as const) : ("AllCarriers" as const)],
      PathExportCCD,
      TimeOfDayExportCCD: hmsOf(draft.minutes),
      IsEnabled: draft.IsEnabled,
    };
    const Items = hie ? all.map((one) => (one.HieClinicNum === hie.HieClinicNum ? item : one)) : [...all, item];
    // newest: the panel gets what it was opened with, and keeps that
    const sent = await save({ Body: { Items } }, { etag: answer.data?.etag ?? null });
    await answer.refetch();
    return sent.ok ? null : faultText(sent.error);
  };
  const edit = (row: Row) =>
    void open(
      <HiePanel
        key={row.clinic}
        row={row}
        first={draftOf(row.hie, of(0))}
        readOnly={readOnly}
        isSaving={isSaving || check.isSaving}
        onSave={(draft) => store(row, draft)}
        onClose={close}
      />,
    );
  return (
    <ListPage
      title="HIE"
      where="Setup > Advanced Setup"
      about="Summaries of care for a health information exchange. The server writes them into the folder every 5 minutes for an hour, from the time of the day."
      isReady={lists !== undefined && answer.data !== undefined}
      error={error ?? answer.error}
      onRetry={() => void answer.refetch()}
    >
      {features && !features.includes("HieExport") && (
        <Bar kind="warning">This server doesn't export them yet: nothing is written until it does.</Bar>
      )}
      <EditList<Row>
        label="HIE by clinic"
        rows={rows}
        rowKey={({ clinic }) => clinic}
        nameOf={({ name }) => name}
        onOpen={edit}
        isQuiet={({ hie }) => !hie?.IsEnabled}
        columns={[
          { id: "name", head: "Clinic", kind: "show", show: ({ name }) => name },
          {
            id: "on",
            head: "Enabled",
            width: "7rem",
            kind: "show",
            show: ({ hie }) => (hie?.IsEnabled ? <Mark kind="good">On</Mark> : hie ? "Off" : "Not set"),
          },
          { id: "path", head: "Export Path", kind: "show", isExtra: true, show: ({ hie }) => hie?.PathExportCCD },
          {
            id: "who",
            head: "Patients",
            kind: "show",
            isExtra: true,
            show: ({ hie }) => hie && (hie.SupportedCarrierFlags.includes("Medicaid") ? "Medicaid only" : "All"),
          },
          {
            id: "time",
            head: "Time",
            width: "6rem",
            kind: "show",
            show: ({ hie }) => hie && timeText(minutesIn(hie.TimeOfDayExportCCD) ?? 0),
          },
          ...(jobs
            ? [
                {
                  id: "last",
                  head: "Time of Last Run",
                  kind: "show" as const,
                  isExtra: true,
                  show: (row: Row) => moment(jobOf(row)?.LastRunAt),
                },
                {
                  id: "state",
                  head: "How it went",
                  kind: "show" as const,
                  show: (row: Row) =>
                    row.hie?.IsEnabled && <JobState job={jobOf(row)} without="Its job is made shortly" />,
                },
              ]
            : []),
        ]}
        menu={(row) => [{ text: readOnly ? "Open" : "Edit", onSelect: () => edit(row) }]}
      />
    </ListPage>
  );
}

function HiePanel({
  row,
  first,
  readOnly,
  isSaving,
  onSave,
  onClose,
}: {
  row: Row;
  first: Draft;
  readOnly: boolean;
  isSaving: boolean;
  onSave: (draft: Draft) => Promise<string | null | undefined>;
  onClose: () => void;
}) {
  const check = useSave("checkHieExportFolder");
  const [said, setSaid] = useState<{ kind: "done" | "danger"; text: string } | null>(null);
  const look = async (PathExportCCD: string) => {
    const sent = await check.save({ Body: { PathExportCCD } });
    if (!sent.ok) return setSaid({ kind: "danger", text: faultText(sent.error) });
    const { Usable, Message } = sent.data;
    setSaid(
      Usable
        ? { kind: "done", text: "The server can write there." }
        : { kind: "danger", text: Message ?? "The server can't write there." },
    );
  };
  return (
    <RecordPanel<Draft>
      title="HIE Setup"
      about={row.name}
      first={first}
      readOnly={readOnly}
      isSaving={isSaving}
      faultOf={hieFault}
      onSave={onSave}
      onClose={onClose}
      fields={({ PathExportCCD }) => [
        { kind: "switch", name: "IsEnabled", label: "Enabled" },
        {
          kind: "text",
          name: "PathExportCCD",
          label: "Export Path",
          hint: "A shared folder that the server reaches, not one of this computer.",
        },
        {
          kind: "own",
          label: "Check",
          isOff: readOnly,
          show: () => (
            <>
              <Button
                busy={check.isSaving}
                {...(!PathExportCCD.trim() && { why: "There is no folder yet." })}
                onPress={() => void look(PathExportCCD.trim())}
              >
                Check the folder
              </Button>
              {said && <Bar kind={said.kind}>{said.text}</Bar>}
            </>
          ),
        },
        {
          kind: "own",
          label: "Time",
          show: ({ minutes }, set) => (
            <TimeField
              label="Time of day to export"
              value={minutes}
              readOnly={readOnly}
              onChange={ifRead((next) => set({ minutes: next }))}
            />
          ),
        },
        { kind: "switch", name: "isMedicaidOnly", label: "Only patients with Medicaid" },
      ]}
    />
  );
}
