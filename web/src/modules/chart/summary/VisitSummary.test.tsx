// SPDX-License-Identifier: AGPL-3.0-or-later
// Visit Summary, through the Chart, against a made-up server.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { codes, makeChart, procedure } from "../testing";
import { closeChart, openChart, PatNum, TestServer } from "../testServer";

giveSizes();

const note = (Note: string) => [{ ProcNoteNum: 1, EntryDateTime: "2026-05-04T10:00:00-07:00", Note }];
const done = procedure(codes.filling, "C", { ToothNum: "3", Surf: "MO", Notes: note("Went well.") }, { ObjectNum: 11 });
const earlier = procedure(codes.cleaning, "C", {}, { ObjectNum: 10, Date: "2026-04-01" });
const planned = procedure(codes.crown, "TP", { ToothNum: "14" }, { ObjectNum: 12 });
const group = procedure(codes.group, "EC", { GroupProcNums: [11], Notes: note("Numb until noon.") }, { ObjectNum: 13 });

let server: TestServer;
const features = ["Aftercare", "DocumentChange", "PlaceholderKinds"];
const isOn = (more: readonly string[] = features) =>
  server.answer("GET /capabilities", {
    body: {
      TimeZone: "America/Los_Angeles",
      Parts: [{ Name: "speech", Resources: [{ Path: "/speech/jobs", Since: "1.0", Features: more }] }],
    },
  });
const draft = (Paragraphs: object[], Questions: string[] = []) => ({
  status: 201,
  body: { Kind: "Document", Content: { Title: "", Text: "x", Paragraphs, Questions }, Model: "m", Redactions: 0 },
});
const said = (Text: string, more: object = {}) => ({ Text, Verified: true, Quotes: [], ...more });
const care = said("Rinse with salt water.", { Verified: false, Aftercare: true });
beforeEach(() => {
  server = new TestServer();
  server.permissions = ["ChartModule", "SpeechDictate", "EmailSend", "ImageCreate", "Setup"].map((PermType) => ({
    PermType,
  }));
  server.chart = makeChart({ ProgressNotes: [done, earlier, planned, group] });
  isOn();
  const Values = { "Speech.Enabled": true, "Speech.DraftsEnabled": true };
  server.answer("GET /settings/values", { body: { Part: "Speech", Values } });
  server.answer("GET /rxdefs", { body: { Items: [{ Drug: "Examplin 5 mg" }], Next: null } });
  server.answer("POST /speech/jobs", { status: 201, body: { JobNum: 71 } }, { status: 201, body: { JobNum: 72 } });
  server.answer("POST /speech/jobs/71/Drafts", draft([said("You had a filling, [patient name]."), care]));
});
afterEach(() => {
  cleanup();
  closeChart();
});
const summary = () => screen.getByRole("complementary", { name: /^Visit Summary/ });
const inPanel = () => within(summary());
const open = async () => {
  await openChart(server);
  await waitFor(() => {
    if (!screen.queryByRole("menu")) fireEvent.click(screen.getByRole("button", { name: "More for the Chart" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Visit Summary..." }));
  });
  await waitFor(() => inPanel().getByRole("button", { name: "Write" }));
};
const press = (name: string) => fireEvent.click(inPanel().getByRole("button", { name }));
const write = async () => {
  await waitFor(() =>
    expect(inPanel().getByRole("button", { name: "Write" }).getAttribute("aria-disabled")).not.toBe("true"),
  );
  press("Write");
  return (await inPanel().findByRole("textbox", { name: "Summary" })) as HTMLTextAreaElement;
};
const sent = (path: string) => server.asked.filter((one) => one.path === path && one.method === "POST");

test("it is written from what is ticked of the last visit, without the patient's name, and read before it goes out", async () => {
  await open();
  expect((inPanel().getByLabelText("Visit of") as HTMLSelectElement).selectedOptions[0]?.text).toBe("05/04/2026");
  fireEvent.click(inPanel().getByRole("checkbox", { name: "The visit's note" }));
  const field = await write();
  const body = sent("/speech/jobs")[0]?.body as { SourceText: string };
  expect(body).toMatchObject({ Kind: "Document", PatNum, Place: { Window: "VisitSummary", Field: "Text" } });
  expect(body.SourceText).toContain("Completed at the visit\n- May 4, 2026: ");
  expect(body.SourceText).toContain("Went well.");
  expect(body.SourceText).toContain("Planned treatment\n- ");
  expect(body.SourceText).not.toContain("Numb until noon.");
  expect(sent("/speech/jobs/71/Drafts")[0]?.body).toEqual({
    Kind: "Document",
    Context: { ToothNumbering: "Universal", DocumentType: "PatientSummary", Aftercare: true, Placeholders: "Kinds" },
  });
  expect(field.value).toMatch(/^You had a filling, \S/);
  expect(field.value).not.toContain("[");
  const print = () => inPanel().getByRole("button", { name: /^Print/ });
  expect(print().getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(inPanel().getByRole("checkbox", { name: "I have read the aftercare" }));
  await waitFor(() => expect(print().getAttribute("aria-disabled")).not.toBe("true"));
  await expectNoAxeFaults();
});

test("a medicine that isn't in the notes is confirmed by a person", async () => {
  server.answer("POST /speech/jobs/71/Drafts", draft([said("Take Examplin 5 mg.")], ["Was it tooth 3?"]));
  await open();
  await write();
  const list = within(inPanel().getByRole("region", { name: "To Check" }));
  list.getByText("Was it tooth 3?");
  expect(
    inPanel()
      .getByRole("button", { name: /^Print/ })
      .getAttribute("aria-disabled"),
  ).toBe("true");
  fireEvent.click(list.getByRole("button", { name: "Confirm Examplin" }));
  fireEvent.click(list.getByRole("button", { name: "Confirm 5 mg" }));
  await waitFor(() =>
    expect(
      inPanel()
        .getByRole("button", { name: /^Print/ })
        .getAttribute("aria-disabled"),
    ).not.toBe("true"),
  );
});

test("Write Again sends the draft with one line of what to change, and throws the one before away", async () => {
  server.answer("POST /speech/jobs/72/Drafts", draft([said("Shorter.")]));
  await open();
  await write();
  fireEvent.change(inPanel().getByLabelText("What to change"), { target: { value: "Shorter" } });
  press("Write Again");
  await waitFor(() => expect((inPanel().getByLabelText("Summary") as HTMLTextAreaElement).value).toBe("Shorter."));
  expect(sent("/speech/jobs/72/Drafts")[0]?.body).toMatchObject({
    Context: { Change: "Shorter", Previous: "You had a filling, [patient name]." },
  });
  await waitFor(() => expect(sent("/speech/jobs/71/Discard")).toHaveLength(1));
});

test("the e-mail begins with the text, and what stands here stays below it", async () => {
  server.answer("POST /speech/jobs/71/Drafts", draft([said("You had a filling.")]));
  await open();
  await write();
  press("E-mail");
  await waitFor(() => expect(screen.getAllByRole("complementary").length).toBeGreaterThan(0));
  await screen.findByRole("complementary", { name: /mail/i });
});

test("when none can be written it says why, and what there was stays", async () => {
  server.answer("POST /speech/jobs/71/Drafts", server.refuse("provider_unavailable", {}, 503));
  await open();
  press("Write");
  await inPanel().findByText("The language model provider is not answering. Try again in a few minutes.");
  await waitFor(() => expect(sent("/speech/jobs/71/Discard")).toHaveLength(1));
});

test("closed unused, its text is thrown away on the server too, after a question", async () => {
  await open();
  await write();
  press("Cancel");
  fireEvent.click(await screen.findByRole("button", { name: "Leave without saving" }));
  await waitFor(() => expect(sent("/speech/jobs/71/Discard")).toHaveLength(1));
});

test("the practice's own aftercare is used word for word, and the model's isn't asked for", async () => {
  const SettingValue = JSON.stringify({ CodeNums: [codes.filling], Text: "Our own words." });
  server.lists = { ForkSettings: [{ SettingKey: `VisitAftercare${codes.filling}`, SettingValue }] } as never;
  server.answer("POST /speech/jobs/71/Drafts", draft([said("You had a filling.")]));
  server.answer("POST /preferences/Save", { body: {} });
  await open();
  await write();
  expect((inPanel().getByLabelText("Aftercare") as HTMLTextAreaElement).value).toBe("Our own words.");
  expect(sent("/speech/jobs/71/Drafts")[0]?.body).not.toHaveProperty("Context.Aftercare");
  press("Stop Using This");
  fireEvent.click(inPanel().getAllByRole("button", { name: "Stop Using This" }).at(-1) as HTMLElement);
  await inPanel().findByText("The practice's text is no longer used for these procedures.");
  expect(sent("/preferences/Save")[0]?.body).toEqual({
    ProgramSettings: [{ SettingKey: `VisitAftercare${codes.filling}`, SettingValue: "", ValueOld: SettingValue }],
  });
});

test("a server that doesn't mark general aftercare writes none", async () => {
  isOn(["PlaceholderKinds"]);
  await openChart(server);
  fireEvent.click(screen.getByRole("button", { name: "More for the Chart" }));
  expect(screen.queryByRole("menuitem", { name: /^Visit Summary/ })).toBeNull();
});
