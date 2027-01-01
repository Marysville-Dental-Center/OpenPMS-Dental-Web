// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up layouts of sheets, one of them in two languages and with a kind of field that no program knows yet.

const field = (SheetFieldDefNum, FieldType, FieldName, more = {}) => ({
  SheetFieldDefNum,
  FieldType,
  FieldName,
  FieldValue: "",
  FontSize: 9,
  FontName: "Microsoft Sans Serif",
  XPos: 50,
  YPos: 50,
  Width: 200,
  Height: 17,
  Language: "",
  ...more,
});
const layout = (SheetDefNum, SheetType, Description, Fields, more = {}) => ({
  SheetDef: {
    SheetDefNum,
    Description,
    SheetType,
    FontSize: 9,
    FontName: "Microsoft Sans Serif",
    Width: 850,
    Height: 1100,
    IsLandscape: false,
    PageCount: 1,
    HasMobileLayout: false,
    DateTCreated: "2026-05-04T09:00:00",
    RevID: 1,
    ...more,
  },
  Fields: Fields.map((one) => ({ ...one, SheetDefNum })),
});

export function makeSheets({ lists, refuse, check, touch }) {
  let next = 9700;
  const all = new Map(
    [
      layout(
        9501,
        "PatientForm",
        "Made-up first visit",
        [
          field(9601, "StaticText", "", { FieldValue: "Welcome", FontSize: 16, FontIsBold: true, Height: 28 }),
          field(9602, "InputField", "FName", { YPos: 120, IsRequired: true, UiLabelMobile: "First name" }),
          field(9606, "StaticText", "", {
            YPos: 180,
            FieldValue: "A made-up sentence that is too long for its place.\nIts second line.\nIts third line.",
          }),
          field(9603, "StaticText", "", { FieldValue: "Bienvenidos", Language: "spa" }),
          field(9604, "InputField", "FName", { Language: "spa" }),
          field(9605, "SomethingNew", "later", { YPos: 260 }),
          field(9607, "Line", "", { XPos: 50, YPos: 240, Width: 700, Height: 0 }),
          field(9608, "SigBox", "", { YPos: 300, Width: 364, Height: 81, UiLabelMobile: "Your signature" }),
        ],
        { HasMobileLayout: true, RevID: 3 },
      ),
      layout(
        9502,
        "ExamSheet",
        "Made-up exam",
        [field(9611, "InputField", "misc", { ReportableName: "Made-up answer" })],
        { DateTCreated: null },
      ),
      layout(9503, "Statement", "Made-up statement", [field(9621, "Grid", "StatementMain")]),
      layout(
        9504,
        "ReferralSlip",
        "Made-up slip",
        [
          field(9651, "Image", "made-up-logo.png", { Width: 120, Height: 60 }),
          field(9652, "Rectangle", "", { XPos: 200, Width: 300, Height: 100 }),
        ],
        { Width: 450, Height: 650, IsLandscape: true },
      ),
      layout(9505, "LabelPatient", "Made-up label", [
        field(9631, "OutputText", "nameFL"),
        field(9632, "OutputText", "address", { YPos: 67 }),
      ]),
      layout(9506, "Consent", "Made-up consent", [field(9641, "SigBox", "")]),
      layout(
        9507,
        "PatientDashboardWidget",
        "Front desk",
        [
          field(9661, "StaticText", "", {
            FieldValue: "[nameLF], [age]",
            FontIsBold: true,
            XPos: 10,
            YPos: 10,
            Width: 380,
          }),
          field(9662, "Special", "toothChart", { XPos: 10, YPos: 40, Width: 380, Height: 285 }),
          field(9663, "Grid", "ApptsGrid", { XPos: 10, YPos: 340, Width: 380, Height: 140 }),
        ],
        { Width: 400, Height: 800 },
      ),
      layout(
        9508,
        "PatientDashboardWidget",
        "Hygiene",
        [field(9671, "StaticText", "", { FieldValue: "[nameLF]", XPos: 10, YPos: 10 })],
        { Width: 400, Height: 800, RevID: 2 },
      ),
    ].map((one) => [one.SheetDef.SheetDefNum, one]),
  );
  Object.defineProperty(lists, "SheetDefs", {
    enumerable: true,
    get: () => [...all.values()].map(({ SheetDef }) => ({ ...SheetDef })),
  });
  Object.defineProperty(lists, "SheetFieldDefs", {
    enumerable: true,
    get: () => [...all.values()].flatMap(({ Fields }) => Fields.map((each) => ({ ...each }))),
  });
  // No list: which layout was saved last, for its version.
  Object.defineProperty(lists, "lastSheetSaved", { writable: true, value: "" });
  lists.Prefs.push(
    { PrefName: "SheetsDefaultStatement", ValueString: "9503" },
    { PrefName: "SheetsDefaultInvoice", ValueString: "9503" },
    { PrefName: "LabelPatientDefaultSheetDefNum", ValueString: "9505" },
  );
  lists.ClinicPrefs ??= [];
  const one = (number) => all.get(number) ?? refuse404();
  const refuse404 = () => {
    throw refuse(404, "not_found", "There is no such layout");
  };
  return {
    "GET /api/v1/sheetdefs/{}/Whole": (_user, _given, number) => structuredClone(one(number)),
    "POST /api/v1/sheetdefs/Save": (
      _user,
      { SheetDefNum, SheetDef, Fields, RevID = 1, IsCopyWithoutDate },
      _n,
      ifMatch,
    ) => {
      if (!SheetDef.Description && !SheetDefNum) throw refuse(422, "required", "A description is needed");
      const before = SheetDefNum ? one(SheetDefNum) : undefined;
      if (before) check(`sheetdefs ${SheetDefNum}`, ifMatch);
      next += 1;
      const number = SheetDefNum ?? next;
      const DateTCreated = IsCopyWithoutDate ? null : "2027-01-12T11:59:00";
      const now = {
        SheetDef: { ...(before?.SheetDef ?? { RevID, DateTCreated }), ...SheetDef, SheetDefNum: number },
        Fields: Fields.map((given) => {
          next += 1;
          const old = before?.Fields.find((each) => each.SheetFieldDefNum === given.SheetFieldDefNum);
          return { SheetFieldDefNum: next, ...old, ...given, SheetDefNum: number };
        }),
      };
      all.set(number, now);
      touch(`sheetdefs ${number}`);
      lists.lastSheetSaved = `sheetdefs ${number}`;
      return structuredClone(now);
    },
    "POST /api/v1/clinicprefs/Set": (_user, { ClinicNum, Items }) => {
      const find = (name) => lists.ClinicPrefs.findIndex((row) => row.ClinicNum === ClinicNum && row.PrefName === name);
      const isOld = ({ PrefName, ValueString, ValueOld }) => {
        const now = lists.ClinicPrefs[find(PrefName)]?.ValueString ?? null;
        return now !== ValueOld && now !== ValueString;
      };
      if (Items.some(isOld)) throw refuse(409, "changed_elsewhere", "Changed by another computer");
      for (const { PrefName, ValueString } of Items) {
        const at = find(PrefName);
        if (at >= 0) lists.ClinicPrefs.splice(at, 1);
        if (ValueString !== null) {
          next += 1;
          lists.ClinicPrefs.push({ ClinicPrefNum: next, ClinicNum, PrefName, ValueString });
        }
      }
      return { Changed: Items };
    },
    /** What the page can't see beforehand: patients are asked to fill the consent. */
    "DELETE /api/v1/sheetdefs/{}": (_user, _given, number, ifMatch) => {
      one(number);
      check(`sheetdefs ${number}`, ifMatch);
      if (number === 9506)
        throw refuse(409, "in_use", "It is in use", { UsedBy: [{ Kind: "SharedDevice", Count: 1 }] });
      all.delete(number);
    },
  };
}
