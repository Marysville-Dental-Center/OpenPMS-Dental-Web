// SPDX-License-Identifier: AGPL-3.0-or-later
// The parts of the page as it is divided now, and its two changes in place. Case numbers are those of docs/pages/family.md, part 8.
import { expect, test } from "vitest";
import type { Schemas } from "../../api/types";
import { changeOf, noWayBack } from "../../app/fields/changes";
import { elsewhere } from "../../app/otherProgram";
import { missingIn } from "../../app/rights";
import type { Blocked } from "../../ui/Button";
import { cardActions } from "./card-actions";
import { coverageCards, discountCard, pendingCards } from "./coverage";
import { divide, inTwo } from "./information";
import { recallLines, referralLines, spokenInterval } from "./lines";
import { type MemberActionName, memberActions, memberCards } from "./member-cards";
import { patientRows } from "./patient-rows";
import { checkPayorType, payorTypeRows, sameStart } from "./payor-types";
import { familyOf, listsOf, person } from "./testing";

const today = "2027-03-10";
type Answer = Schemas["FamilyModule"];

const granted = [{ PermType: "PatientEdit" }] as Schemas["AuthPermission"][];
const may = (permission: Parameters<typeof missingIn>[1]) => missingIn(granted, permission);
const mayNot = (permission: Parameters<typeof missingIn>[1]) => missingIn([], permission);

/** What one reads beside an entry of a member's menu. */
function said(answer: Answer, PatNum: number, name: MemberActionName, missing = may) {
  const card = memberCards(answer, listsOf(), today).find((one) => one.PatNum === PatNum);
  const action = card && memberActions(card, answer, missing).find((one) => one.name === name);
  return action?.needs ?? action?.why;
}

test("a card for each member, the guarantor first, with one line about the person (1, 8)", () => {
  const answer = familyOf({
    Family: {
      Guarantor: 912,
      SuperFamily: null,
      Members: [
        person(913, "Ben", { Gender: "Male", Position: "Child" }),
        person(912, "Anna", { Gender: "Female", Position: "Married" }),
      ],
    },
    MemberFacts: [
      { PatNum: 912, AgeYears: 46, AgeMonths: 10, IsMerged: false },
      { PatNum: 913, AgeYears: 7, AgeMonths: 3, IsMerged: false },
    ],
  });
  expect(memberCards(answer, listsOf(), today).map((card) => [card.fullName, card.line, card.isGuarantor])).toEqual([
    ["Anna Sample", "46 years · Female · Married · Patient", true],
    ["Ben Sample", "7y 3m · Male · Child · Patient", false],
  ]);
});

test("the menu of a member says beside each entry why it can't be done (23)", () => {
  const answer = familyOf();
  expect(said(answer, 912, "Set Guarantor")).toBe("Anna is the guarantor already.");
  expect(said(answer, 912, "Move to another family")).toBe("Make another member the guarantor first.");
  expect(said(answer, 912, "Delete")).toBe("Make another member the guarantor first.");
  expect(said(answer, 912, "Edit patient")).toBeUndefined();
  for (const name of ["Set Guarantor", "Move to another family", "Delete"] as const)
    expect(said(answer, 913, name)).toBeUndefined();
});

test("a guarantor who is alone, or only with members who were merged, can be moved", () => {
  const alone = familyOf({}, [person(912, "Anna")]);
  expect(said(alone, 912, "Move to another family")).toBeUndefined();
  expect(said(alone, 912, "Delete")).toBeUndefined();
  const merged = familyOf({
    MemberFacts: [912, 913, 914].map((PatNum) => ({ PatNum, AgeYears: 9, AgeMonths: 0, IsMerged: PatNum !== 912 })),
  });
  expect(said(merged, 912, "Move to another family")).toBeUndefined();
  expect(said(merged, 912, "Delete")).toBe("Make another member the guarantor first.");
});

test("the head of a super family with others can't be moved", () => {
  const row = (PatNum: number) => ({ ...person(PatNum, "Otto"), Guarantor: PatNum, IsMerged: false }) as never;
  const head = familyOf({ SuperFamilyMembers: [row(912), row(916)] }, [person(912, "Anna")]);
  head.Family.SuperFamily = 912;
  expect(said(head, 912, "Move to another family")).toBe("Remove all other members from the super family first.");
  expect(said({ ...head, SuperFamilyMembers: [row(912)] }, 912, "Move to another family")).toBeUndefined();
});

test("without PatientEdit every entry names the permission, before any other reason (34)", () => {
  const needs = missingIn([], "PatientEdit").needs;
  expect(needs).toBeTruthy();
  expect(said(familyOf(), 912, "Set Guarantor", mayNot)).toBe(needs);
  expect(said(familyOf(), 913, "Delete", mayNot)).toBe(needs);
});

test("patient information is divided, and what is empty is not lost", () => {
  const names = ["Last", "Middle", "Address", "Address2", "City", "State", "Zip", "Hm Phone", "Referrals", "PatFields"];
  const lists = listsOf({
    DisplayFields: names.map(
      (InternalName, ItemOrder) =>
        ({ InternalName, ItemOrder, Category: "PatientInformation", Description: "" }) as const,
    ),
    Referrals: [
      { ReferralNum: 1, LName: "Model", FName: "Carla" },
      { ReferralNum: 2, LName: "Pattern", FName: "Dan" },
    ],
    PatFieldDefs: [{ PatFieldDefNum: 5, FieldName: "Parking", FieldType: "Text", ItemOrder: 0 }],
  });
  const anna = person(912, "Anna", { Address: "12 Example Street", City: "Sampletown", State: "OR", Zip: "97000" });
  const answer = familyOf(
    {
      RefAttaches: [
        { RefAttachNum: 1, ReferralNum: 1, RefType: "RefFrom" },
        { RefAttachNum: 2, ReferralNum: 2, RefType: "RefTo" },
      ],
    },
    [anna],
  );
  const rows = patientRows(answer, anna, lists);
  const parts = divide(rows);
  const words = (part: keyof typeof parts) => parts[part].map((row) => `${row.label}: ${row.value}`);
  expect(words("contact")).toEqual([
    "Address: 12 Example Street",
    "City, State, Zip: Sampletown, OR 97000",
    "Hm Phone: (503)555-0100",
  ]);
  expect(words("rest")).toEqual(["Patient Num: 912", "Last: Sample", "Middle: ", "Referrals: 2, above", "Address2: "]);
  expect(words("fields")).toEqual(["Parking: "]);
  const [first, second] = inTwo(parts.rest).map((half) => half.map((row) => row.label));
  expect(first).toEqual(["Patient Num", "Last"]);
  expect(second).toEqual(["Middle", "Referrals", "Address2"]);
});

test("a coverage in short: what is left is the API's number, and a medical plan isn't counted among the dental ones", () => {
  const item = (Ordinal: number, more: Partial<Schemas["PatPlanSummaryItem"]> = {}) => ({
    PatPlan: { PatPlanNum: Ordinal, Ordinal, Relationship: "LifePartner" as const, PatID: "" },
    InsSub: { SubscriberID: "SI-004417" },
    InsPlan: { GroupName: "Sample PPO", GroupNum: "1001" },
    Carrier: { CarrierName: "Sample Insurance" },
    Subscriber: { PatNum: 912, LName: "Demo", FName: "Jon", MiddleI: "", Preferred: "" },
    IsTerminated: false,
    ...more,
  });
  const cards = coverageCards([
    item(3),
    item(1, { AnnualMax: 1500, Remaining: 1177.4, RemainingAfterPending: 1050 }),
    item(2, { InsPlan: { IsMedical: true }, AnnualMax: 1000, Remaining: 10, RemainingAfterPending: -20 }),
  ]);
  expect(cards.map((card) => [card.marks, card.title, card.left])).toEqual([
    [["Primary"], "Sample PPO", { text: "$1,050 of $1,500 left", used: expect.closeTo(0.3) }],
    [["Medical"], "Sample Insurance", { text: "-$20 of $1,000 left", used: 1 }],
    [["Secondary"], "Sample PPO", undefined],
  ]);
  expect(cards[0]?.rows).toEqual([
    { label: "Subscriber", value: "Jon Demo" },
    { label: "Subscriber ID", value: "SI-004417" },
    { label: "Rel'ship to Sub", value: "Life Partner" },
    { label: "Group Number", value: "1001" },
  ]);
});

test("recall in short: the interval in words, the due day, and whether there is an appointment (3)", () => {
  const lists = listsOf({ RecallTypes: [{ RecallTypeNum: 1, Description: "Prophy" }] });
  const recall = { RecallNum: 7, PatNum: 912, RecallTypeNum: 1, RecallInterval: { Months: 6 } };
  const line = (more: Schemas["Recall"]) =>
    recallLines(familyOf({ Recalls: [{ ...recall, ...more }] }), lists, today)[0];
  expect(line({ DateDue: "2027-03-09", DateScheduled: "2027-04-14" })).toMatchObject({
    type: "Prophy",
    every: "6 months",
    due: "03/09/2027",
    isOverdue: true,
    scheduled: "Scheduled 04/14/2027",
  });
  expect(line({ DateDue: "2027-03-10" })).toMatchObject({ isOverdue: false, scheduled: "Not scheduled" });
  expect(spokenInterval({ Years: 1, Days: 1 })).toBe("1 year 1 day");
  expect(recallLines(familyOf({ Recalls: [{ ...recall, PatNum: 913 }] }), lists, today)).toEqual([]);
});

test("referrals in the patient's order, with the status only of one to whom the patient was referred", () => {
  const lists = listsOf({
    Referrals: [
      { ReferralNum: 1, LName: "Model", FName: "Carla" },
      { ReferralNum: 2, LName: "Pattern", FName: "Dan", Title: "DMD", Telephone: "5035550110" },
    ],
  });
  const RefAttaches: Schemas["RefAttach"][] = [
    { RefAttachNum: 2, ReferralNum: 2, RefType: "RefTo", RefToStatus: "InTreatment", ItemOrder: 2 },
    { RefAttachNum: 1, ReferralNum: 1, RefType: "RefFrom", RefToStatus: "Scheduled", ItemOrder: 1 },
  ];
  expect(referralLines(familyOf({ RefAttaches }), lists)).toEqual([
    { RefAttachNum: 1, name: "Carla Model", kind: "Referred From", status: "", about: "" },
    { RefAttachNum: 2, name: "Dan Pattern, DMD", kind: "Referred To", status: "In Treatment", about: "(503)555-0110" },
  ]);
});

const def = (FieldType: "Text" | "PickList" | "Date" | "Checkbox" | "Currency") =>
  ({ PatFieldDefNum: 5, FieldName: "Parking", FieldType }) as const;
const change = (type: Parameters<typeof def>[0], typed: string, before?: string, lists = listsOf()) => {
  const stored = before === undefined ? undefined : { PatFieldNum: 31, FieldValue: before };
  return changeOf(def(type), { PatNum: 912, stored, typed }, lists.all("PatFieldPickItems"), today);
};

test("a patient field: made, changed, emptied, and nothing when it was new and stays empty (31)", () => {
  expect(change("Text", "Level 2")).toEqual({
    kind: "create",
    body: { PatNum: 912, FieldName: "Parking", FieldValue: "Level 2" },
  });
  expect(change("Text", "Level 3", "Level 2")).toEqual({
    kind: "update",
    PatFieldNum: 31,
    body: { FieldValue: "Level 3" },
  });
  expect(change("Text", "", "Level 2")).toEqual({ kind: "delete", PatFieldNum: 31 });
  expect(change("Text", "")).toEqual({ kind: "none" });
  expect(change("Text", "Level 2", "Level 2")).toEqual({ kind: "none" });
});

test("a date, an amount and a box are stored as the Windows app stores them", () => {
  expect(change("Date", "4/2/19")).toMatchObject({ body: { FieldValue: "04/02/2019" } });
  expect(change("Date", "soon")).toEqual({ kind: "fault", fault: "Invalid date" });
  expect(change("Currency", "$1,240.5")).toMatchObject({ body: { FieldValue: "1240.50" } });
  expect(change("Currency", "much")).toEqual({ kind: "fault", fault: "Invalid currency" });
  expect(change("Currency", "25", "25")).toEqual({ kind: "none" });
  expect(change("Checkbox", "1")).toMatchObject({ kind: "create", body: { FieldValue: "1" } });
  expect(change("Checkbox", "", "1")).toEqual({ kind: "delete", PatFieldNum: 31 });
});

test("leaving a pick item that is hidden asks first, also by Clear (32)", () => {
  const items = ["Friday", "Monday"].map((Name, ItemOrder) => ({
    PatFieldPickItemNum: ItemOrder + 1,
    PatFieldDefNum: 5,
    Name,
    ItemOrder,
    IsHidden: Name === "Friday",
  }));
  const lists = listsOf({ PatFieldPickItems: items });
  expect(change("PickList", "Monday", "Friday", lists)).toMatchObject({ kind: "update", asks: noWayBack });
  expect(change("PickList", "", "Friday", lists)).toMatchObject({ kind: "delete", asks: noWayBack });
  expect(change("PickList", "Friday", "Monday", lists)).not.toHaveProperty("asks");
});

const types: Schemas["PayorType"][] = [
  { PayorTypeNum: 2, DateStart: "2024-01-01", SopCode: "EX001" },
  { PayorTypeNum: 1, DateStart: "2019-04-02", SopCode: "EX002" },
];

test("payor types: the newest first, each ends where the next begins", () => {
  const lists = listsOf({ Sops: [{ SopCode: "EX001", Description: "Private insurance" }] });
  expect(payorTypeRows(types, lists).map((row) => [row.description, row.start, row.end])).toEqual([
    ["Private insurance", "01/01/2024", "Current"],
    ["", "04/02/2019", "01/01/2024"],
  ]);
});

test("a payor type is checked in the order of the Windows app (33)", () => {
  const check = (start: string, SopCode = "EX001", PayorTypeNum?: number) =>
    checkPayorType({ start, SopCode, Note: "", ...(PayorTypeNum && { PayorTypeNum }) }, types, today);
  expect(check("x", "")).toEqual({ fault: "Please fix data entry errors first." });
  expect(check("", "")).toEqual({ fault: "Please enter a date." });
  expect(check("01/01/2024", "")).toEqual({ fault: "Please select an Sop Code." });
  expect(check("01/01/2024")).toEqual({ fault: sameStart });
  expect(check("01/01/2024", "EX001", 2)).toEqual({ body: { DateStart: "2024-01-01", SopCode: "EX001", Note: "" } });
});

const names = (actions: readonly ({ name: string } & Blocked)[]) =>
  actions.map(({ name, needs, why }) => [name, needs ?? why].filter(Boolean).join(": "));
const cards = (more: Partial<Answer> = {}, missing = may, isElsewhere = false, isFamilyElsewhere = false) =>
  cardActions(familyOf(more), { missing, isElsewhere, isFamilyElsewhere });

test("without the permission a button goes under ... and names it there (34)", () => {
  const needs = missingIn([], "PatientEdit").needs;
  expect(names(cards().page.buttons)).toEqual(["Communication", "Edit patient"]);
  expect(names(cards().page.menu)).toEqual([]);
  expect(names(cards({}, mayNot).page.buttons)).toEqual(["Communication"]);
  expect(names(cards({}, mayNot).page.menu)).toEqual([`Edit patient: ${needs}`]);
  expect(names(cards({}, mayNot).members.menu)).toEqual([`Add: ${needs}`]);
});

test("only Disband names a permission when that one is missing (35)", () => {
  const answer = { Family: { Guarantor: 912, SuperFamily: 916, Members: [person(912, "Anna")] } };
  const { needs } = missingIn([], "SuperFamilyDisband");
  expect(names(cards(answer)["super family"].menu)).toEqual(["Remove", `Disband: ${needs}`]);
});

test("another reason leaves an action where it is: a discount plan, no super family, another program (22, 36)", () => {
  expect(names(cards({ DiscountPlanSub: {} }).insurance.buttons)).toEqual([
    "Add insurance: Cannot add insurance if patient has a discount plan.",
  ]);
  expect(names(cards().insurance.menu)).toEqual([
    "Plans for Family",
    "Discount Plan",
    "Drop Discount Plan: This patient has no discount plan.",
  ]);
  expect(names(cards()["super family"].menu)[0]).toBe("Remove: This patient is in no super family.");
  expect(names(cards({}, may, true).members.buttons)).toEqual([`Add: ${elsewhere}`]);
  expect(names(cards({}, may, true).clones.buttons)).toEqual([`Add: ${elsewhere}`]);
  const answer = familyOf();
  const ben = memberCards(answer, listsOf(), today).find((card) => card.PatNum === 913);
  expect(ben && names(memberActions(ben, answer, may, { isElsewhere: true })).at(-1)).toBe(`Delete: ${elsewhere}`);
});

test("where the other program has the families too, nobody moves, and no super family, insurance or payor type changes", () => {
  const mayAll: typeof may = (permission) => missingIn([{ PermType: permission }], permission);
  const more = {
    DiscountPlanSub: {},
    Family: { Guarantor: 912, SuperFamily: 916, Members: familyOf().Family.Members },
  };
  const { page, insurance, "payor types": payors, "super family": superFamily } = cards(more, mayAll, true, true);
  expect(names([...superFamily.buttons, ...superFamily.menu])).toEqual([
    `Add: ${elsewhere}`,
    `Remove: ${elsewhere}`,
    `Disband: ${elsewhere}`,
  ]);
  expect(names(insurance.buttons)).toEqual([`Add insurance: ${elsewhere}`]);
  expect(names(payors.buttons)).toEqual([`Add: ${elsewhere}`]);
  expect(names(insurance.menu)).toEqual([
    "Plans for Family",
    `Discount Plan: ${elsewhere}`,
    `Drop Discount Plan: ${elsewhere}`,
  ]);
  // The patient's own data are changed in the Chart too, in the Windows app.
  expect(names(page.buttons)).toEqual(["Communication", "Edit patient"]);
  const answer = familyOf();
  const ben = memberCards(answer, listsOf(), today).find((card) => card.PatNum === 913);
  const all = { isElsewhere: true, isFamilyElsewhere: true };
  expect(ben && names(memberActions(ben, answer, may, all))).toEqual([
    "Edit patient",
    "Family relationships",
    `Set Guarantor: ${elsewhere}`,
    `Move to another family: ${elsewhere}`,
    `Delete: ${elsewhere}`,
  ]);
  // In full mode the Windows app has its whole module, and there they move.
  expect(names(cards(more, may, true)["super family"].buttons)).toEqual(["Add"]);
});

test("insurance that waits, and a discount plan that has ended, are cards too; an empty row stays empty (1)", () => {
  const waiting = { InsPendingNum: 4, PatNum: 912, PatNumSubscriber: 912, CarrierName: "Sample Insurance" };
  const [pending] = pendingCards(familyOf({ InsPendings: [waiting] as NonNullable<Answer["InsPendings"]> }));
  expect(pending).toMatchObject({ title: "Sample Insurance", about: "", marks: ["Pending"] });
  expect(pendingCards(familyOf())).toEqual([]);

  const sub = (DateTerm: string) =>
    familyOf({
      DiscountPlanSub: { DiscountSubNum: 1, DiscountPlanNum: 2, PatNum: 912, DateTerm },
      DiscountPlan: { DiscountPlanNum: 2, Description: "Sample Discount" },
    });
  expect(discountCard(sub("2027-03-09"), listsOf(), today)[0]).toMatchObject({
    title: "Sample Discount",
    marks: ["Discount Plan", "Ended"],
  });
  expect(discountCard(sub("2027-03-10"), listsOf(), today)[0]?.marks).toEqual(["Discount Plan"]);
  expect(discountCard(familyOf(), listsOf(), today)).toEqual([]);
});

test("patients come from another program when its messages say so", () => {
  const sends = (
    ShowDemographics: "Show" | "ChangeAndAdd",
    IsEnabled = true,
    InternalType: "HL7v2_6" | "MedLabv2_3" = "HL7v2_6",
  ) => listsOf({ HL7Defs: [{ HL7DefNum: 1, IsEnabled, InternalType, ShowDemographics }] }).isElsewhere;
  expect(sends("Show")).toBe(true);
  expect(sends("ChangeAndAdd")).toBe(false);
  expect(sends("Show", false)).toBe(false);
  // Results of a laboratory come that way too, and no patients.
  expect(sends("Show", true, "MedLabv2_3")).toBe(false);
  expect(listsOf().isElsewhere).toBe(false);
});

test("in tight mode of eClinicalWorks nobody is added, deleted or cloned here", () => {
  const works = (PropertyValue: string) =>
    listsOf({
      Programs: [{ ProgramNum: 4, ProgName: "eClinicalWorks", Enabled: true }],
      ProgramProperties: [{ ProgramNum: 4, PropertyDesc: "eClinicalWorksMode", PropertyValue }],
    }).isElsewhere;
  expect([works("0"), works("1"), works("2")]).toEqual([true, false, true]);
});
