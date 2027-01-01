// SPDX-License-Identifier: AGPL-3.0-or-later
// Print Label, Print Card, Print Card for Entire Family and Routing Slip of one appointment (ControlAppt.cs, LabelSingle.PrintAppointment).
import { useEffect, useRef } from "react";
import { ask as read } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { wordsFor } from "../../../app/form";
import { type Lists, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSave } from "../../../app/saving";
import type { Filled } from "../../../app/sheets/drawing";
import { NotPrinted, usePrintSheets } from "../../../app/sheets/usePrintSheets";
import { useAsk } from "../../../ui/Dialog";
import { type Day, useToday } from "../../../ui/dates";
import { done, type Wanted } from "./asked";
import { cardSheet, comingOf, visitLine } from "./card";
import type { Subject } from "./rules";

type Log = Omit<Operations["logPrinting"]["Body"], "Action">;
type Needed = Lists<"SheetDefs" | "Prefs" | "Clinics">;

/** The practice's first own layout by name, or the one that everybody has. */
export function layoutFor(
  type: "LabelAppointment" | "RoutingSlip",
  { SheetDefs }: Lists<"SheetDefs">,
): { SheetDefNum: number } | { BuiltIn: typeof type } {
  const [first] = SheetDefs.filter(({ SheetType }) => SheetType === type).toSorted(
    (one, other) => one.Description.localeCompare(other.Description, "en-US") || one.SheetDefNum - other.SheetDefNum,
  );
  return first ? { SheetDefNum: first.SheetDefNum } : { BuiltIn: type };
}

async function sheetOf(one: Subject, paper: "label" | "slip", lists: Needed, today: Day): Promise<[Filled, Log]> {
  const layout = layoutFor(paper === "label" ? "LabelAppointment" : "RoutingSlip", lists);
  const { data } = await read("fillSheet", { Body: { ...layout, AptNum: one.AptNum } });
  const name = "SheetDefNum" in layout ? layout : { Name: paper === "label" ? "Label Appointment" : "Routing Slip" };
  return [data, { Kind: "Sheet", Date: today, PatNum: one.PatNum, ...name }];
}

const addressOf = ({ Address = "", Address2 = "", City = "", State = "", Zip = "" }: Schemas["Patient"]) => ({
  Address,
  Address2,
  City,
  State,
  Zip,
});
async function cardOf(one: Subject, isFamily: boolean, lists: Needed, today: Day): Promise<[Filled, Log]> {
  const visitsOf = async (PatNum: number) => (await read("getPatientAppointments", { Path: { PatNum } })).data;
  const own = await visitsOf(one.PatNum);
  const lines: string[] = [];
  const members = isFamily ? own.Family : own.Family.filter(({ PatNum }) => PatNum === one.PatNum);
  for (const { PatNum, FName } of members) {
    const { Items } = PatNum === one.PatNum ? own : await visitsOf(PatNum);
    lines.push(...comingOf(Items, today).map((visit) => visitLine(FName, visit)));
  }
  if (lines.length === 0) throw new NotPrinted("No appointment is scheduled after today.");
  const patient = (await read("getPatient", { Path: { PatNum: one.PatNum } })).data;
  // To the family it goes by its guarantor.
  const Guarantor = patient.Guarantor ?? one.PatNum;
  const to =
    isFamily && Guarantor !== one.PatNum ? (await read("getPatient", { Path: { PatNum: Guarantor } })).data : patient;
  const name = [to.FName, to.LName].filter(Boolean).join(" ");
  return [
    cardSheet(lines, { name, address: addressOf(to) }, one.ClinicNum, lists),
    { Kind: "AppointmentCard", PatNum: one.PatNum },
  ];
}

export function Printing({ one, paper: kind }: Extract<Wanted, { act: "print" }>) {
  const tell = useTell();
  const ask = useAsk();
  const today = useToday();
  const { lists, error } = useLists("SheetDefs", "Prefs", "Clinics");
  const { put, paper } = usePrintSheets(one.ClinicNum);
  const { save: note } = useSave("logPrinting");
  const { save: writeLogs } = useSave("createCommlogs");
  const isBegun = useRef(false);

  const print = async (known: Needed) => {
    const isCard = kind === "card" || kind === "family";
    try {
      const [sheet, log] = await (isCard
        ? cardOf(one, kind === "family", known, today)
        : sheetOf(one, kind, known, today));
      const noted = await note({ Body: { ...log, Action: "Previewed" } });
      if (!noted.ok) throw noted.error;
      await put([sheet]);
    } catch (wrong) {
      tell({ kind: "danger", text: `Not printed. ${wrong instanceof NotPrinted ? wrong.message : wordsFor(wrong)}` });
      return;
    }
    if (!isCard) return;
    // Whether paper came out, only a person knows; the old program wrote it down in any case.
    const isSent = await ask({
      title: "Did the card come out well?",
      text: "Then the patient gets a commlog: Appointment card sent.",
      yes: "Write the commlog",
      no: "No",
    });
    if (!isSent) return;
    const saved = await writeLogs({
      Body: {
        Origin: "Postcard",
        Items: [{ PatNum: one.PatNum, Mode_: "Mail", SentOrReceived: "Sent", Note: "Appointment card sent" }],
      },
    });
    tell(
      saved.ok
        ? { kind: "done", text: "Commlog: Appointment card sent" }
        : {
            kind: "danger",
            text: `The appointment card is printed, but its commlog was not made. ${wordsFor(saved.error)}`,
          },
    );
  };
  const last = useRef(print);
  last.current = print;
  useEffect(() => {
    if (isBegun.current) return;
    if (error) {
      tell({ kind: "danger", text: `Not printed. ${wordsFor(error)}` });
      done();
    } else if (lists) {
      isBegun.current = true;
      void last.current(lists).finally(done);
    }
  }, [lists, error, tell]);
  return paper;
}
