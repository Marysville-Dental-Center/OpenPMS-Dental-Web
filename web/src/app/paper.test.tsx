// SPDX-License-Identifier: AGPL-3.0-or-later
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { readPaper } from "../api/client";
import { AskProvider } from "../ui/Dialog";
import { newMemory } from "./data";
import { NoticeProvider } from "./notice";
import { cutWords, type PaperProps, PaperView } from "./paper";

interface Asked {
  name: string;
  body: Record<string, unknown> | undefined;
  key: string | null;
}
const asked: Asked[] = [];
let answerWith: (one: Asked) => Response;
const freed: string[] = [];
const refusal = (status: number, code: string, more: object = {}) =>
  new Response(JSON.stringify({ type: "about:blank", status, code, title: "Made up", ...more }), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });
const pdf = () => new Response("%PDF-1.7 made up", { headers: { "Content-Type": "application/pdf" } });
const trail = () => asked.filter(({ name }) => !/^GET |\/app\/papers\//.test(name));

beforeEach(() => {
  asked.length = 0;
  freed.length = 0;
  answerWith = ({ name }) => (name.includes("/app/papers/") ? pdf() : new Response(null, { status: 204 }));
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:made-up");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((address) => void freed.push(address));
  vi.stubGlobal(
    "fetch",
    async (address: string, { method, body, headers }: { method: string; body?: string; headers: HeadersInit }) => {
      const key = new Headers(headers).get("Idempotency-Key");
      const one = { name: `${method} ${address}`, body: body ? JSON.parse(body) : undefined, key };
      asked.push(one);
      return answerWith(one);
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const deposit: PaperProps = {
  paper: { Deposit: 5 },
  title: "Deposit slip",
  log: [{ Kind: "Sheet", Date: "2026-12-31", Name: "Deposit Slip" }],
};
const show = (props: PaperProps) =>
  render(
    <QueryClientProvider client={newMemory()}>
      <NoticeProvider>
        <AskProvider>
          <PaperView {...props} />
        </AskProvider>
      </NoticeProvider>
    </QueryClientProvider>,
  );
/** What the browser's print was asked. */
const shown = async (title = "Deposit slip") => {
  const frame = (await screen.findByTitle(`${title} on paper`)) as HTMLIFrameElement;
  const print = vi.fn();
  vi.spyOn(frame, "contentWindow", "get").mockReturnValue({ focus: () => {}, print } as unknown as Window);
  return { frame, print };
};
const press = () => fireEvent.click(screen.getByRole("button", { name: "Print" }));

test("each paper has its address", async () => {
  await readPaper({ Claims: [71, 72] });
  await readPaper({ Statement: 8, Fresh: true, ExcludeTransfers: false });
  await readPaper({ PerioExam: 3, Previous: false });
  await readPaper({ Sheet: { PatNum: 9 } });
  await readPaper({ StoredSheet: 77 });
  await readPaper({ StoredSheet: 77, Pictures: false });
  await readPaper({ Claims: [71], Pictures: false });
  await readPaper({ ClaimForm: 3 });
  await readPaper({ ClaimForm: 3, Blank: true, Pictures: false });
  expect(asked.map(({ name }) => name)).toEqual([
    "GET /app/papers/Claims?ClaimNum=71&ClaimNum=72",
    "GET /app/papers/Statements/8?Fresh=true&ExcludeTransfers=false",
    "GET /app/papers/PerioExams/3?Previous=false",
    "POST /app/papers/Sheets",
    "GET /app/papers/Sheets/77",
    "GET /app/papers/Sheets/77?Pictures=false",
    "GET /app/papers/Claims?ClaimNum=71&Pictures=false",
    "GET /app/papers/ClaimForms/3",
    "GET /app/papers/ClaimForms/3?Blank=true&Pictures=false",
  ]);
  expect(asked[3]?.body).toEqual({ PatNum: 9 });
});

test("the audit trail hears once that a paper is shown, and of each press of Print", async () => {
  const { unmount } = show({ ...deposit, note: "It has no picture." });
  const { frame, print } = await shown();
  screen.getByText("It has no picture.");
  const entry = { Kind: "Sheet", Date: "2026-12-31", Name: "Deposit Slip" };
  await waitFor(() => expect(trail().map(({ body }) => body)).toEqual([{ ...entry, Action: "Previewed" }]));
  // The pages are there: Enter prints.
  fireEvent.load(frame);
  expect(document.activeElement?.textContent).toBe("Print");
  press();
  press();
  await waitFor(() => expect(trail()).toHaveLength(3));
  expect(print).toHaveBeenCalledTimes(2);
  expect(trail()[1]?.body).toEqual({ ...entry, Action: "Printed" });
  expect(trail()[1]?.key).not.toBe(trail()[2]?.key);
  // Another size is the same opening.
  fireEvent.click(screen.getByRole("radio", { name: "100%" }));
  await screen.findByTitle("Deposit slip on paper");
  expect(trail()).toHaveLength(3);
  unmount();
  expect(freed).toEqual(["blob:made-up"]);
});

test("a claim's own lines: when its form is shown, and when it is printed", async () => {
  show({ paper: { Claims: [71] }, title: "Claim", log: [{ Kind: "Claim", ClaimNum: 71 }], claimForm: 71 });
  await shown("Claim");
  await waitFor(() => expect(trail()).toHaveLength(2));
  press();
  await waitFor(() => expect(trail()).toHaveLength(4));
  const forms = trail().filter(({ name }) => name === "POST /api/v1/claims/71/LogForm");
  expect(forms.map(({ body }) => body?.Kind)).toEqual(["Previewed", "PrintedFromPreview"]);
});

test("a line that the server didn't take can be entered again, and stands there once", async () => {
  show(deposit);
  await shown();
  await waitFor(() => expect(trail()).toHaveLength(1));
  asked.length = 0;
  const usual = answerWith;
  answerWith = (one) => {
    if (one.name.includes("/audit/")) throw new TypeError("Failed to fetch");
    return usual(one);
  };
  press();
  await screen.findByText("The audit trail doesn't have this paper yet.");
  answerWith = usual;
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Enter it" })));
  await waitFor(() => expect(screen.queryByText(/doesn't have this paper yet/)).toBeNull());
  expect(trail()).toHaveLength(2);
  expect(trail()[0]?.key).toBe(trail()[1]?.key);
});

test("a picture that is gone is said above the paper, of a stored sheet and of a new one", async () => {
  answerWith = ({ name }) =>
    name.includes("/app/papers/")
      ? new Response("%PDF-1.7 made up", {
          headers: { "Openpms-Missing-Pictures": name.startsWith("POST") ? "2" : "1" },
        })
      : new Response(null, { status: 204 });
  show({ paper: { StoredSheet: 5 }, title: "Consent", log: [] });
  await screen.findByText("A picture of this sheet isn't in the practice's files any more, so it isn't on this paper.");
  cleanup();
  show({ paper: { Sheet: { SheetDefNum: 5 } }, title: "Consent", log: [] });
  await screen.findByText(
    "2 pictures of this sheet aren't in the practice's files any more, so they aren't on this paper.",
  );
});

test("what a claim's form has no room for is said above it", async () => {
  const cut = [
    { ClaimNum: 71, Fields: ["Remarks"] },
    { ClaimNum: 72, Fields: ["Remarks", "P1Description"] },
  ];
  answerWith = ({ name }) =>
    name.includes("/app/papers/")
      ? new Response("%PDF-1.7 made up", { headers: { "Openpms-Cut": JSON.stringify(cut) } })
      : new Response(null, { status: 204 });
  show({ paper: { Claims: [71, 72] }, title: "2 claims", log: [] });
  await screen.findByText("Claim 71: Remarks is longer than its box on this form: the end isn't printed.");
  screen.getByText(
    "Claim 72: Remarks and P1 Description are longer than their boxes on this form: their ends aren't printed.",
  );
  expect(cutWords({ ClaimNum: 71, Fields: ["Remarks"] }, false)).toBe(
    "Remarks is longer than its box on this form: the end isn't printed.",
  );
});

test("a paper that is refused says why, and nothing is printed", async () => {
  answerWith = () => refusal(422, "claim_not_filled", { title: "The claim has no form.", ClaimNum: 71 });
  show({ paper: { Claims: [71] }, title: "Claim", log: [] });
  await screen.findByText("The claim has no form.");
  screen.getByText("Claim 71.");
  expect(screen.queryByRole("button", { name: "Print" })).toBeNull();
  answerWith = () => {
    throw new TypeError("Failed to fetch");
  };
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await screen.findByText("Open PMS can't reach its server");
  answerWith = () => pdf();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  await shown("Claim");
});

test("where the web server enters that it was shown, only each press of Print is entered from here", async () => {
  show({ ...deposit, isPreviewEntered: true });
  const { print } = await shown();
  expect(trail()).toEqual([]);
  press();
  expect(print).toHaveBeenCalled();
  await waitFor(() => expect(trail()).toHaveLength(1));
  expect(trail()[0]?.body).toMatchObject({ Action: "Printed" });
});

const sheet: PaperProps = { paper: { StoredSheet: 77 }, title: "Consent", log: [{ Kind: "Sheet", SheetNum: 77 }] };
test.each(["sheet_filed", "treat_plan_signed"])("%s: the file that was kept is the paper", async (code) => {
  answerWith = ({ name }) =>
    name.includes("/app/papers/")
      ? refusal(409, code, { DocNum: 501 })
      : name.includes("/File")
        ? pdf()
        : new Response(null, { status: 204 });
  show(sheet);
  await shown("Consent");
  screen.getByText("This is the PDF that was filed.");
  expect(asked.some(({ name }) => /documents\/501\//.test(name))).toBe(true);
});

test("a signed plan without a copy, and a deleted sheet, say so", async () => {
  answerWith = () => refusal(409, "treat_plan_signed", { title: "The plan is signed, and has no copy." });
  show(sheet);
  await screen.findByText("The plan is signed, and has no copy.");
  expect(asked).toHaveLength(1);
});

test("a signed sheet isn't offered without its pictures when its signature can't be drawn either, and it says why", async () => {
  let signature: object = { SheetFieldNum: 3, IsSigned: true, Valid: true };
  answerWith = ({ name }) =>
    name.endsWith("/sheets/77/Whole")
      ? Response.json({ Sheet: {}, Fields: [], Signatures: [signature] })
      : refusal(422, "paper_picture", { title: "A picture can't be drawn." });
  show(sheet);
  await screen.findByText(/as it is signed and the signature can't be drawn here/);
  expect(screen.queryByRole("button", { name: "Show it without its pictures" })).toBeNull();
  cleanup();
  for (const other of [{ Valid: false }, { Strokes: [[[1, 2]]] }]) {
    signature = { SheetFieldNum: 3, IsSigned: true, Valid: true, ...other };
    show(sheet);
    await screen.findByRole("button", { name: "Show it without its pictures" });
    cleanup();
  }
});

test("a picture that can't be drawn: a person chooses the paper without it, and it says so", async () => {
  answerWith = ({ name }) =>
    !name.includes("/app/papers/")
      ? Response.json({ Sheet: {}, Fields: [], Signatures: [] })
      : name.includes("Pictures=false")
        ? pdf()
        : refusal(422, "paper_picture", { title: "A picture can't be drawn." });
  show(sheet);
  await screen.findByText("A picture can't be drawn.");
  expect(asked.filter(({ name }) => name.includes("/app/papers/"))).toHaveLength(1);
  fireEvent.click(await screen.findByRole("button", { name: "Show it without its pictures" }));
  await shown("Consent");
  screen.getByText("This paper is without its pictures.");
  await waitFor(() =>
    expect(trail().map(({ body }) => body)).toEqual([{ Kind: "Sheet", SheetNum: 77, Action: "Previewed" }]),
  );
});

test("texts that would be cut: a person is told which, chooses the paper all the same, and it says so", async () => {
  const Fields = ["nameFL", "address"];
  answerWith = ({ name }) =>
    name.includes("Cut=true")
      ? pdf()
      : refusal(422, "paper_cut", { title: "A part of this text will be missing.", Fields });
  show(sheet);
  await screen.findByText("A part of this text will be missing.");
  fireEvent.click(screen.getByRole("button", { name: "Show it anyway" }));
  await shown("Consent");
  screen.getByText("A part of this text is missing on this paper: nameFL, address.");
  cleanup();
  // What is prescribed is whole or there is no paper: nothing can be chosen.
  answerWith = () => refusal(422, "paper_no_room", { title: "The prescription isn't made.", Fields });
  show(sheet);
  await screen.findByText("The prescription isn't made.");
  expect(screen.queryByRole("button", { name: "Show it anyway" })).toBeNull();
});
