// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { Refusal } from "../made-up/billing.mjs";
import { open } from "../testing";

giveSizes();
const has = ["ClaimSend", "ClaimView", "AccountModule"];
const address = "/insurance/claims";

const list = (name = "Claims waiting to be sent") => screen.findByRole("grid", { name });
const row = (patient: string) => screen.getByRole("gridcell", { name: patient }).closest('[role="row"]') as HTMLElement;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const mark = (patient: string) =>
  fireEvent.click(row(patient).querySelector("[data-check]") as HTMLElement, { detail: 1 });

test("each claim says what it lacks, and the button how many go", async () => {
  const { of } = open(address, { has });
  const grid = await list();
  await waitFor(() => expect(of("POST /claims/Validate")).toHaveLength(1));
  await within(grid).findByText("Missing: SubscriberID");
  expect(within(row("Specimen, Finn")).getByText(/^Warning: /)).toBeTruthy();
  expect(within(row("Blank, Otto")).getByText("Ready, on paper")).toBeTruthy();
  // Fourteen, without two that miss something and one on paper.
  expect(screen.getByRole("button", { name: "Send 11 E-Claims" })).toBeTruthy();
  await screen.findByText(/^58 accepted$|^\d+ accepted$/);
  await expectNoAxeFaults();
});

test("without the permission there is nothing but the reason", async () => {
  open(address, { has: [] });
  await screen.findByText(/You need the permission/);
});

test("what is good goes at once; what lacks something stays, and the panel says why", async () => {
  const { of } = open(address, { has });
  await list();
  await screen.findByText("Missing: SubscriberID");
  press("Send 11 E-Claims");
  const dialog = await screen.findByRole("dialog");
  within(dialog).getByText(/^Demo, Ines/);
  fireEvent.click(within(dialog).getByRole("button", { name: "Send" }));
  // One has only a warning: it is asked about.
  await screen.findByRole("heading", { name: "Problems found before sending" });
  await screen.findByText("The payer usually asks for an X-ray with EX002.");
  await expectNoAxeFaults();
  press("Send only the 10");
  await screen.findByText(/^10 claims sent\. 3 stay in the list\./);
  const [sent] = of("POST /claims/Send");
  expect(sent?.body).toMatchObject({ Context: "SendClaims" });
  expect(sent?.body.ClaimNums).not.toContain(48906);
  expect(sent?.headers.get("Idempotency-Key")).toBeTruthy();
});

test("marked claims go alone, and a claim that somebody else sent meanwhile is said", async () => {
  const { of } = open(address, {
    has,
    instead: ({ name, body }) => {
      if (name !== "POST /claims/Send" || body.ClaimNums.length === 1) return undefined;
      const references = [{ kind: "Claim", num: 48902, text: "claim 48902", name: "the claim of Leo Demo" }];
      throw new Refusal(409, "already_sent", "Already sent", { detail: "claim 48902 was sent already.", references });
    },
  });
  await list();
  await screen.findByText("Missing: SubscriberID");
  mark("Demo, Ines");
  mark("Demo, Leo");
  press("Send 2 E-Claims");
  await screen.findByText(
    /The claim of Leo Demo was sent already\. Nothing was sent\. The other claims are still marked\./,
  );
  press("Send 1 E-Claim");
  await screen.findByText(/^1 claim sent\./);
  expect(of("POST /claims/Send").map(({ body }) => body.ClaimNums)).toEqual([[48901, 48902], [48901]]);
  await waitFor(() => expect(screen.queryByText("Demo, Ines")).toBeNull());
});

// The table of `getClaimsOwner`: the first member says who sends. The second says only who keeps the claims where the program sends them.
test.each([
  { LegacyProgram: false, isOfProgram: false },
  { LegacyProgram: false, SendingOnly: true, isOfProgram: false },
  { LegacyProgram: true, SendingOnly: false, isOfProgram: true },
  { LegacyProgram: true, SendingOnly: true, isOfProgram: true },
])("the claims are sent here unless the Windows app sends them: %o", async ({ isOfProgram, ...owner }) => {
  const { of } = open(address, {
    has,
    instead: ({ name }) => (name === "GET /claims/Owner" ? { ...owner, PreferenceExists: true } : undefined),
  });
  await list();
  await screen.findByText("Missing: SubscriberID");
  await waitFor(() => expect(of("GET /claims/Owner")).toHaveLength(1));
  const button = screen.getByRole("button", { name: "Send 11 E-Claims" });
  if (isOfProgram) await screen.findByText(/^The claims are sent in the Windows app/);
  await waitFor(() => expect(button.getAttribute("aria-disabled") === "true").toBe(isOfProgram));
  expect(screen.queryAllByText(/^The claims are sent in the Windows app/).length > 0).toBe(isOfProgram);
});

test("the history shows what came back, and a claim goes back to waiting", async () => {
  const { of } = open(`${address}?view=history`, { has });
  await list("Sent claims and answers");
  const [first] = of("GET /claims/History");
  expect(first?.query.get("DateFrom")).toBe("2026-12-24");
  expect(within(row("Sketch, Rita")).getByText("Rejected")).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.contextMenu(screen.getByText("Sketch, Rita"));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Undo/ }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Undo" }));
  await screen.findByText("1 claim waits to be sent again.");
  expect(of("POST /etranss/UndoClaimSend")[0]?.body).toEqual({ EtransNums: [8010] });
});

test("Print List: the history as it stands, and the audit trail says it first", async () => {
  const printed = vi.fn();
  vi.stubGlobal("print", printed);
  const { of } = open(`${address}?view=history`, { has });
  await list("Sent claims and answers");
  fireEvent.change(screen.getByLabelText("Patient"), { target: { value: "sketch" } });
  press("Print List");
  await waitFor(() => expect(printed).toHaveBeenCalled());
  expect(of("POST /audit/trail/Printing")[0]?.body).toEqual({ Kind: "ClaimHistory", Action: "Previewed" });
  const paper = document.querySelector("[data-paper]") as HTMLElement;
  within(paper).getByText("Claim History");
  within(paper).getByText("12/24/2026 to 12/31/2026");
  within(paper).getByText("Patient: sketch");
  expect(within(paper).queryByText("Specimen, Finn")).toBeNull();
  window.dispatchEvent(new Event("afterprint"));
  press("More for the history");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Refresh" }));
  await waitFor(() => expect(of("GET /claims/History").length).toBeGreaterThan(1));
});

test("claims of several clinics together", async () => {
  open(address, { has, worksIn: 0 });
  await list();
  fireEvent.click(screen.getByRole("combobox", { name: /^Clinics/ }));
  const choices = await screen.findByRole("listbox");
  fireEvent.click(within(choices).getByRole("option", { name: /^North/ }));
  fireEvent.click(within(choices).getByRole("option", { name: /^South/ }));
  expect(screen.getByRole("combobox", { name: /^Clinics/ }).textContent).toBe("3 clinics");
});

/** Presses Print once the paper is there. */
const printPaper = async (title: string) => {
  const panel = await screen.findByRole("complementary", { name: title });
  await within(panel).findByTitle(`${title} on paper`);
  vi.spyOn(HTMLIFrameElement.prototype, "contentWindow", "get").mockReturnValue({
    focus: () => {},
    print: () => {},
  } as unknown as Window);
  fireEvent.click(within(panel).getByRole("button", { name: "Print" }));
  return panel;
};

test("claims go on paper, and count as sent only once somebody says that they printed", async () => {
  const { of } = open(address, { has });
  await list();
  mark("Blank, Otto");
  press("More for Send Claims");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Print" }));
  const panel = await printPaper("Claim");
  // Once as it was shown, once as Print was pressed.
  await waitFor(() => expect(of("POST /audit/trail/Printing")).toHaveLength(2));
  expect(of("POST /audit/trail/Printing")[1]?.body).toMatchObject({ Kind: "MultipleClaims", Action: "Printed" });
  expect(of("POST /claims/Printed")).toHaveLength(0);
  fireEvent.click(await within(panel).findByRole("button", { name: "Yes, mark as sent" }));
  await screen.findByText(/^1 claim marked as sent\./);
  expect(of("POST /claims/Printed")[0]?.body.ClaimNums).toHaveLength(1);
  vi.restoreAllMocks();
});

test("Blank Form prints the practice's default claim form with nothing filled in, and marks no claim", async () => {
  const { asked, of } = open(address, { has, prefs: { DefaultClaimForm: "7" } });
  await list();
  press("More for Send Claims");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Blank Form" }));
  const panel = await printPaper("Blank claim form");
  const [paper] = asked.filter(({ name }) => name.startsWith("GET /app/papers/"));
  expect([paper?.name, paper?.query.get("Blank")]).toEqual(["GET /app/papers/ClaimForms/7", "true"]);
  within(panel).getByText(/^Only the form's own picture is on it\./);
  await waitFor(() =>
    expect(of("POST /audit/trail/Printing").map(({ body }) => body)).toEqual([
      { Kind: "BlankClaim", Action: "Previewed" },
      { Kind: "BlankClaim", Action: "Printed" },
    ]),
  );
  expect(within(panel).queryByRole("button", { name: "Yes, mark as sent" })).toBeNull();
  expect(of("POST /claims/Printed")).toHaveLength(0);
  vi.restoreAllMocks();
});

test("without a default claim form Blank Form says where to set one", async () => {
  const { asked } = open(address, { has, prefs: { DefaultClaimForm: "0" } });
  await list();
  press("More for Send Claims");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Blank Form" }));
  await screen.findByText(/^No default claim form is set\. Set one in Setup/);
  expect(asked.filter(({ name }) => name.startsWith("GET /app/papers/"))).toHaveLength(0);
});

test("one that can't be marked as sent is named, and nothing is printed again", async () => {
  const { of } = open(address, {
    has,
    instead: ({ name }) => {
      if (name !== "POST /claims/Printed" || of(name).length > 1) return undefined;
      throw new Refusal(409, "attachments_incomplete", "The attachments are not finished.");
    },
  });
  await list();
  fireEvent.contextMenu(screen.getByText("Blank, Otto"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Preview" }));
  const panel = await printPaper("Claim");
  fireEvent.click(await within(panel).findByRole("button", { name: "Yes, mark as sent" }));
  await within(panel).findByText(/it is not marked as sent:[\s\S]*Blank, Otto[\s\S]*The attachments are not finished/);
  fireEvent.click(within(panel).getByRole("button", { name: "Yes, mark as sent" }));
  await screen.findByText(/^1 claim marked as sent\./);
  expect(of("POST /audit/trail/Printing").filter(({ body }) => body.Action === "Printed")).toHaveLength(1);
  vi.restoreAllMocks();
});

test("the labels of the marked claims' carriers, one for each claim", async () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  const place = { XPos: 10, YPos: 10, Width: 300, Height: 20 };
  const label = (RecordNum: number) => ({
    RecordNum,
    Sheet: { SheetType: "LabelCarrier", Width: 350, Height: 112 },
    Fields: [
      {
        FieldType: "OutputText",
        FieldName: "CarrierName",
        FieldValue: "Sample Insurance",
        FontName: "Arial",
        FontSize: 10,
        ...place,
      },
    ],
  });
  const { of } = open(address, {
    has,
    instead: ({ name, body }) => {
      if (name === "POST /sheets/FillMany") return { Sheets: body.CarrierNums.map(label), LeftOut: [] };
      return name === "POST /audit/trail/Printing" ? {} : undefined;
    },
  });
  await list();
  for (const one of ["Demo, Ines", "Test, Ben"]) mark(one);
  press("More for Send Claims");
  fireEvent.click(await screen.findByRole("menuitem", { name: "Labels" }));
  await waitFor(() => expect(print).toHaveBeenCalledOnce());
  const [asked] = of("POST /sheets/FillMany");
  expect(asked?.body).toEqual({ BuiltIn: "LabelCarrier", CarrierNums: [41] });
  expect(document.querySelectorAll("body > [data-paper] svg")).toHaveLength(2);
  expect(of("POST /audit/trail/Printing").map(({ body }) => body)).toEqual([
    { Kind: "SheetBatch", Action: "Previewed", Name: "Label Carrier" },
  ]);
});

test("a claim is deleted with the version of when it was asked about", async () => {
  const { of } = open(address, { has: [...has, "ClaimDelete"] });
  await list();
  fireEvent.contextMenu(screen.getByText("Specimen, Finn"));
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Delete/ }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await screen.findByText("The claim is deleted.");
  expect(of("POST /claims/48906/Delete")[0]?.headers.get("If-Match")).toBe('"c48906"');
});

test("a claim of the Windows app whose sending broke off: somebody says whether it went out, and No asks first", async () => {
  const LegacySend = {
    LegacySendNum: 61,
    State: "Unknown",
    DateTimeBegun: "2026-12-30T10:00:00-08:00",
    DateTimeExpected: "2026-12-30T10:05:00-08:00",
    UserNum: 1,
    UserName: "Front Desk",
    ComputerName: "FRONT-1",
    IsResend: false,
  };
  const claim = (ClaimNum: number, PatName: string, LegacySendNum: number) => ({
    ClaimNum,
    PatNum: 912,
    PatName,
    ClaimStatus: "W",
    DateService: "2026-12-29",
    CarrierName: "Sample Insurance",
    CarrierNum: 41,
    ClinicNum: null,
    ProvTreat: 21,
    MedType: "Dental",
    ClearinghouseNum: 1,
    NoSendElect: "SendElect",
    Ordinal: 1,
    CanSendElect: true,
    ProcCodes: ["EX001"],
    CustomTracking: null,
    HasIcd9: false,
    UnconfirmedSend: null,
    LegacySend: { ...LegacySend, LegacySendNum },
    SecDateTEdit: "2026-12-30T07:00:00-08:00",
  });
  const { of } = open(address, {
    has,
    instead: ({ name, body }) => {
      if (name === "GET /claims/ToSend")
        return {
          Items: [claim(48901, "Demo, Ines", 61), claim(48902, "Demo, Leo", 62), claim(48903, "Model, Carla", 63)],
          Covers: { PatNums: [912] },
        };
      if (name === "POST /claims/LegacySends/63/Settle" && !body.Answers) {
        const text = "There is at least one unsent claim for the next insurance on the received procedures.";
        const choices = ["WaitingToSend", "Send", "Print", "DoNothing"].map((value) => ({
          value,
          label: `Made-up ${value}`,
        }));
        throw new Refusal(409, "question", "A question", {
          question: { code: "next_insurance_claims", text, choices },
        });
      }
      return name.endsWith("/Settle") ? {} : undefined;
    },
  });
  await list();
  const say = async (patient: string, entry: string) => {
    fireEvent.contextMenu(row(patient).querySelector('[role="gridcell"]:last-child') as HTMLElement);
    fireEvent.click(await screen.findByRole("menuitem", { name: entry }));
  };
  await say("Demo, Ines", "It went out");
  await screen.findByText("The claim is marked as sent.");
  expect(of("POST /claims/LegacySends/61/Settle")[0]?.body).toEqual({ Outcome: "Sent", ClaimNums: [48901] });
  await say("Demo, Leo", "It did not go out");
  const question = await screen.findByRole("dialog", { name: "Did it not go out?" });
  expect(of("POST /claims/LegacySends/62/Settle")).toEqual([]);
  fireEvent.click(within(question).getByRole("button", { name: "It did not go out" }));
  await screen.findByText("The claim can be sent again.");
  expect(of("POST /claims/LegacySends/62/Settle")[0]?.body).toEqual({ Outcome: "NotSent", ClaimNums: [48902] });
  // A claim of the next insurance waits for this one by now: what becomes of it is asked, and nothing is settled without an answer.
  const settled = () => of("POST /claims/LegacySends/63/Settle").map(({ body }) => body);
  await say("Model, Carla", "It went out");
  const next = await screen.findByRole("dialog", { name: "One question" });
  within(next).getByText(/unsent claim for the next insurance/);
  fireEvent.click(within(next).getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(settled()).toEqual([{ Outcome: "Sent", ClaimNums: [48903] }]);
  expect(screen.queryByRole("alert")).toBeNull();
  // Chosen to be sent or printed, they wait in the list, and the page says so.
  for (const [value, wait] of [
    ["Print", " The claims of the next insurance wait here to be printed."],
    ["Send", " The claims of the next insurance wait here to be sent."],
    ["WaitingToSend", ""],
  ]) {
    const count = settled().length;
    await say("Model, Carla", "It went out");
    fireEvent.click(await screen.findByRole("button", { name: `Made-up ${value}` }));
    await waitFor(() => expect(settled()).toHaveLength(count + 2));
    expect(settled().at(-1)).toEqual({
      Outcome: "Sent",
      ClaimNums: [48903],
      Answers: { next_insurance_claims: value },
    });
    await screen.findAllByText(`The claim is marked as sent.${wait}`);
  }
});
