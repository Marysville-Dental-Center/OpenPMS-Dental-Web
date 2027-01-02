// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { ApiError } from "../api/client";
import { AskProvider } from "../ui/Dialog";
import { expectNoAxeFaults } from "../ui/testing";
import { isCancelled, useSaveAsking } from "./questions";
import type { Saved } from "./saving";

beforeEach(cleanup);

const question = (code: string, values: readonly string[]) =>
  new ApiError(
    {
      type: "",
      title: "",
      status: 409,
      code: "question",
      question: { code, text: `About ${code}`, choices: values.map((value) => ({ value, label: `It is ${value}` })) },
    },
    null,
  );

let sent: Record<string, string>[] = [];
let result: { saved: Saved<"sendClaims">; answers: Record<string, string> } | undefined;

/** Asks each of these questions until it has an answer. */
function Save({ questions }: { questions: readonly (readonly [code: string, values: readonly string[]])[] }) {
  const saveAsking = useSaveAsking();
  const press = async () => {
    result = await saveAsking<"sendClaims", string>(async (answers) => {
      sent.push(answers);
      const open = questions.find(([code]) => !(code in answers));
      return open ? { ok: false, error: question(...open) } : { ok: true, data: undefined as never, etag: null };
    });
  };
  return (
    <button type="button" onClick={() => void press()}>
      Save
    </button>
  );
}
const start = async (...questions: Parameters<typeof Save>[0]["questions"]) => {
  sent = [];
  result = undefined;
  render(
    <AskProvider>
      <Save questions={questions} />
    </AskProvider>,
  );
  await click("Save");
};
const click = (name: string) => act(async () => void fireEvent.click(screen.getByRole("button", { name })));

const next = ["next_insurance_claims", ["WaitingToSend", "Send", "Print"]] as const;
const payer = ["may_be_with_payer", ["Yes", "No"]] as const;

test("a question with more than two choices shows them all, and the save goes again with the chosen one", async () => {
  await start(next, payer);
  expect(screen.getByRole("dialog").textContent).toContain("About next_insurance_claims");
  await expectNoAxeFaults();
  await click("It is Print");
  expect(screen.getByRole("dialog").textContent).toContain("About may_be_with_payer");
  await click("It is No");
  expect(sent.at(-1)).toEqual({ next_insurance_claims: "Print", may_be_with_payer: "No" });
  expect(result?.saved.ok).toBe(true);
});

test("who closes such a question saves nothing", async () => {
  await start(next);
  await click("Cancel");
  expect(sent).toHaveLength(1);
  expect(result?.saved.ok === false && isCancelled(result.saved.error)).toBe(true);
});

const look = (name: string) => screen.getByRole("button", { name }).className;
const again = [
  "may_be_with_payer",
  "sent_today",
  "era_claim_already_entered",
  "era_same_payment_other_era",
  "era_supplemental",
  "rx_allergy",
  "era_eob_totals",
  "same_amount_today",
  "page_may_be_paid",
  "terminal_clear",
  "procedure_on_other_card",
  "sales_tax_exists",
  "charged_recently",
  "card_transaction",
  "adjustments_deleted",
];
test.each(again)(
  "where Yes may do something a second time or take money away (%s) neither button is filled, and the keyboard begins at No",
  async (code) => {
    await start([code, ["Yes", "No"]]);
    expect(document.activeElement?.textContent).toBe("It is No");
    expect(look("It is Yes")).toBe(look("It is No"));
  },
);

test("any other question has Yes as its filled button", async () => {
  await start(["detach_era_preauths", ["Yes", "No"]]);
  expect(document.activeElement?.textContent).not.toBe("It is No");
  expect(look("It is Yes")).not.toBe(look("It is No"));
});

/** One save that always comes back with the same question. */
function SaveOnce({ error }: { error: ApiError }) {
  const saveAsking = useSaveAsking();
  return (
    <button type="button" onClick={() => void saveAsking(async () => ({ ok: false, error }))}>
      Save
    </button>
  );
}

test("the question says the records it is about by their names", async () => {
  const error = question("sure", ["Yes", "No"]);
  Object.assign(error.problem, {
    question: { ...error.problem.question, text: "About provider 3?" },
    references: [{ kind: "Provider", num: 3, text: "provider 3", name: "DEMO1" }],
  });
  render(
    <AskProvider>
      <SaveOnce error={error} />
    </AskProvider>,
  );
  await click("Save");
  expect(screen.getByRole("dialog").textContent).toContain("About DEMO1?");
});
