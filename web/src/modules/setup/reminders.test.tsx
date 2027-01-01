// SPDX-License-Identifier: AGPL-3.0-or-later
// Setup of recall, confirmations and reactivation: what can't be saved, and the pages against the made-up ones.
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";
import type { Lists } from "../../app/lists";
import { expectNoAxeFaults, giveSizes } from "../../ui/testing";
import { rowOf } from "./preferences/edit";
import { faultOf, type See, shownOf, storedOf } from "./preferences/rows";
import { translated } from "./reminders/pages";
import { othersOf } from "./reminders/Reminders";
import { openAt } from "./testing";

giveSizes();

const see = (now: Record<string, string> = {}): See => ({
  now: (name) => now[name] ?? "",
  hasClinics: false,
  isProgramOn: () => false,
  hasFees: () => true,
  isCode: () => true,
});
const fault = (name: string, value: string, now?: Record<string, string>) => {
  const row = rowOf(name);
  return row ? faultOf(row, value, see(now)) : "no such setting";
};

test("messages: long subjects, and addresses that only the electronic services may use", () => {
  const short = { RedirectShortURLsFromHQ: "example.short/1,example.short/2" };
  expect(fault("RecallEmailSubject2", "x".repeat(200))).toBeNull();
  expect(fault("RecallEmailSubject2", "x".repeat(201))).toMatch(/200 characters/);
  expect(fault("ConfirmTextMessage", "See example.short/2", short)).toMatch(/example\.short\/2/);
  expect(fault("ConfirmTextMessage", "See example.short/2")).toBeNull();
  expect(translated).toHaveLength(15);
  expect(translated[0]?.text).toBe("first reminder: Email: subject line");
});

test("blank numbers are stored as -1", () => {
  const row = rowOf("RecallDaysFuture");
  if (row?.kind !== "number") throw new Error("no number");
  expect([shownOf(row, "-1"), storedOf(row, ""), storedOf(row, "7")]).toEqual(["", "-1", "7"]);
  expect(fault("RecallDaysFuture", "-1")).toBeNull();
  expect(fault("RecallDaysFuture", "10001")).toMatch(/0 to 10000/);
});

test("the other languages of patients", () => {
  const prefs = (LanguagesUsedByPatients: string) =>
    Object.entries({ LanguagesUsedByPatients, LanguagesIndicateNone: "None given", LanguageAndRegion: "en-US" }).map(
      ([PrefName, ValueString]) => ({ PrefName, ValueString }),
    ) as unknown as Lists<"Prefs">["Prefs"];
  expect(othersOf(prefs("eng,spa,None given, Own words"))).toEqual(["spa", "Own words"]);
  expect(othersOf(prefs(""))).toEqual([]);
});

test("the settings of recall are saved together, a translation by itself", async () => {
  const { last } = openAt("/setup/appointments/recall");
  const days = await screen.findByLabelText<HTMLInputElement>("Days Past");
  expect(days.value).toBe("545");
  await expectNoAxeFaults();
  fireEvent.change(days, { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(last("POST /api/v1/preferences/Save")?.body).toEqual({
      Items: [{ PrefName: "RecallDaysPast", ValueString: "-1", ValueOld: "545" }],
    }),
  );
  const subject = await screen.findByLabelText<HTMLInputElement>("first reminder: Email: subject line");
  expect(subject.value).toBe("Made-up translation");
  fireEvent.change(subject, { target: { value: "Another one" } });
  fireEvent.blur(subject);
  await waitFor(() =>
    expect(last("POST /api/v1/languagepats/Set")?.body).toEqual({
      PrefName: "RecallEmailSubject",
      Language: "spa",
      Translation: "Another one",
    }),
  );
});

test("confirmations and reactivation have their pages, and the search finds a setting there", async () => {
  openAt("/setup/appointments/confirmations");
  await screen.findByLabelText("Status for text messaged confirmation");
  await expectNoAxeFaults();
  fireEvent.change(screen.getByLabelText("Find a setting"), { target: { value: "contact interval" } });
  const found = await screen.findByRole("link", { name: /Contact Interval/ });
  expect(found.getAttribute("href")).toBe("/setup/appointments/reactivation");
});
