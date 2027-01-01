// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { menu } from "./pages.data";
import { addressFor, allPlaces, menuOf, menus, modules, nameOfPage, placeAt, placeOf, recordAt, tabAt } from "./places";

test("every entry of the old main menu is in one of the menus, or is a part of the frame", () => {
  const shown = menus.flatMap((name) => {
    const { parts, gone } = menuOf(name);
    return [...parts.flatMap((part) => part.entries), ...gone].map((entry) => entry.was);
  });
  const entries = menu.filter(([, place]) => place).map(([old]) => `Main menu > ${old}`);
  const missing = entries.filter((was) => !shown.includes(was));
  expect(missing).toEqual(["Log Off", "Clinics", "Alerts (0)", "Phone"].map((name) => `Main menu > ${name}`));
  expect(new Set(shown).size).toBe(shown.length);
});

test("the menus keep the old order", () => {
  const { parts } = menuOf("Setup");
  expect(parts.map((part) => part.title).slice(0, 4)).toEqual([
    "General",
    "Appointments",
    "Family / Insurance",
    "Account",
  ]);
  expect(parts[1]?.entries.slice(0, 3).map((entry) => entry.name)).toEqual([
    "Appointment Field Defs",
    "Appointment Rules",
    "Appointment Types",
  ]);
});

test("every entry leads somewhere that exists, and carries nothing but numbers and words", () => {
  for (const name of menus) {
    for (const entry of menuOf(name).parts.flatMap((part) => part.entries)) {
      const address = addressFor(entry.place, entry.now, 912);
      expect(address, entry.was).toMatch(/^\/[a-z0-9/-]+$/);
      const found = address?.startsWith("/where/") ? placeOf(address.slice(7)) : placeAt(address ?? "")?.place;
      expect(found?.id, `${entry.was} leads to ${address}`).toBe(entry.place);
    }
  }
});

test("addresses get the page and the patient", () => {
  expect(addressFor("setup-appointments", "Setup > Appointments > Operatories")).toBe(
    "/setup/appointments/operatories",
  );
  expect(addressFor("setup-appointments", "Setup > Appointments > Appointment Views; also from the view's list")).toBe(
    "/setup/appointments/appointment-views",
  );
  expect(addressFor("definitions", "Setup > Definitions")).toBe("/setup/definitions");
  expect(addressFor("account", "", 912)).toBe("/patients/912/account");
  expect(addressFor("account")).toBe("/where/account");
  expect(addressFor("claim", "", 912)).toBe("/where/claim");
  expect(addressFor("gone")).toBeNull();
});

test("an address is known again, the nearest place first", () => {
  expect(placeAt("/appointments/book")?.place.id).toBe("schedule");
  expect(placeAt("/appointments/55")).toMatchObject({ place: { id: "appointment" }, number: 55 });
  expect(placeAt("/reports/graphs")?.place.id).toBe("graphs");
  expect(placeAt("/patients/912/chart")).toMatchObject({ place: { id: "chart" }, number: 912 });
  expect(placeAt("/payments/new")).toMatchObject({ place: { id: "payment" }, page: "new", number: undefined });
  expect(placeAt("/patients/Sample/chart")).toBeUndefined();
  const path = "/setup/appointments/operatories";
  const found = placeAt(path);
  expect(found && nameOfPage(found, path)).toBe("Operatories");
  expect(recordAt("claim", 4471)).toBe("/claims/4471");
});

test("each module has its place", () => {
  for (const module of modules) expect(placeOf(module.place)?.area).toBe(module.name);
  expect([...allPlaces()].length).toBeGreaterThan(150);
});

test("a patient's page that is no tab stands under the tab of its area", () => {
  const tabs = ["chart", "perio", "medical", "cards", "insurance", "forms", "overview", "appointments"];
  expect(tabs.map((name) => tabAt(`/patients/912/${name}`))).toEqual([
    "chart",
    "chart",
    "chart",
    "account",
    "family",
    "patient-forms",
    "overview",
    undefined,
  ]);
});
