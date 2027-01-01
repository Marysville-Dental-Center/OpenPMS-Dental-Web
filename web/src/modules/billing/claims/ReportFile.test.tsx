// SPDX-License-Identifier: AGPL-3.0-or-later
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { lists, Refusal } from "../made-up/billing.mjs";
import { type Asked, open } from "../testing";

giveSizes();
const isa = `ISA*00*${" ".repeat(10)}*00*${" ".repeat(10)}*ZZ*${"EXAMPLEPAYER".padEnd(15)}*ZZ*${"EXAMPLEOFFICE".padEnd(15)}*270101*1200*^*00501*000000001*0*T*:`;
const era = `${isa}~GS*HP*A*B~ST*835*0001~SE*2*0001~GE*1*1~IEA*1*000000001~`;
const importing = "POST /etranss/ImportReport";

/** A practice with a clearinghouse of its own. Its server knows an X12 file again, as the real one does. */
function start(
  instead: (asked: Asked) => object | undefined = () => undefined,
  LegacyProgram = true,
  features: Record<string, readonly string[]> = {},
) {
  const known = new Set<string>();
  const rows = lists.Clearinghouses as object[];
  if (rows.length === 1)
    rows.push({ ClearinghouseNum: 24, Description: "Example Exchange", ClinicNum: null, CommBridge: "None" });
  return open("/insurance/claims", {
    has: ["ClaimSend", "ClaimView"],
    prefs: { ClearinghouseDefaultDent: "24" },
    features,
    instead: (asked) => {
      const own = instead(asked);
      if (own) return own;
      if (asked.name === "GET /claims/Owner") return { LegacyProgram, SendingOnly: true, PreferenceExists: true };
      if (asked.name !== importing) return undefined;
      const AlreadyImported = known.has(asked.body.MessageText);
      known.add(asked.body.MessageText);
      const Eras = [{ EtransNum: 901, Status: "Unprocessed", Posted: [], Left: [] }];
      return { EtransNums: [901], Etype: "ERA_835", AlreadyImported, SettledSendNums: [], Eras };
    },
  });
}
const entry = async () => {
  await screen.findByRole("grid", { name: "Claims waiting to be sent" });
  fireEvent.click(screen.getByRole("button", { name: "More for Send Claims" }));
  return screen.findByRole("menuitem", { name: /^Import Report File/ });
};
const give = (...given: File[]) => fireEvent.change(screen.getByLabelText("Report file"), { target: { files: given } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const made = Date.parse("2026-12-30T10:15:00-08:00");
const reportOf = (text: string, name = "report.835") => new File([text], name, { lastModified: made });

test("a file is shown first, then imported; the same one again posts nothing, and both are said", async () => {
  const { of } = start();
  fireEvent.click(await entry());
  await screen.findByRole("heading", { name: "Import Report File" });
  await waitFor(() =>
    expect((screen.getByLabelText("Clearinghouse") as HTMLSelectElement).selectedOptions[0]?.text).toBe(
      "Example Exchange",
    ),
  );
  // The server's own connection isn't among them.
  expect(within(screen.getByLabelText("Clearinghouse")).queryByText("Sample Clearinghouse")).toBeNull();
  give(reportOf(era));
  await screen.findByText("ERA (835)");
  expect(screen.getByText("report.835")).toBeTruthy();
  expect(screen.getByText("12/30/2026 10:15 AM")).toBeTruthy();
  expect(of(importing)).toHaveLength(0);
  await expectNoAxeFaults();
  press("Import");
  await screen.findByText("Imported: 1 ERA.");
  expect(screen.getByRole("link", { name: "Open ERA" }).getAttribute("href")).toBe("/insurance/eras?era=901");
  const [first] = of(importing);
  expect(first?.body).toEqual({
    ClearinghouseNum: 24,
    MessageText: era,
    DateTimeReport: new Date(made).toISOString(),
  });
  expect(first?.headers.get("Idempotency-Key")).toBeTruthy();

  give(reportOf(era, "again.835"));
  await screen.findByText("again.835");
  press("Import");
  await screen.findByText("This file was imported before. Nothing was filed or posted now.");
  expect(screen.getByRole("heading", { name: "report.835" })).toBeTruthy();
  expect(screen.getByRole("heading", { name: "again.835" })).toBeTruthy();
  await expectNoAxeFaults();
  // One of the same name gets a number, so that each has a name of its own.
  give(reportOf(era, "again.835"));
  await screen.findByText("ERA (835)", { selector: "dd" });
  press("Import");
  await screen.findByRole("heading", { name: "again.835 (2)" });
  await expectNoAxeFaults();
  // Neither the name nor anything of the file stays in the address or in the browser.
  expect(window.location.href).not.toMatch(/835/);
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/835|EXAMPLEPAYER/);
});

test("what is no report doesn't go out; what the server can't read is said with the file's name", async () => {
  const log = vi.spyOn(console, "log");
  const { of } = start(({ name }) => {
    if (name !== importing) return undefined;
    throw new Refusal(422, "report_unreadable", "This report can't be read", { detail: "Nothing was imported." });
  });
  fireEvent.click(await entry());
  await screen.findByRole("heading", { name: "Import Report File" });
  give(reportOf("%PDF-1.7", "letter.pdf"));
  await screen.findByText("letter.pdf: This is no text file.");
  give(reportOf("x".repeat(15 * 1024 * 1024 + 1), "year.txt"));
  await screen.findByText(/^year\.txt: It is larger than 15 MB/);
  expect(screen.getByRole("button", { name: /^Import$/ }).getAttribute("aria-disabled")).toBe("true");
  expect(of(importing)).toHaveLength(0);
  give(reportOf(era.slice(0, 130), "half.835"));
  await screen.findByText(/^Its last line is missing/);
  give(reportOf("3 claims accepted", "accepted.txt"));
  await screen.findByText(/once more each time that it is imported/);
  press("Import");
  await screen.findByText(/^accepted\.txt: This report can't be read\. Nothing was imported\./);
  expect(of(importing)).toHaveLength(1);
  expect(log).not.toHaveBeenCalled();
});

test("where the server sends the claims it fetches the reports too, and the menu says so", async () => {
  const { of } = start(undefined, false);
  const one = await entry();
  await waitFor(() => expect(one.textContent).toMatch(/fetches their reports by itself/));
  fireEvent.click(one);
  expect(screen.queryByRole("heading", { name: "Import Report File" })).toBeNull();
  expect(of(importing)).toHaveLength(0);
});

test("a file that isn't whole is refused with what is missing; who wants to see it sends it once more, as another save", async () => {
  const missing = "The file ends before its last line (IEA).";
  const { of } = start(
    ({ name, body }) => {
      if (name !== importing) return undefined;
      if (body.TakeIncomplete) {
        const Left = [{ ClpSegmentIndex: 4, Reason: "The file is not complete." }];
        const Eras = [{ EtransNum: 902, Status: "Unprocessed", Posted: [], Left }];
        return { EtransNums: [902], Etype: "ERA_835", AlreadyImported: false, SettledSendNums: [], Eras };
      }
      const errors = [{ field: "MessageText", code: "incomplete", message: missing }];
      throw new Refusal(422, "report_unreadable", "This report can't be read", { detail: missing, errors });
    },
    true,
    { "/claims": ["IncompleteReports"] },
  );
  fireEvent.click(await entry());
  await screen.findByRole("heading", { name: "Import Report File" });
  await waitFor(() => expect(of("GET /capabilities").length).toBeGreaterThan(0));
  give(reportOf(era.slice(0, 130), "half.835"));
  await screen.findByText("half.835");
  // The server says it itself, and better.
  await waitFor(() => expect(screen.queryByText(/^Its last line is missing/)).toBeNull());
  press("Import");
  const dialog = await screen.findByRole("dialog", { name: "Show it all the same?" });
  expect(dialog.textContent).toContain(missing);
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
  await screen.findByText(`half.835: ${missing}`);
  expect(of(importing)).toHaveLength(1);

  press("Import");
  fireEvent.click(
    within(await screen.findByRole("dialog", { name: "Show it all the same?" })).getByRole("button", {
      name: "Show It",
    }),
  );
  await screen.findByText("1 claim left for staff.");
  expect(screen.getByText("The file is not complete.")).toBeTruthy();
  const sent = of(importing);
  expect(sent.map(({ body }) => body.TakeIncomplete)).toEqual([undefined, undefined, true]);
  expect(new Set(sent.map(({ headers }) => headers.get("Idempotency-Key"))).size).toBe(3);
});

test("a server that doesn't list it is never asked to take a file that isn't whole", async () => {
  const { of } = start(({ name }) => {
    if (name !== importing) return undefined;
    throw new Refusal(422, "report_unreadable", "This report can't be read", { detail: "Nothing was imported." });
  });
  fireEvent.click(await entry());
  await screen.findByRole("heading", { name: "Import Report File" });
  give(reportOf(era.slice(0, 130), "half.835"));
  await screen.findByText(/^Its last line is missing/);
  press("Import");
  await screen.findByText(/^half\.835: This report can't be read\./);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(of(importing)).toHaveLength(1);
});
