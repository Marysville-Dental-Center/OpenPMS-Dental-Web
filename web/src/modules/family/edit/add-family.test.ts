// SPDX-License-Identifier: AGPL-3.0-or-later
// Add family: what the first line copies, the checks, what is sent, and the insurance after it.
import { expect, test } from "vitest";
import {
  changeLine,
  coverBodies,
  type FamilyDraft,
  type FamilyTools,
  familyBody,
  familyFault,
  type Insurance,
  inFull,
  type Line,
  newFamily,
  requiredOfFamily,
  runFamilySave,
  similarCarriers,
} from "./add-family";
import { editLists, refused, today } from "./testing";

const lists = editLists({
  Providers: [
    { ProvNum: 2, IsHidden: false },
    { ProvNum: 3, IsHidden: false },
  ],
  Defs: [
    { DefNum: 40, ItemName: "Standard", IsHidden: false },
    { DefNum: 41, ItemName: "Invented", IsHidden: false },
  ],
  ClinicPrefs: [{ ClinicNum: 2, PrefName: "PracticeDefaultBillType", ValueString: "41" }],
});

const change = (family: FamilyDraft, ...changes: readonly (readonly [number, Partial<Line>])[]) =>
  changes.reduce((now, [index, one]) => changeLine(now, index, one, lists), family);
/** Anna, Dan and their child Ben. */
const three = change(
  newFamily(0, lists),
  [0, { LName: "Sample" }],
  [0, { FName: "Anna", WirelessPhone: "(503)555-0101" }],
  [1, { FName: "Dan" }],
  [2, { FName: "Ben" }],
);
const insured = (
  one: Partial<Insurance> = {},
  two?: Partial<Insurance>,
  covered: readonly number[] = [0, 1, 2],
): FamilyDraft => {
  const filled = { SubscriberID: "EX001", CarrierName: "Invented Dental" };
  return {
    ...three,
    insurances: [
      { ...three.insurances[0], subscriber: 1, ...filled, ...one },
      two
        ? { ...three.insurances[1], subscriber: 2, ...filled, CarrierName: "Made-up Dental", ...two }
        : three.insurances[1],
    ],
    lines: three.lines.map((line, at) => ({
      ...line,
      isCovered: [covered.includes(at), Boolean(two) && covered.includes(at)],
    })),
  };
};
const fault = (family: FamilyDraft, with_ = lists) => familyFault(family, today, with_);

test("two adults and three children, with the practice's provider and billing type", () => {
  const { lines } = newFamily(0, lists);
  expect(lines.map((one) => one.Position)).toEqual(["Married", "Married", "Child", "Child", "Child"]);
  expect(lines[4]).toMatchObject({ PriProv: 3, BillingType: 40, Gender: "" });
  expect(newFamily(0, editLists({ prefs: { PriProvDefaultToSelectProv: "1" } })).lines[0]?.PriProv).toBe(0);
});

test("the last name and the telephone go to everybody who has a first name, and leave with it", () => {
  expect(three.lines.map((one) => one.LName)).toEqual(["Sample", "Sample", "Sample", "", ""]);
  expect(three.lines[1]?.WirelessPhone).toBe("(503)555-0101");
  const other = change(three, [1, { LName: "Model" }], [0, { LName: "Pattern" }]);
  expect(other.lines.slice(0, 3).map((one) => one.LName)).toEqual(["Pattern", "Model", "Pattern"]);
  expect(change(three, [2, { FName: "" }]).lines[2]).toMatchObject({ LName: "", WirelessPhone: "" });
  expect(change(three, [0, { Email: "anna@example.com" }]).lines[1]?.Email).toBe("");
});

test("provider, clinic with its billing type, and the box of the insurance go to all", () => {
  const { lines } = change(three, [0, { PriProv: 2 }], [0, { ClinicNum: 2 }], [0, { isCovered: [true, false] }]);
  expect(lines.every((one) => one.PriProv === 2 && one.ClinicNum === 2 && one.BillingType === 41)).toBe(true);
  expect(lines.map((one) => one.isCovered[0])).toEqual([true, true, true, false, false]);
  expect(change(three, [1, { PriProv: 2 }]).lines[2]?.PriProv).toBe(3);
});

test("the checks, in the order of the window", () => {
  expect(fault(three)).toBeUndefined();
  expect(fault(change(three, [1, { Birthdate: "never" }]))).toBe("Please fix data entry errors first.");
  expect(fault(change(three, [1, { FName: "x".repeat(101) }]))).toMatch(/^"First Name" is too long to save/);
  const same = change(three, [0, { Email: "a@example.com" }], [2, { Email: "A@example.com" }]);
  expect(fault(same)).toMatch(/^Patients 1 and 3 have the same e-mail address\./);
  expect(fault(change(same, [2, { PatStatus: "NonPatient" }]))).toBeUndefined();
  expect(fault(newFamily(0, lists))).toBe("Guarantor name must be entered.");
  expect(fault(change(three, [3, { SSN: "900-00-0001" }]))).toMatch(/^Patient 4 would not be added/);
  const clinics = editLists({ prefs: { EasyNoClinics: "0" } });
  expect(fault(three, clinics)).toMatch(/'Unassigned' clinic/);
  const choosing = editLists({ prefs: { PriProvDefaultToSelectProv: "1" } });
  expect(fault(change(three, [1, { PriProv: 0 }]), choosing)).toBe("Primary provider must be set.");
});

test("an insurance is whole, and somebody has it", () => {
  const half = "Subscriber, Subscriber ID, and Carrier are all required fields if adding insurance.";
  expect(fault(insured())).toBeUndefined();
  expect(fault(insured({ SubscriberID: "" }))).toBe(half);
  expect(fault(change(three, [1, { isCovered: [true, false] }]))).toBe(half);
  expect(fault(insured({ subscriber: 4 }))).toBe("Subscriber must have name entered.");
  expect(fault(insured({}, undefined, []))).toMatch(/^Insurance information has been filled in, but has not/);
  expect(fault(insured({}, {}, []))).toMatch(/^Insurance information has been/);
  expect(fault(insured({}, undefined, [0, 4]))).toMatch(/^Insurance information 1 .* no name\.$/);
});

test("required fields count for the shared part, for each line with a name, and for the first insurance", () => {
  const names = ["City", "EmailAddress", "GroupName", "MiddleInitial"] as const;
  const RequiredFields = names.map(
    (FieldName, at) => ({ RequiredFieldNum: at + 1, FieldType: "PatientInfo", FieldName }) as const,
  );
  const rows = requiredOfFamily(three, today, editLists({ RequiredFields }));
  expect(rows.map((one) => [one.where, one.field, "line" in one ? one.line : undefined])).toEqual([
    ["shared", "City", undefined],
    ["line", "Email", 0],
    ["line", "Email", 1],
    ["line", "Email", 2],
    ["insurance", "GroupName", undefined],
  ]);
});

test("what is missing is said in the words of this window", () => {
  const names = ["BillingType", "PrimaryProvider", "SecondaryProvider", "Clinic"] as const;
  const RequiredFields = names.map(
    (FieldName, at) => ({ RequiredFieldNum: at + 1, FieldType: "PatientInfo", FieldName }) as const,
  );
  const lists = editLists({ RequiredFields, prefs: { EasyNoClinics: "0", PriProvDefaultToSelectProv: "1" } });
  const none = { PriProv: 0, SecProv: 0, ClinicNum: 0 };
  // Another clinic brings its usual billing type, so that goes last.
  const emptied = change(three, [0, none], [1, none], [0, { BillingType: 0 }], [1, { BillingType: 0 }]);
  const rows = requiredOfFamily(emptied, today, lists);
  const said = (at: number) => rows.flatMap((one) => ("line" in one && one.line === at ? [one.missing] : []));
  expect(said(0)).toEqual([
    "A billing type must be selected for the guarantor.",
    "Selection cannot be 'Select Provider'",
    "Selection cannot be 'none'",
    "Selection cannot be 'Unassigned'.",
  ]);
  expect(said(1)[0]).toBe("A billing type must be selected.");
});

test("a condition holds for the whole family when it holds for one of it", () => {
  const conditioned = editLists({
    RequiredFields: [{ RequiredFieldNum: 1, FieldType: "PatientInfo", FieldName: "City" }],
    RequiredFieldConditions: [
      {
        RequiredFieldNum: 1,
        ConditionType: "Birthdate",
        Operator: "LessThan",
        ConditionValue: "18",
        ConditionRelationship: "None",
      },
    ],
  });
  const grown = change(three, [0, { Birthdate: "05/02/1980" }]);
  expect(requiredOfFamily(grown, today, conditioned)).toEqual([]);
  expect(requiredOfFamily(change(grown, [2, { Birthdate: "02/01/2017" }]), today, conditioned)).toHaveLength(1);
});

test("only lines with a name are sent, and nothing that isn't chosen", () => {
  const body = familyBody(change(three, [2, { Birthdate: "02/01/2017", SSN: "900-00-0001" }]), today);
  expect(body.Members).toHaveLength(3);
  expect(body.Members[0]).toMatchObject({
    LName: "Sample",
    FName: "Anna",
    Gender: "Unknown",
    PriProv: 3,
    BillingType: 40,
  });
  for (const field of ["Birthdate", "SecProv", "ClinicNum", "isCovered"])
    expect(body.Members[0]).not.toHaveProperty(field);
  expect(body.Members[2]).toMatchObject({ Birthdate: "2017-02-01", SSN: "900000001", Position: "Child" });
});

const added = [
  { PatNum: 921, FName: "Anna" },
  { PatNum: 923, FName: "Ben" },
  { PatNum: 922, FName: "Dan" },
];

test("the insurance goes to the right members although the answer has them by age", () => {
  const bodies = coverBodies(insured(), added);
  expect(bodies).toEqual([
    {
      carrier: "Invented Dental",
      body: {
        Source: "AddFamily",
        NewPlan: { CarrierName: "Invented Dental", CarrierPhone: "", EmployerName: "", GroupName: "", GroupNum: "" },
        Subscriber: 921,
        SubscriberID: "EX001",
        Patients: [
          { PatNum: 921, Relationship: "Self", Ordinal: 1 },
          { PatNum: 922, Relationship: "Spouse", Ordinal: 1 },
          { PatNum: 923, Relationship: "Child", Ordinal: 1 },
        ],
      },
    },
  ]);
  expect(coverBodies(insured(), added.slice(1))).toBeUndefined();
});

test("with two insurances one's own comes first, and the children have them in the order of the window", () => {
  const [one, two] = coverBodies(insured({}, {}), added) ?? [];
  expect(one?.body.Patients.map((each) => each.Ordinal)).toEqual([1, 2, 1]);
  expect(two?.body.Patients.map((each) => each.Ordinal)).toEqual([2, 1, 2]);
  expect(two?.body.Patients.map((each) => each.Relationship)).toEqual(["Spouse", "Self", "Child"]);
});

test("a plan or a carrier that was picked counts as long as its fields still say the same", () => {
  const plan = { PlanNum: 7, CarrierName: "Invented Dental", EmployerName: "", GroupName: "", GroupNum: "" };
  const carrier = { CarrierNum: 8, CarrierName: "Invented Dental", Phone: "" };
  const body = (more: Partial<Insurance>) => coverBodies(insured(more), added)?.[0]?.body;
  expect(body({ plan, carrier })).toMatchObject({ PlanNum: 7 });
  expect(body({ plan, carrier, GroupNum: "EX002" })).toMatchObject({ NewPlan: { CarrierNum: 8, GroupNum: "EX002" } });
  expect(body({ carrier, CarrierPhone: "(503)555-0199" })?.NewPlan).not.toHaveProperty("CarrierNum");
});

test("the whole way: a duplicate is asked, and insurance that fails is told with the family saved", async () => {
  const seen: unknown[] = [];
  const answers: Awaited<ReturnType<FamilyTools["add"]>>[] = [
    refused("duplicate_patient"),
    { ok: true, etag: null, data: { Guarantor: 921, Members: added } },
  ];
  const tools: FamilyTools = {
    ask: async ({ title }) => {
      seen.push(title);
      return true;
    },
    add: async (body) => {
      seen.push(body.DuplicateOk ?? false);
      return answers.shift() ?? refused("busy");
    },
    cover: async () => refused("validation_failed", {}, 400),
  };
  const outcome = await runFamilySave(insured(), today, lists, tools);
  expect(seen).toEqual([false, "Potential Duplicate Patient", true]);
  expect(outcome).toMatchObject({
    kind: "saved",
    guarantor: 921,
    notes: [expect.stringMatching(/^The family was added, but not this insurance\. .*: Invented Dental\n/)],
  });
});

test("insurance whose answer was lost may be there: nobody is told to add it once more", async () => {
  const lost = { ok: false as const, error: new TypeError("Failed to fetch") };
  const outcome = await runFamilySave(insured(), today, lists, {
    ask: async () => true,
    add: async () => ({ ok: true, etag: null, data: { Guarantor: 921, Members: added } }),
    cover: async () => lost,
  });
  expect(outcome).toMatchObject({ notes: [expect.stringMatching(/isn't known, as the answer was lost/)] });
});

test("another clinic brings its usual billing type, to the line that changed it", () => {
  const Defs = [1, 2].map((DefNum) => ({
    DefNum,
    Category: "BillingTypes",
    ItemName: `Type ${DefNum}`,
    ItemOrder: DefNum,
  }));
  const ClinicPrefs = [{ ClinicNum: 8, PrefName: "PracticeDefaultBillType", ValueString: "2" }];
  const own = { ...lists, Defs, ClinicPrefs } as unknown as typeof lists;
  const family = { ...newFamily(0, own), lines: newFamily(0, own).lines.map((one) => ({ ...one, BillingType: 1 })) };
  const typesAfter = (index: number, ClinicNum: number) =>
    changeLine(family, index, { ClinicNum }, own).lines.map((one) => one.BillingType);
  expect(typesAfter(1, 8)).toEqual([1, 2, 1, 1, 1]);
  expect(typesAfter(0, 8)).toEqual([2, 2, 2, 2, 2]);
});

test("carriers of one name are told apart, and none is offered once one is picked", () => {
  const carrier = (CarrierNum: number, CarrierName: string, more = {}) => ({
    ...{ CarrierNum, CarrierName, Phone: "(503)555-0119", IsHidden: false, ...more },
  });
  const all = [
    carrier(7, "Sample Insurance", { City: "Sampletown" }),
    carrier(8, "Sample Insurance", { Phone: "", City: "Demo Falls" }),
    carrier(9, "Sample hidden", { IsHidden: true }),
    carrier(10, "Example Insurance"),
  ] as unknown as Parameters<typeof similarCarriers>[0];
  const typed = { ...newFamily(0, lists).insurances[0], CarrierName: "sample insurance" };
  expect(similarCarriers(all, typed).map(inFull)).toEqual([
    "Sample Insurance, (503)555-0119, Sampletown",
    "Sample Insurance, Demo Falls",
  ]);
  const picked = { CarrierNum: 8, CarrierName: "Sample Insurance", Phone: "" };
  expect(similarCarriers(all, { ...typed, CarrierName: "Sample Insurance", carrier: picked })).toEqual([]);
});
