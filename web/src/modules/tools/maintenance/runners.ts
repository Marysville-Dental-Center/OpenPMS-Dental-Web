// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs one check of Database Maintenance. The API has the checks of each area behind an operation of its own; some are run in several.
import { useMemo } from "react";
import type { Operations, Schemas } from "../../../api/types";
import { type Saved, useSave } from "../../../app/saving";

export type Mode = "Check" | "Breakdown" | "Fix";
export interface Found {
  count: number;
  log: string;
  references: readonly Schemas["RecordReference"][];
}
type Ran = { ok: true; found: Found } | { ok: false; error: unknown };
type Run = (Check: string, Mode: Mode, PatNum: number | null, Verbose: boolean) => Promise<Ran>;

interface Answer {
  NumberFound?: number;
  Count?: number;
  Log: string;
  References?: readonly Schemas["RecordReference"][];
}
const ranOf = (saved: Saved<keyof Operations>): Ran => {
  if (!saved.ok) return saved;
  const { NumberFound, Count = 0, Log, References = [] } = saved.data as Answer;
  return { ok: true, found: { count: NumberFound ?? Count, log: Log, references: References } };
};

/** Each has the same body; which names it takes stands in checks.data.ts, and a test holds that against the specification. */
function useArea(name: MaintenanceOperation): Run {
  const { save } = useSave(name, { hasOwnRule: true });
  return useMemo(() => {
    const send = save as unknown as (inputs: { Body: object }) => Promise<Saved<keyof Operations>>;
    return async (Check, Mode, PatNum, Verbose) =>
      ranOf(await send({ Body: { Check, Mode, ...(PatNum && { PatNum }), ...(Verbose && { Verbose }) } }));
  }, [save]);
}
function useEmail(): Run {
  const { save } = useSave("runEmailMaintenance", { hasOwnRule: true });
  return useMemo(() => {
    const send = save as unknown as (inputs: { Body: object }) => Promise<Saved<keyof Operations>>;
    return async (Name, Mode) => ranOf(await send({ Body: { Name, Mode } }));
  }, [save]);
}

/** The two about recalls have operations of their own, which count under other names and have no break down. */
function useRecalls(): Run {
  const types = useSave("repairRecallsWithMissingType", { hasOwnRule: true }).save;
  const triggers = useSave("repairRecallTriggersWithBadCode", { hasOwnRule: true }).save;
  return useMemo(
    () => async (Check, Mode) => {
      const Body = { Mode: Mode === "Fix" ? ("Fix" as const) : ("Check" as const) };
      if (Check === "RecallsWithInvalidRecallType") {
        const saved = await types({ Body });
        if (!saved.ok) return saved;
        const { RecallsFound: count, RecallTypesAdded: added } = saved.data;
        const fixed = Mode === "Fix" ? ` Temporary recall types added: ${added}. Give them their names.` : "";
        return {
          ok: true,
          found: { count, log: count ? `Recalls without a recall type: ${count}.${fixed}` : "", references: [] },
        };
      }
      const saved = await triggers({ Body });
      if (!saved.ok) return saved;
      const { TriggersFound: count, TriggersDeleted: gone } = saved.data;
      const fixed = Mode === "Fix" ? ` Deleted: ${gone}.` : "";
      return {
        ok: true,
        found: {
          count,
          log: count ? `Recall triggers without a procedure code: ${count}.${fixed}` : "",
          references: [],
        },
      };
    },
    [types, triggers],
  );
}

type MaintenanceOperation = Extract<keyof Operations, `run${string}MaintenanceCheck`>;

/** One line for each area, always the same ones: hooks may not change their number. */
export function useRunners(): Readonly<Record<Area, Run>> {
  return {
    Accounting: useArea("runAccountingMaintenanceCheck"),
    Appointments: useArea("runAppointmentsMaintenanceCheck"),
    Claims: useArea("runClaimsMaintenanceCheck"),
    Clinical: useArea("runClinicalMaintenanceCheck"),
    Email: useEmail(),
    Images: useArea("runImagesMaintenanceCheck"),
    Insurance: useArea("runInsuranceMaintenanceCheck"),
    Ledger: useArea("runLedgerMaintenanceCheck"),
    Patients: useArea("runPatientsMaintenanceCheck"),
    Procedures: useArea("runProceduresMaintenanceCheck"),
    ProgramLinks: useArea("runProgramLinksMaintenanceCheck"),
    Recalls: useRecalls(),
    Security: useArea("runSecurityMaintenanceCheck"),
    Setup: useArea("runSetupMaintenanceCheck"),
    Supplies: useArea("runSuppliesMaintenanceCheck"),
    Tasks: useArea("runTasksMaintenanceCheck"),
    TimeCard: useArea("runTimeCardMaintenanceCheck"),
    TreatPlans: useArea("runTreatPlansMaintenanceCheck"),
  };
}

export const areas = [
  "Accounting",
  "Appointments",
  "Claims",
  "Clinical",
  "Email",
  "Images",
  "Insurance",
  "Ledger",
  "Patients",
  "Procedures",
  "ProgramLinks",
  "Recalls",
  "Security",
  "Setup",
  "Supplies",
  "Tasks",
  "TimeCard",
  "TreatPlans",
] as const;
export type Area = (typeof areas)[number];
