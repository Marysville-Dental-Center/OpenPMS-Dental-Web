// SPDX-License-Identifier: AGPL-3.0-or-later
// A report on paper and in a file.
import { useEffect, useState } from "react";
import type { Operations } from "../../api/types";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { asCsv, asText, keep, type Sheet } from "./file";
import { Paper } from "./Paper";

type Printed = Omit<Operations["logPrinting"]["Body"], "Action">;

/** The audit trail has words of their own for these. */
const kinds: Readonly<Record<string, Printed["Kind"]>> = {
  EhrPatientList: "EhrPatientList2014",
  IncompleteProcNotes: "IncompleteProcNotes",
  InsurancePayPlansPastDue: "InsPayPlansPastDue",
  OutstandingInsClaims: "OutstandingInsClaims",
  PatientsSharingEmail: "PatientsSharingEmail",
  TreatmentFinder: "TreatmentFinderList",
  UnfinalizedInsPay: "UnfinalizedInsPayments",
};
export function printed(Report: string): Printed {
  const own = kinds[Report];
  return own ? { Kind: own } : { Kind: "Report", Report };
}

/** Prints by the browser. The audit trail says that somebody had the print window open: whether paper came out, only the browser knows. */
export function usePrint(what: Printed, paper: Parameters<typeof Paper>[0]) {
  const [isPrinting, setPrinting] = useState(false);
  const { save } = useSave("logPrinting");
  const tell = useTell();
  useEffect(() => {
    if (!isPrinting) return;
    const done = () => setPrinting(false);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [isPrinting]);
  const print = async () => {
    const noted = await save({ Body: { ...what, Action: "Previewed" } });
    if (noted.ok) setPrinting(true);
    else tell({ kind: "danger", text: `Not printed. ${troubleOf(noted.error).title}` });
  };
  return { print: () => void print(), paper: isPrinting && <Paper {...paper} /> };
}

/** `name`: of the file, without its ending. */
export function useWrite(name: string, sheets: readonly Sheet[]): (kind: "csv" | "txt") => void {
  const tell = useTell();
  return (kind) => {
    keep(
      `${name}.${kind}`,
      kind === "csv" ? asCsv(sheets) : asText(sheets),
      kind === "csv" ? "text/csv" : "text/plain",
    );
    tell({
      kind: "done",
      text: "The file is on this computer now. It can hold patients' data: delete it when you are done.",
    });
  };
}
