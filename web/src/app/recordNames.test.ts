// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { ApiError } from "../api/client";
import type { Schemas } from "../api/types";
import { troubleOf, wordsFor } from "./problems";
import { named, partsOf, type Reference } from "./recordNames";
import { questionOf } from "./saving";

const claim = (Num: number, Name?: string, more: Partial<Reference> = {}): Reference => ({
  Kind: "Claim",
  Num,
  Text: `claim ${Num}`,
  ...(Name !== undefined && { Name }),
  ...more,
});

test("a record stands by its name, as a whole word, in capitals or not, and no name within another one", () => {
  const all = [claim(12, "the claim of Ines"), claim(123, "the claim of Jon")];
  expect(named("Claim 12 and claim 123 wait. Claim 12 first.", all)).toBe(
    "The claim of Ines and the claim of Jon wait. The claim of Ines first.",
  );
  expect(named("claim 1234", all)).toBe("claim 1234");
  expect(named("claim 1, claim 2", [claim(1, "Claim 2"), claim(2, "Jon")])).toBe("Claim 2, Jon");
});

test("without a name, or for who may not know it, the words stay", () => {
  expect(named("claim 1", [claim(1)])).toBe("claim 1");
  expect(named("claim 1", [claim(1, "Ines", { Withheld: true })])).toBe("claim 1");
  expect(named("claim 1", undefined)).toBe("claim 1");
  expect(named(null)).toBe("");
});

test("the short name where one is there, and the words that each name stands for", () => {
  const one = claim(1, "the claim of Ines of 01/04/2027", { Short: "the claim of 01/04/2027" });
  expect(named("See claim 1.", [one], { isShort: true })).toBe("See the claim of 01/04/2027.");
  expect(partsOf("See claim 1.", [one])[1]).toMatchObject({ words: "claim 1", of: { Num: 1 } });
});

/** The words with which the API names each kind by its number. A kind that is new in the specification has to be added here. */
const kinds: Readonly<Record<Schemas["RecordKind"], string>> = {
  Claim: "claim",
  Patient: "patient",
  Procedure: "procedure",
  Appointment: "appointment",
  Task: "task",
  TaskList: "task list",
  Delivery: "delivery",
  Mailing: "mailing",
  Era: "ERA",
  Payment: "payment",
  InsPlan: "insurance plan",
  Carrier: "carrier",
  Provider: "provider",
  User: "user",
  Clearinghouse: "clearinghouse",
  ClearinghouseTransaction: "transaction",
  ClearinghouseReport: "report",
  ClearinghouseBatch: "batch",
  EligibilityInquiry: "inquiry",
  WorkflowJob: "job",
  WorkflowRun: "run",
  PayPlan: "payment plan",
  Deposit: "deposit",
  EForm: "eForm",
  Document: "image",
  Statement: "statement",
  StatementMailing: "print batch",
  Adjustment: "adjustment",
  Clinic: "clinic",
  RecallType: "recall type",
  SchedulingRule: "rule set",
  CardTransaction: "card transaction",
  Supply: "supply",
  Mount: "mount",
  InsPayment: "insurance payment",
  Sheet: "sheet",
};
const all = Object.entries(kinds) as [Schemas["RecordKind"], string][];

const refused = (text: string, references: NonNullable<Schemas["Problem"]["references"]>, code = "question") =>
  new ApiError(
    {
      type: "",
      title: "A question",
      status: 409,
      code,
      detail: text,
      references,
      ...(code === "question" && { question: { code: "sure", text, choices: [] } }),
    },
    null,
  );

test.each(all)(
  "a question and a refusal say a record of the kind %s by its name, and never its number",
  (kind, word) => {
    const references = [{ kind, num: 31, text: `${word} 31`, name: `EX-${kind}` }];
    const text = `It is about ${word} 31. Go on?`;
    const shown = `It is about EX-${kind}. Go on?`;
    expect(questionOf(refused(text, references))?.text).toBe(shown);
    expect(troubleOf(refused(text, references, "in_use")).text).toBe(shown);
    expect(wordsFor(refused(text, references, "in_use"))).toBe(`A question. ${shown}`);
  },
);

test("several records in one question, each by its own name; one that the person may not know keeps its words", () => {
  const question = questionOf(
    refused("Providers affected:\r\n  provider 3, provider 31\r\nIn clinic 3, for patient 3", [
      { kind: "Provider", num: 3, text: "provider 3", name: "DEMO1" },
      { kind: "Provider", num: 31, text: "provider 31", name: "DEMO2" },
      { kind: "Clinic", num: 3, text: "clinic 3", name: "North" },
      { kind: "Patient", num: 3, text: "patient 3", name: "Demo, Ines", withheld: true },
    ]),
  );
  expect(question?.text).toBe("Providers affected:\r\n  DEMO1, DEMO2\r\nIn North, for patient 3");
});

test("without references the text stays as it came", () => {
  expect(questionOf(refused("About claim 1?", []))?.text).toBe("About claim 1?");
  const plain = new ApiError({ type: "", title: "", status: 409, code: "in_use", detail: "claim 1" }, null);
  expect(troubleOf(plain).text).toBe("claim 1");
});
