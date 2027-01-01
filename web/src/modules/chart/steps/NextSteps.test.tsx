// SPDX-License-Identifier: AGPL-3.0-or-later
// Dictated next steps beside the Chart: what each line opens, and that nothing is made by itself. Speaking itself is tested in app/dictation.
import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { DictationProps } from "../../../app/dictation/DictationPanel";
import type { Job } from "../../../app/dictation/jobs";
import { recordingFeature } from "../../../app/dictation/sending";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { codes, makeChart, makeLists, procedure } from "../testing";
import { closeChart, openChart, PatNum, TestServer } from "../testServer";

giveSizes();

const said = "Crown on tooth 30 in two weeks. Call Ben about the payment. Send her to Dr. Model.";
/** What the line of the appointment opens it with. Its own fields and its Save are tested in modules/appointments. */
const opened = vi.hoisted(() => ({ with: null as null | { onMade?: () => void } }));
vi.mock("../../../app/panels", async (original) => {
  const all = await original<typeof import("../../../app/panels")>();
  const useOpenPanel: typeof all.useOpenPanel = () => {
    const open = all.useOpenPanel();
    return async (id, inputs, how) => {
      if (id !== "appointment") return open(id, inputs, how);
      opened.with = inputs as typeof opened.with;
      return true;
    };
  };
  return { ...all, useOpenPanel };
});
/** In its place: a list that is written out already. */
vi.mock("../../../app/dictation/DictationPanel", () => ({
  DictationPanel: ({ place, list, onClose }: DictationProps) => {
    const job = {
      ...{ JobNum: 77, Kind: list?.kind, State: "Ready", PatNum: 912, Place: place },
      ...{ Transcript: said, Drafts: [], DateTimeCreated: "2027-01-12T09:00:00-08:00" },
    };
    return list?.review(job as unknown as Job, onClose);
  },
}));

const step = (Kind: string, Text: string, heard: string, more: object = {}) => ({
  ...{ Kind, Text, ProcCodes: [], When: null, ProvNum: null, Question: null, Verified: true },
  Quotes: [{ Text: heard, Verified: true, Offset: said.indexOf(heard), Length: heard.length, Start: null }],
  ...more,
});
let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  server.permissions = [
    "ChartModule",
    "SpeechDictate",
    "TaskEdit",
    "AppointmentCreate",
    "FamilyModule",
    "RefAttachAdd",
  ].map((PermType) => ({
    PermType,
  }));
  server.chart = makeChart({
    ProgressNotes: [procedure(codes.crown, "TP", { ToothNum: "30" }, { ObjectNum: 12 })],
  });
  const lists = ["TaskLists", "TaskSubscriptions", "ApptViews", "AppointmentTypes", "Operatories", "Employees"]
    .concat(["FeeScheds", "PatFieldDefs", "PatFieldPickItems", "RecallTypes", "CovCats", "CodeGroups"])
    .concat("ProgramProperties");
  const Referrals = [{ ReferralNum: 192, LName: "Model", FName: "Ute", Title: "", IsDoctor: true, IsHidden: false }];
  server.lists = { ...Object.fromEntries(lists.map((name) => [name, []])), Referrals } as never;
  const { path, feature } = recordingFeature;
  const Resources = [{ Path: path, Features: [feature] }];
  server.answer("GET /capabilities", {
    body: { TimeZone: "America/Los_Angeles", Parts: [{ Name: "speech", Resources }] },
  });
  const Values = { "Speech.Enabled": true, "Speech.DraftsEnabled": true };
  server.answer("GET /settings/values", { body: { Part: "Speech", Values } });
  const Steps = [
    step("Appointment", "Crown on 30", "Crown on tooth 30", {
      ProcCodes: [makeLists().code(codes.crown)?.ProcCode],
      When: "in two weeks",
      ProvNum: 1,
    }),
    step("Task", "Call Ben about the payment", "Call Ben about the payment"),
    step("Referral", "Implant on 30", "Send her to Dr. Model.", { ProvNum: 2, When: "next week" }),
  ];
  server.answer("POST /speech/jobs/77/Drafts", {
    status: 201,
    body: { Kind: "NextSteps", Content: { Steps, Questions: [] }, Model: "m", Redactions: 0 },
  });
});
afterEach(() => {
  cleanup();
  closeChart();
});
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));

const open = async () => {
  await openChart(server);
  await waitFor(() => {
    if (!screen.queryByRole("menu")) fireEvent.click(screen.getByRole("button", { name: "More for the Chart" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Dictate Next Steps..." }));
  });
  const lines = await waitFor(() => within(panel().getByRole("list", { name: "Next steps" })).getAllByRole("listitem"));
  return lines.map((one) => within(one));
};
const panel = () => within(screen.getByRole("complementary", { name: "Dictated Next Steps" }));

test("each line opens what it is about, nothing is made by itself, and its words go once a person says so", async () => {
  const [appointment] = await open();
  if (!appointment) throw new Error("no lines");
  const drafted = server.asked.find(({ path }) => path === "/speech/jobs/77/Drafts")?.body as { Context: object };
  expect(drafted.Context).toMatchObject({
    Providers: [
      { ProvNum: 1, Abbr: "DOC1" },
      { ProvNum: 2, Abbr: "HYG2" },
    ],
  });
  appointment.getByText('When: "in two weeks"');
  appointment.getByText(/^With #30 /);
  await expectNoAxeFaults();
  await click(appointment.getByRole("button", { name: "New Planned Appointment..." }));
  expect(opened.with).toMatchObject({
    ...{ PatNum, IsPlanned: true, ProcNums: [12], ProvNum: 1, Note: "Crown on 30\nWhen: in two weeks" },
  });
  expect(server.saves.map(({ path }) => path)).toEqual(["/speech/jobs/77/Drafts"]);
  const ticks = () => panel().getAllByRole("checkbox", { name: "It is done" }) as HTMLInputElement[];
  await act(async () => opened.with?.onMade?.());
  // Its own Save has made it, so its line is done.
  await waitFor(() => expect(ticks().map((one) => one.checked)).toEqual([true, false, false]));
  await click(panel().getByRole("button", { name: "Done" }));
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/^2 steps are not done\./);
  await click(question.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(server.asked.at(-1)?.path).toBe("/speech/jobs/77/Accept"));
});

test("a referral opens filled, to the one who was named, and its line is done once it is saved there", async () => {
  server.answer(`GET /patients/${PatNum}/Referrals`, {
    body: { PatNum, RefAttaches: [], Procedures: [], Slips: [], PriProv: 1, Covers: { PatNums: [PatNum] } },
  });
  server.answer(`GET /familymodules/${PatNum}`, { body: { ...makeChart(), PatPlans: [], RefAttaches: [] } });
  server.answer("POST /refattaches", { status: 201, body: { RefAttachNum: 5 } });
  const [, , referral] = await open();
  if (!referral) throw new Error("no line");
  await click(referral.getByRole("button", { name: "Refer To..." }));
  const note = (await screen.findByLabelText("Patient note", {}, { timeout: 5000 })) as HTMLTextAreaElement;
  await waitFor(() => expect(note.value).toBe("Implant on 30\nWhen: next week"));
  await click(within(screen.getByRole("complementary", { name: "Referrals" })).getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect((panel().getAllByRole("checkbox", { name: "It is done" })[2] as HTMLInputElement).checked).toBe(true),
  );
  expect(server.asked.find(({ path, method }) => path === "/refattaches" && method === "POST")?.body).toMatchObject({
    ...{ PatNum, ReferralNum: 192, RefType: "RefTo", ProvNum: 2, IsTransitionOfCare: true },
  });
});
