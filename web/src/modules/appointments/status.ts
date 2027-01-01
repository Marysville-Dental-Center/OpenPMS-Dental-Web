// SPDX-License-Identifier: AGPL-3.0-or-later
// The confirmation status with one click, from the book and from the panel. The API fills in the time of arriving, seating and leaving
// where the practice has tied it to a status.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { defsOf, isPrefOn, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSave } from "../../app/saving";
import { fromArgb } from "../../ui/colors";
import { screensOf, versionAfter } from "./saved";

export interface Status {
  number: number;
  name: string;
  color: string;
  /** The practice doesn't use it any more. */
  isHidden: boolean;
}

type Before = Pick<
  Schemas["Appointment"],
  "AptNum" | "Confirmed" | "DateTimeArrived" | "DateTimeSeated" | "DateTimeDismissed"
> & { hasProcedures: boolean };
const times = ["DateTimeArrived", "DateTimeSeated", "DateTimeDismissed"] as const;

const none: readonly never[] = [];

/** The same version in a header and in a body may differ in its quotes. */
const bare = (etag: string): string => etag.replace(/^W\/|"/g, "");

/** All there are, and those one may still choose. */
export function useStatuses(): {
  of: (number: number | null | undefined) => Status | undefined;
  all: readonly Status[];
  /** With the hidden ones. */
  every: readonly Status[];
} {
  const { lists } = useLists("Defs");
  return useMemo(() => {
    const every = defsOf(lists?.Defs ?? [], "ApptConfirmed", { withHidden: true }).map((one) => ({
      number: one.DefNum,
      name: one.ItemName,
      color: fromArgb(one.ItemColor) ?? "#ffffff",
      isHidden: one.IsHidden,
    }));
    return {
      every,
      all: every.filter((one) => !one.isHidden),
      of: (number) => every.find((one) => one.number === number),
    };
  }, [lists]);
}

/** `setStatus(appointment, status, "Sample, Anna")`. It says what was done, or why not, and offers the way back. */
export function useSetStatus(): (before: Before, status: Status, name: string) => Promise<void> {
  const memory = useQueryClient();
  const tell = useTell();
  const statuses = useStatuses();
  const { may } = useRights();
  const prefs = useLists("Prefs").lists?.Prefs ?? none;
  const { save: confirm } = useSave("confirmAppointment");
  const { save: saveEdit } = useSave("saveAppointmentEdit");

  return useCallback(
    async (before, status, name) => {
      const AptNum = before.AptNum ?? 0;
      const failed = (error: unknown) => {
        const { title, text } = troubleOf(error);
        tell({ kind: "danger", text: `${name}: ${title}. ${text}` });
      };
      const done = await confirm(
        { Path: { AptNum }, Body: { Confirmed: status.number, Source: "Schedule" } },
        { screens: screensOf(memory) },
      );
      if (!done.ok) {
        failed(done.error);
        return;
      }
      const version = versionAfter(memory, done.data);
      const isStamped = times.some((time) => (done.data[time] ?? null) !== (before[time] ?? null));
      const was = before.Confirmed;

      const undo = async () => {
        try {
          // Taken back only if nobody has changed it since.
          const now = await ask("getAppointmentEdit", { Path: { AptNum } });
          const current = now.data.Appointment?.ETag;
          if (!version || !current || bare(current) !== bare(version)) {
            tell({ kind: "warning", text: `${name}: someone else changed this meanwhile. It stays as it is.` });
            return;
          }
          const back =
            !isStamped && was
              ? await confirm(
                  { Path: { AptNum }, Body: { Confirmed: was, Source: "Schedule" } },
                  { screens: screensOf(memory) },
                )
              : await saveEdit(
                  {
                    Body: {
                      AptNum,
                      Appointment: {
                        Confirmed: was ?? null,
                        ...Object.fromEntries(times.map((time) => [time, before[time] ?? null])),
                      },
                      ProcNums: now.data.Procedures.flatMap((one) =>
                        one.AptNum === AptNum && one.ProcNum ? [one.ProcNum] : [],
                      ),
                    },
                  },
                  { etag: current, screens: screensOf(memory) },
                );
          if (back.ok) tell({ kind: "done", text: `${name}: ${statuses.of(was)?.name ?? "no status"} again` });
          else failed(back.error);
        } catch (error) {
          failed(error);
        }
      };
      // Without the right to edit, the time that was filled in can't be taken away again. Without a version nobody could tell whether somebody
      // else has changed the appointment since.
      // And that save wants a procedure, where the practice wants one on each appointment.
      const byEdit = may("AppointmentEdit") && (before.hasProcedures || !isPrefOn(prefs, "ApptsRequireProc"));
      const canUndo = version !== null && was !== status.number && (isStamped || !was ? byEdit : true);
      tell({ kind: "done", text: `${name}: ${status.name}`, ...(canUndo && { undo: () => void undo() }) });
    },
    [memory, tell, statuses, may, prefs, confirm, saveEdit],
  );
}
