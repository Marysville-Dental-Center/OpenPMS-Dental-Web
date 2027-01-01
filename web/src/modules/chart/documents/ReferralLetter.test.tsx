// SPDX-License-Identifier: AGPL-3.0-or-later
// A letter at a referral, from the list of the patient's referrals, against a made-up server.
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { codes, makeChart, procedure } from "../testing";
import { closeChart, openChart, PatNum, TestServer } from "../testServer";

giveSizes();

const Features = ["Aftercare", "DocumentChange", "PlaceholderKinds"];
const said = (Text: string) => ({ Text, Verified: true, Quotes: [] });
const field = (FieldType: string, FieldName: string, FieldValue: string) => ({
  ...{ FieldType, FieldName, FieldValue },
  ...{ XPos: 50, YPos: 50, Width: 500, Height: 20, FontSize: 10 },
});
let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  server.permissions = ["ChartModule", "FamilyModule", "SpeechDictate", "ImageCreate", "SheetEdit"].map((PermType) => ({
    PermType,
  }));
  server.chart = makeChart({
    ProgressNotes: [procedure(codes.crown, "TP", { ToothNum: "30" }, { ObjectNum: 12 })],
  });
  const none = ["FeeScheds", "PatFieldDefs", "PatFieldPickItems", "RecallTypes", "CovCats", "CodeGroups"].concat([
    "ProgramProperties",
    "SheetFieldDefs",
    "AutoNotes",
  ]);
  const Referrals = [{ ReferralNum: 192, LName: "Pattern", FName: "Dan", Title: "DDS", Slip: 0 }];
  server.lists = { ...Object.fromEntries(none.map((name) => [name, []])), Referrals } as never;
  server.answer("GET /capabilities", {
    body: {
      TimeZone: "America/Los_Angeles",
      Parts: [{ Name: "speech", Resources: [{ Path: "/speech/jobs", Since: "1.0", Features }] }],
    },
  });
  const Values = { "Speech.Enabled": true, "Speech.DraftsEnabled": true };
  server.answer("GET /settings/values", { body: { Part: "Speech", Values } });
  const referral = { RefAttachNum: 2, ReferralNum: 192, PatNum, RefType: "RefTo", RefDate: "2026-05-10", ETag: '"1"' };
  server.answer(`GET /patients/${PatNum}/Referrals`, {
    body: {
      ...{ PatNum, Procedures: [], Slips: [], PriProv: 1, LastVisitProvNum: null, Covers: { PatNums: [PatNum] } },
      RefAttaches: [{ ...referral, Note: "Please see #30" }],
    },
  });
  server.answer(`GET /familymodules/${PatNum}`, { body: { ...makeChart(), PatPlans: [], RefAttaches: [] } });
  server.answer("POST /speech/jobs", { status: 201, body: { JobNum: 71 } });
  const Paragraphs = [
    said("Dear Dr. Pattern,"),
    said("Please look at tooth 30 of [patient name]."),
    said("Sincerely,"),
  ];
  server.answer("POST /speech/jobs/71/Drafts", {
    status: 201,
    body: { Kind: "Document", Content: { Title: "", Text: "x", Paragraphs, Questions: [] }, Model: "m", Redactions: 0 },
  });
  server.answer("POST /sheets/Fill", {
    body: {
      Sheet: { SheetType: "ReferralLetter", PatNum, Width: 850, Height: 1100, FontSize: 10, FontName: "Arial" },
      Fields: [field("StaticText", "", "Dear Dr. Pattern,"), field("StaticText", "", "Letter text")],
      Grids: [],
    },
  });
});
afterEach(() => {
  cleanup();
  closeChart();
});

const sent = (path: string) => server.asked.filter((one) => one.path === path && one.method === "POST");

test("it is written from the referral and its tooth, and opens on the practice's letter without its greeting", async () => {
  await openChart(server);
  fireEvent.click(screen.getByRole("button", { name: "Patient Info" }));
  fireEvent.click(await screen.findByRole("button", { name: "Referred From" }));
  fireEvent.click(await screen.findByRole("button", { name: "Write letter" }));
  const panel = () => within(screen.getByRole("complementary", { name: "Referral Letter" }));
  await waitFor(() => panel().getByText(/Letter to Dan Pattern, DDS, referred 05\/10\/2026/));
  const button = (name: string) => panel().getByRole("button", { name });
  await waitFor(() => expect(button("Write").getAttribute("aria-disabled")).not.toBe("true"));
  fireEvent.click(button("Write"));
  const text = (await panel().findByRole("textbox", { name: "Letter" })) as HTMLTextAreaElement;
  expect(text.value).toBe("Please look at tooth 30 of Anna Sample.");
  expect(sent("/speech/jobs")[0]?.body).toMatchObject({
    Place: { Window: "FrmReferralsPatient", Field: "Letter", Keys: { RefAttachNum: 2 } },
    SourceText: expect.stringMatching(
      /The practice's letter prints.*Reason: Please see #30.*Planned treatment\n- .*tooth 30/s,
    ),
  });
  expect(sent("/speech/jobs/71/Drafts")[0]?.body).toMatchObject({ Context: { DocumentType: "ReferralLetter" } });
  await expectNoAxeFaults();
  fireEvent.click(button("Open Letter"));
  await waitFor(() => expect(location.pathname).toBe("/forms/0"));
  expect(location.search).not.toContain("tooth");
  expect(await screen.findAllByText("Please look at tooth 30 of Anna Sample.")).not.toHaveLength(0);
  expect(sent("/sheets/Fill").at(-1)?.body).toEqual({ BuiltIn: "ReferralLetter", PatNum, ReferralNum: 192 });
});
