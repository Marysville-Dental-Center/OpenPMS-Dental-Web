// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel as another page opens it.
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { expect, test, vi } from "vitest";
import { useOpenPanel } from "../../../app/panels";
import { expectNoAxeFaults } from "../../../ui/testing";
import { type Asked, open, Refusal } from "../testing";

vi.mock("../../../app/NotBuilt", async (original) => ({
  ...(await original<object>()),
  Where: function Other() {
    const openPanel = useOpenPanel();
    const isOpened = useRef(false);
    useEffect(() => {
      if (!isOpened.current) void openPanel("decision-support", { PatNum: 912 });
      isOpened.current = true;
    });
    return <h1>Another page</h1>;
  },
}));

const all = (Items: readonly object[]) => ({ Items, Next: null, ServerDateTime: "2027-01-12T09:00:00-08:00" });
const rule = {
  EhrTrigger: { EhrTriggerNum: 1, Description: "x", Instructions: "Ask first.", Bibliography: "Example Journal" },
  InterventionMessage: "Sample rule:\r\n  (Problem) Sample problem\r\n",
  References: [],
};
function show({ ShowCDS = true, has = [] as readonly string[], isChanged = false } = {}) {
  let given = [{ EhrMeasureEventNum: 5, DateTEvent: "2026-12-01T18:00:00Z", MoreInfo: "https://example.com/old" }];
  const routes = {
    "POST /patients/Search": () => all([{ PatNum: 912, LName: "Demo", FName: "Ines", MiddleI: "", Preferred: "" }]),
    "GET /chartmodules/912/MedicalHistory": () => ({
      PatNum: 912,
      Problems: [{ DiseaseDefNum: 3, ProbStatus: "Active" }],
      Medications: [{ MedicationNum: 5 }],
      Allergies: [],
      ETags: [],
      Covers: { PatNums: [912] },
    }),
    "GET /ehrmeasureevents": ({ query }: Asked) => all(query.EventType === "EducationProvided" ? given : []),
    "GET /labresults": () => all([]),
    "GET /ehrlabresults": () => all([]),
    "GET /cdspermissions": () => all([{ UserNum: 1, ShowCDS, ProblemCDS: true, MedicationCDS: false }]),
    "POST /ehrtriggers/Match": () => ({ Items: [{ Rules: [rule] }] }),
    "GET /eduresources": () =>
      all([
        { EduResourceNum: 1, DiseaseDefNum: 3, ResourceUrl: "https://example.com/problem" },
        { EduResourceNum: 2, DiseaseDefNum: 4, ResourceUrl: "https://example.com/other" },
        { EduResourceNum: 3, MedicationNum: 5, ResourceUrl: "javascript:alert(1)" },
      ]),
    "POST /ehrmeasureevents": ({ body }: Asked) => {
      given = [...given, { ...body, EhrMeasureEventNum: 6 }];
      return body;
    },
    "GET /ehrmeasureevents/5": () => given[0],
    "DELETE /ehrmeasureevents/5": ({ headers }: Asked) => {
      if (!headers.get("If-Match")) throw new Refusal(400, "if_match_required", "If-Match is needed");
      if (isChanged) throw new Refusal(412, "changed_meanwhile", "It has changed since.");
      given = given.filter((one) => one.EhrMeasureEventNum !== 5);
      return undefined;
    },
  };
  const lists = {
    DiseaseDefs: [{ DiseaseDefNum: 3, DiseaseName: "Sample problem" }],
    Medications: [{ MedicationNum: 5, MedName: "Sample medicine" }],
  };
  return open("/where/decision-support", { routes, lists, has });
}
const panel = async () => within(await screen.findByRole("complementary", { name: "Decision support" }));

test("the rules that hold, what there is to read, and what was given", async () => {
  const { of } = show();
  const support = await panel();
  await support.findByText(/Sample rule:/);
  support.getByText("Ask first.");
  // Only of the kinds that this user is to see.
  expect(of("POST /ehrtriggers/Match").map(({ body }) => body)).toEqual([
    { PatNum: 912, Items: [{ Kind: "Problem", DiseaseDefNum: 3 }] },
  ]);
  const link = await support.findByRole("link", { name: "https://example.com/problem" });
  expect(link.getAttribute("rel")).toContain("noreferrer");
  expect(support.queryByText("https://example.com/other")).toBeNull();
  // What isn't an address of the web is never a link.
  support.getByText(/javascript:alert\(1\) is no address of the web/);
  expect(support.getAllByRole("link")).toHaveLength(1);
  support.getByText("12/01/2026 10:00 AM");
  await expectNoAxeFaults();
});

test("given to the patient is noted once, by the practice's clock", async () => {
  const { of } = show();
  const support = await panel();
  const [give] = await support.findAllByRole("button", { name: "Given to the patient" });
  fireEvent.click(give as HTMLElement);
  await screen.findByText("Noted as given");
  expect(of("POST /ehrmeasureevents").map(({ body }) => body)).toEqual([
    {
      DateTEvent: expect.stringMatching(/^2027-01-12T09:00:00-08:00$/),
      EventType: "EducationProvided",
      PatNum: 912,
      MoreInfo: "https://example.com/problem",
    },
  ]);
  await support.findByText("01/12/2027 9:00 AM");
});

test("an entry is deleted after a question, with the permission only", async () => {
  const { of } = show({ has: ["EhrMeasureEventEdit"] });
  const support = await panel();
  fireEvent.click(await support.findByRole("button", { name: "Delete" }));
  fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }));
  await support.findByText("Nothing yet.");
  expect(of("DELETE /ehrmeasureevents/5")).toHaveLength(1);
  show();
  const other = await panel();
  expect((await other.findByRole("button", { name: /^Delete/ })).getAttribute("aria-disabled")).toBe("true");
});

test("an entry that somebody changes while one is asked isn't deleted: the version is that of the question", async () => {
  const { of } = show({ has: ["EhrMeasureEventEdit"], isChanged: true });
  await panel();
  fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
  const question = within(await screen.findByRole("dialog"));
  question.getByText(/https:\/\/example.com\/old/);
  fireEvent.click(question.getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(of("DELETE /ehrmeasureevents/5")).toHaveLength(1));
  expect(of("GET /ehrmeasureevents/5")).toHaveLength(1);
  expect(of("DELETE /ehrmeasureevents/5")[0]?.headers.get("If-Match")).toBe('"0"');
  await screen.findByText(/changed/i, { selector: "[role=alert] *, [role=status] *" });
  await screen.findByText("https://example.com/old");
});

test("who isn't to see rules isn't shown any, and nobody asks for them", async () => {
  const { of } = show({ ShowCDS: false });
  const support = await panel();
  await support.findByText(/hasn't chosen you to see them/);
  await waitFor(() => expect(of("GET /eduresources")).toHaveLength(1));
  expect(of("POST /ehrtriggers/Match")).toHaveLength(0);
});
