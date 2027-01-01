// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { addressLines, cardSheets, labelSheets, type Piece } from "../../../app/post/post";
import { cardsFor } from "../confirm/usePost";
import { type MailLists, type One, piecesFor } from "../recall/mail";

const street = { Address: "1 Example Street", Address2: "", City: "Sampletown", State: "OR", Zip: "97000" };
const prefs = (values: Record<string, string>) =>
  Object.entries({
    PracticeTitle: "Sample Dental",
    PracticePhone: "5035550100",
    PracticeCity: "Sampletown",
    EasyNoClinics: "1",
    ...values,
  }).map(([PrefName, ValueString]) => ({ PrefName, ValueString }));
const lists = (values: Record<string, string> = {}, more: object = {}) =>
  ({ Prefs: prefs(values), Clinics: [], Providers: [], LanguagePats: [], ...more }) as unknown as MailLists;
const piece = (key: number, more: Partial<Piece> = {}): Piece => ({
  key: String(key),
  name: `Name${key} Sample`,
  address: street,
  ClinicNum: null,
  body: "It is time.",
  ...more,
});
const spots = (sheets: ReturnType<typeof labelSheets>) =>
  sheets.map(({ Fields }) => Fields.map(({ XPos, YPos }) => [XPos, YPos]));

test("labels: three beside each other, and used ones stay free on the first sheet only", () => {
  const pieces = Array.from({ length: 31 }, (_, at) => piece(at));
  const sheets = labelSheets(pieces, 2, 63);
  expect(sheets.map(({ Fields }) => Fields.length)).toEqual([28, 3]);
  expect(spots(sheets)[0]?.slice(0, 2)).toEqual([
    [600, 63],
    [50, 163],
  ]);
  expect(spots(sheets)[1]?.[0]).toEqual([50, 63]);
  expect(sheets[0]?.Fields[0]?.FieldValue).toBe("Name0 Sample\n1 Example Street\nSampletown, OR 97000");
  expect(labelSheets([], 5, 63)).toEqual([]);
});

test("postcards: one on a paper of its own, three or four on a sheet, moved as the practice has set it", () => {
  const four = Array.from({ length: 5 }, (_, at) => piece(at));
  const at = (perSheet: number, values = {}) =>
    cardSheets(four, perSheet, lists(values)).map(({ Sheet, Fields }) => [
      Sheet.Width,
      Sheet.Height,
      Boolean(Sheet.IsLandscape),
      Fields.filter((one) => one.FieldValue?.startsWith("It is")).map(({ XPos, YPos }) => `${XPos},${YPos}`),
    ]);
  expect(at(1)).toHaveLength(5);
  expect(at(1)[0]).toEqual([500, 700, true, ["45,180"]]);
  expect(at(3)).toEqual([
    [850, 1100, false, ["45,180", "45,546", "45,912"]],
    [850, 1100, false, ["45,180", "45,546"]],
  ]);
  expect(at(4)[0]).toEqual([850, 1100, true, ["45,180", "595,180", "45,605", "595,605"]]);
  expect(at(4, { RecallAdjustRight: "0.1", RecallAdjustDown: "-0.05" })[1]?.[3]).toEqual(["55,175"]);
});

test("the sender stands on a card only where the practice wants it", () => {
  const words = (values: Record<string, string>) =>
    cardSheets([piece(1)], 3, lists(values))[0]?.Fields.map((one) => one.FieldValue);
  expect(words({})).toEqual(["It is time.", "Name1 Sample\n1 Example Street\nSampletown, OR 97000"]);
  expect(words({ RecallCardsShowReturnAdd: "1" })?.slice(0, 2)).toEqual(["Sample Dental", "Sampletown\n(503)555-0100"]);
});

test("an address leaves no comma behind where a part is missing", () => {
  expect(addressLines({ ...street, State: "", Zip: "" })).toEqual(["1 Example Street", "Sampletown"]);
  expect(addressLines({ ...street, City: "", Address2: "Apt. 4" })).toEqual(["1 Example Street", "Apt. 4", "OR 97000"]);
});

const at = (more: object = {}) => ({ ...street, ClinicNum: null, Language: "", ...more });
const person = (key: number, more: Partial<One> = {}): One => ({
  key,
  PatNum: 900 + key,
  Guarantor: 901,
  FName: `Name${key}`,
  MiddleI: "",
  LName: "Sample",
  Preferred: "",
  Email: "",
  GuarantorEmail: "",
  GuarantorLName: "Demo",
  DateDue: "2027-02-03",
  count: 0,
  status: null,
  isScheduled: false,
  ClinicNum: null,
  own: at(),
  guarantor: at({ Address: "2 Family Road" }),
  ...more,
});
const texts = {
  RecallPostcardMessage: "First [NameF] [DueDate]",
  RecallPostcardMessage3: "Third [NameF]",
  RecallPostcardFamMsg2: "Second: [FamilyList]",
  ReactivationPostcardMessage: "Back, [NameF]",
};

test("recall cards: each reminder has its own text, and a family gets one card at the guarantor's address", () => {
  const two = [person(1, { count: 1 }), person(2), person(3, { Guarantor: 903, count: 5 })];
  const alone = piecesFor(true, [two[1] as One, two[2] as One], false, lists(texts)).pieces;
  expect(alone.map((one) => one.body)).toEqual(["First Name2 2/3/2027", "Third Name3"]);
  const [family, single] = piecesFor(true, two, true, lists(texts)).pieces;
  expect(family).toMatchObject({ name: "Demo Household", address: { Address: "2 Family Road" } });
  expect(family?.body).toBe("Second: Name1:  2/3/2027\r\nName2:  2/3/2027");
  expect(family?.rows).toHaveLength(2);
  // One of a family alone has the address of their own.
  expect(single).toMatchObject({ name: "Name3 Sample", address: { Address: "1 Example Street" } });
  expect(piecesFor(false, [two[1] as One], false, lists(texts)).pieces[0]?.body).toBe("Back, Name2");
});

test("who has no address is said and gets nothing; a card is in the patient's language where the practice has it", () => {
  const nowhere = person(4, { own: at({ Address: " " }) });
  const spanish = person(5, { own: at({ Language: "spa" }) });
  const LanguagePats = [{ PrefName: "RecallPostcardMessage", Language: "spa", Translation: "Hola [NameF]" }];
  const { pieces, left } = piecesFor(true, [nowhere, spanish], false, lists(texts, { LanguagePats }));
  expect(left).toEqual([{ key: "4", name: "Name4 Sample", why: "No address" }]);
  expect(pieces.map((one) => one.body)).toEqual(["Hola Name5"]);
});

test("confirmation cards: one for a family with all its visits, and its commlog at the last of them", () => {
  const who = (PatNum: number, more = {}) =>
    ({
      PatNum,
      Guarantor: 901,
      LName: "Demo",
      FName: `Name${PatNum}`,
      MiddleI: "",
      Preferred: "",
      ClinicNum: null,
      ...street,
      ...more,
    }) as never;
  const visit = (AptNum: number, PatNum: number) =>
    ({
      AptNum,
      PatNum,
      AptDateTime: "2027-02-03T09:00:00",
      DateTimeAskedToArrive: null,
      ClinicNum: null,
      ProvNum: 1,
    }) as never;
  const people = new Map<number, never>([
    [901, who(901, { Address: "2 Family Road" })],
    [902, who(902)],
  ]);
  const own = lists({
    ConfirmPostcardMessage: "[NameF] at [time]",
    ConfirmPostcardFamMessage: "All:\n[FamilyApptList]",
  });
  const rows = [visit(1, 901), visit(2, 902)];
  const [family, ...others] = cardsFor(rows, (one) => people.get(one), true, own).pieces;
  expect(others).toHaveLength(0);
  expect(family).toMatchObject({ name: "Demo Household", address: { Address: "2 Family Road" }, log: { PatNum: 902 } });
  expect(family?.body).toContain("Name901");
  expect(family?.body).toContain("Name902");
  expect(family?.log.Note).toContain("Confirmation postcard printed for Demo, Name902");
  expect(cardsFor(rows, (one) => people.get(one), false, own).pieces.map((one) => one.body)).toEqual([
    "Name901 at 9:00 AM",
    "Name902 at 9:00 AM",
  ]);
});
