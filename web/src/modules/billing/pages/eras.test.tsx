// SPDX-License-Identifier: AGPL-3.0-or-later
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { currentSession, type Session, setSession } from "../../../api/client";
import { newer, savesMeanwhile } from "../../../app/colleague";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { era, eraClaim, matched, message, preview, previewRow } from "../eras/invented";
import { Refusal } from "../made-up/billing.mjs";
import { open } from "../testing";

giveSizes();
const has = ["InsPayCreate", "ClaimView", "AccountModule", "DepositSlips"];
const address = "/insurance/eras";
const one = `${address}?era=700`;

const list = () => screen.findByRole("grid", { name: "ERAs" });
const claims = () => screen.findByRole("grid", { name: "Claims Paid" });
const row = (patient: string) => screen.getByRole("gridcell", { name: patient }).closest('[role="row"]') as HTMLElement;
const press = (name: string | RegExp, within_: HTMLElement = document.body) =>
  fireEvent.click(within(within_).getByRole("button", { name }));
const mark = (patient: string) =>
  fireEvent.click(row(patient).querySelector("[data-check]") as HTMLElement, { detail: 1 });
const choose = async (patient: string, entry: string) => {
  fireEvent.contextMenu(screen.getByText(patient));
  fireEvent.click(await screen.findByRole("menuitem", { name: new RegExp(`^${entry}`) }));
};
const panel = (name: string | RegExp) => screen.findByRole("complementary", { name });

test("the list opens with what is still to do, and the audit trail has the opening once", async () => {
  const { of } = open(address, { has });
  await list();
  expect(screen.getByRole("radio", { name: "Open 8" })).toBeTruthy();
  expect(screen.queryByText("Specimen, Finn")).toBeNull();
  const [first] = of("GET /etrans835s/List");
  expect(first?.query.get("Opened")).toBe("true");
  expect(first?.query.get("DateFrom")).toBe("2026-12-24");
  await expectNoAxeFaults();
  fireEvent.click(screen.getByRole("radio", { name: "Finalized" }));
  await screen.findByText("Specimen, Finn");
  expect(of("GET /etrans835s/List").map(({ query }) => query.get("Opened"))).toEqual(["true", null]);
});

test("the audit trail has the closing of an ERA from the one who had it open", async () => {
  const closed = (of: ReturnType<typeof open>["of"]) =>
    of("POST /etranss/700/Note").filter(({ body }) => body?.EraWindowClosed);
  const first = open(one, { has });
  await claims();
  cleanup();
  await waitFor(() => expect(closed(first.of)).toHaveLength(1));
  const second = open(one, { has });
  await claims();
  const mine = currentSession() as Session;
  act(() => setSession({ ...mine, SessionId: "s9", User: { UserNum: 99, UserName: "B. Example" } }));
  fireEvent.click(await screen.findByRole("button", { name: "Go on as B. Example" }));
  await claims();
  expect(closed(second.of)).toHaveLength(0);
});

test("several statuses and clinics together", async () => {
  const { of } = open(address, { has, worksIn: 0 });
  await list();
  const pick = async (field: string, ...names: string[]) => {
    fireEvent.click(screen.getByRole("combobox", { name: new RegExp(`^${field}`) }));
    const choices = await screen.findByRole("listbox");
    for (const name of names) fireEvent.click(within(choices).getByRole("option", { name }));
    fireEvent.keyDown(choices, { key: "Escape" });
  };
  await pick("Statuses", "Unprocessed", "NotFinalized", "Finalized");
  await pick("Clinics", "North", "South");
  await waitFor(() => {
    const asked = of("GET /etrans835s/List").at(-1)?.query;
    expect(asked?.get("Status")).toBe("Partial,Finalized");
    expect(asked?.get("ClinicNums")?.split(",")).toHaveLength(2);
  });
  expect((screen.getByRole("radio", { name: /^All/ }) as HTMLInputElement).checked).toBe(true);
});

test("several ERAs are posted one after the other, and what is left is said", async () => {
  const { of } = open(address, {
    has,
    instead: ({ name }) => {
      if (name !== "POST /etranss/697/AutoProcess") return undefined;
      throw new Refusal(409, "era_status", "Not now", { detail: "This ERA is open elsewhere." });
    },
  });
  await list();
  mark("Model, Carla");
  mark("Test, Gina");
  press("Auto Process");
  await screen.findByText("Payments Finalized: 1");
  await screen.findByText(/^Example Dental, 12\/30\/2026, 140\.00: .*open elsewhere/);
  expect(of("POST /etranss/693/AutoProcess")).toHaveLength(1);
});

test("one ERA says whether it is in balance, how far each claim is, and why it can't be finalized", async () => {
  open(one, { has });
  await claims();
  await screen.findByText("In balance");
  await screen.findByText("3 received, 4 to enter, 1 without a match");
  expect(within(row("Pattern, Dan")).getByText("No match")).toBeTruthy();
  const button = screen.getByRole("button", { name: "Finalize Payment" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  expect(document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
    "Enter or detach each claim first: 4 to enter, 1 without a match.",
  );
  await expectNoAxeFaults();
});

test("a payment is entered from the payer's amounts, and the next claim follows", async () => {
  const { of } = open(one, { has });
  await claims();
  await choose("Model, Carla", "Enter the payment");
  const entry = await panel(/^Model, Carla, claim of/);
  await within(entry).findByText("Equal");
  expect(within(entry).getByText("Next: Specimen, Finn")).toBeTruthy();
  await expectNoAxeFaults();
  const pay = await within(entry).findByLabelText("Ins Pay, EX004");
  expect(document.activeElement).toBe(pay);
  fireEvent.keyDown(pay, { key: "ArrowDown" });
  expect(document.activeElement).toBe(within(entry).getByLabelText("Ins Pay, EX005"));
  fireEvent.change(pay, { target: { value: "40" } });
  within(entry).getByText("Not equal: payment");
  fireEvent.change(pay, { target: { value: "48" } });
  press("Save", entry);
  // It was only found, so its match is stored first.
  await panel(/^Specimen, Finn, claim of/);
  expect(of("POST /etranss/700/AttachClaim")[0]?.body).toEqual({ ClpSegmentIndex: 90, ClaimNum: 48809 });
  const [saved] = of("POST /etranss/700/ReceiveClaim");
  expect(saved?.body).toMatchObject({ ClpSegmentIndex: 90, ClaimNum: 48809, IncludeWriteOffPercCoPay: true });
  expect(saved?.body.Payment.Procedures).toHaveLength(2);
  await waitFor(() => expect(within(row("Model, Carla")).getByText("Yes")).toBeTruthy());
});

/** 50.00 was typed from the payer's paper, and the server asks before the payment of the ERA goes on top of it. */
const typedBefore = ({ name, body }: { name: string; body: { Answers?: Record<string, string> } }) => {
  if (name === "GET /claims/48809/Edit")
    return { ClaimNum: 48809, ClaimProcs: [{ Status: "Received", InsPayAmt: 50, Etrans835AttachNum: null }] };
  if (name !== "POST /etranss/700/PreviewClaim" || body.Answers?.era_supplemental === "Yes") return undefined;
  if (body.Answers) throw new Refusal(409, "cancelled", "Cancelled");
  const choices = ["Yes", "No"].map((value) => ({ value, label: value }));
  const text = "You are about to post supplemental payments to this claim.\r\nContinue?";
  throw new Refusal(409, "question", "A question", { question: { code: "era_supplemental", text, choices } });
};
test("a payment was typed before its ERA came: the three amounts stand in the question and above the rows", async () => {
  const { of } = open(one, { has, instead: typedBefore });
  await claims();
  await choose("Model, Carla", "Enter the payment");
  const question = await screen.findByRole("dialog");
  const words =
    "50.00 stands on this claim already, and Open PMS doesn't know from which ERA. With this payment it has 126.00; the payer's message says 76.00.";
  expect(question.textContent).toMatch(new RegExp(`${words}You are about to post supplemental payments`));
  expect(document.activeElement?.textContent).toBe("No");
  await expectNoAxeFaults();
  press("Yes", question);
  const entry = await panel(/^Model, Carla, claim of/);
  within(entry).getByText(words);
  // Only what is still missing is entered: the sentence goes along.
  fireEvent.change(await within(entry).findByLabelText("Ins Pay, EX004"), { target: { value: "-2" } });
  within(entry).getByText(/With this payment it has 76\.00; the payer's message says 76\.00\./);
  expect(of("POST /etranss/700/ReceiveClaim")).toHaveLength(0);
});

test("who answers No enters nothing", async () => {
  const { of } = open(one, { has, instead: typedBefore });
  await claims();
  await choose("Model, Carla", "Enter the payment");
  press("No", await screen.findByRole("dialog"));
  await waitFor(() =>
    expect(of("POST /etranss/700/PreviewClaim").at(-1)?.body.Answers).toEqual({ era_supplemental: "No" }),
  );
  expect(of("POST /etranss/700/ReceiveClaim")).toHaveLength(0);
  expect(screen.queryByRole("complementary")).toBeNull();
});

test("typed from paper with another amount: it stands above the claims, whether the claim counts as entered or not", async () => {
  open(one, { has });
  await claims();
  await screen.findByText(
    "Test, Gina: 40.00 not on this claim. The payer's message says 140.00, the claim has 100.00.",
  );
  expect(within(row("Test, Gina")).getByText("Yes, look")).toBeTruthy();
  screen.getByText(
    "Example, Eva: 90.00 was entered on this claim already. The payer's message says 140.00. It may be this payment.",
  );
  expect(within(row("Example, Eva")).getByText("No, look")).toBeTruthy();
  expect(within(row("Model, Carla")).getByText("No")).toBeTruthy();
  expect(within(row("Demo, Ines")).getByText("Yes")).toBeTruthy();
  await expectNoAxeFaults();
});

/** One claim, received, with 94.60 that somebody typed: the server would finalize the ERA. */
const received = (ClaimPaymentNum: number | null) => (asked: { name: string }) => {
  const Sums = { InsPayEst: 0, InsPayAmt: 94.6, WriteOffEst: 0, WriteOff: 0 };
  const claim = eraClaim(10, { MatchKind: "Attached", Paid: 105.6, Claim: matched(501, { ClaimStatus: "R" }), Sums });
  if (asked.name === "GET /etranss/700/Era") return era({ Message: message({ Claims: [claim] }) });
  if (asked.name !== "GET /claims/501/Edit") return undefined;
  return { ClaimNum: 501, ClaimProcs: [{ Status: "Received", InsPayAmt: 94.6, ClaimPaymentNum }] };
};
test("a claim is still to enter: finalizing asks first, and begins at No", async () => {
  const { of } = open(one, { has, instead: received(null) });
  await claims();
  press("Finalize Payment");
  const question = await screen.findByRole("dialog", { name: "Finalize the payment anyway?" });
  expect(question.textContent).toContain(
    "1 claim is still to enter.Model, Carla: 11.00 not on this claim. The payer's message says 105.60, the claim has 94.60.",
  );
  expect(document.activeElement?.textContent).toBe("No");
  await expectNoAxeFaults();
  press("No", question);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(of("POST /etranss/700/Finalize")).toHaveLength(0);
  press("Finalize Payment");
  press("Yes", await screen.findByRole("dialog"));
  await waitFor(() => expect(of("POST /etranss/700/Finalize")).toHaveLength(1));
});

test("what was entered is on a payment already: there is nothing to finalize", async () => {
  const { of } = open(one, { has, instead: received(77) });
  await claims();
  const button = screen.getByRole("button", { name: "Finalize Payment" });
  await waitFor(() => expect(button.getAttribute("aria-disabled")).toBe("true"));
  expect(document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent).toBe(
    "What was entered is on a payment already; there is nothing to finalize.",
  );
  fireEvent.click(button);
  expect(of("POST /etranss/700/Finalize")).toHaveLength(0);
});

test("a claim that an earlier check has paid: the ERA counts as finalized, and its own payment can still be finalized", async () => {
  const { of } = open(one, {
    has,
    instead: (asked) => {
      const answer = received(7)(asked);
      if (asked.name === "GET /etranss/700/Era")
        return { ...answer, Summary: { ...era().Summary, Status: "Finalized" } };
      if (asked.name !== "GET /claims/501/Edit") return answer;
      const own = { Status: "Supplemental", InsPayAmt: 11, ClaimPaymentNum: null };
      return { ...answer, ClaimProcs: [{ Status: "Received", InsPayAmt: 94.6, ClaimPaymentNum: 7 }, own] };
    },
  });
  await claims();
  const button = screen.getByRole("button", { name: "Finalize Payment" });
  expect(button.getAttribute("aria-disabled")).not.toBe("true");
  press("Finalize Payment");
  const question = await screen.findByRole("dialog", { name: "Finalize the payment anyway?" });
  press("Yes", question);
  await waitFor(() => expect(of("POST /etranss/700/Finalize")).toHaveLength(1));
});

test("an ERA that counts as finalized reads its claims only when it is to be finalized again", async () => {
  const { of } = open(one, {
    has,
    instead: (asked) => {
      const answer = received(7)(asked);
      return asked.name === "GET /etranss/700/Era" ? { ...answer, Summary: { Status: "Finalized" } } : answer;
    },
  });
  await claims();
  await expectNoAxeFaults();
  expect(of("GET /claims/501/Edit")).toHaveLength(0);
  press("Finalize Payment");
  await screen.findByText("What was entered is on a payment already; there is nothing to finalize.");
  expect(of("POST /etranss/700/Finalize")).toHaveLength(0);
});

test("money that was typed since the ERA was finalized goes on a payment of its number only after a question", async () => {
  const { of } = open(one, {
    has,
    instead: ({ name }) => {
      const Sums = { InsPayEst: 0, InsPayAmt: 115.6, WriteOffEst: 0, WriteOff: 0 };
      const more = { MatchKind: "Attached", Claim: matched(501, { ClaimStatus: "R" }), IsEntered: true } as const;
      const Claims = [eraClaim(10, { ...more, Paid: 105.6, Sums })];
      if (name === "GET /etranss/700/Era")
        return era({ Message: message({ Claims }), Summary: { Status: "Finalized" } as never });
      if (name !== "GET /claims/501/Edit") return undefined;
      const typed = { Status: "Supplemental", InsPayAmt: 10, ClaimPaymentNum: null };
      return { ClaimNum: 501, ClaimProcs: [{ Status: "Received", InsPayAmt: 105.6, ClaimPaymentNum: 7 }, typed] };
    },
  });
  await claims();
  press("Finalize Payment");
  const question = await screen.findByRole("dialog", { name: "Finalize the payment anyway?" });
  within(question).getByText(/This ERA counts as finalized.*Choose Yes if that was entered from this ERA/);
  expect(document.activeElement?.textContent).toBe("No");
  press("No", question);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(of("POST /etranss/700/Finalize")).toHaveLength(0);
});

test("who enters this ERA's payment once more isn't told that the first was another ERA's", async () => {
  const asks = (code: string) =>
    new Refusal(409, "question", "A question", {
      question: { code, text: `Asked: ${code}`, choices: ["Yes", "No"].map((value) => ({ value, label: value })) },
    });
  open(one, {
    has,
    instead: ({ name, body }) => {
      if (name === "GET /claims/48809/Edit")
        return { ClaimNum: 48809, ClaimProcs: [{ Status: "Received", InsPayAmt: 76, Etrans835AttachNum: 5 }] };
      if (name !== "POST /etranss/700/PreviewClaim" || body.Answers?.era_supplemental) return undefined;
      throw asks(body.Answers?.era_claim_already_entered ? "era_supplemental" : "era_claim_already_entered");
    },
  });
  await claims();
  await choose("Model, Carla", "Enter the payment");
  press("Yes", await screen.findByRole("dialog"));
  await screen.findByText(/Asked: era_supplemental/);
  const words = screen.getByRole("dialog").textContent;
  expect(words).toMatch(/76\.00 stands on this claim already\./);
  expect(words).not.toMatch(/another ERA/);
});

const stored = (ClaimProcNum: number) => ({
  ClaimProcNum,
  PatNum: 105,
  ClaimProc: {
    ClaimProcNum,
    ProcNum: 1,
    PatNum: 105,
    ClaimNum: 48809,
    PlanNum: 61,
    InsSubNum: 71,
    ProvNum: 23,
    Status: "NotReceived",
    AllowedOverride: -1,
    DedEstOverride: -1,
    WriteOffEstOverride: -1,
    ETag: '"1"',
  },
  Claim: { ClaimNum: 48809, ClaimStatus: "W", ClaimType: "P" },
  Procedure: { ProcNum: 1, CodeNum: 9004, ProcFee: 60 },
  OtherClaimProcsOfClaim: [],
  People: [],
  PatPlans: [],
  InsSubs: [],
  InsPlans: [{ PlanNum: 61, PlanType: "", CarrierNum: 1 }],
  Benefits: [],
  SubstitutionLinks: [],
  Fees: { FeeSched: null, PpoFeeSched: null, AllowedFeeSched: null, SubstCodeNum: null, CarrierAllowed: null },
  OtherInsurance: { Paid: 0, BaseEst: 0, WriteOff: 0 },
  PayPlans: [],
  InsBlueBookLogs: [],
  NextInsBlueBookLog: null,
  IsOrthoLinked: false,
});

test("a row opens Edit Claim Procedure, which stores nothing and gives back what was changed", async () => {
  const { of, asked } = open(one, {
    has: [...has, "InsPayEdit", "InsWriteOffEdit", "ClaimProcReceivedEdit", "ClaimProcFieldsBilledToInsEdit"],
    instead: ({ name, body }) => {
      const num = /^GET \/claimprocs\/(\d+)\/EditData$/.exec(name)?.[1];
      if (num) return stored(Number(num));
      // No more is allowed than the fee.
      if (name === "POST /claimprocs/Preview") {
        const [typed] = body.ClaimProcs;
        return {
          Items: [{ ProcIndex: 0, ClaimProcs: [{ ...typed, AllowedOverride: Math.min(typed.AllowedOverride, 60) }] }],
        };
      }
      return undefined;
    },
  });
  await claims();
  await choose("Model, Carla", "Enter the payment");
  const entry = await panel(/^Model, Carla, claim of/);
  const pay = (await within(entry).findByLabelText("Ins Pay, EX004")) as HTMLInputElement;
  const line = pay.closest("tr") as HTMLElement;
  fireEvent.change(pay, { target: { value: "x" } });
  fireEvent.click(within(line).getByRole("button"));
  await within(entry).findByText("Ins Pay not valid: x");
  fireEvent.change(pay, { target: { value: "47" } });
  fireEvent.click(within(line).getByRole("button"));
  // While it is read a panel stands there that the form takes the place of.
  await screen.findByLabelText("Insurance Paid");
  const form = await panel("Edit Claim Procedure");
  const field = async (label: string) => (await within(form).findByLabelText(label)) as HTMLInputElement;
  expect((await field("Insurance Paid")).value).toBe("47.00");
  expect((await field("Percentage %, override")).readOnly).toBe(true);
  within(form).getByText("Nothing of this is stored before the payment itself is saved.");
  await expectNoAxeFaults();
  const type = async (label: string, value: string) => {
    const at = await field(label);
    fireEvent.change(at, { target: { value } });
    fireEvent.blur(at);
  };
  await type("Insurance Paid", "40");
  await type("Write-off Estimate, override", "7");
  await type("Allowed Amt, override", "75");
  press("Take into the payment", form);
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Claim Procedure" })).toBeNull());
  expect((screen.getByLabelText("Ins Pay, EX004") as HTMLInputElement).value).toBe("40.00");
  expect((screen.getByLabelText("Allowed, EX004") as HTMLInputElement).value).toBe("60.00");
  expect(asked.filter(({ name }) => /^(POST|PUT|PATCH|DELETE) \/claimprocs\/\d/.test(name))).toEqual([]);
  press("Save", await panel(/^Model, Carla, claim of/));
  await waitFor(() => expect(of("POST /etranss/700/ReceiveClaim")).toHaveLength(1));
  const [first, second] = of("POST /etranss/700/ReceiveClaim")[0]?.body.Payment.Procedures ?? [];
  expect(first).toMatchObject({ InsPayAmt: 40, AllowedOverride: 60, WriteOffEstOverride: 7 });
  expect(second).not.toHaveProperty("WriteOffEstOverride");
});

test("who may change payments of the last days only enters the one of an older claim all the same", async () => {
  const { of } = open(one, {
    has: [
      ...has,
      { PermType: "InsPayEdit", DateLimit: "2026-12-27" },
      { PermType: "ClaimProcReceivedEdit", DateLimit: "2026-12-27" },
    ],
    instead: ({ name, body }) => {
      if (name === "POST /claimprocs/Preview") return { Items: [{ ProcIndex: 0, ClaimProcs: body.ClaimProcs }] };
      const num = /^GET \/claimprocs\/(\d+)\/EditData$/.exec(name)?.[1];
      if (!num) return undefined;
      const row = stored(Number(num));
      return { ...row, ClaimProc: { ...row.ClaimProc, DateCP: "2026-12-16", DateEntry: "2026-12-16" } };
    },
  });
  await claims();
  await choose("Model, Carla", "Enter the payment");
  const entry = await panel(/^Model, Carla, claim of/);
  const line = (await within(entry).findByLabelText("Ins Pay, EX004")).closest("tr") as HTMLElement;
  fireEvent.click(within(line).getByRole("button"));
  await screen.findByLabelText("Insurance Paid");
  const form = await panel("Edit Claim Procedure");
  expect((within(form).getByRole("textbox", { name: "Payment Date" }) as HTMLInputElement).value).toBe("12/31/2026");
  expect(within(form).queryByText(/^To read only/)).toBeNull();
  press("Take into the payment", form);
  await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Claim Procedure" })).toBeNull());
  press("Save", await panel(/^Model, Carla, claim of/));
  await waitFor(() => expect(of("POST /etranss/700/ReceiveClaim")).toHaveLength(1));
  // The day is the payment's own, so it isn't sent.
  expect(of("POST /etranss/700/ReceiveClaim")[0]?.body.Payment.Procedures[0]).not.toHaveProperty("DateCP");
});

test("a 0 that somebody types for an amount that can't be read counts, and without it the field stays empty", async () => {
  open(one, {
    has: [...has, "InsPayEdit", "ClaimProcReceivedEdit"],
    instead: ({ name, body }) => {
      if (name === "POST /etranss/700/PreviewClaim")
        return preview({ Rows: [previewRow(1, { InsPayAmt: 0, UnknownAmounts: ["InsPayAmt"] })] });
      if (name === "POST /claimprocs/Preview") return { Items: [{ ProcIndex: 0, ClaimProcs: body.ClaimProcs }] };
      const num = /^GET \/claimprocs\/(\d+)\/EditData$/.exec(name)?.[1];
      return num ? stored(Number(num)) : undefined;
    },
  });
  await claims();
  await choose("Model, Carla", "Enter the payment");
  const field = async () => (await screen.findByLabelText(/^Ins Pay,/)) as HTMLInputElement;
  const take = async (amount?: string) => {
    fireEvent.click(within((await field()).closest("tr") as HTMLElement).getByRole("button"));
    const paid = await screen.findByLabelText("Insurance Paid");
    if (amount !== undefined) fireEvent.change(paid, { target: { value: amount } });
    press("Take into the payment", await panel("Edit Claim Procedure"));
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Edit Claim Procedure" })).toBeNull());
    return (await field()).value;
  };
  expect((await field()).value).toBe("");
  expect(await take()).toBe("");
  expect(await take("0")).toBe("0.00");
});

test("a claim without a match is picked, and a deductible goes on the row where one types", async () => {
  const { of } = open(one, { has });
  await claims();
  await choose("Pattern, Dan", "Pick the claim");
  const choice = await panel("Pick a claim");
  await within(choice).findByText("Likely");
  await expectNoAxeFaults();
  press("Match this claim", choice);
  const entry = await panel(/^Pattern, Dan, claim of/);
  expect(of("POST /etranss/700/AttachClaim")[0]?.body).toEqual({ ClpSegmentIndex: 180, ClaimNum: 48818 });
  press("Deductible", entry);
  await within(entry).findByText(/does not seem to be a deductible/);
});

test("another claim than the payer means is asked about first", async () => {
  const { of } = open(one, { has });
  await claims();
  await choose("Pattern, Dan", "Pick the claim");
  const choice = await panel("Pick a claim");
  fireEvent.click((await within(choice).findAllByRole("radio"))[1] as HTMLElement);
  press("Match this claim", choice);
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/Claim fee on claim does not match ERA/);
  press("Cancel", dialog);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(of("POST /etranss/700/AttachClaim")).toHaveLength(0);
});

test("Add Tracking Status: the claim is picked first, and with an error code it is detached again", async () => {
  const { of } = open(one, {
    has: [...has, "UpdateCustomTracking"],
    instead: ({ name }) => (name === "POST /claims/CustomTracking" ? {} : undefined),
  });
  await claims();
  await choose("Pattern, Dan", "Add Tracking Status");
  const choice = await panel("Pick a claim");
  await within(choice).findByText("Likely");
  press("Match this claim", choice);
  await screen.findByLabelText("Log Note");
  const form = await panel("Add Status");
  expect(of("POST /etranss/700/AttachClaim")[0]?.body).toEqual({ ClpSegmentIndex: 180, ClaimNum: 48818 });
  await expectNoAxeFaults();
  press("Save", form);
  await within(form).findByText(/must specify a Custom Track Status/);
  for (const [label, option] of [
    ["Status *", "Asked the payer"],
    ["Error", "E7"],
  ] as const) {
    fireEvent.click(within(form).getByLabelText(label));
    fireEvent.click(await screen.findByRole("option", { name: option }));
  }
  press("Save", form);
  await screen.findByText(/^The status is saved, and the claim is detached/);
  expect(of("POST /claims/CustomTracking").map(({ body }) => body)).toEqual([
    expect.objectContaining({ ClaimNums: [48818], TrackingDefNum: 621, TrackingErrorDefNum: 625 }),
  ]);
  expect(of("POST /etranss/700/DetachClaim")[0]?.body).toEqual({ ClpSegmentIndex: 180 });
});

test("Detach warns of a received claim", async () => {
  const { of } = open(one, { has });
  await claims();
  await choose("Demo, Ines", "Detach Claim");
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/will not reverse any payment information/);
  press("Detach", dialog);
  await screen.findByText("The claim is detached.");
  expect(of("POST /etranss/700/DetachClaim")[0]?.body).toEqual({ ClpSegmentIndex: 10 });
  expect(within(row("Demo, Ines")).getByText("N/A")).toBeTruthy();
});

test("who may not enter payments reads what the payer says", async () => {
  open(one, { has: ["InsPayCreate"] });
  await claims();
  await choose("Demo, Ines", "Edit Claim");
  const details = await panel("EOB of Demo, Ines");
  within(details).getByText("PR - Patient Responsibility; 2 - Coinsurance");
  await expectNoAxeFaults();
});

test("the note of an ERA that a colleague writes meanwhile isn't written over unseen", async () => {
  open(one, { has });
  fireEvent.click(await screen.findByRole("button", { name: "Show all, edit the note" }));
  const note = await screen.findByLabelText("Note");
  fireEvent.change(note, { target: { value: "Mine" } });
  await savesMeanwhile({
    read: /^GET \/etranss\/\d+\/Era$/,
    write: /^POST \/etranss\/\d+\/Note$/,
    change: (era) => ({ ...era, Etrans: { ...era.Etrans, Note: "Theirs", ETag: newer } }),
    seen: () => screen.getByText(/Stored now: Theirs/),
    save: () => fireEvent.click(screen.getByRole("button", { name: "Save Note" })),
  });
});

const typed = { has, features: { "/etranss": ["TypedPayments"] } };
const askedOfLeo = async () => {
  await claims();
  await choose("Demo, Leo", "Enter the payment");
  return screen.findByRole("dialog");
};

test("a payment stands on the claim already: it is asked which it is, with nothing chosen, and only what is missing is entered", async () => {
  const { of } = open(one, typed);
  await claims();
  expect(within(row("Demo, Leo")).getByText("Look")).toBeTruthy();
  screen.getByText(/^Demo, Leo: 50\.00 stands on this claim already, .* This ERA pays 76\.00\.$/);
  const dialog = await askedOfLeo();
  const choices = within(dialog).getAllByRole("button");
  expect(choices.map(({ textContent }) => textContent)).toEqual([
    "Same payment: add what is missing",
    "Another payment: add all of it",
    "Cancel",
  ]);
  expect(document.activeElement).toBe(choices[2]);
  expect(choices[0]?.className).toBe(choices[2]?.className);
  within(dialog).getByText("126.00");
  await expectNoAxeFaults();
  press(/^Same payment/, dialog);
  const entry = await panel(/^Demo, Leo, claim of/);
  within(entry).getByText("Enter what is missing");
  within(entry).getByText("There already: 50.00, write-off 19.00");
  within(entry).getByText("What is missing");
  const pay = await within(entry).findByLabelText("Ins Pay, EX004");
  expect((pay as HTMLInputElement).value).toBe("26.00");
  fireEvent.change(pay, { target: { value: "27" } });
  within(entry).getByText("Not what is missing: payment");
  fireEvent.change(pay, { target: { value: "26" } });
  await expectNoAxeFaults();
  press("Save", entry);
  await waitFor(() => expect(within(row("Demo, Leo")).getByText("Yes")).toBeTruthy());
  const sent = of("POST /etranss/700/ReceiveClaim").at(-1)?.body.Payment;
  expect(sent).toMatchObject({ Mode: "Supplemental", Answers: { era_supplemental: "SamePayment" } });
  expect(sent.Procedures).toMatchObject([{ InsPayAmt: 26, WriteOff: 0 }]);
});

test.each([
  ["with TypedPayments the server hears that the page knows the third answer", ["TypedPayments"], true],
  ["an earlier server hears nothing of it, as it would refuse it", [], undefined],
])("%s: before the rows, with a split and with the save", async (_, features, told) => {
  const { asked } = open(one, { has, features: { "/etranss": features } });
  const said = () => asked.filter(({ name }) => /\/(Preview|Receive|Split)Claim$/.test(name));
  await claims();
  await choose("Model, Carla", "Enter the payment");
  const entry = await panel(/^Model, Carla, claim of/);
  fireEvent.change(await within(entry).findByLabelText("Ins Pay, EX005"), { target: { value: "0" } });
  press("Split Claim", entry);
  fireEvent.click(await within(entry).findByRole("checkbox", { name: "Split EX005" }));
  press("Put the marked ones on a claim of their own", entry);
  await screen.findByText("Done. The procedures are on a claim of their own.");
  press("Save", entry);
  const all = ["PreviewClaim", "SplitClaim", "ReceiveClaim"];
  await waitFor(() =>
    expect(
      said()
        .map(({ name }) => name.split("/").at(-1))
        .slice(0, 3),
    ).toEqual(all),
  );
  expect(said().every(({ body }) => body.TakesSamePayment === told)).toBe(true);
});

const notHere =
  "This claim was received before, without this ERA, so it can't be split here. Enter the ERA on the whole claim.";
/** The claim of Carla as it is when it is read. */
const carla = (rows: () => object[]) => ({
  has,
  instead: ({ name }: { name: string }) =>
    name === "GET /claims/48809/Edit" ? { ClaimNum: 48809, ClaimProcs: rows() } : undefined,
});
const reasonOf = (button: HTMLElement) =>
  document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent;

test.each([
  ["with money", { InsPayAmt: 30 }],
  ["with 0.00", { InsPayAmt: 0 }],
])("a claim that was received before %s, without this ERA, isn't split from it", async (_, received) => {
  const { of } = open(
    one,
    carla(() => [{ Status: "Received", ...received }, { Status: "NotReceived" }]),
  );
  await claims();
  await choose("Model, Carla", "Enter the payment");
  const entry = await panel(/^Model, Carla, claim of/);
  const button = within(entry).getByRole("button", { name: "Split Claim" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  expect(reasonOf(button)).toBe(notHere);
  await expectNoAxeFaults();
  fireEvent.click(button);
  expect(within(entry).queryByRole("checkbox", { name: "Split EX005" })).toBeNull();
  expect(of("POST /etranss/700/SplitClaim")).toHaveLength(0);
});

test("somebody receives the claim while its payment is open: nothing is split, and the page says why", async () => {
  let rows: object[] = [{ Status: "NotReceived" }];
  const { of } = open(
    one,
    carla(() => rows),
  );
  await claims();
  await choose("Model, Carla", "Enter the payment");
  const entry = await panel(/^Model, Carla, claim of/);
  press("Split Claim", entry);
  fireEvent.click(await within(entry).findByRole("checkbox", { name: "Split EX005" }));
  fireEvent.change(await within(entry).findByLabelText("Ins Pay, EX005"), { target: { value: "0" } });
  rows = [{ Status: "Received", InsPayAmt: 0 }];
  press("Put the marked ones on a claim of their own", entry);
  await within(entry).findAllByText(notHere);
  expect(of("POST /etranss/700/SplitClaim")).toHaveLength(0);
  // The marks are gone with the button, and what was set to 0 for the split stands there again.
  expect((within(entry).getByLabelText("Ins Pay, EX005") as HTMLInputElement).value).not.toBe("0");
  expect(within(entry).getByRole("button", { name: "Split Claim" }).getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
});

test.each([
  ["is refused", new Refusal(409, "era_claim_changed", "The claim was changed"), false],
  ["has no right", new Refusal(403, "not_granted", "You may not do that"), false],
  ["gets no answer and then is refused", new Refusal(409, "era_claim_changed", "The claim was changed"), true],
])(
  "a split that %s: the payment isn't saved while its mark stands, and Cancel puts the amount back",
  async (_, fault, isLost) => {
    let tries = 0;
    const { of } = open(one, {
      has,
      instead: ({ name }) => {
        if (name !== "POST /etranss/700/SplitClaim") return undefined;
        tries += 1;
        throw isLost && tries === 1 ? new TypeError("No answer") : fault;
      },
    });
    await claims();
    await choose("Model, Carla", "Enter the payment");
    const entry = await panel(/^Model, Carla, claim of/);
    const pay = async () => (await within(entry).findByLabelText("Ins Pay, EX005")) as HTMLInputElement;
    const proposed = (await pay()).value;
    press("Split Claim", entry);
    fireEvent.click(await within(entry).findByRole("checkbox", { name: "Split EX005" }));
    fireEvent.change(await pay(), { target: { value: "0" } });
    press("Put the marked ones on a claim of their own", entry);
    await waitFor(() => expect(of("POST /etranss/700/SplitClaim").length).toBeGreaterThan(0));
    // Nobody knows then whether it was split: nothing else goes on in the window until the same one was sent again.
    if (isLost) press("Try again", await screen.findByRole("dialog", { name: "Try again?" }));
    await within(entry).findByRole("alert");
    press("Save", entry);
    await within(entry).findByText(/^A procedure is marked in the Split column, and it was not split off\./);
    await expectNoAxeFaults();
    expect(of("POST /etranss/700/ReceiveClaim")).toHaveLength(0);
    fireEvent.click(within(entry).getAllByRole("button", { name: "Cancel" })[0] as HTMLElement);
    expect((await pay()).value).toBe(proposed);
    expect(Number(proposed)).toBeGreaterThan(0);
    press("Save", entry);
    await waitFor(() => expect(of("POST /etranss/700/ReceiveClaim")).toHaveLength(1));
    expect(of("POST /etranss/700/ReceiveClaim")[0]?.body.Payment.Procedures.at(-1).InsPayAmt).toBe(Number(proposed));
  },
);

test("who takes the mark away has the amount again", async () => {
  open(one, { has });
  await claims();
  await choose("Model, Carla", "Enter the payment");
  const entry = await panel(/^Model, Carla, claim of/);
  const pay = (await within(entry).findByLabelText("Ins Pay, EX005")) as HTMLInputElement;
  const proposed = pay.value;
  fireEvent.change(pay, { target: { value: "0" } });
  press("Split Claim", entry);
  const box = await within(entry).findByRole("checkbox", { name: "Split EX005" });
  fireEvent.click(box);
  expect(pay.value).toBe("0");
  fireEvent.click(box);
  expect(pay.value).toBe(proposed);
});

test("another payment enters all of it, and Cancel nothing", async () => {
  const { of } = open(one, typed);
  press("Cancel", await askedOfLeo());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(of("POST /etranss/700/PreviewClaim")).toHaveLength(1);
  press(/^Another payment/, await askedOfLeo());
  const entry = await panel(/^Demo, Leo, claim of/);
  within(entry).getByText("Enter Payments");
  await within(entry).findByText("Equal");
  expect(of("POST /etranss/700/PreviewClaim").at(-1)?.body.Answers).toEqual({ era_supplemental: "Yes" });
});

test("where nothing is missing there is nothing to type, and Save notes whose the payment is", async () => {
  const { of } = open(one, {
    ...typed,
    instead: ({ name, body }) =>
      name === "POST /etranss/700/PreviewClaim" && body.Answers
        ? { IsSupplemental: true, EnteredAs: "SamePayment", Rows: [], DateService: "2026-12-18" }
        : undefined,
  });
  press(/^Same payment/, await askedOfLeo());
  await screen.findByText("Nothing is missing");
  expect(screen.queryByRole("button", { name: "Split Claim" })).toBeNull();
  await expectNoAxeFaults();
  press("Save");
  await screen.findByText("The payment on the claim is this ERA's now.");
  expect(of("POST /etranss/700/ReceiveClaim").at(-1)?.body.Payment).toEqual({
    Mode: "Supplemental",
    Procedures: [],
    Answers: { era_supplemental: "SamePayment" },
  });
});

test("the list says how much of an ERA is on no claim", async () => {
  open(address, { has });
  await list();
  expect(within(row("4 claims")).getByText("26.00")).toBeTruthy();
});

test("an ERA with money on no claim: somebody marks it as finished, and takes that back", async () => {
  const { of } = open(`${address}?era=692`, { has, rows: { Userods: [{ UserNum: 1, UserName: "Front Desk" }] } });
  await screen.findByText("Test, Ben: 26.00");
  await expectNoAxeFaults();
  press("Mark as finished");
  const dialog = await screen.findByRole("dialog");
  expect(document.activeElement?.textContent).toBe("Cancel");
  press("Mark as finished", dialog);
  await screen.findByText("Marked as finished by Front Desk, 12/31/2026: 26.00 not entered.");
  press("Open it again");
  await screen.findByText("Test, Ben: 26.00");
  const marks = of("POST /etranss/692/Note").filter(({ body }) => "EraFinished" in body);
  expect(marks.map(({ body }) => body)).toEqual([{ EraFinished: true }, { EraFinished: false }]);
  expect(marks.every(({ headers }) => headers.get("If-Match"))).toBe(true);
});

test("claims that were paid short: looked for over two years, counted, and one is settled by a person", async () => {
  const features = { "/etrans835s/List": ["EnteredShort"] };
  const { of } = open(address, { has, features, rows: { Userods: [{ UserNum: 1, UserName: "Front Desk" }] } });
  await list();
  fireEvent.click(await screen.findByRole("radio", { name: "Paid short" }));
  await screen.findByRole("grid", { name: "Claims paid short" });
  const asked = () => of("GET /etrans835s/List").at(-1)?.query;
  expect(asked()?.get("EnteredShortOnly")).toBe("true");
  expect(asked()?.get("DateFrom")).toBe("2024-12-31");
  expect(asked()?.has("Status")).toBe(false);
  screen.getByText(/stands in no ERA: such a claim is listed too, though it is right/);
  await screen.findByText("2 claims, 100.00 missing");
  screen.getByText(/^1 claim not listed: a payment below 0/);
  expect(within(row("Test, Gina")).getByText("40.00")).toBeTruthy();
  await expectNoAxeFaults();
  await choose("Test, Gina", "Right as it is");
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/the ERAs pay 140\.00, 100\.00 is entered, 40\.00 is missing/);
  press("It is right", dialog);
  await screen.findByText("1 claim, 60.00 missing");
  expect(of("POST /etranss/690/Note")[0]?.body).toEqual({ ClaimsSettled: [{ ClaimNum: 48702, Missing: 40 }] });
  expect(screen.queryByText("Test, Gina")).toBeNull();
  fireEvent.click(screen.getByLabelText("Show those that somebody settled"));
  await screen.findByText("Right as it is, Front Desk, 12/31/2026, with 40.00 missing");
  await choose("Test, Gina", "Count it again");
  await screen.findByText("2 claims, 100.00 missing");
  expect(of("POST /etranss/690/Note")[1]?.body).toEqual({ ClaimsSettled: [{ ClaimNum: 48702, Missing: null }] });
});

test("without the feature there is no such list", async () => {
  open(address, { has });
  await list();
  expect(screen.queryByRole("radio", { name: "Paid short" })).toBeNull();
});

test("the server says that all is on payments already: the button is closed, and no claim is read for it", async () => {
  const { of } = open(`${address}?era=692`, {
    has,
    instead: ({ name }) =>
      name === "GET /etranss/692/Era"
        ? era({
            Etrans: { EtransNum: 692, Note: "", ETag: '"1"' },
            BatchRefusal: "AllOnPayments",
            Finished: null,
            MayBeFinished: false,
            Message: message({ Claims: [eraClaim(1, { IsEntered: true, MatchKind: "Attached" })] }),
          })
        : undefined,
  });
  const button = await screen.findByRole("button", { name: "Finalize Payment" });
  expect(button.getAttribute("aria-disabled")).toBe("true");
  expect(document.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent).toMatch(
    /nothing to finalize/,
  );
  expect(of("GET /claims/501/Edit")).toHaveLength(0);
});
