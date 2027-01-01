// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import * as held from "./held";
import { claimNumsOf, countViews, heldRows, inView, ofClinics } from "./held-rows";
import { claim, delivery, hold, mailing, part } from "./invented";

test("the reason says what happened, what it waits for, and the server's words", () => {
  const failed = delivery(1, {
    State: "Failed",
    Parts: [part({ FailureClass: "SiteDown", WaitingFor: "Site", FailReason: "No answer" })],
  });
  expect(held.reasonText(failed)).toBe(
    "The payer's site was down. Goes again by itself when the site is back. No answer",
  );
  expect(held.reasonText(delivery(1))).toBe("");
  const waits = delivery(1, { Parts: [part({ State: "Held", WaitingFor: "Attachments" })] });
  expect(held.reasonText(waits)).toBe("Goes by itself once its attachments are completed.");
});

test("a claim may be with the payer unless the server surely says no", () => {
  expect(held.mayBeWithPayer(part())).toBe(false);
  expect(held.mayBeWithPayer(part({ MayBeWithPayer: null }))).toBe(true);
  expect(held.mayBeWithPayer(part({ State: "Sent", MayBeWithPayer: true }))).toBe(false);
  expect(held.mayBeWithPayer(part({ RecentClaimsCheck: { State: "NotFound" } }))).toBe(true);
  expect(held.mayBeWithPayer(part({ RecentClaimsCheck: { State: "Found" } }))).toBe(false);
});

test("before a second send it says what is known of the first", () => {
  const unsure = { MayBeWithPayer: true, DateTimeSent: "2027-01-01T08:00:00-08:00" };
  expect(held.withPayerText([part(unsure)])).toBe(
    "This claim may already be with the payer. Ask the payer before you send it again.",
  );
  const looked = part({ ...unsure, RecentClaimsCheck: { State: "Waiting", DateTimeDue: "2027-01-05T07:30:00-08:00" } });
  expect(held.withPayerText([looked])).toMatch(/Don't send it again\. .* The next look is .*7:30 AM\.$/);
  const gone = part({
    ...unsure,
    RecentClaimsCheck: { State: "NotFound", DateTimeChecked: "2027-01-04T08:00:00-08:00" },
  });
  expect(held.withPayerText([gone])).toContain("Not found on the payer's site in 3 days.");
});

test("a retry asks, and warns when the payer may have the claim", () => {
  const sure = held.retryOf(delivery(1, { State: "Failed", Parts: [part({ Attempts: 2 })] }), "Mail");
  expect(sure).toMatchObject({ isRisky: false, channel: "Mail" });
  expect("lines" in sure && sure.lines).toEqual([
    "Why it failed: The server gave no reason.",
    "Part 1 (Claim): Electronic, Failed, attempts: 2",
    "Retry by Mail prints it with the day's mailings instead.",
  ]);
  const unsure = held.retryOf(delivery(1, { Parts: [part({ MayBeWithPayer: true })] }), "Same");
  expect(unsure).toMatchObject({ isRisky: true });
  expect(unsure).not.toHaveProperty("channel");
});

test("a claim that went again isn't retried", () => {
  const old = delivery(1, { State: "Failed", ClaimNum: 7 });
  expect(held.wasSentAgain(old, [delivery(1, { ClaimNum: 7 })])).toBe(false);
  expect(held.wasSentAgain(old, [delivery(2, { ClaimNum: 7 })])).toBe(true);
  expect(held.retryOf(old, "Same", { isSentAgain: true })).toHaveProperty("blocked");
  expect(held.retryOf(delivery(1), "Same")).toHaveProperty("blocked");
});

test("fax only where the payer takes claims by fax now", () => {
  const payer = (Channels: held.Payer["Channels"]): held.Payer => ({ PayerNum: 1, Name: "X", PayerIds: [], Channels });
  const fax = { Channel: "Fax", Transactions: ["Claims837"], State: "Ok" } as const;
  expect(held.faxBlocked(payer([{ ...fax, Transactions: [...fax.Transactions] }]))).toBeUndefined();
  expect(held.faxBlocked(undefined)).toBe("This payer has no fax channel for claims.");
  expect(held.faxBlocked(payer([{ ...fax, Transactions: ["Claims837"], State: "Down" }]))).toBe(
    "The payer's fax channel cannot take claims now.",
  );
});

test("letters: what is in them, and which are printed", () => {
  expect(held.packetText(mailing(1))).toBe("Claim form, images, label; 4 pages");
  const all = [mailing(1), mailing(2, { State: "Printed" }), mailing(3)];
  const nums = (marked: number[]) => held.toPrint(all, new Set(marked)).map(({ MailingNum }) => MailingNum);
  expect(nums([])).toEqual([1, 3]);
  expect(nums([2])).toEqual([2]);
});

test("what is typed is looked at before it is sent", () => {
  expect(held.trackingWrong("")).toBeUndefined();
  expect(held.trackingWrong("9".repeat(101))).toBe("The tracking number is at most 100 characters.");
  expect(held.trackingWrong("1\u00072")).toBeDefined();
  expect(held.cancelWrong("  ")).toBe("Please enter why the mailing will not be sent.");
  expect(held.cancelWrong("Sent another way")).toBeUndefined();
  expect(held.answerWrong(" ")).toBeDefined();
  expect(held.answerWrong("123456")).toBeUndefined();
});

test("days that a claim waits for its seat", () => {
  expect(held.daysWaiting(hold(1), "2027-01-04")).toBe(14);
  expect(held.daysWaiting(hold(1), "2026-12-01")).toBe(0);
  expect(held.holdAlert(hold(1, { Alert: "SeatMissed" }))).toBe("Seat appointment missed");
});

test("a payer's question that is over takes no answer", () => {
  const one: held.Intervention = {
    InterventionNum: 1,
    Kind: "OneTimeCode",
    State: "Open",
    Prompt: "Code",
    DateTimeRaised: "2027-01-04T08:00:00-08:00",
    DateTimeExpires: "2027-01-04T08:10:00-08:00",
  };
  const before = Date.parse("2027-01-04T08:05:00-08:00");
  const after = Date.parse("2027-01-04T08:10:00-08:00");
  expect(held.closedText(one, before)).toBeUndefined();
  expect(held.expiryText(one, before)).toMatch(/^It expires at .*8:10 AM\.$/);
  expect(held.closedText(one, after)).toBe("This request has expired.");
  expect(held.closedText({ ...one, State: "Dismissed" }, before)).toBe("This request was dismissed.");
  expect([0, 1, 2].map((WaitingItems) => held.waitingText({ ...one, WaitingItems }))).toEqual([
    "Nothing is waiting on it.",
    "1 piece of work waits on it.",
    "2 pieces of work wait on it.",
  ]);
});

const answers = {
  held: [delivery(1)],
  failed: [delivery(2, { State: "Failed", DateTimeCreated: "2027-01-02T08:00:00-08:00" })],
  mailings: [mailing(3)],
  holds: [hold(4, { ClinicNum: 5 })],
  claims: [claim(1, { ClinicNum: 5 }), claim(2, { ClinicNum: 6, PatName: "Test, Gina" }), claim(3)],
};

test("all kinds are in one list, the newest first, each with its patient", () => {
  const rows = heldRows(answers);
  expect(rows.map(({ view }) => view)).toEqual(["Held", "To mail", "Failed", "Waiting for Seat"]);
  expect(rows[2]?.patient).toBe("Test, Gina");
  expect(rows[3]?.patient).toBe("Claim 4");
  expect(countViews(rows)).toEqual({ All: 4, Held: 1, "To mail": 1, Failed: 1, "Waiting for Seat": 1 });
  expect(inView(rows, "Failed")).toHaveLength(1);
});

test("who works in some clinics sees their claims and those without a clinic", () => {
  const nums = (choice: object, claims = answers.claims) =>
    ofClinics(heldRows(answers), claims, choice).map(({ claimNum }) => claimNum);
  expect(nums({})).toEqual([1, 3, 2, 4]);
  expect(nums({ mine: [5] })).toEqual([1, 3, 4]);
  expect(nums({ mine: [5] }, [])).toEqual([4]);
  expect(nums({ chosen: [6] })).toEqual([2]);
});

test("names are asked for once each, a thousand at a time", () => {
  expect(claimNumsOf(answers, 3)).toEqual([[1, 2, 3], [4]]);
  expect(claimNumsOf({ held: [], failed: [], mailings: [], holds: [] })).toEqual([]);
});
