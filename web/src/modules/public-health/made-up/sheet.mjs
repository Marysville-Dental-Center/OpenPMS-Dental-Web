// SPDX-License-Identifier: AGPL-3.0-or-later
// A made-up sheet of a screening, smaller than the built-in one: three lists, the two charts for sealants, and two things that are done.
const empty = "0;d,m,ling;d,m,ling;,,;,,;,,;,,;m,d,ling;m,d,ling;m,d,buc;m,d,buc;,,;,,;,,;,,;d,m,buc;d,m,buc";

export function screeningSheet({ PatNum = null, ScreenGroupNum, ProvNum }, today) {
  const field = (FieldType, XPos, YPos, Width, Height, more) => ({
    FieldType,
    FieldName: "",
    FieldValue: "",
    FontSize: 10,
    FontName: "Arial",
    FontIsBold: false,
    XPos,
    YPos,
    Width,
    Height,
    GrowthBehavior: "None",
    RadioButtonValue: "",
    RadioButtonGroup: "",
    IsRequired: false,
    TabOrder: 0,
    ReportableName: "",
    TextAlign: "Left",
    IsLocked: false,
    ItemColor: -16777216,
    ...more,
  });
  const words = (x, y, FieldValue, more) => field("StaticText", x, y, 200, 18, { FieldValue, ...more });
  const list = (x, y, FieldName, choices, chosen = "") => [
    words(x, y, FieldName),
    field("ComboBox", x + 110, y, 150, 18, {
      FieldName,
      ReportableName: FieldName,
      FieldValue: `${chosen};${choices.join("|")}`,
    }),
  ];
  const tick = (x, y, FieldName, text) => [
    field("CheckBox", x, y, 13, 13, { FieldName, ReportableName: text }),
    words(x + 20, y, text),
  ];
  const Fields = [
    words(60, 40, "School screening", { FontSize: 16, FontIsBold: true, Height: 28, Width: 400 }),
    ...list(60, 90, "Gender", ["Unknown", "Male", "Female"], "Female"),
    ...list(420, 90, "Race/Ethnicity", ["Unknown", "Asian", "White"]),
    ...list(60, 125, "Urgency", ["Unknown", "NoProblems", "NeedsCare", "Urgent"], "NoProblems"),
    words(60, 170, "Sealants needed", { FontIsBold: true }),
    field("ScreenChart", 60, 195, 731, 128, { FieldName: "ChartSealantTreatment", FieldValue: empty }),
    words(60, 360, "Sealants placed", { FontIsBold: true }),
    field("ScreenChart", 60, 385, 731, 128, { FieldName: "ChartSealantComplete", FieldValue: empty }),
    ...tick(60, 550, "FluorideProc", "Fluoride varnish"),
    ...tick(300, 550, "AssessmentProc", "Assessment"),
    ...Object.entries({ ScreenGroupNum, ProvNum }).map(([FieldName, value]) =>
      field("Parameter", 0, 0, 0, 0, { FieldName, FieldValue: String(value ?? "") }),
    ),
  ];
  return {
    Sheet: {
      SheetType: "Screening",
      PatNum,
      DateTimeSheet: `${today}T09:00:00-08:00`,
      FontSize: 10,
      FontName: "Arial",
      Width: 850,
      Height: 1100,
      IsLandscape: false,
      InternalNote: "",
      Description: "Screening",
      ShowInTerminal: 0,
      IsWebForm: false,
      IsMultiPage: false,
      IsDeleted: false,
      SheetDefNum: null,
      HasMobileLayout: false,
      RevID: 1,
    },
    Fields,
    Grids: [],
  };
}
