// SPDX-License-Identifier: AGPL-3.0-or-later
// What is kept of a reminder that went out: the commlog and the status of the recall, or of the patient to win back (ProcessComms in
// FormRecallList.cs).
import { useSave } from "../../../app/saving";
import { type One, reminderNote } from "./mail";

/** As many as the API takes at once. */
const most = 500;
const inParts = <T>(all: readonly T[]): T[][] =>
  Array.from({ length: Math.ceil(all.length / most) }, (_, at) => all.slice(at * most, (at + 1) * most));

/** Written after the message went, in its run, which offers it again by itself; twice makes no difference. */
const ownRule = { hasOwnRule: true };
export function useMarks(isRecall: boolean) {
  const { save: writeLogs } = useSave("createCommlogs", ownRule);
  const { save: ofRecalls } = useSave("setRecallStatuses", ownRule);
  const { save: ofPatients } = useSave("setReactivationStatus", ownRule);
  return {
    /** The API makes one commlog a day for each patient, however often this is asked. */
    log: async (rows: readonly One[], Mode_: "Email" | "Mail", statusName: string): Promise<boolean> => {
      for (const some of inParts(rows)) {
        const Items = some.map(({ PatNum, count }) => ({
          PatNum,
          Mode_,
          SentOrReceived: "Sent" as const,
          Note: reminderNote(isRecall, count, statusName),
        }));
        const Origin = isRecall ? ("RecallList" as const) : ("ReactivationList" as const);
        if (!(await writeLogs({ Body: { Origin, Items } })).ok) return false;
      }
      return true;
    },
    /** `gone`: the recalls that were deleted meanwhile, which have no status any more. */
    setStatus: async (rows: readonly One[], status: number): Promise<{ ok: boolean; gone: readonly number[] }> => {
      const gone: number[] = [];
      for (const some of inParts([...new Set(rows.map((one) => one.key))])) {
        if (isRecall) {
          const saved = await ofRecalls({ Body: { RecallNums: some, RecallStatus: status } });
          if (!saved.ok) return { ok: false, gone };
          gone.push(...(saved.data.NotSet ?? []).map((one) => one.RecallNum));
        } else if (!(await ofPatients({ Body: { PatNums: some, ReactivationStatus: status } })).ok)
          return { ok: false, gone };
      }
      return { ok: true, gone };
    },
  };
}
