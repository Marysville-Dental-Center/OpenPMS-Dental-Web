// SPDX-License-Identifier: AGPL-3.0-or-later
// The page in its frame: seven lists at once, each entry beside them, and what becomes of every save.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setSession } from "../../api/client";
import { savesMeanwhile } from "../../app/colleague";
import { Frame } from "../../app/Frame";
import { expectNoAxeFaults } from "../../ui/testing";
import { asked, begin, known, problem, saves, serve } from "./testServer";

class Stream extends EventTarget {
  close() {}
}
beforeEach(() => {
  begin();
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

const open = async () => {
  history.replaceState(null, "", "/patients/912/medical");
  render(<Frame />);
  return await screen.findByRole("table", { name: "Allergies" });
};
const click = (element: HTMLElement) => act(async () => void fireEvent.click(element));
const press = (name: string | RegExp, within_: ReturnType<typeof within> = screen as never) =>
  click(within_.getByRole("button", { name }));
const choose = async (menu: string, name: RegExp) => {
  await press(menu);
  await click(screen.getByRole("menuitem", { name }));
};
const panel = async (name: string) => within(await screen.findByRole("complementary", { name }));
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
/** Of a field whose list opens below it. */
const pick = async (inside: ReturnType<typeof within>, field: RegExp, option: RegExp) => {
  await click(inside.getByRole("combobox", { name: field }));
  await click(await screen.findByRole("option", { name: option }));
};
/** The question before something that warns is taken away: its words, and the answer. */
const answer = async (words: RegExp, button: string) => {
  const question = await screen.findByRole("dialog");
  expect(question.textContent).toMatch(words);
  await press(button, within(question));
};
const sent = () => saves().map(({ method, address, body }) => [method, address.replace("/api/v1/", ""), body]);
const read = (begins: string) => asked.filter(({ address }) => address.startsWith(`/api/v1/${begins}`));

test("the chart is opened first, then everything stands on one page", async () => {
  const allergies = await open();
  const order = asked.map(({ address }) => address).filter((one) => /\/chartmodules\/\d+(\/Med|\?|$)/.test(one));
  // The alerts in the header come by their own read, which is no opening.
  expect(order.map((one) => one.split("?")[0])).toEqual([
    "/api/v1/chartmodules/912",
    "/api/v1/chartmodules/912/MedicalHistory",
  ]);
  expect(order[1]).toContain("Parts=FamilyHealth,Tobacco");
  expect(within(allergies).getAllByRole("row")).toHaveLength(3);
  expect(allergies.textContent).toContain("Rash, 04/02/2018");
  const names = screen.getAllByRole("heading", { level: 2 }).map((one) => one.textContent);
  // What is urgent comes first, for those who hear the page and where there is one column.
  expect(names).toEqual([
    "Medical Info",
    "Allergies",
    "Medications",
    "Problems",
    "Family Health History",
    "Vital Signs",
    "Tobacco Use",
  ]);
  const vitals = screen.getByRole("table", { name: "Vital Signs" });
  expect(within(vitals).getAllByRole("button", { name: /^\d/ })[0]?.textContent).toBe("11/12/2026");
  expect(screen.getByRole("region", { name: "Tobacco Use" }).textContent).toContain(
    "Never smoked · assessed 05/14/2026",
  );
  await press("Show Inactive 1", within(screen.getByRole("region", { name: "Allergies" })));
  expect(screen.getByRole("button", { name: "MISSING ALLERGY" })).toBeTruthy();
  await expectNoAxeFaults();
});

test("refused the chart, nothing of the medical history is asked", async () => {
  known.instead.push(["GET", "/chartmodules/912?", () => problem(403, "patient_archived")]);
  history.replaceState(null, "", "/patients/912/medical");
  render(<Frame />);
  expect(await screen.findByText("This patient is archived")).toBeTruthy();
  expect(read("chartmodules/912/MedicalHistory")).toHaveLength(0);
});

test("without the quality measures there is no family history and no tobacco use", async () => {
  known.prefs = {};
  const { FamilyHealths: _, Tobacco: __, ...rest } = known.history;
  known.history = rest as typeof known.history;
  await open();
  expect(screen.queryByText("Family Health History")).toBeNull();
  expect(screen.queryByText("Tobacco Use")).toBeNull();
  expect(read("chartmodules/912/MedicalHistory")[0]?.address).not.toContain("Parts");
});

test("an allergy: only what changed is sent, with its version, a key and the screen; then the panel closes", async () => {
  await open();
  await press("Made-up pills");
  const edit = await panel("Allergy Edit");
  type(edit.getByLabelText("Reaction Description"), "Rash on the arms");
  await expectNoAxeFaults();
  await press("Save", edit);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(sent()).toEqual([["PUT", "allergies/31", { Reaction: "Rash on the arms" }]]);
  const { headers } = saves()[0] ?? {};
  expect(headers?.get("If-Match")).toBe('"31.1"');
  expect(headers?.get("Idempotency-Key")).toBeTruthy();
  expect(headers?.get("Openpms-Screen")).toContain("getMedicalHistory?PatNum=912");
  expect(screen.getByRole("table", { name: "Allergies" }).textContent).toContain("Rash on the arms, 04/02/2018");
  expect(read("chartmodules/912/MedicalHistory")).toHaveLength(1);
});

test("somebody else was faster: theirs is taken over, mine stays, and a person saves again", async () => {
  await open();
  await press("Made-up pills");
  const edit = await panel("Allergy Edit");
  type(edit.getByLabelText("Reaction Description"), "Mine");
  known.history = structuredClone(known.history);
  const [row] = known.history.Allergies;
  if (row) row.DateAdverseReaction = "2019-05-05";
  const mark = known.history.ETags.find((one) => one.Key === 31);
  if (mark) mark.ETag = '"31.9"';
  await press("Save", edit);
  expect((await edit.findByRole("alert")).textContent).toContain("Someone else changed this just now");
  expect((edit.getByLabelText("Date Adverse Reaction") as HTMLInputElement).value).toBe("05/05/2019");
  expect((edit.getByLabelText("Reaction Description") as HTMLInputElement).value).toBe("Mine");
  await press("Save", edit);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(saves().map(({ headers }) => headers.get("If-Match"))).toEqual(['"31.1"', '"31.9"']);
  expect(saves()[1]?.body).toEqual({ Reaction: "Mine" });
});

test("it says when something was entered or changed last", async () => {
  const body = { PatNum: 912, Premed: false, MedUrgNote: "", Allergies: [], Problems: [], Medications: [] };
  known.instead.push([
    "GET",
    "/chartmodules/912/HealthHistory",
    () =>
      new Response(JSON.stringify({ ...body, LastReviewed: "2026-10-05T20:00:00Z" }), {
        headers: { "Content-Type": "application/json" },
      }),
  ]);
  await open();
  expect(await screen.findByText("Last entry or change 10/05/2026")).toBeTruthy();
});

test("Delete goes with the version about which one was asked", async () => {
  await open();
  await press("Made-up pills");
  const edit = await panel("Allergy Edit");
  await press("Delete", edit);
  const question = within(await screen.findByRole("dialog"));
  known.history = structuredClone(known.history);
  const mark = known.history.ETags.find((one) => one.Key === 31);
  if (mark) mark.ETag = '"31.9"';
  await press("Take away", question);
  await edit.findByText(/Someone else/);
  expect(saves().map(({ method, headers }) => [method, headers.get("If-Match")])).toEqual([["DELETE", '"31.1"']]);
});

test("a lost answer is said, the history is read once, and nothing is sent again", async () => {
  await open();
  known.instead.push(["PUT", "/allergies/31", () => Promise.reject(new TypeError("Failed to fetch"))]);
  await press("Made-up pills");
  const edit = await panel("Allergy Edit");
  type(edit.getByLabelText("Reaction Description"), "Mine");
  await press("Save", edit);
  await edit.findByRole("alert");
  await waitFor(() => expect(read("chartmodules/912/MedicalHistory")).toHaveLength(2));
  expect(saves()).toHaveLength(1);
});

test("what a patient typed as Other becomes a listed allergy, merged with the one that is there", async () => {
  known.history.Allergies.push({ AllergyNum: 34, AllergyDefNum: 4, Description: "Made-up nuts", StatusIsActive: true });
  await open();
  await choose("More for Other", /Convert/);
  const edit = await panel("Allergy Edit");
  expect(edit.getByText("Patient entered: nuts")).toBeTruthy();
  // The list has one that fits; it is chosen already.
  await waitFor(() => expect(edit.getByRole("combobox", { name: /Convert to/ }).textContent).toBe("Made-up nuts"));
  await click(edit.getByLabelText("Keep entered text as reaction"));
  await press("Convert", edit);
  await press("Merge", within(await screen.findByRole("dialog")));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(sent()[0]).toEqual(["POST", "allergies/32/Convert", { AllergyDefNum: 4, KeepText: true, Merge: true }]);
  expect(saves()[0]?.headers.get("If-Match")).toBe('"32.1"');
});

test("a new medication: the drug is asked for, a rule is shown before it is added", async () => {
  known.rules = [{ EhrTriggerNum: 1, Instructions: "Made-up instruction", Bibliography: "" }];
  await open();
  await waitFor(() => expect(read("cdspermissions")).toHaveLength(1));
  await press("Add Medication");
  const edit = await panel("Medication for Patient");
  await press("Save", edit);
  expect(edit.getByText("Choose a medication.")).toBeTruthy();
  await pick(edit, /Drug Name/, /Sample tablets/);
  expect(edit.getByText("Samplium")).toBeTruthy();
  type(edit.getByLabelText("Count, Instructions, and Refills"), "One each morning");
  await press("Save", edit);
  const question = within(await screen.findByRole("dialog", { name: "Decision support" }));
  expect(question.getByText("Made-up instruction")).toBeTruthy();
  await press("Cancel", question);
  expect(saves()).toHaveLength(0);
  await press("Save", edit);
  await press("Add", within(await screen.findByRole("dialog")));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(sent()[0]).toEqual([
    "POST",
    "medicationpats",
    {
      PatNum: 912,
      MedicationNum: 2,
      RxCui: 900002,
      PatNote: "One each morning",
      DateStart: null,
      DateStop: null,
      ProvNum: null,
    },
  ]);
});

test("when the rules can't be asked, a person decides", async () => {
  known.rules = [{ EhrTriggerNum: 1, Instructions: "Made-up instruction" }];
  known.instead.push(["POST", "/ehrtriggers/Match", () => problem(500, "internal")]);
  await open();
  await press("High blood pressure");
  const edit = await panel("Edit Problem");
  await press("Stop Today", edit);
  await press("Save", edit);
  await press("Save", within(await screen.findByRole("dialog", { name: /couldn't be asked/ })));
  await waitFor(() => expect(sent()).toHaveLength(1));
  expect(sent()[0]).toEqual(["PUT", "diseases/21", { DateStop: expect.any(String) }]);
});

test("an allergy or a problem set inactive, a medication stopped and the urgent note emptied are asked about first", async () => {
  await open();
  const save = async (edit: ReturnType<typeof within>, words: RegExp, yes = "Take away") => {
    const before = saves().length;
    await press("Save", edit);
    await answer(words, "Cancel");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await act(async () => void (await new Promise((resolve) => setTimeout(resolve, 20))));
    expect(saves()).toHaveLength(before);
    await press("Save", edit);
    await answer(words, yes);
    await waitFor(() => expect(saves()).toHaveLength(before + 1));
    await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  };
  await press("Made-up pills");
  const allergy = await panel("Allergy Edit");
  await click(allergy.getByLabelText("Is Active"));
  await save(allergy, /Take away the allergy Made-up pills.*under Inactive/);
  expect(sent().at(-1)).toEqual(["PUT", "allergies/31", { StatusIsActive: false }]);
  await press("Undo");
  await waitFor(() => expect(sent().at(-1)).toEqual(["PUT", "allergies/31", { StatusIsActive: true }]));
  await press("High blood pressure");
  const problems = await panel("Edit Problem");
  type(problems.getByLabelText("Status"), problems.getByRole<HTMLOptionElement>("option", { name: "Inactive" }).value);
  await save(problems, /Take away the problem High blood pressure/);
  await press("Sample tablets (Samplium)");
  const medication = await panel("Medication for Patient");
  await press("Stop Today", medication);
  await save(medication, /Stop Sample tablets/, "Stop Today");
  await press("Edit", within(screen.getByRole("region", { name: "Medical Info" })));
  const info = await panel("Medical Info");
  type(info.getByLabelText("Med Urgent"), " ");
  await save(info, /Take away the urgent note "Made-up alert"/);
});

test("Stop Today and Remove from the menu of a medication", async () => {
  await open();
  await choose("More for Sample tablets (Samplium)", /Stop Today/);
  await answer(/Stop Sample tablets.* today\?.*for everybody, on every screen/, "Stop Today");
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(sent()[0]).toEqual(["PUT", "medicationpats/11", { DateStop: expect.stringMatching(/^\d{4}-\d\d-\d\d$/) }]);
  await choose("More for Sample tablets (Samplium)", /Remove/);
  await answer(/Take away the medication Sample tablets.* with its patient notes/, "Take away");
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(sent()[1]?.slice(0, 2)).toEqual(["DELETE", "medicationpats/11"]);
});

test("several problems at once; what was refused stays to be sent again, what was added doesn't", async () => {
  await open();
  await press("Add Problem");
  const add = await panel("Add Problem");
  await click(add.getByRole("combobox", { name: /Problems/ }));
  await click(await screen.findByRole("option", { name: /asthma/ }));
  await click(screen.getByRole("option", { name: /fainting/ }));
  let count = 0;
  const first = () => {
    count += 1;
    return count === 1 ? new Response("{}", { headers: { "Content-Type": "application/json" } }) : problem(422, "no");
  };
  known.instead.push(["POST", "/diseases", first], ["POST", "/diseases", first]);
  await press("Save", add);
  await add.findByRole("alert");
  await press("Save", add);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(saves().map(({ body }) => body.DiseaseDefNum)).toEqual([4, 5, 5]);
});

test("vital signs go as a whole, and a pregnancy that is linked stays", async () => {
  await open();
  await press("05/14/2026", within(screen.getByRole("table", { name: "Vital Signs" })));
  const edit = await panel("Edit Vital Sign");
  type(edit.getByLabelText("Weight (lbs.)"), "x");
  await press("Save", edit);
  expect(edit.getByText("Please fix weight first.")).toBeTruthy();
  type(edit.getByLabelText("Weight (lbs.)"), "155");
  expect(edit.getByText("25.0")).toBeTruthy();
  await press("Save", edit);
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.address).toBe("/api/v1/vitalsigns/Save");
  expect(saves()[0]?.body).toMatchObject({ VitalsignNum: 41, Weight: 155, BpSystolic: 134, IsPregnant: true });
  expect(saves()[0]?.headers.get("If-Match")).toBe('"41.1"');
});

/** Stands for the browser's print window: what the paper has while it is open. */
const papers = () => {
  const texts: string[] = [];
  vi.stubGlobal("print", () => {
    texts.push(document.querySelector("[data-paper]")?.textContent ?? "");
    window.dispatchEvent(new Event("afterprint"));
  });
  return texts;
};

test("a relative's problem: what is missing is said, then it is added, changed and deleted, each with its version", async () => {
  await open();
  const card = within(screen.getByRole("region", { name: "Family Health History" }));
  await press(/^Add/, card);
  const made = await panel("Family Health Edit");
  await press("Save", made);
  expect(made.getByText("Problem required.")).toBeTruthy();
  type(made.getByLabelText(/^Name/), "Made-up aunt");
  await pick(made, /^Problem/, /^Made-up asthma/);
  await press("Save", made);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(sent()[0]).toEqual([
    "POST",
    "familyhealths",
    expect.objectContaining({ PatNum: 912, PersonName: "Made-up aunt", DiseaseDefNum: 4 }),
  ]);
  await press("Parent", card);
  const edit = await panel("Family Health Edit");
  type(edit.getByLabelText(/^Name/), "Made-up father");
  await press("Save", edit);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  await press("Parent", card);
  await press("Delete", await panel("Family Health Edit"));
  await press("Delete", within(await screen.findByRole("dialog")));
  await waitFor(() => expect(saves()).toHaveLength(3));
  expect(sent().slice(1)).toEqual([
    ["PUT", "familyhealths/51", { PersonName: "Made-up father" }],
    ["DELETE", "familyhealths/51", {}],
  ]);
  for (const { headers } of saves().slice(1)) expect(headers.get("If-Match")).toMatch(/^"51/);
});

test("the medications on paper, as the page shows them, and only after the audit trail has it", async () => {
  const texts = papers();
  await open();
  await choose("More for the medical history", /^Print Medications/);
  await waitFor(() => expect(texts).toHaveLength(1));
  expect(texts[0]).toMatch(/^Medications List For Ines DemoCreated \d\d\/\d\d\/\d{4}/);
  expect(texts[0]).toContain("Sample tablets (Samplium)");
  expect(texts[0]).not.toContain("Inactive");
  expect(saves().at(-1)?.body).toEqual({ Kind: "MedicationList", PatNum: 912, Action: "Previewed" });
  expect(document.querySelector("[data-paper]")).toBeNull();
  await press(/^Show Discontinued/);
  await choose("More for the medical history", /^Print Medications/);
  await waitFor(() => expect(texts).toHaveLength(2));
  expect(texts[1]).toContain("Inactive");
});

test("the history on paper: the whole birth date, problems, allergies and notes, but not what the staff keeps for itself", async () => {
  const texts = papers();
  known.history.PatientNote.Medical = "Made-up summary";
  known.history.PatientNote.Service = "Made-up service note";
  await open();
  await choose("More for the medical history", /^Print Medical$/);
  await waitFor(() => expect(texts).toHaveLength(1));
  expect(texts[0]).toMatch(/^Medical History For Ines DemoBirthdate: 03\/14\/1979Created/);
  for (const words of ["Problems", "Allergies", "Premedicate (PAC or other): Y", "Made-up summary"])
    expect(texts[0]).toContain(words);
  expect(texts[0]).not.toContain("Made-up service note");
  expect(read("patients/912?")[0]?.address).toContain("ForPrint=true");
});

test("the growth chart: each exam at its age, and nothing for who may not see the birth date", async () => {
  await open();
  await choose("More for the medical history", /^Growth Chart/);
  const chart = await panel("Growth Chart");
  // The made-up server gives the birth date for the paper alone.
  expect(await chart.findByText(/^The growth chart goes by the birth date/)).toBeTruthy();
  cleanup();
  known.birthdate = "2015-03-14";
  known.history.Vitalsigns = [
    { VitalsignNum: 51, DateTaken: "2020-03-14", Height: 43, Weight: 40 },
    { VitalsignNum: 52, DateTaken: "2026-09-14", Height: 58, Weight: 400 },
    { VitalsignNum: 53, DateTaken: "2016-03-14", Height: 30, Weight: 0 },
  ];
  await open();
  await choose("More for the medical history", /^Growth Chart/);
  const heights = within(await (await panel("Growth Chart")).findByRole("table", { name: "Height by age" }));
  expect(heights.getAllByRole("row").map((one) => one.textContent)).toEqual([
    ...["DateAgeHeight", "03/14/20205 y 0 m43 in", "09/14/202611 y 6 m58 in"],
  ]);
  expect(screen.getByText("1 exam isn't on the chart, which goes from 2 to 20 years and up to 230 lbs.")).toBeTruthy();
  await expectNoAxeFaults();
});

test("Medication Reconcile: the patient's list beside the chart's, and the days on which it was done", async () => {
  known.granted = [...known.granted, "EhrMeasureEventEdit"];
  const letter = { DocNum: 5020, DocCategory: 1, Description: "Letter", DateCreated: null, FileName: "a.docx" };
  known.images = [
    letter,
    {
      DocNum: 5021,
      DocCategory: 1,
      Description: "Made-up list",
      DateCreated: "2026-11-12T09:00:00-08:00",
      FileName: "a.JPG",
    },
  ];
  known.reconciled = [{ EhrMeasureEventNum: 88, DateTEvent: "2026-05-14T09:20:00-07:00" }];
  await open();
  await choose("More for the medical history", /^Medication Reconcile/);
  const card = within(screen.getByRole("heading", { name: "Medication Reconcile" }).closest("section") as HTMLElement);
  await card.findByText(/^05\/14\/2026/);
  await pick(card, /^Image to Reconcile/, /11\/12\/2026 - Made-up list/);
  expect(await card.findByRole("img", { name: "To reconcile" })).toBeTruthy();
  // For this alone one may open it, also without the right to all images.
  expect(read("documents/5021/File")[0]?.address).toMatch(/For=Medications&PatNum=912$/);
  await expectNoAxeFaults();
  await press("Add", within(card.getByRole("region", { name: "Reconciled" })));
  await waitFor(() => expect(saves()).toHaveLength(1));
  expect(saves()[0]?.body).toMatchObject({ PatNum: 912, EventType: "MedicationReconcile", MoreInfo: "" });
  await press(/^Delete 05\/14\/2026/, card);
  await press("Delete", within(await screen.findByRole("dialog", { name: "Delete this record?" })));
  await waitFor(() => expect(saves()[1]?.method).toBe("DELETE"));
  expect(saves()[1]?.headers.get("If-Match")).toBe('"88.1"');
  // A medication opens beside it, and the list stays in view.
  await choose("More for Sample tablets (Samplium)", /^Edit/);
  await panel("Medication for Patient");
  expect(card.getByRole("img", { name: "To reconcile" })).toBeTruthy();
});

test("the patient's answer on recording visits stands there, where the practice records them", async () => {
  known.granted = [...known.granted, "SpeechDictate"];
  known.dictated = { Allergies: [], Medications: [], Problems: [] } as never;
  await open();
  expect(await screen.findByRole("button", { name: "Dictate" })).toBeTruthy();
  expect(screen.queryByText(/^Recording visits/)).toBeNull();
  cleanup();
  known.consents = [];
  await open();
  expect(await screen.findByText(/^Recording visits: not asked yet/)).toBeTruthy();
  await press("Record a New Answer");
  expect(await screen.findByRole("complementary")).toBeTruthy();
});

test("without its line in the audit trail nothing is printed", async () => {
  const texts = papers();
  await open();
  known.instead.push(["POST", "/audit/trail/Printing", () => problem(503, "audit_unavailable")]);
  await choose("More for the medical history", /^Print Medical$/);
  expect(await screen.findByText(/^Not printed\./)).toBeTruthy();
  expect(texts).toEqual([]);
});

test("Premedicate, documenting the medications, and the notes", async () => {
  await open();
  const premedicate = () => screen.getByLabelText<HTMLInputElement>("Premedicate (PAC or other)");
  await click(premedicate());
  // The keyboard begins at the harmless button.
  expect((await screen.findByRole("button", { name: "Cancel" })) === document.activeElement).toBe(true);
  await answer(/Take away the premedication alert.*for everybody, on every screen/, "Cancel");
  expect(premedicate().checked).toBe(true);
  expect(sent()).toEqual([]);
  await click(premedicate());
  await answer(/premedication alert/, "Take away");
  await waitFor(() => expect(sent()).toEqual([["POST", "chartmodules/912/MedicalHistory", { Premed: false }]]));
  expect(await screen.findByText("Premedication alert taken away.")).toBeTruthy();
  await press("Undo");
  await waitFor(() => expect(sent()[1]).toEqual(["POST", "chartmodules/912/MedicalHistory", { Premed: true }]));
  expect(await screen.findByText("It is there again.")).toBeTruthy();
  await click(screen.getByRole("radio", { name: "Yes" }));
  expect(await screen.findByText(/Current medications documented was not recorded/)).toBeTruthy();
  await press("Edit", within(screen.getByRole("region", { name: "Medical Info" })));
  const edit = await panel("Medical Info");
  type(edit.getByLabelText("Service Notes"), "Likes the evening.");
  known.history = structuredClone(known.history);
  known.history.PatientNote.Service = "Somebody else's.";
  await press("Save", edit);
  // Theirs is found though nobody told the page of it, and nothing goes out before a person has seen it.
  await edit.findByText(/Someone else changed the same note just now/);
  expect(saves().some(({ body }) => "Service" in body)).toBe(false);
  await press("Save", edit);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(saves().at(-1)?.body).toEqual({ Service: "Likes the evening." });
});

test("a smoking status is saved and assessed once for the day", async () => {
  await open();
  await press("Assessment");
  const add = await panel("Tobacco Use Assessment");
  await press("Save", add);
  expect(add.getByText("You must select a tobacco status.")).toBeTruthy();
  const status = add.getByLabelText("Current Smoking Status") as HTMLSelectElement;
  type(status, [...status.options].find((one) => one.text === "Smokes every day")?.value ?? "");
  await press("Save", add);
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[0]?.body).toEqual({ SmokingSnoMed: "449868002" });
  expect(saves()[1]?.body).toMatchObject({
    EventType: "TobaccoUseAssessed",
    CodeValueEvent: "72166-2",
    CodeValueResult: "449868002",
    DateTEvent: expect.stringMatching(/T\d\d:\d\d:00-0[78]:00$/),
  });
});

test("a smoking status that isn't among the usual ones stays, and a tobacco status can be added beside it", async () => {
  known.history.Patient.SmokingSnoMed = "160603005";
  await open();
  await press("Assessment");
  const add = await panel("Tobacco Use Assessment");
  const status = add.getByLabelText("Current Smoking Status") as HTMLSelectElement;
  expect(status.selectedOptions[0]?.text).toBe("160603005 (unknown code)");
  await press("Save", add);
  expect(add.getByText("You must select a tobacco status.")).toBeTruthy();
  expect(saves()).toHaveLength(0);
});

test("a medication against smoking opens as one of the medications", async () => {
  await open();
  await choose("More for the medical history", /Cessation Intervention/);
  const add = await panel("Cessation Intervention");
  await click(add.getByRole("radio", { name: "Med" }));
  await pick(add, /Intervention Code/, /patches/);
  await press("Save", add);
  const edit = await panel("Medication for Patient");
  expect(edit.getByRole("combobox", { name: /Drug Name/ }).textContent).toBe("Made-up patches");
  await press("Save", edit);
  await waitFor(() => expect(saves()).toHaveLength(2));
  expect(saves()[1]?.body).toMatchObject({ MedicationNum: 6, RxCui: 900006, ProvNum: 7 });
});

test("without the permissions nothing is hidden: it says which one is missing", async () => {
  known.granted = ["ChartModule"];
  await open();
  expect(screen.queryByRole("button", { name: "Add Allergy" })).toBeNull();
  await press("More for the medical history");
  screen.getByRole("menuitem", { name: "Decision Support" });
  const entry = screen.getByRole("menuitem", { name: /Add Allergy/ });
  expect(entry.getAttribute("aria-disabled")).toBe("true");
  expect(entry.textContent).toContain("You need the permission");
  fireEvent.keyDown(entry, { key: "Escape" });
  await press("Made-up pills");
  const edit = await panel("Allergy Edit");
  expect(edit.queryByRole("button", { name: "Save" })).toBeNull();
  expect(edit.queryByRole("button", { name: "Delete" })).toBeNull();
  expect(edit.getByText(/You can only look at this/)).toBeTruthy();
  expect((edit.getByLabelText("Reaction Description") as HTMLInputElement).readOnly).toBe(true);
});

const documented = { EhrMeasureEventNum: 88, EhrNotPerformedNum: null };
const coded = (CodeValue: string, Description: string) => ({ CodeSystem: "SNOMEDCT", CodeValue, Description });

test("Current Meds Documented back to No: the reason is chosen and goes first, and is recorded once", async () => {
  const NotDocumented = { ...coded("EX501", "Made-up documenting"), Reasons: [coded("EX502", "Made-up refusal")] };
  known.history.DocumentedToday = { ...documented, NotDocumented } as never;
  await open();
  await click(screen.getByRole("radio", { name: "No" }));
  const edit = await panel("Current Meds Not Documented");
  const field = edit.getByLabelText("Reason") as HTMLSelectElement;
  type(field, [...field.options].find((one) => one.textContent === "Made-up refusal")?.value ?? "");
  type(edit.getByLabelText("Note"), "Made-up note");
  // The No itself is lost at first: then only that is sent again.
  known.instead.push(["POST", "/chartmodules/912/MedicalHistory", () => Promise.reject(new TypeError("lost"))]);
  await press("Save", edit);
  await screen.findByRole("dialog");
  await press("Save again");
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(sent()).toEqual([
    [
      "POST",
      "ehrnotperformeds",
      {
        PatNum: 912,
        ProvNum: 7,
        CodeSystem: "SNOMEDCT",
        CodeValue: "EX501",
        CodeSystemReason: "SNOMEDCT",
        CodeValueReason: "EX502",
        Note: "Made-up note",
        DateEntry: expect.stringMatching(/^\d{4}-\d\d-\d\d$/),
      },
    ],
    ["POST", "chartmodules/912/MedicalHistory", { MedsDocumented: false }],
    ["POST", "chartmodules/912/MedicalHistory", { MedsDocumented: false }],
  ]);
});

test("without the codes, or with an older server, Yes stays and it says why", async () => {
  known.history.DocumentedToday = { ...documented, NotDocumented: null } as never;
  await open();
  await click(screen.getByRole("radio", { name: "No" }));
  expect(await screen.findByText(/its codes come from the EHR value sets, which are not imported/)).toBeTruthy();
  cleanup();
  known.history.DocumentedToday = { ...documented };
  await open();
  await click(screen.getByRole("radio", { name: "No" }));
  expect(await screen.findByText(/is recorded in the Windows app; until then Yes stays/)).toBeTruthy();
  expect(saves()).toHaveLength(0);
});

test("a smoking status that a colleague has chosen meanwhile is said before it is written over", async () => {
  await open();
  await press("Assessment");
  const add = await panel("Tobacco Use Assessment");
  const status = add.getByLabelText("Current Smoking Status") as HTMLSelectElement;
  type(status, [...status.options].find((one) => one.text === "Smokes every day")?.value ?? "");
  known.history = structuredClone(known.history);
  known.history.Patient.SmokingSnoMed = "8517006";
  await press("Save", add);
  await add.findByText(/Someone else changed the smoking status just now/);
  expect(saves()).toHaveLength(0);
  await press("Save", add);
  await waitFor(() => expect(saves()[0]?.body).toEqual({ SmokingSnoMed: "449868002" }));
});

test("a server that compares by itself gets what was read, and its no is said as before", async () => {
  known.comparesOld = true;
  await open();
  await press("Edit", within(screen.getByRole("region", { name: "Medical Info" })));
  const edit = await panel("Medical Info");
  const before = known.history.PatientNote.Service;
  type(edit.getByLabelText("Service Notes"), "Likes the evening.");
  known.history = structuredClone(known.history);
  known.history.PatientNote.Service = "Somebody else's.";
  const reads = read("chartmodules/912/MedicalHistory").length;
  await press("Save", edit);
  await edit.findByText(/Someone else changed the same note just now/);
  expect(saves().map(({ body }) => body)).toEqual([{ Service: "Likes the evening.", ServiceOld: before ?? null }]);
  // It is read only after the no, and not before each save.
  expect(read("chartmodules/912/MedicalHistory").length).toBeGreaterThan(reads);
  await press("Save", edit);
  await waitFor(() => expect(screen.queryByRole("complementary")).toBeNull());
  expect(saves().at(-1)?.body).toEqual({ Service: "Likes the evening.", ServiceOld: "Somebody else's." });
});

test("the smoking status too: a colleague's is said, and then mine takes its place", async () => {
  known.comparesOld = true;
  await open();
  await press("Assessment");
  const add = await panel("Tobacco Use Assessment");
  const status = add.getByLabelText("Current Smoking Status") as HTMLSelectElement;
  type(status, [...status.options].find((one) => one.text === "Smokes every day")?.value ?? "");
  known.history = structuredClone(known.history);
  known.history.Patient.SmokingSnoMed = "8517006";
  await press("Save", add);
  await add.findByText(/Someone else changed the smoking status just now/);
  await press("Save", add);
  await waitFor(() => expect(saves()[1]?.body).toEqual({ SmokingSnoMed: "449868002", SmokingSnoMedOld: "8517006" }));
});

test("the notes of a medication, for all patients, that a colleague writes meanwhile aren't written over unseen", async () => {
  known.granted = [...known.granted, "MedicationDefEdit"];
  await open();
  await choose("More for Sample tablets (Samplium)", /^Edit/);
  const edit = await panel("Medication for Patient");
  await press("Edit", edit);
  const notes = await edit.findByLabelText("Medication Notes for all patients");
  type(notes, "Mine");
  await savesMeanwhile({
    read: /^GET \/medications\/\d+$/,
    write: /^PUT \/medications\/\d+$/,
    change: (one) => ({ ...one, Notes: "Theirs" }),
    seen: () => edit.getByText(/Stored now: Theirs/),
    save: () => press("Save for all patients", edit),
  });
});

test("a new entry begins in the field in which one types first; one that is there begins at its title", async () => {
  await open();
  const begins = async (add: string, title: string) => {
    await press(add);
    await panel(title);
    return document.activeElement?.id
      ? document.querySelector(`label[for="${document.activeElement.id}"]`)?.textContent
      : "";
  };
  expect(await begins("Add Allergy", "Add Allergy")).toMatch(/^Allergy/);
  // What the patient has already says so in the list.
  const there = known.history.Allergies.filter((one) => one.StatusIsActive).map((one) => one.Description);
  await click(document.activeElement as HTMLElement);
  const marked = screen.getAllByRole("option").flatMap(({ textContent }) => textContent?.split("Active already") ?? []);
  expect(there.length).toBeGreaterThan(0);
  expect(marked).toEqual(expect.arrayContaining(there));
  expect(screen.getAllByText("Active already")).toHaveLength(there.length);
  expect(await begins("Add Medication", "Medication for Patient")).toMatch(/^Drug Name/);
  expect(await begins("Add Problem", "Add Problem")).toMatch(/^Problems/);
  expect(await begins("Add Vital Sign", "Add Vital Sign")).toMatch(/^Pulse/);
  await press("05/14/2026", within(screen.getByRole("table", { name: "Vital Signs" })));
  await panel("Edit Vital Sign");
  expect(document.activeElement?.textContent).toBe("Edit Vital Sign");
});

/** What the patient has said on a form, and nobody has looked at yet. */
const HealthWaiting = {
  Allergies: 2,
  Problems: 1,
  Medications: 0,
  Forms: [
    {
      EFormNum: 31,
      Description: "Made-up health history",
      DateTimeShown: "2026-12-31T09:00:00-08:00",
      Allergies: [
        { Reason: "by_hand", Name: "Made-up latex" },
        { Reason: "not_in_list", Name: "Made-up kiwi" },
      ],
      Problems: [{ Reason: "by_hand", Name: "Made-up asthma" }],
      Medications: [],
    },
  ],
};
/** A server that gives it, here beside the health history. */
const withForms = (given: object | null) => {
  const Resources = [{ Path: "/eforms", Since: "1.0", Features: ["HealthWaiting"] }];
  const say = (body: object) => () =>
    new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
  const health = { PatNum: 912, Allergies: [], Problems: [], Medications: [], HealthWaiting: given };
  known.instead.push(
    ["GET", "/capabilities", say({ TimeZone: "America/Los_Angeles", Parts: [{ Name: "core", Resources }] })],
    ["GET", "/chartmodules/912/HealthHistory", say(health)],
  );
};
const region = (name: string) => screen.getByRole("region", { name });
/** With an empty list there is no table. */
const openEmpty = async () => {
  history.replaceState(null, "", "/patients/912/medical");
  render(<Frame />);
  await screen.findByRole("region", { name: "Allergies" });
};

test("what waits on a form stands above its list, on the screen and on paper; then nobody is told that it was not asked", async () => {
  known.history = { ...known.history, Allergies: [] };
  withForms(HealthWaiting);
  await openEmpty();
  const words = "From a form, not in the chart yet: Made-up latex, Made-up kiwi";
  await waitFor(() => expect(region("Allergies").textContent).toContain(words));
  expect(region("Allergies").textContent).toContain("Nothing is entered in the chart.");
  expect(screen.queryByText(/not asked yet/)).toBeNull();
  expect(region("Problems").textContent).toContain("From a form, not in the chart yet: Made-up asthma");
  expect(region("Medications").textContent).not.toContain("From a form");
  await expectNoAxeFaults();
  const texts = papers();
  await choose("More for the medical history", /^Print Medical$/);
  await waitFor(() => expect(texts[0]).toContain(`Allergies. ${words}`));
  await press("Look at the form", within(region("Allergies")));
  await waitFor(() => expect(location.pathname + location.search).toBe("/patients/912/forms?Import=31&Is=eForm"));
});

test("nothing waits, or the server doesn't know of it: an empty list says that nobody has asked", async () => {
  known.history = { ...known.history, Allergies: [] };
  withForms(null);
  await openEmpty();
  await screen.findByText("Nothing is entered: not asked yet.");
  cleanup();
  await openEmpty();
  await screen.findByText("Nothing is entered: not asked yet.");
});
