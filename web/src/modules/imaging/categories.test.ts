// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import { fileKindOf, type ImageRow, keyOf, kindOf } from "./answers";
import { categoriesOf, categoryForNew, type Lists, listsOf } from "./categories";
import { teethWords } from "./teeth";

const lists: Lists = {
  categories: [
    { DefNum: 1, ItemName: "Hidden and used", ItemValue: "", IsHidden: true },
    { DefNum: 2, ItemName: "X-rays", ItemValue: "XM", IsHidden: false },
    { DefNum: 3, ItemName: "Hidden and empty", ItemValue: "", IsHidden: true },
    { DefNum: 4, ItemName: "Empty", ItemValue: "", IsHidden: false },
  ],
  isNewestFirst: false,
  toothNumbers: 0,
  hasTeeth: true,
  opened: new Set(),
  width: null,
  usual: 0,
  forCamera: 0,
  hasPdfWindow: false,
};
const row = (number: number, day: string, DocCategory: number | null, more: Partial<ImageRow> = {}): ImageRow => ({
  DocNum: number,
  DocCategory,
  Description: "",
  DateCreated: day && `${day}T10:00:00-08:00`,
  ...more,
});
const mount = (MountNum: number, day: string, DocCategory: number): ImageRow => ({
  MountNum,
  DocCategory,
  Description: "",
  DateCreated: `${day}T08:00:00-08:00`,
});
const rows = [
  row(9, "2026-02-01", 2, { DateCreated: "2026-02-01T07:00:00-08:00" }),
  mount(1, "2026-02-01", 2),
  row(3, "2026-02-01", 2),
  row(5, "2026-01-01", 2),
  row(6, "2026-03-01", 1),
];
const named = (found: ReturnType<typeof categoriesOf>) => found.map((one) => [one.name, one.rows.map(keyOf)]);

test("categories keep the setup's order; a hidden one shows only with something in it", () => {
  expect(named(categoriesOf(rows, lists))).toEqual([
    ["Hidden and used (hidden)", ["document 6"]],
    // By day without the time, documents before mounts, then by number.
    ["X-rays", ["document 5", "document 3", "document 9", "mount 1"]],
    ["Empty", []],
  ]);
  expect(categoriesOf(rows, lists).map((one) => one.hasPictures)).toEqual([false, true, false]);
});

test("the newest first turns only the days around", () => {
  const found = categoriesOf(rows, { ...lists, isNewestFirst: true });
  expect(found[1]?.rows.map(keyOf)).toEqual(["document 3", "document 9", "mount 1", "document 5"]);
});

test("nothing is lost for want of a category", () => {
  const strays = [row(1, "2026-01-01", 77), row(2, "2026-01-02", null)];
  expect(named(categoriesOf(strays, lists))[0]).toEqual(["X-rays", ["document 1", "document 2"]]);
  expect(named(categoriesOf(strays, { ...lists, categories: [] }))).toEqual([
    ["Without a category", ["document 1", "document 2"]],
  ]);
});

test("reads what it needs of the lists, in any order", () => {
  const definition = { Category: "ImageCats", ItemValue: "", ItemColor: 0, IsHidden: false, Supp: "" } as const;
  const own = { UserOdPrefNum: 1, UserNum: 1, Fkey: 0, ValueString: "", ClinicNum: 0 };
  const found = listsOf({
    UserOdPrefs: [
      { ...own, FkeyType: "ImageCategoryExpanded", Fkey: 4 },
      { ...own, FkeyType: "ClinicLast", Fkey: 2 },
      { ...own, FkeyType: "ImageSelectorWidth", ValueString: "260" },
    ],
    Prefs: [
      { PrefNum: 1, PrefName: "ImagingOrderDescending", ValueString: "1", Comments: "" },
      { PrefNum: 2, PrefName: "UseInternationalToothNumbers", ValueString: "1", Comments: "" },
    ],
    Defs: [
      { ...definition, DefNum: 4, ItemOrder: 1, ItemName: "B" },
      { ...definition, DefNum: 2, ItemOrder: 0, ItemName: "A" },
      { ...definition, DefNum: 3, ItemOrder: 0, ItemName: "C", Category: "BillingTypes" },
    ],
  });
  expect(found.categories.map((one) => one.ItemName)).toEqual(["A", "B"]);
  expect([...found.opened]).toEqual([4]);
  expect([found.isNewestFirst, found.toothNumbers, found.width]).toEqual([true, 1, 260]);
});

test("the file's ending says what opens", () => {
  const kinds = ["a.DCM", "a.jpeg", "a.pdf", "a.mp4", "a.docx", ""].map((FileName) => fileKindOf({ FileName }));
  expect(kinds).toEqual(["picture", "picture", "pdf", "video", "other", "none"]);
  expect(fileKindOf({ FileName: "1234", ImgType: "Radiograph" })).toBe("picture");
  expect(kindOf(row(1, "", 2, { FileName: "a.docx", ImgType: "File" }))).toBe("DOCX file");
});

test("teeth are named as the practice does", () => {
  expect(teethWords("3", 0)).toBe("Tooth: 3");
  expect(teethWords("3,19, A", 0)).toBe("Teeth: 3, 19, A");
  expect(teethWords("3,19", 1)).toBe("Teeth: 16, 36");
  expect(teethWords("3", 3)).toBe("Tooth: 6 (3)");
  expect(teethWords("", 0)).toBe("");
});

test("something new goes where one is, else to the practice's usual category, else to the first", () => {
  const into = (now: number | undefined, usual = 0) => categoryForNew(now, { ...lists, usual })?.ItemName;
  expect(into(4)).toBe("Empty");
  expect(into(1, 4)).toBe("Empty");
  expect(into(undefined, 3)).toBe("X-rays");
  expect(into(0)).toBe("X-rays");
  expect(categoryForNew(1, { ...lists, categories: [] })).toBeUndefined();
});
