// SPDX-License-Identifier: AGPL-3.0-or-later
// The button Print: the calendar as it is shown, with the names of the days again on each sheet.
import { useEffect, useState } from "react";
import { useTell } from "../../app/notice";
import { Paper } from "../../app/PrintList";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Button } from "../../ui/Button";
import type { Shown } from "../../ui/grid/arrange";

/** `calendar`: nothing while the page still shows the one before. */
export function PrintMonth({ calendar, about }: { calendar: (() => Shown) | null; about: readonly string[] }) {
  const [paper, setPaper] = useState<Shown | null>(null);
  const { save, isSaving } = useSave("logPrinting");
  const tell = useTell();
  useEffect(() => {
    if (!paper) return;
    const done = () => setPaper(null);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [paper]);
  const print = async (shown: Shown) => {
    // Whether paper came out, only the browser knows. Without this line nothing is printed.
    const noted = await save({ Body: { Kind: "StaffSchedule", Action: "Previewed" } });
    if (noted.ok) setPaper(shown);
    else tell({ kind: "danger", text: `Not printed. ${troubleOf(noted.error).title}` });
  };
  return (
    <>
      <Button
        icon="print"
        busy={isSaving}
        onPress={() => void (calendar && print(calendar()))}
        {...(!calendar && { why: "The schedules are still being read." })}
      >
        Print
      </Button>
      {/* A whole week is wider than the sheet is when it stands. */}
      {paper && <Paper list={paper} title="Schedule" about={about} isAcross={paper.heads.length > 5} />}
    </>
  );
}
