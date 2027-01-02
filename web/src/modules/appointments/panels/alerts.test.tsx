// SPDX-License-Identifier: AGPL-3.0-or-later
// The alerts of a patient on the tile of the book and in the panel beside it.
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Frame } from "../../../app/Frame";
import { giveSizes } from "../../../ui/testing";
import { Practice, Stream, settle } from "../testing";

giveSizes();
let practice: Practice;
const start = async (health: () => { status: number; body: unknown }, ...rights: string[]) => {
  practice = new Practice(["AppointmentsModule", "AppointmentEdit", ...rights]);
  practice.instead.set("/HealthHistory", health);
  vi.stubGlobal("fetch", practice.fetch);
  vi.stubGlobal("EventSource", Stream);
  Element.prototype.scrollIntoView = () => {};
  history.replaceState(null, "", "/appointments/book?date=2027-05-04");
  render(<Frame />);
  await screen.findByRole("region", { name: /^Appointments on / });
  return [...document.querySelectorAll<HTMLElement>("[data-appointment]")];
};
const panelOf = async (tile: HTMLElement) => {
  fireEvent.click(tile);
  return (await screen.findByText("Patient part")).closest("[data-panel]") as HTMLElement;
};
afterEach(() => {
  cleanup();
  practice.end();
});
const allergies = {
  Premed: false,
  MedUrgNote: "",
  Allergies: [
    { Allergy: { StatusIsActive: true, Reaction: "Hives" }, AllergyDef: { Description: "Made-up latex" } },
    { Allergy: { StatusIsActive: true, Reaction: "" }, AllergyDef: { Description: "Made-up pills" } },
  ],
  Problems: [{ Disease: {}, DiseaseDef: { DiseaseName: "Made-up asthma" } }],
  Medications: [],
};

test("the panel names each allergy with its reaction", async () => {
  const [tile] = await start(() => ({ status: 200, body: allergies }), "ChartModule");
  const panel = await panelOf(tile as HTMLElement);
  await waitFor(() => expect(panel.textContent).toContain("Made-up latex (Hives), Made-up pills"));
  expect(panel.textContent).toContain("Made-up asthma");
  await settle();
});

test("the book asks for the names of allergies only for who may read them, and says them with the tile", async () => {
  const label = (one: HTMLElement) => one.getAttribute("aria-label") ?? "";
  const parts = () =>
    practice.asked.filter(({ name }) => name.endsWith("/Period")).map(({ query }) => query.get("Parts"));
  const tiles = await start(() => ({ status: 200, body: allergies }), "ChartModule");
  expect(parts().every((one) => one?.includes("MedicalAlerts"))).toBe(true);
  const latex = tiles.filter((one) => /Allergies: Made-up latex \(Hives\)/.test(label(one)));
  expect(latex.length).toBeGreaterThan(0);
  expect(latex.every((one) => [...one.querySelectorAll("b")].some((mark) => mark.textContent === "!"))).toBe(true);
  // Entered as none, in the practice's words or by its preference: said, and no mark for it.
  const none = tiles.filter(
    (one) => /; No known allergies$/.test(label(one)) && !/Premedicate|Allergic/.test(label(one)),
  );
  expect(none.length).toBeGreaterThan(0);
  expect(none.every((one) => one.querySelector("b") === null)).toBe(true);
  expect(tiles.some((one) => !/allerg/i.test(label(one)))).toBe(true);
  await settle();
  cleanup();
  practice.end();
  const others = await start(() => ({ status: 403, body: {} }), "FamilyModule");
  expect(parts().some((one) => one?.includes("MedicalAlerts"))).toBe(false);
  expect(others.some((one) => /latex|No known/.test(label(one)))).toBe(false);
  await settle();
});

test("alerts that can't be read are said to be so", async () => {
  const [tile] = await start(() => ({ status: 500, body: {} }), "ChartModule");
  await panelOf(tile as HTMLElement);
  expect(await screen.findByRole("button", { name: /Alerts couldn't be read/ })).toBeTruthy();
  await settle();
});

test("a tile with an urgent note has a mark and the words for everybody; who may not read the names hears that there can be more", async () => {
  const words = /Premedicate|Allergic to made-up pills/;
  // Of whom an allergy is known besides, others see no "!" for that alone.
  const label = (one: HTMLElement) => one.getAttribute("aria-label") ?? "";
  const isMarked = (one: HTMLElement) =>
    words.test(label(one)) && [...one.querySelectorAll("b")].some((mark) => mark.textContent === "!");
  const marked = (await start(() => ({ status: 200, body: allergies }), "ChartModule")).filter(isMarked);
  expect(marked.length).toBeGreaterThan(0);
  await waitFor(() => expect(marked.some((one) => words.test(one.getAttribute("aria-label") ?? ""))).toBe(true));
  await settle();
  cleanup();
  practice.end();
  // The Family Module isn't enough: the API has the health history for the Chart, or for Medical Info Viewed.
  const reads = vi.fn(() => ({ status: 403, body: {} }));
  const others = (await start(reads, "FamilyModule")).filter(isMarked);
  expect(others.length).toBe(marked.length);
  await waitFor(() => expect(others.every((one) => /; Other alerts aren't shown to you$/.test(label(one)))).toBe(true));
  expect(others.every((one) => words.test(label(one)))).toBe(true);
  const panel = await panelOf(others[0] as HTMLElement);
  expect(panel.textContent).toMatch(words);
  expect(panel.textContent).toContain("Other alerts aren't shown to you");
  expect(panel.textContent).not.toMatch(/Medical alert|Made-up latex|Made-up asthma/);
  expect(screen.queryByText(/couldn't be read/)).toBeNull();
  expect(reads).not.toHaveBeenCalled();
  await settle();
  cleanup();
  practice.end();
  const [tile] = await start(() => ({ status: 200, body: allergies }), "MedicalInfoViewed");
  await waitFor(async () =>
    expect((await panelOf(tile as HTMLElement)).textContent).toContain("Made-up latex (Hives), Made-up pills"),
  );
  await settle();
});
