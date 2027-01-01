// SPDX-License-Identifier: AGPL-3.0-or-later
// A dictated order at a lab case: nothing of it is in the fields without its tick, and nothing is stored but by the page's own Save.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { DictationProps } from "../../app/dictation/DictationPanel";
import type { Job } from "../../app/dictation/jobs";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { type Asked, open as openAt } from "./testing";

giveSizes();
const said = "A crown on fourteen, zirconia, shade A two, due January twelfth.";

/** In its place: an order that is written out already. */
vi.mock("../../app/dictation/DictationPanel", () => ({
  DictationPanel: ({ PatNum, place, list, onClose }: DictationProps) => {
    const job = { JobNum: 77, Kind: list?.kind, State: "Ready", PatNum, Place: place, Transcript: said, Drafts: [] };
    return list?.review(job as unknown as Job, onClose);
  },
}));
afterEach(() => vi.unstubAllGlobals());

const order = (more = {}) => ({
  ...{ Restoration: "Crown", Teeth: ["14"], Material: "zirconia", Shade: "A2", DueDate: "2027-01-12" },
  ...{ Instructions: null, Questions: [], Verified: true },
  Quotes: [{ Text: "A crown on fourteen", Verified: true, Offset: 0, Length: 19, Start: 1 }],
  ...more,
});
const open = async (Content: object, takes = true) => {
  const instead = ({ name }: Asked) => {
    const Resources = [{ Path: "/speech/recordings", Since: "1.1", Features: ["TakesRecordings"] }];
    if (name === "GET /capabilities")
      return { TimeZone: "America/Los_Angeles", Parts: takes ? [{ Name: "speech", Resources }] : [] };
    if (name === "GET /settings/values")
      return { Part: "Speech", Values: { "Speech.Enabled": true, "Speech.DraftsEnabled": true } };
    if (name === "POST /speech/jobs/77/Drafts")
      return { Kind: "LabSlip", Content, Model: "made up", Redactions: 0, DateTimeCreated: "" };
    return name === "POST /speech/jobs/77/Accept" ? { JobNum: 77, State: "Accepted" } : undefined;
  };
  const all = openAt("/lab-cases/1", { has: ["AppointmentsModule", "SpeechDictate"], instead });
  await screen.findByRole("textbox", { name: "Instructions" });
  return all;
};
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const dictate = async () => {
  await click(await screen.findByRole("button", { name: "Dictate" }));
  await screen.findByRole("checkbox", { name: /^Put these/ });
  return within(screen.getByRole("complementary", { name: "Dictated Lab Case" }));
};
const field = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;

test("nothing is ticked beforehand; what is ticked goes into the fields, and the dictation is done with Save", async () => {
  const { of } = await open(order());
  const before = field("Instructions").value;
  const panel = await dictate();
  expect(panel.getAllByRole("checkbox").map((one) => (one as HTMLInputElement).checked)).toEqual([false, false]);
  expect(panel.getByText("Tuesday, January 12, 2027")).toBeTruthy();
  expect(panel.getByText("A crown on fourteen", { selector: "q" })).toBeTruthy();
  await expectNoAxeFaults();
  await click(panel.getByRole("button", { name: "Put into the Fields" }));
  expect(screen.getByRole("complementary", { name: "Dictated Lab Case" })).toBeTruthy();
  for (const box of panel.getAllByRole("checkbox")) await click(box);
  await click(panel.getByRole("button", { name: "Put into the Fields" }));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  const words = "Restoration: Crown\nTeeth: 14\nMaterial: zirconia\nShade: A2";
  expect(field("Instructions").value).toBe([before, words].filter(Boolean).join("\n"));
  expect(field("Date Due").value).toBe("01/12/2027");
  expect(of("POST /labcases/Save")).toEqual([]);
  expect(of("POST /speech/jobs/77/Accept")).toEqual([]);
  await click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(of("POST /speech/jobs/77/Accept").map(({ body }) => body)).toEqual([{ DraftKind: "LabSlip" }]),
  );
  expect(of("POST /labcases/Save")).toHaveLength(1);
});

test("a day that can be one of two isn't guessed, and another one on the case is said before it is replaced", async () => {
  await open(order({ DueDate: "next Friday" }));
  const panel = await dictate();
  expect(panel.getByText('Said: "next Friday"')).toBeTruthy();
  expect(panel.getByText(/No day can be made of it for sure/)).toBeTruthy();
  const due = () => panel.getByRole("checkbox", { name: /^(Due on|Put this day)/ }) as HTMLInputElement;
  expect(due().disabled).toBe(true);
  fireEvent.change(panel.getByRole("textbox", { name: "Date Due" }), { target: { value: "01/15/2027" } });
  expect(panel.getByText("Friday, January 15, 2027")).toBeTruthy();
  await click(due());
  expect(due().checked).toBe(true);
  // The tick was for that day.
  fireEvent.change(panel.getByRole("textbox", { name: "Date Due" }), { target: { value: "01/22/2027" } });
  expect(due().checked).toBe(false);
});

test("what wasn't found in what was said is marked, and only the ticked part goes into the case", async () => {
  await open(order({ Verified: false, Quotes: [] }));
  const day = field("Date Due").value;
  const panel = await dictate();
  expect(panel.getByText(/Not found in what was said: check/)).toBeTruthy();
  await click(panel.getByRole("checkbox", { name: /^Put these/ }));
  await click(panel.getByRole("button", { name: "Put into the Fields" }));
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(field("Instructions").value).toContain("Shade: A2");
  expect(field("Date Due").value).toBe(day);
});

test("with a server that takes no recordings there is no button", async () => {
  await open(order(), false);
  expect(screen.getByRole("button", { name: "Auto Note" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Dictate" })).toBeNull();
});
