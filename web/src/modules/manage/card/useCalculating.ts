// SPDX-License-Identifier: AGPL-3.0-or-later
// Calc Daily, Calc Weekly and the clearing of hours, for one or many employees. The API works it all out; here stands what came of it.
import { useState } from "react";
import { useSave } from "../../../app/saving";
import type { BarKind } from "../../../ui/Bar";
import type { Day } from "../../../ui/dates";
import { cardWords } from "./refusals";

interface Said {
  kind: BarKind;
  text: string;
}

export function useCalculating({ from, to, read }: { from: Day; to: Day; read: () => Promise<unknown> }) {
  const calculate = useSave("calculateClockEventOvertime");
  const clearing = useSave("clearClockEventCalculations");
  const [said, setSaid] = useState<Said | null>(null);
  const dates = { DateStart: from, DateEnd: to };
  const run = async (EmployeeNums: readonly number[], part: "Daily" | "Weekly") => {
    setSaid(null);
    const saved = await calculate.save({ Body: { ...dates, EmployeeNums: [...EmployeeNums], Parts: [part] } });
    await read();
    if (!saved.ok) {
      setSaid({ kind: "danger", text: cardWords(saved.error) });
      return;
    }
    const results = saved.data.Results ?? [];
    const errors = results.flatMap(({ Result, Message }) => (Result === "Errors" && Message ? [Message.trim()] : []));
    const exempt = results.filter(({ Result }) => Result === "Exempt").length;
    const done = results.length - errors.length - exempt;
    if (errors.length > 0)
      setSaid({
        kind: "danger",
        text: [done > 0 ? `Calculated: ${done}. Not calculated:` : "Nothing was calculated:", ...errors].join("\n"),
      });
    else if (exempt > 0 && done === 0)
      setSaid({
        kind: "warning",
        text:
          exempt === 1
            ? "This employee is marked as exempt from receiving overtime hours."
            : "These employees are marked as exempt from receiving overtime hours.",
      });
    else
      setSaid({
        kind: "done",
        text: `${part === "Daily" ? "Daily" : "Weekly"} hours are calculated${EmployeeNums.length > 1 ? ` for ${done} employees` : ""}${
          exempt > 0 ? `; ${exempt} exempt from overtime` : ""
        }.`,
      });
  };
  const clear = async (EmployeeNums: readonly number[], which: "Manual" | "Auto") => {
    setSaid(null);
    const saved = await clearing.save({ Body: { ...dates, EmployeeNums: [...EmployeeNums], Which: which } });
    await read();
    setSaid(
      saved.ok
        ? {
            kind: "done",
            text: which === "Auto" ? "The automatic hours are cleared." : "The hours by hand are cleared.",
          }
        : { kind: "danger", text: cardWords(saved.error) },
    );
  };
  return {
    said,
    clear: () => setSaid(null),
    isBusy: calculate.isSaving || clearing.isSaving,
    run,
    clearHours: clear,
  };
}
