// SPDX-License-Identifier: AGPL-3.0-or-later
// Signing through the page, against a made-up server.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Schemas } from "../../../api/types";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { codes, makeChart, PatNum, procedure } from "../testing";
import { closeChart, openChart, TestServer } from "../testServer";

giveSizes();

const note = { ProcNoteNum: 501, EntryDateTime: "2026-05-05T10:00:00", UserNum: 1, Note: "One visit" };
const group = procedure(
  codes.group,
  "EC",
  { GroupProcNums: [11], Notes: [note] },
  { ObjectNum: 14, Date: "2026-05-05" },
);
const done = procedure(codes.filling, "C", {}, { ObjectNum: 11 });
const groupWindow = (more = {}) => ({
  ProcNum: 14,
  PatNum,
  ProcNums: [11],
  ProcDate: "2026-05-05",
  ProvNum: 1,
  IsLocked: false,
  ...note,
  IsSigned: false,
  IsSigned2: false,
  Signed: null,
  Signed2: null,
  ETag: '"g1"',
  ProcStatus: "EC",
  DateEntryC: "2026-05-05",
  Procedures: [{ ProcNum: 11, ProcStatus: "C" }],
  ...more,
});
const signer = { SignerId: "k1", User: { UserNum: 2, UserName: "Dr. Example" } };
const secondBox = { ForkSettings: [{ SettingKey: "GroupNoteShowSecondSignature", SettingValue: "1" }] };

let server: TestServer;
beforeEach(() => {
  server = new TestServer();
  const rights = ["ProcedureNoteUser", "ProcCompleteNote", "ProcCompleteEdit"];
  server.permissions = rights.map((PermType) => ({ PermType }) as Partial<Schemas["AuthPermission"]>);
  server.chart = makeChart({ ProgressNotes: [done, group] });
  server.answer("GET /procedurelogs/14/GroupNote", { body: groupWindow() });
  server.answer("POST /procedurelogs/14/GroupNote", { body: groupWindow() });
  server.answer("GET /app/signin", {
    body: { Ways: ["Trial"], IsNameTyped: false, HasSigners: true, Users: [signer.User] },
  });
  server.answer("POST /app/signers/trial", { body: signer });
  server.answer("DELETE /app/signers/k1", { status: 204 });
});
afterEach(closeChart);

const cell = (text: string) => within(screen.getByRole("treegrid")).getByText(text);
const panel = (name: string) => screen.findByRole("complementary", { name });
const button = (name: string | RegExp, place: HTMLElement = document.body) =>
  within(place).getByRole("button", { name });
const press = (name: string | RegExp, place?: HTMLElement) => fireEvent.click(button(name, place));
const box = (name: RegExp) => screen.getByRole("img", { name });
const draw = (name: RegExp) => {
  const at = (clientX: number, clientY: number) => ({ pointerId: 1, button: 0, clientX, clientY });
  fireEvent.pointerDown(box(name), at(20, 20));
  fireEvent.pointerMove(box(name), at(60, 40));
  fireEvent.pointerUp(box(name), at(60, 40));
};
const signature = {
  Strokes: [
    [
      [20, 20],
      [60, 40],
    ],
  ],
  BoxWidth: 362,
  BoxHeight: 79,
};
const openSign = async () => {
  await openChart(server);
  fireEvent.pointerDown(cell("Group Note"), { pointerType: "mouse", button: 0 });
  press("Sign Note...", screen.getByRole("region", { name: "Selected rows" }));
  await screen.findByText("Will be signed");
  return panel("Sign Note");
};
const openGroup = async () => {
  await openChart(server);
  fireEvent.doubleClick(cell("Group Note"));
  await screen.findByText("Procedures");
  return panel("Group Note");
};

test("the marked notes that can be signed are signed at once, and only these", async () => {
  server.answer("POST /procedurelogs/SignNotes", { body: { Signed: [{}], Skipped: [] } });
  const sign = await openSign();
  press("Sign 1 Note", sign);
  expect(server.saves).toEqual([]);
  draw(/^Sign 1 note as: Front Desk/);
  await expectNoAxeFaults(sign);
  press("Cancel", sign);
  fireEvent.click(await screen.findByRole("button", { name: "Stay" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  press("Sign 1 Note", sign);
  await screen.findByText("Signed: 1 note.");
  expect(server.saves.map(({ body }) => body)).toEqual([{ ProcNums: [14], Signature: signature }]);
  expect(server.saves[0]?.headers.get("Openpms-Signer")).toBeNull();
  expect(screen.queryByRole("complementary")).toBeNull();
});

test("somebody else signs after a small sign-in, and what was drawn before is gone", async () => {
  server.answer("POST /procedurelogs/SignNotes", { body: { Signed: [{}], Skipped: [] } });
  const sign = await openSign();
  draw(/^Sign 1 note as: Front Desk/);
  press("Change User", sign);
  fireEvent.click(await within(sign).findByRole("button", { name: "Dr. Example" }));
  await waitFor(() => expect(box(/as: Dr. Example/)).toBeTruthy());
  expect(button("Sign 1 Note", sign).getAttribute("aria-disabled")).toBe("true");
  draw(/as: Dr. Example/);
  press("Sign 1 Note", sign);
  await screen.findByText("Signed: 1 note.");
  const save = server.asked.find(({ path }) => path === "/procedurelogs/SignNotes");
  expect([...(save?.headers.entries() ?? [])].some(([, value]) => value.includes("k1"))).toBe(true);
});

test("where only providers sign, the box says so for who is none", async () => {
  server.lists = { prefs: { NotesProviderSignatureOnly: "1" } };
  await openChart(server);
  fireEvent.doubleClick(cell("Group Note"));
  expect((await screen.findAllByText("Notes can only be signed by providers.")).length).toBeGreaterThan(0);
});

test("a group note has two boxes, for two people: the same one twice isn't sent", async () => {
  server.lists = secondBox;
  const open = await openGroup();
  draw(/^Signature 1/);
  draw(/^Signature 2/);
  expect(await screen.findByText(/must be made by a different user/)).toBeTruthy();
  await expectNoAxeFaults(open);
  press("Save", open);
  expect(server.saves).toEqual([]);
  press("Clear", box(/^Signature 2/).closest<HTMLElement>("div")?.parentElement as HTMLElement);
  press("Save", open);
  await screen.findByText("Group note: saved.");
  // The text goes along, so that a newer note is noticed.
  expect(server.saves[0]?.body).toMatchObject({ Note: "One visit", Signature: signature, ProcNoteNumSeen: 501 });
  expect(server.saves[0]?.body).not.toHaveProperty("Signature2");
});

test("who may not change a signed note signs in the second box all the same, and sends no text", async () => {
  server.lists = secondBox;
  server.answer("GET /procedurelogs/14/GroupNote", {
    body: groupWindow({ IsSigned: true, UserNum: 3, Signed: { Signature: "x", SigIsTopaz: false, IsValid: true } }),
  });
  const open = await openGroup();
  await screen.findByText(/^Signed by another user/, { selector: "p:not([role])" });
  draw(/^Signature 1/);
  press("Save", open);
  expect(server.saves).toEqual([]);
  draw(/^Signature 2/);
  press("Save", open);
  await screen.findByText("Group note: saved.");
  expect(server.saves[0]?.body).toMatchObject({ Signature2: signature });
  expect(server.saves[0]?.body).not.toHaveProperty("Note");
  expect(server.saves[0]?.body).not.toHaveProperty("Signature");
});

test("Clear takes a stored signature away with the save; another text takes it away by itself", async () => {
  server.answer("GET /procedurelogs/14/GroupNote", {
    body: groupWindow({ IsSigned: true, Signed: { Signature: "x", SigIsTopaz: false, IsValid: true } }),
  });
  const open = await openGroup();
  expect(await within(open).findByText(/^Signed by Front Desk/)).toBeTruthy();
  press("Clear", open);
  press("Save", open);
  await waitFor(() => expect(server.saves).toHaveLength(1));
  expect(server.saves[0]?.body).toMatchObject({ Signature: { Strokes: [] } });
  await waitFor(() => expect(open.isConnected).toBe(false));
  fireEvent.doubleClick(cell("Group Note"));
  await screen.findByText("Procedures");
  const again = await panel("Group Note");
  fireEvent.change(within(again).getByRole("textbox", { name: "Notes" }), { target: { value: "Another" } });
  expect(await within(again).findByText(/The text has changed since/)).toBeTruthy();
});

test("what is added to a locked note is signed by who adds it, without Change User", async () => {
  server.answer("GET /procedurelogs/14/GroupNote", { body: groupWindow({ IsLocked: true }) });
  server.answer("POST /procedurelogs/14/Note", { body: { Saved: true, ProcNote: null } });
  const open = await openGroup();
  expect(screen.queryByRole("img", { name: /^Sign as/ })).toBeNull();
  fireEvent.change(within(open).getByRole("textbox", { name: "Appended Note" }), { target: { value: "No pain." } });
  expect(within(open).queryByRole("button", { name: "Change User" })).toBeNull();
  draw(/^Sign as: Front Desk/);
  press("Save", open);
  await screen.findByText("Addition: saved.");
  expect(server.saves[0]?.body).toEqual({
    Note: "No pain.",
    AppendNote: true,
    ProcNoteNumSeen: 501,
    Signature: signature,
  });
});
