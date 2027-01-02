// SPDX-License-Identifier: AGPL-3.0-or-later
// Merging two records: both sides, the question, one request, and what happens when its answer is lost.
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { expectNoAxeFaults, giveSizes } from "../../../ui/testing";
import { type Asked, lost, open, Refusal } from "../testing";

giveSizes();

const has = [
  "PatientMerge",
  "ProviderMerge",
  "ReferralMerge",
  "MedicationMerge",
  "InsPlanMerge",
  "InsPlanEdit",
  "InsCarrierCombine",
  "ProblemDefEdit",
  "AllergyMerge",
  "DefEdit",
  "FamilyModule",
];
const button = (name: string) => screen.getByRole("button", { name });
/** The button at the top, as soon as everything about the two is read. */
const ready = async () => {
  await waitFor(() => expect(button("Merge").getAttribute("aria-disabled")).toBeNull());
  return button("Merge");
};
const dialog = async () => within(await screen.findByRole("dialog"));
const merge = async () => {
  fireEvent.click(await ready());
  const question = await dialog();
  fireEvent.click(question.getByRole("button", { name: "Merge" }));
};

test("providers: what doesn't match and how much hangs on it stand there before, and the question names both", async () => {
  const { of } = open("/tools/merge/providers?from=12&into=1", { has });
  await ready();
  expect(screen.getByText(/These fields do not match: NPI\./)).toBeTruthy();
  expect(screen.getByText(/42 active patients.*118 claims/)).toBeTruthy();
  await expectNoAxeFaults();
  fireEvent.click(button("Merge"));
  const question = await dialog();
  expect(question.getByRole("heading").textContent).toBe("Merge EXAM2 (#12) into EXAM (#1)?");
  expect(question.getByText("The results are permanent and cannot be undone.")).toBeTruthy();
  // The harmless button is the first one.
  expect(document.activeElement?.textContent).toBe("Cancel");
  fireEvent.click(question.getByRole("button", { name: "Cancel" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(of("POST /providers/Merge")).toHaveLength(0);
});

test("one request, with its key; afterwards the one that went isn't chosen any more", async () => {
  const { of } = open("/tools/merge/providers?from=12&into=1", { has });
  const top = await ready();
  act(() => {
    top.click();
    top.click();
  });
  const question = await dialog();
  const yes = question.getByRole("button", { name: "Merge" });
  act(() => {
    yes.click();
    yes.click();
  });
  await screen.findByText(/Providers merged: EXAM2 \(#12\) into EXAM \(#1\)\./);
  const [sent, ...more] = of("POST /providers/Merge");
  expect(more).toEqual([]);
  expect(sent?.body).toEqual({ ProvNumFrom: 12, ProvNumInto: 1 });
  expect(sent?.headers.get("Idempotency-Key")).toBeTruthy();
  expect(window.location.search).toBe("?into=1");
  expect(button("Merge").getAttribute("aria-disabled")).toBe("true");
});

test("nothing is merged when one of the two was changed while the question stood", async () => {
  const { of, rows, theySave } = open("/tools/merge/providers?from=12&into=1", { has });
  fireEvent.click(await ready());
  const question = await dialog();
  await theySave("provider.updated", () => {
    rows.Providers = (rows.Providers ?? []).map((one) => (one.ProvNum === 12 ? { ...one, Abbr: "OTHER" } : one));
  });
  fireEvent.click(question.getByRole("button", { name: "Merge" }));
  await screen.findByText(/^Nothing was merged. Someone else has changed one of the two/);
  expect(of("POST /providers/Merge")).toHaveLength(0);
  await merge();
  await screen.findByText(/Providers merged: OTHER \(#12\) into EXAM \(#1\)\./);
});

test("one who is deleted can go, but nothing goes into them", async () => {
  open("/tools/merge/providers?from=3&into=3", { has });
  await screen.findByText("Sam Sample");
  fireEvent.click(screen.getAllByRole("combobox", { name: "Provider" })[1] as HTMLElement);
  const list = within(await screen.findByRole("listbox", { name: "Provider" }));
  expect(list.getAllByRole("option").map((one) => one.textContent)).toEqual([
    expect.stringContaining("EXAM Erin Example"),
    expect.stringContaining("EXAM2 Erin Example"),
  ]);
});

/** Answers the merge by itself: `isDone` says whether the server did it before the answer was lost. */
const losing =
  (name: string, isDone: (asked: Asked) => void = () => {}) =>
  (asked: Asked) => {
    if (asked.name !== name) return undefined;
    isDone(asked);
    return lost();
  };

test("the answer is lost and it was done: the page says what the server has, and sends nothing again", async () => {
  const Referrals = [
    { ReferralNum: 51, LName: "Trial", FName: "Gina", Title: "DDS", IsDoctor: true, NotPerson: false, IsHidden: false },
    { ReferralNum: 52, LName: "Trial", FName: "G.", Title: "", IsDoctor: true, NotPerson: false, IsHidden: false },
  ];
  const { of } = open("/tools/merge/referrals?from=52&into=51", {
    has,
    rows: { Referrals },
    instead: losing("POST /referrals/Merge", () => void Referrals.pop()),
  });
  await ready();
  expect(screen.getByText(/These fields do not match: Referral Name, Title\./)).toBeTruthy();
  await merge();
  await screen.findByText(/It isn't known whether Trial, G\. \(#52\) into Trial, Gina \(#51\) was merged/);
  await screen.findByText("Trial, G. (#52) isn't there any more on the server, so it was merged.");
  expect(button("Merge").getAttribute("aria-disabled")).toBe("true");
  await expectNoAxeFaults();
  fireEvent.click(button("Choose others"));
  await waitFor(() => expect(window.location.search).toBe("?into=51"));
  expect(of("POST /referrals/Merge")).toHaveLength(1);
});

test("the answer is lost and it is still there: looking again is a look, and both stay as they are chosen", async () => {
  const { of } = open("/tools/merge/medications?from=72&into=71", {
    has,
    instead: losing("POST /medications/Merge"),
  });
  await merge();
  await screen.findByText("Sample tabs (#72) is still there on the server.");
  expect(screen.getByText(/It may still be at work, or have stopped on the way/)).toBeTruthy();
  const field = screen.getAllByRole("combobox", { name: "Medication" })[0];
  expect(field?.getAttribute("aria-readonly")).toBe("true");
  fireEvent.click(button("Look again"));
  await waitFor(() => expect(button("Look again").getAttribute("aria-busy")).toBeNull());
  expect(of("POST /medications/Merge")).toHaveLength(1);
});

test("a fault in the middle is no plain refusal, and a refusal says that nothing was merged", async () => {
  const fail = (refusal: Refusal) => (asked: Asked) => {
    if (asked.name === "POST /providers/Merge") throw refusal;
    return undefined;
  };
  open("/tools/merge/providers?from=12&into=1", { has, instead: fail(new Refusal(500, "internal", "Merge 7 failed")) });
  await merge();
  await screen.findByText("EXAM2 (#12) isn't marked as deleted on the server.");
  open("/tools/merge/providers?from=12&into=1", {
    has,
    instead: fail(new Refusal(409, "provider_deleted", "The provider has been deleted")),
  });
  await merge();
  await screen.findByText(/Nothing was merged\. The provider has been deleted\./);
  // It can be tried again: nothing was done.
  await ready();
});

test("a generic with brands, and the same one twice, can't go", async () => {
  open("/tools/merge/medications?from=71&into=72", { has });
  await screen.findByText(/generic medication associated with other brands/);
  expect(button("Merge").getAttribute("aria-disabled")).toBe("true");
  open("/tools/merge/billing-types?from=201&into=201", { has });
  await screen.findByText(/Cannot merge the same Billing Type/);
});

test("patients: with eClinicalWorks linked they are merged there first, in its standalone mode not", async () => {
  const words = /must first be merged from within eCW/;
  const inMode = (PropertyValue: string) => ({
    has,
    rows: {
      Programs: [{ ProgramNum: 4, ProgName: "eClinicalWorks", Enabled: true }],
      ProgramProperties: [{ ProgramNum: 4, PropertyDesc: "eClinicalWorksMode", PropertyValue }],
    },
  });
  for (const mode of ["0", "2"]) {
    open("/tools/merge/patients?from=287&into=912", inMode(mode));
    await ready();
    expect((await screen.findAllByText(words)).length, mode).toBeGreaterThan(0);
  }
  open("/tools/merge/patients?from=287&into=912", inMode("1"));
  await ready();
  expect(screen.getAllByText(/do not have the same first name/).length).toBeGreaterThan(0);
  expect(screen.queryByText(words)).toBeNull();
});

test("patients: two names, a family that moves, and a value chosen for each field with two", async () => {
  const { of } = open("/tools/merge/patients?from=287&into=912", { has });
  await ready();
  expect(
    screen.getAllByText("The two patients do not have the same first name, last name, and birthdate."),
  ).toBeTruthy();
  expect(screen.getByText("03/14/1979")).toBeTruthy();
  // The one that stays keeps its value until somebody chooses the other. A field that only one has isn't asked about.
  const table = within(screen.getByRole("table"));
  expect(table.getAllByRole("rowheader").map((one) => one.textContent)).toEqual(["Preferred day"]);
  expect(table.getByRole<HTMLInputElement>("radio", { name: "Preferred day: Thursday" }).checked).toBe(true);
  fireEvent.click(table.getByRole("radio", { name: "Preferred day: Friday" }));
  await expectNoAxeFaults();
  // Looking at two charts isn't opening them again and again.
  expect(of("GET /familymodules/287").map(({ headers }) => headers.get("Openpms-Background"))).toEqual(["reread"]);
  await merge();
  await screen.findByText(/Patients merged successfully: Ines Sample \(#287\) into Ines Demo \(#912\)\./);
  expect(of("POST /patients/Merge").map(({ body }) => body)).toEqual([
    { PatNumFrom: 287, PatNumInto: 912, PatFieldsFromMerged: ["Preferred day"] },
  ]);
  expect(screen.getByRole("link", { name: "Go to #912" }).getAttribute("href")).toBe("/patients/912");
  expect(`${document.title} ${window.location.href}`).not.toMatch(/Ines|Demo|Sample/);
});

test("patients: a guarantor takes the family along, by name; an insurance and a discount plan don't go together", async () => {
  open("/tools/merge/patients?from=911&into=105", { has });
  await ready();
  expect(screen.getByText(/#911 is a guarantor.*Ines Demo \(#912\), Leo Demo \(#913\)/)).toBeTruthy();
  open("/tools/merge/patients?from=440&into=533", { has });
  await screen.findByText(/Cannot merge patients that have both insurance plans and discount plans/);
  open("/tools/merge/patients?from=655&into=533", { has });
  await screen.findByText("Both patients have discount plans. #533 keeps its own.");
});

test("patients: the answer is lost, and the server says into whom", async () => {
  let isMerged = false;
  const { of } = open("/tools/merge/patients?from=287&into=912", {
    has,
    instead: (asked) => {
      if (asked.name === "GET /patients/287/MergedInto")
        return { PatNum: 287, IsMerged: isMerged, Into: isMerged ? [{ PatNum: 912 }] : [] };
      return asked.name === "POST /patients/Merge" ? lost() : undefined;
    },
  });
  await merge();
  await screen.findByText("#287 isn't marked as merged on the server.");
  isMerged = true;
  fireEvent.click(button("Look again"));
  await screen.findByText(/#287 was merged into #912\. Check the images of both/);
  expect(of("POST /patients/Merge")).toHaveLength(1);
});

test("patients: why somebody can't be shown, in the words of the window", async () => {
  open("/tools/merge/patients?from=99999", { has });
  await screen.findByText("This patient has been deleted.");
});

test("an image category that keeps the attachments of tasks is told before, and the server is told that it was", async () => {
  const { of } = open("/tools/merge/image-categories?from=302&into=301", {
    has,
    prefs: { TaskAttachmentCategory: "302" },
  });
  await ready();
  expect(screen.getByText(/keeps the attachments of tasks/)).toBeTruthy();
  await merge();
  await screen.findByText(/Image Categories merged successfully/);
  expect(of("POST /definitions/Merge")[0]).toMatchObject({
    query: { Confirm: "task_attachment_category" },
    body: { DefNumFrom: 302, DefNumInto: 301 },
  });
});

test("insurance plans: field by field what is lost, and a question of the server is asked", async () => {
  const { of } = open("/tools/merge/insurance-plans?from=802&into=801", {
    has,
    instead: ({ name, body }) => {
      if (name === "POST /insplans/801/Merge" && !body.Answers?.blue_book_rows_deleted)
        throw new Refusal(409, "question", "A question", {
          question: {
            code: "blue_book_rows_deleted",
            text: "Blue Book data will be deleted for 1 of the plans. Continue?",
            choices: [
              { value: "Yes", label: "Yes" },
              { value: "No", label: "No" },
            ],
          },
        });
      return undefined;
    },
  });
  await ready();
  const table = within(screen.getByRole("table"));
  expect(table.getAllByRole("row").map((one) => one.textContent)).toContain(
    "Plan TypePPO PercentageCategory Percentage",
  );
  expect(table.getAllByRole("rowheader").at(-1)?.textContent).toBe("Benefits");
  await expectNoAxeFaults();
  await merge();
  await screen.findByText(/Blue Book data will be deleted/);
  fireEvent.click((await dialog()).getByRole("button", { name: "Yes" }));
  await screen.findByText(/Insurance plans merged: Sample Insurance, group 4711, Example Works \(#802\) into/);
  expect(of("POST /insplans/801/Merge").at(-1)?.body).toEqual({
    PlanNums: [802],
    Answers: { blue_book_rows_deleted: "Yes" },
  });
});

test.each([
  [
    "discount-plans?from=32&into=31",
    "POST /discountplans/31/Merge",
    { FromDiscountPlanNum: 32 },
    /Plans merged successfully/,
  ],
  ["allergies?from=42&into=41", "POST /allergydefs/Merge", { IntoNum: 41, FromNums: [42] }, /Allergies merged/],
  ["problems?from=82&into=81", "POST /diseasedefs/Merge", { FromNum: 82, IntoNum: 81 }, /must be edited/],
  ["carriers?from=62&into=61", "POST /carriers/61/Combine", { CarrierNums: [62] }, /3 insurance plans moved/],
  ["employers?from=92&into=91", "POST /employers/Combine", { EmployerNums: [91, 92] }, /Employers combined/],
  [
    "billing-types?from=203&into=202",
    "POST /definitions/Merge",
    { DefNumFrom: 203, DefNumInto: 202 },
    /merged successfully/,
  ],
])("%s", async (address, name, body, said) => {
  const { of } = open(`/tools/merge/${address}`, { has });
  await merge();
  await screen.findByText(said);
  expect(of(name).map((one) => one.body)).toEqual([body]);
});

test("without the permission it says which one; without a kind one chooses", async () => {
  open("/tools/merge/patients", { has: ["Setup"] });
  expect((await screen.findByText(/permission/)).textContent).toContain("Patient Merge");
  open("/tools/merge", { has });
  const links = await screen.findAllByRole("link", { name: "Insurance Plans" });
  // At the left and on the page.
  expect(links.map((one) => one.getAttribute("href"))).toEqual(Array(2).fill("/tools/merge/insurance-plans"));
});

test("combining employers needs the permission only where the server asks for it", async () => {
  const address = "/tools/merge/employers?from=92&into=91";
  const can = [["/employers/Combine", "AsksPermission"]] as const;
  open(address, { has: ["Setup"], can });
  expect((await screen.findByText(/You need the permission/)).textContent).toContain("Insurance Carrier Combine");
  expect(screen.queryByRole("button", { name: "Merge" })).toBeNull();
  const { of } = open(address, { has: ["InsCarrierCombine"], can });
  await merge();
  await screen.findByText(/Employers combined/);
  expect(of("POST /employers/Combine")).toHaveLength(1);
  open(address, { has: ["Setup"] });
  await ready();
});

test("an insurance plan that isn't there any more is no silent gap", async () => {
  open("/tools/merge/insurance-plans?from=899&into=801", { has });
  await screen.findByText("This insurance plan can't be found");
});
