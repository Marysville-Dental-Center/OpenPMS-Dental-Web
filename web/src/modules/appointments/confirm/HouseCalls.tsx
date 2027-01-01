// SPDX-License-Identifier: AGPL-3.0-or-later
// House Calls: the appointments of some days as the file that this program reads (FormHouseCalls.cs). A page can't write into the
// folder of another program, so that the browser saves it.
import { useEffect, useRef, useState } from "react";
import { keep } from "../../../app/exports";
import { wordsFor } from "../../../app/form";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { Dialog } from "../../../ui/Dialog";
import { addDays, type Day, useToday } from "../../../ui/dates";
import { callsFile, readCalls } from "./house-calls";

const name = "Appt.txt";
const none = { from: null, to: null };

export function HouseCalls({
  folder,
  hasCharts,
  onClose,
}: {
  folder: string;
  hasCharts: boolean;
  onClose: () => void;
}) {
  const today = useToday();
  const tell = useTell();
  const { lists, error } = useLists("Providers");
  const [from, setFrom] = useState<Day | null>(() => addDays(today, 1));
  const [to, setTo] = useState<Day | null>(() => addDays(today, 7));
  const [faults, setFaults] = useState<{ from: string | null; to: string | null }>(none);
  const [trouble, setTrouble] = useState("");
  const [isBusy, setBusy] = useState(false);
  const going = useRef<AbortController>(undefined);
  useEffect(() => () => going.current?.abort(), []);

  const set = (last: Day | null) => {
    setFrom(addDays(today, 1));
    setTo(last);
    setFaults(none);
    setTrouble("");
  };
  const make = async () => {
    if (faults.from || faults.to) return setTrouble("Please fix data entry errors first.");
    if (from === null) return setTrouble("From Date cannot be left blank.");
    if (!lists) return;
    const control = new AbortController();
    going.current = control;
    setBusy(true);
    setTrouble("");
    try {
      const calls = await readCalls(from, to, hasCharts, control.signal);
      if (control.signal.aborted) return;
      keep(name, callsFile(calls, lists.Providers), "text/plain", { isBare: true });
      const count = calls.rows.length === 1 ? "1 appointment is" : `${calls.rows.length} appointments are`;
      tell({ kind: "done", text: `${count} in the file ${name}` });
      onClose();
    } catch (wrong) {
      if (!control.signal.aborted) setTrouble(wordsFor(wrong));
    } finally {
      if (!control.signal.aborted) setBusy(false);
    }
  };
  const words = trouble || (error ? wordsFor(error) : "");
  return (
    <Dialog
      title="House Calls"
      onClose={onClose}
      buttons={
        <>
          <Button kind="primary" busy={isBusy || (!lists && !error)} onPress={() => void make()}>
            OK
          </Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      {words && <Bar kind="danger">{words}</Bar>}
      <DateField
        label="From Date"
        value={from}
        onChange={(value, fault) => {
          setFrom(value);
          setFaults((old) => ({ ...old, from: fault }));
        }}
      />
      <DateField
        label="To Date"
        value={to}
        onChange={(value, fault) => {
          setTo(value);
          setFaults((old) => ({ ...old, to: fault }));
        }}
      />
      <p>
        <Button onPress={() => set(null)}>All Future</Button>{" "}
        <Button onPress={() => set(addDays(today, 7))}>Next 7 Days</Button>
      </p>
      <p>
        {folder
          ? `Your browser saves the file ${name}. House Calls looks for it in the folder ${folder}`
          : `Your browser saves the file ${name}. Put it where House Calls looks for it.`}
      </p>
    </Dialog>
  );
}
