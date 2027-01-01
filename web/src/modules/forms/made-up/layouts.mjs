// SPDX-License-Identifier: AGPL-3.0-or-later
// Three invented layouts of sheets, with the place of each field on a letter page (100 to the inch).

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
  DateTimeSig: null,
  CanElectronicallySign: false,
  IsSigProvRestricted: false,
  UserSigned: null,
  ...more,
});
const words = (x, y, width, FieldValue, more) => field("StaticText", x, y, width, 17, { FieldValue, ...more });
const line = (x, y, width) => field("Line", x, y, width, 0);
let order = 0;
/** What one types in, with its line below. */
const input = (x, y, width, FieldName, more) => [
  field("InputField", x, y, width, 17, { FieldName, TabOrder: ++order, ...more }),
  line(x, y + 18, width),
];
const box = (x, y, more) => field("CheckBox", x, y, 13, 13, { FieldName: "misc", TabOrder: ++order, ...more });
const yesNo = (x, y, question, name) => [
  words(x, y, 240, question),
  ...["Yes", "No"].flatMap((answer, index) => [
    box(x + 250 + index * 55, y + 1, { FieldName: "misc", RadioButtonGroup: name, ReportableName: answer }),
    words(x + 267 + index * 55, y, 34, answer),
  ]),
];

const medical = () => [
  words(50, 50, 750, "Medical History", { FontSize: 16, FontIsBold: true, TextAlign: "Center", Height: 28 }),
  words(50, 110, 45, "Name"),
  ...input(100, 110, 300, "nameFL"),
  words(430, 110, 65, "Birthdate"),
  ...input(500, 110, 300, "Birthdate"),
  words(50, 145, 65, "Physician"),
  ...input(120, 145, 280, "misc", { ReportableName: "Physician" }),
  words(430, 145, 50, "Phone"),
  ...input(485, 145, 315, "misc", { ReportableName: "Physician's phone" }),
  words(50, 180, 85, "Medications"),
  ...input(140, 180, 660, "misc", { ReportableName: "Medications" }),
  words(50, 215, 65, "Allergies"),
  ...input(120, 215, 680, "misc", { ReportableName: "Allergies" }),
  ...yesNo(50, 260, "Are you under a physician's care?", "Care"),
  ...yesNo(430, 260, "Any change in your health this year?", "Change"),
  ...yesNo(50, 295, "Do you need premedication?", "Premed"),
  ...yesNo(430, 295, "Do you smoke?", "Smoke"),
  words(50, 340, 230, "Anything else we should know?"),
  field("InputField", 50, 362, 750, 60, {
    FieldName: "misc",
    ReportableName: "Else",
    TabOrder: ++order,
    GrowthBehavior: "DownGlobal",
  }),
  words(50, 445, 75, "Signature"),
  field("SigBox", 50, 466, 362, 79, { CanElectronicallySign: true }),
  words(600, 528, 35, "Date"),
  ...input(640, 528, 160, "dateTime.Today"),
];

const registration = () => [
  words(50, 50, 750, "Registration Form", { FontSize: 16, FontIsBold: true, TextAlign: "Center", Height: 28 }),
  words(50, 110, 70, "Last name"),
  ...input(125, 110, 275, "LName", { IsRequired: true }),
  words(430, 110, 75, "First name"),
  ...input(510, 110, 290, "FName", { IsRequired: true }),
  words(50, 145, 60, "Address"),
  ...input(115, 145, 685, "Address"),
  words(50, 180, 35, "City"),
  ...input(90, 180, 310, "City"),
  words(430, 180, 40, "State"),
  ...input(475, 180, 60, "State"),
  words(565, 180, 30, "Zip"),
  ...input(600, 180, 200, "Zip"),
  words(50, 215, 95, "Mobile phone"),
  ...input(150, 215, 250, "WirelessPhone"),
  words(430, 215, 45, "E-mail"),
  ...input(480, 215, 320, "Email"),
  words(50, 255, 160, "How shall we reach you?"),
  field("ComboBox", 220, 254, 180, 19, {
    FieldName: "misc",
    ReportableName: "Contact",
    FieldValue: ";Phone|Text|E-mail",
    TabOrder: ++order,
  }),
  box(50, 300, { IsRequired: true }),
  words(70, 299, 730, "I have read the privacy notice of the practice."),
];

/** The names of these fields are those that an import knows. */
const patientForm = () => [
  words(50, 50, 750, "Patient Form", { FontSize: 16, FontIsBold: true, TextAlign: "Center", Height: 28 }),
  ...[
    ["Last name", "LName"],
    ["First name", "FName"],
    ["Birthdate", "Birthdate"],
    ["Social Security number", "SSN"],
    ["Mobile phone", "WirelessPhone"],
    ["E-mail", "Email"],
    ["Who sent you?", "referredFrom"],
    ["In an emergency we call", "ICEName"],
    ["Their phone", "ICEPhone"],
    ["Address", "Address"],
    ["City", "City"],
    ["State", "State"],
    ["Zip", "Zip"],
    ["Home phone", "HmPhone"],
    ["Insurance", "ins1CarrierName"],
    ["Number of the insured", "ins1SubscriberID"],
  ].flatMap(([text, name], at) => [words(50, 110 + at * 35, 220, text), ...input(280, 110 + at * 35, 520, name)]),
  words(50, 680, 220, "How shall we reach you?"),
  ...["TextMessage", "Email"].flatMap((RadioButtonValue, at) => [
    box(280 + at * 110, 681, { FieldName: "PreferContactMethod", RadioButtonGroup: "Contact", RadioButtonValue }),
    words(300 + at * 110, 680, 80, ["Text", "E-mail"][at]),
  ]),
  box(50, 715, { FieldName: "addressAndHmPhoneIsSameEntireFamily", RadioButtonValue: "X" }),
  words(70, 714, 730, "The address is the same for the entire family."),
];

const yesNoOf = (y, text, FieldName) => [
  ...(text ? [words(50, y, 240, text)] : []),
  ...["Y", "N"].flatMap((RadioButtonValue, at) => [
    box(300 + at * 55, y + 1, { FieldName, RadioButtonGroup: FieldName, RadioButtonValue }),
    words(317 + at * 55, y, 34, ["Yes", "No"][at]),
  ]),
];
const history = () => [
  words(50, 50, 750, "Medical History Update", { FontSize: 16, FontIsBold: true, TextAlign: "Center", Height: 28 }),
  words(50, 110, 750, "Are you allergic to", { FontIsBold: true }),
  ...yesNoOf(140, "Made-up pills", "allergy:Made-up pills"),
  ...yesNoOf(170, "Made-up latex", "allergy:Made-up latex"),
  words(50, 215, 750, "Do you still take", { FontIsBold: true }),
  field("OutputText", 50, 245, 240, 17, { FieldName: "inputMed1" }),
  ...yesNoOf(245, "", "checkMed1"),
  words(50, 280, 60, "Also"),
  ...input(120, 280, 400, "inputMed2"),
  words(50, 325, 750, "Do you have", { FontIsBold: true }),
  ...yesNoOf(355, "Made-up asthma", "problem:Made-up asthma"),
  ...yesNoOf(385, "Diabetes", "problem:Diabetes"),
];

const consent = () => [
  words(50, 50, 750, "Sample consent", { FontSize: 16, FontIsBold: true, TextAlign: "Center", Height: 28 }),
  words(50, 110, 750, "I, [nameFL], agree to the treatment that is planned for [apptDateMonthSpelled]:"),
  field("Grid", 50, 145, 750, 60, { FieldName: "ProcsWithFee", GrowthBehavior: "DownGlobal" }),
  words(50, 230, 750, "My questions were answered. This text is invented and is no consent of any practice.", {
    Height: 34,
  }),
  words(50, 290, 75, "Patient"),
  field("SigBox", 50, 310, 362, 79, { IsRequired: true }),
  words(430, 290, 75, "Provider"),
  field("SigBox", 430, 310, 362, 79, { CanElectronicallySign: true, IsSigProvRestricted: true }),
];

const layout = (SheetDefNum, Description, SheetType, fields) => ({
  def: {
    SheetDefNum,
    Description,
    SheetType,
    FontSize: 10,
    FontName: "Arial",
    Width: 850,
    Height: 1100,
    IsLandscape: false,
    PageCount: 1,
    IsMultiPage: true,
    BypassGlobalLock: "NeverBypass",
    HasMobileLayout: false,
    RevID: 1,
    // A copy in the patient's images with each save.
    AutoCheckSaveImage: SheetType === "PatientForm",
    AutoCheckSaveImageDocCategory: null,
  },
  fields: fields().map((one, index) => ({ ...one, SheetFieldDefNum: SheetDefNum * 100 + index })),
});
export const layouts = [
  layout(701, "Medical History", "MedicalHistory", medical),
  layout(702, "Registration", "PatientForm", registration),
  layout(703, "Patient Form", "PatientForm", patientForm),
  layout(704, "Medical History Update", "MedicalHistory", history),
  layout(71, "Sample consent", "Consent", consent),
  layout(72, "Example consent", "Consent", consent),
];
