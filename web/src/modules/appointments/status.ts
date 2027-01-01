// SPDX-License-Identifier: AGPL-3.0-or-later
// The confirmation status with one click, from the book and from the panel. The API fills in the time of arriving, seating and leaving
// where the practice has tied it to a status.
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { ask } from "../../api/client";
import type { Schemas } from "../../api/types";
import { defsOf, useLists } from "../../app/lists";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { fromArgb } from "../../ui/colors";

export interface Status {
  number: number;
  name: string;
  color: string;
}

type Before = Pick<
  Schemas["Appointment"],
  "AptNum" | "Confirmed" | "DateTimeArrived" | "DateTimeSeated" | "DateTimeDismissed"
>;
const times = ["DateTimeArrived", "DateTimeSeated", "DateTimeDismissed"] as const;

/** The same version in a header and in a body may differ in its quotes. */
const bare = (etag: string): string => etag.replace(/^W\/|"/g, "");

/** All there are, and those one may still choose. */
export function useStatuses(): {
  of: (number: number | null | undefined) => Status | undefined;
  all: readonly Status[];
} {
  const { lists } = useLists("Defs");
  return useMemo(() => {
    const read = (withHidden: boolean) =>
      defsOf(lists?.Defs ?? [], "ApptConfirmed", { withHidden }).map((one) => ({
        number: one.DefNum,
        name: one.ItemName,
        color: fromArgb(one.ItemColor) ?? "#ffffff",
      }));
    const every = read(true);
    return { all: read(false), of: (number) => every.find((one) => one.number === number) };
  }, [lists]);
}

/** `setStatus(appointment, status, "Sample, Anna")`. It says what was done, or why not, and offers the way back. */
export function useSetStatus(): (before: Before, status: Status, name: string) => Promise<void> {
  const memory = useQueryClient();
  const tell = useTell();
  const statuses = useStatuses();
  const { may } = useRights();
  const { save: confirm } = useSave("confirmAppointment");
  const { save: saveEdit } = useSave("saveAppointmentEdit");

  return useCallback(
    async (before, status, name) => {
      const AptNum = before.AptNum ?? 0;
      const failed = (error: unknown) => {
        const { title, text } = troubleOf(error);
        tell({ kind: "danger", text: `${name}: ${title}. ${text}` });
      };
      /** The day that is on the screen comes with the answer. The appointment in the panel is read again. */
      const screens = (): Screen[] =>
        (["getAppointmentPeriod", "getAppointmentEdit"] as const).flatMap((operation) =>
          memory
            .getQueryCache()
            .findAll({ queryKey: [operation], type: "active" })
            .map(({ queryKey }) => ({ name: operation, inputs: queryKey[1] }) as Screen),
        );
      const done = await confirm(
        { Path: { AptNum }, Body: { Confirmed: status.number, Source: "Schedule" } },
        { screens: screens() },
      );
      if (!done.ok) {
        failed(done.error);
        return;
      }
      const isStamped = times.some((time) => (done.data[time] ?? null) !== (before[time] ?? null));
      const was = before.Confirmed;

      const undo = async () => {
        try {
          // Taken back only if nobody has changed it since.
          const now = await ask("getAppointmentEdit", { Path: { AptNum } });
          const version = now.data.Appointment?.ETag;
          if (!version || !done.etag || bare(version) !== bare(done.etag)) {
            tell({ kind: "warning", text: `${name}: someone else changed this meanwhile. It stays as it is.` });
            return;
          }
          const back =
            !isStamped && was
              ? await confirm(
                  { Path: { AptNum }, Body: { Confirmed: was, Source: "Schedule" } },
                  { screens: screens() },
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
                  { etag: version, screens: screens() },
                );
          if (back.ok) tell({ kind: "done", text: `${name}: ${statuses.of(was)?.name ?? "no status"} again` });
          else failed(back.error);
        } catch (error) {
          failed(error);
        }
      };
      // Without the right to edit, the time that was filled in can't be taken away again. Without a version nobody could tell whether somebody
      // else has changed the appointment since.
      const canUndo =
        Boolean(done.etag) && was !== status.number && (isStamped || !was ? may("AppointmentEdit") : true);
      tell({ kind: "done", text: `${name}: ${status.name}`, ...(canUndo && { undo: () => void undo() }) });
    },
    [memory, tell, statuses, may, confirm, saveEdit],
  );
}
