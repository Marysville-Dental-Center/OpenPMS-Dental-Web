// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import type { Predetermination } from "./answers";
import { listsFor, planAnswer, plannedAnswer, savedAnswer } from "./invented";
import {
  decisionFor,
  decisionForAll,
  kindOf,
  predetHint,
  predetLists,
  predetMark,
  withdrawText,
} from "./predetermination";

const state = (
  ProcNum: number,
  State: Predetermination["State"],
  more: Partial<Predetermination> = {},
): Predetermination => ({
  ProcNum,
  PatNum: 912,
  State,
  Decision: "Yes",
  DecidedByUserNum: 2,
  DateTDecided: "2026-12-30T09:00:00-08:00",
  ClaimNum: null,
  DateSent: null,
  DateExpected: null,
  DateAnswered: null,
  PlanPays: null,
  PatientPays: null,
  DateLapses: null,
  PayerNotes: null,
  ...more,
});

test("where it is comes from what somebody wants, what was decided, and what the payer did", () => {
  expect(kindOf(null, undefined)).toBe("none");
  expect(kindOf("Practice", undefined)).toBe("candidate");
  expect(kindOf("Carrier", state(1, "Waiting"))).toBe("yes");
  expect(kindOf(null, state(1, "Waiting", { Decision: null }))).toBe("byHand");
  expect(kindOf(null, state(1, "Waiting", { MayHaveBeenSent: true }))).toBe("inDoubt");
  expect(kindOf(null, state(1, "DeclinedOption", { Decision: null }))).toBe("none");
  expect(kindOf(null, state(1, "DeclinedOption"))).toBe("declinedOption");
  expect(kindOf(null, state(1, "Newer" as never))).toBe("unknown");
});

test("the marks at a procedure's name", () => {
  const text = (...at: Parameters<typeof predetMark>) => predetMark(...at)?.text ?? null;
  expect(text("Carrier", undefined)).toBe("PreAuth");
  expect(text("Carrier", state(1, "Waiting"))).toBe("PreAuth on its way");
  expect(text(null, state(1, "Sent"))).toBe("PreAuth sent");
  expect(text(null, state(1, "Answered"))).toBe("PreAuth answered");
  expect(text(null, state(1, "Lapsed"))).toBe("PreAuth lapsed");
  expect(text("Carrier", state(1, "Declined"))).toBeNull();
  expect(text(null, undefined)).toBeNull();
  // Nobody knows whether it went: that isn't "sent".
  expect(text(null, state(1, "Waiting", { MayHaveBeenSent: true }))).toBe("PreAuth sent?");
});

test("what rests under the mark says since when and until when", () => {
  const sent = { DateSent: "2026-12-18", DateExpected: "2027-01-08" };
  expect(predetHint(null, state(1, "Sent", sent))).toBe(
    "Predetermination sent on 12/18/2026; the answer is expected about 01/08/2027.",
  );
  expect(predetHint(null, state(1, "Lapsed"))).toBe("The payer's estimate lapsed.");
  expect(predetHint("Practice", undefined)).toContain("The practice lists");
});

test("several are decided at once: yes, unless all have it", () => {
  expect(decisionFor("sent")).toBeNull();
  // The API doesn't ask the payer anew for one that it has decided already.
  expect(decisionFor("lapsed")).toBeNull();
  const row = (ProcNum: number, kind: ReturnType<typeof kindOf>) => ({ ProcNum, kind });
  expect(decisionForAll([row(1, "yes"), row(2, "no"), row(3, "sent"), row(4, "none")])).toEqual({
    Decision: "Yes",
    ProcNums: [2, 4],
  });
  expect(decisionForAll([row(1, "yes"), row(3, "sent")])).toEqual({ Decision: "No", ProcNums: [1] });
  expect(decisionForAll([row(3, "answered")])).toBeNull();
});

test("the panel: what to send, what is sent, what was answered, also for what is on another plan or on none", () => {
  const plans = [
    planAnswer(3, "Inactive", "With a splint", {
      Rows: [
        plannedAnswer(1),
        plannedAnswer(4, { CodeNum: 2, ToothNum: "12" }),
        plannedAnswer(8, { PreAuthNeed: "Carrier" }),
      ],
    }),
    planAnswer(2, "Active", "Now", {
      Rows: [
        plannedAnswer(1),
        plannedAnswer(2, { ToothNum: "19", PreAuthNeed: "Practice" }),
        plannedAnswer(3, { CodeNum: 2, ToothNum: "14" }),
        plannedAnswer(7, { ProcNumLab: 3 }),
      ],
    }),
    planAnswer(5, "Saved", "Shown", {
      SavedRows: [
        savedAnswer(50, { ProcNumOrig: 30, ToothNumTP: "30", ProcCode: "EX002", Descript: "Sample crown\nOld" }),
        savedAnswer(51, { ProcNumOrig: 31 }),
      ],
    }),
  ];
  const states = new Map(
    [
      state(2, "Waiting"),
      state(3, "Answered", { PlanPays: 660, PatientPays: 340.5, DateLapses: "2027-06-10" }),
      state(4, "Sent", { DateSent: "2026-12-18" }),
      state(30, "Lapsed", { DateLapses: "2025-12-01", PayerNotes: " See letter " }),
    ].map((one) => [one.ProcNum, one]),
  );
  const { toSend, sent, answered } = predetLists(plans, plans[1], states, listsFor(), "2026-12-31");
  expect(toSend.map((row) => [row.ProcNum, row.isOn, row.badge, ...row.about])).toEqual([
    [2, true, "On its way", "the practice's list names it"],
    [8, false, "", "on the plan With a splint", "the carrier's list names it"],
    [1, false, "", "nobody asks for one"],
  ]);
  expect(sent.map((row) => [row.tooth, row.code, row.badge, ...row.about])).toEqual([
    ["12", "EX002", "Sent 12/18", "on the plan With a splint"],
  ]);
  expect(answered).toMatchObject([
    { ProcNum: 3, planPays: 66000, patientPays: 34050, lapses: "2027-06-10" },
    {
      ProcNum: 30,
      name: "Sample crown",
      badge: "Lapsed 12/01/2025",
      about: ["on no plan now"],
      payerNotes: "See letter",
    },
  ]);
});

test("the task to withdraw one names it by numbers and codes only", () => {
  expect(withdrawText({ code: "EX002", tooth: "12" }, state(4, "Sent", { DateSent: "2026-12-18", ClaimNum: 77 }))).toBe(
    "Withdraw the predetermination of EX002 #12 with the payer (sent 12/18/2026), then delete preauthorization #77 in the patient's Account (the provider asked to withdraw it in the Treatment Plan module).",
  );
});
