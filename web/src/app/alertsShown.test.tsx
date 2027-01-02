// SPDX-License-Identifier: AGPL-3.0-or-later
// Premedication and the urgent note from answers that are held anyway: the newest counts, and an old one says nothing any more.
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { useUrgentAlerts } from "./alertsShown";
import { newMemory } from "./data";

let memory: QueryClient;
beforeEach(() => {
  memory = newMemory();
});
function Words({ PatNum }: { PatNum: number | null }) {
  const words = useUrgentAlerts(PatNum);
  return <output>{words.map(({ name, text }) => `${name}:${text}`).join("|")}</output>;
}
const start = (PatNum: number | null = 912) =>
  render(
    <QueryClientProvider client={memory}>
      <Words PatNum={PatNum} />
    </QueryClientProvider>,
  );
const shown = () => screen.getByRole("status").textContent;
const family = ["getFamilyModule", { Path: { PatNum: 912 } }];
const day = ["getAppointmentPeriod", { Query: { DateFrom: "2027-05-04" } }];
const person = (Premed: boolean, MedUrgNote: string) => ({ PatNum: 912, Premed, MedUrgNote });
const comes = (key: unknown[], data: object, updatedAt: number) =>
  act(async () => void memory.setQueryData(key, { data, etag: null, asOf: null }, { updatedAt }));

test("nothing is held, nothing is said, and nothing is asked for", () => {
  start();
  expect(shown()).toBe("");
  expect(memory.getQueryCache().getAll()).toEqual([]);
});

test("the newest answer counts; once something has changed, one that nobody shows says nothing any more", async () => {
  start();
  await comes(day, { Patients: [person(true, " Old note ")] }, 1000);
  expect(shown()).toBe(":Premedicate|Med Urgent:Old note");
  await comes(family, { Family: { Members: [{ PatNum: 1, Premed: true }, person(false, "New note")] } }, 2000);
  expect(shown()).toBe("Med Urgent:New note");
  await act(async () => void memory.invalidateQueries({ refetchType: "none" }));
  expect(shown()).toBe("");
});

test("an answer without the two, and somebody else's, say nothing", async () => {
  start();
  await comes(family, { PatNum: 912 }, 500);
  await comes(day, {}, 600);
  expect(shown()).toBe("");
  await comes(family, { Family: { Members: [{ PatNum: 912 }, { ...person(true, "Theirs"), PatNum: 913 }] } }, 1000);
  expect(shown()).toBe("");
});
