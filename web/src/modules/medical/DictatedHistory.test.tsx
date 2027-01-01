// SPDX-License-Identifier: AGPL-3.0-or-later
// A dictated history on the page Medical: what stands beside each line, what can be ticked, and what then is saved. Speaking itself is tested in
// app/dictation, and how a line is read in dictated.test.ts.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import type { Schemas } from "../../api/types";
import type { DictationProps } from "../../app/dictation/DictationPanel";
import type { Job } from "../../app/dictation/jobs";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults } from "../../ui/testing";
import { asked, begin, known, problem, saves, serve } from "./testServer";

const said = "She is allergic to made-up nuts, hives each time. She takes made-up painkiller, two at night with food.";

/** In its place: a list that is written out already. */
vi.mock("../../app/dictation/DictationPanel", () => ({
  DictationPanel: ({ place, list, onClose }: DictationProps) => {
    const job = {
      JobNum: 77,
      Kind: list?.kind,
      State: "Ready",
      PatNum: 912,
      Place: place,
      Transcript: said,
      Drafts: [],
    };
    return list?.review(job as unknown as Job, onClose);
  },
}));

class Stream extends EventTarget {
  close() {}
}
beforeEach(() => {
  begin();
  known.granted = [...known.granted, "SpeechDictate"];
  vi.stubGlobal("fetch", serve);
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  setSession(null);
  localStorage.clear();
  window.name = "";
  vi.unstubAllGlobals();
});

type Flag = Schemas["SpeechDraftMedHistory"]["Flags"][number];
const flag = (Kind: Flag["Kind"], Text: string, heard = "", more: Partial<Flag> = {}): Flag => {
  const Offset = said.indexOf(heard);
  const Quotes = heard ? [{ Text: heard, Verified: true, Offset, Length: heard.length, Start: 2 }] : [];
  return { Kind, Text, Question: null, Quotes, Verified: heard !== "", ...more };
};
const nuts = flag("Allergy", "Made-up nuts, hives each time", "allergic to made-up nuts, hives each time");
const pills = flag(
  "Medication",
  "Made-up painkiller, two at night with food",
  "takes made-up painkiller, two at night with food",
);

const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const dictate = async (...Flags: Flag[]) => {
  known.dictated = { Flags, Questions: [] };
  history.replaceState(null, "", "/patients/912/medical");
  render(<Frame />);
  await click(await screen.findByRole("button", { name: "Dictate" }));
  const panel = await screen.findByRole("complementary", { name: "Dictated Medical History" });
  await waitFor(() => expect(panel.textContent).toContain("In the chart"));
  return within(panel);
};
const line = (panel: ReturnType<typeof within>, list: string, at = 0) =>
  within(within(panel.getByRole("list", { name: `${list}, dictated` })).getAllByRole("listitem")[at] as HTMLElement);
const tick = (inside: ReturnType<typeof within>) => inside.getByRole("checkbox") as HTMLInputElement;
const sent = () =>
  saves()
    .filter(({ address }) => !address.includes("/Drafts"))
    .map(({ method, address, body }) => [method, address.replace("/api/v1/", ""), body]);
const add = (panel: ReturnType<typeof within>) => click(panel.getByRole("button", { name: /^Add .*to the Chart$/ }));

test("nothing is ticked and nothing is saved by itself; the heard words stand beside each line", async () => {
  const panel = await dictate(nuts, pills);
  const allergy = line(panel, "Allergies");
  expect(tick(allergy).checked).toBe(false);
  expect(allergy.getByText("allergic to made-up nuts, hives each time").tagName).toBe("Q");
  await add(panel);
  expect(sent()).toEqual([]);
  await expectNoAxeFaults();
});

test("a ticked line is added by the page's own save, with its key and the screen, and all that was said of it", async () => {
  const panel = await dictate(nuts, pills);
  await click(tick(line(panel, "Allergies")));
  await click(tick(line(panel, "Medications")));
  await add(panel);
  await waitFor(() => expect(sent()).toHaveLength(2));
  const [allergy, medication] = sent();
  expect(allergy?.slice(0, 2)).toEqual(["POST", "allergies"]);
  expect(allergy?.[2]).toMatchObject({
    ...{ PatNum: 912, AllergyDefNum: 4, StatusIsActive: true, Reaction: "Made-up nuts, hives each time" },
  });
  expect(medication?.slice(0, 2)).toEqual(["POST", "medicationpats"]);
  expect(medication?.[2]).toMatchObject({
    ...{ PatNum: 912, MedicationNum: 5, DateStop: null, PatNote: "Made-up painkiller, two at night with food" },
  });
  const { headers } = saves().find(({ address }) => address.endsWith("/allergies")) ?? {};
  expect(headers?.get("Idempotency-Key")).toBeTruthy();
  expect(headers?.get("Openpms-Screen")).toContain("getMedicalHistory?PatNum=912");
  expect(await line(panel, "Allergies").findByText("Added")).toBeTruthy();
  // Once all is done the words have served.
  await click(panel.getByRole("button", { name: "Done" }));
  await waitFor(() => expect(sent().at(-1)).toEqual(["POST", "speech/jobs/77/Accept", { DraftKind: "MedHistory" }]));
});

test("what the chart has is marked so, also when it isn't active any more, and can't be ticked", async () => {
  const active = flag("Allergy", "Made-up pills", "made-up");
  const stopped = flag("Medication", "Sample drops", "at night");
  known.history.Medications = known.history.Medications.map((one) => ({ ...one, DateStop: "2025-02-17" }));
  const panel = await dictate(active, stopped);
  const allergy = line(panel, "Allergies");
  expect(tick(allergy).disabled).toBe(true);
  expect(allergy.getByText(/The chart has it already: Made-up pills\./)).toBeTruthy();
  expect(line(panel, "Medications").getByText(/has it already: Sample drops, not active any more/)).toBeTruthy();
});

test("no allergies, said aloud, names each active one of the chart and changes nothing", async () => {
  const panel = await dictate(flag("Allergy", "No known allergies", "allergic"));
  const allergy = line(panel, "Allergies");
  expect(allergy.queryByRole("checkbox")).toBeNull();
  expect(allergy.getByText(/these 2 as active: Made-up pills, Other \(nuts\)\. Nothing was changed/)).toBeTruthy();
  await add(panel);
  expect(sent()).toEqual([]);
});

test("the worst reaction makes no allergy harder to enter: its line can be ticked", async () => {
  const panel = await dictate(flag("Allergy", "Made-up nuts, stopped breathing", "allergic to made-up nuts"));
  const allergy = line(panel, "Allergies");
  expect(tick(allergy).checked).toBe(false);
  expect(allergy.queryByText(/^Please read/)).toBeNull();
  await click(tick(allergy));
  await add(panel);
  await waitFor(() => expect(sent()).toHaveLength(1));
  expect(sent()[0]?.[2]).toMatchObject({ AllergyDefNum: 4, Reaction: "Made-up nuts, stopped breathing" });
});

test("where a no can be meant in two ways the line asks to be read, and isn't locked", async () => {
  const panel = await dictate(flag("Allergy", "Never had made-up nuts again", "made-up nuts"));
  const allergy = line(panel, "Allergies");
  expect(allergy.getByText(/^Please read: /)).toBeTruthy();
  expect(tick(allergy).checked).toBe(false);
  expect(tick(allergy).disabled).toBe(false);
});

test("a name that isn't in the list as it was heard is looked for by a person, and its tick is for that one only", async () => {
  const panel = await dictate(flag("Medication", "Made-up painkillers when needed", "", { Question: "Which one?" }));
  const medication = line(panel, "Medications");
  expect(tick(medication).disabled).toBe(true);
  expect(medication.getByText("Uncertain")).toBeTruthy();
  expect(medication.getByText("Which one?")).toBeTruthy();
  expect(medication.getByText(/^Not found in what was said/)).toBeTruthy();
  const pick = async (name: RegExp) => {
    await click(medication.getByRole("combobox"));
    await click(await screen.findByRole("option", { name }));
  };
  await pick(/Made-up painkiller/);
  await click(tick(medication));
  expect(tick(medication).checked).toBe(true);
  await pick(/Made-up patches/);
  expect(tick(medication).checked).toBe(false);
});

test("without the right to the list a line can be read and not ticked", async () => {
  known.granted = known.granted.filter((one) => one !== "PatAllergyListEdit");
  const panel = await dictate(nuts);
  expect(tick(line(panel, "Allergies")).disabled).toBe(true);
  expect(line(panel, "Allergies").getByText(/You need the permission/)).toBeTruthy();
});

test("the first that isn't saved ends it: it says why, and what is left stays ticked", async () => {
  known.instead.push(["POST", "/allergies", () => problem(422, "validation_failed")]);
  const panel = await dictate(nuts, pills);
  await click(tick(line(panel, "Allergies")));
  await click(tick(line(panel, "Medications")));
  await add(panel);
  expect(await panel.findByText(/^Made-up nuts: /)).toBeTruthy();
  expect(sent().map(([, address]) => address)).toEqual(["allergies"]);
  expect(tick(line(panel, "Medications")).checked).toBe(true);
});

test("said twice it is added once", async () => {
  const panel = await dictate(nuts, { ...nuts, Text: "Made-up nuts again" });
  await click(tick(line(panel, "Allergies", 0)));
  await click(tick(line(panel, "Allergies", 1)));
  await add(panel);
  expect(await line(panel, "Allergies", 0).findByText("Added")).toBeTruthy();
  expect(line(panel, "Allergies", 1).getByText(/The chart has it already/)).toBeTruthy();
  expect(sent()).toHaveLength(1);
});

test("with a server that takes no recordings there is no button, and nothing is asked for it", async () => {
  history.replaceState(null, "", "/patients/912/medical");
  render(<Frame />);
  await screen.findByRole("table", { name: "Allergies" });
  expect(screen.queryByRole("button", { name: "Dictate" })).toBeNull();
  expect(asked.some(({ address }) => /\/(settings|speech)\//.test(address))).toBe(false);
});
