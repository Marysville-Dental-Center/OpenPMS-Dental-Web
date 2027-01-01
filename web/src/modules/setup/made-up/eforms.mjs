// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up layouts of eForms, one of them in two languages and with a kind of field that no program knows yet, and the rules when they are due.

const field = (EFormFieldDefNum, FieldType, ValueLabel, more = {}) => ({
  EFormFieldDefNum,
  FieldType,
  ValueLabel,
  DbLink: "",
  PickListVis: "",
  PickListDb: "",
  Width: 0,
  FontScale: 100,
  IsRequired: false,
  ConditionalParent: "",
  ConditionalValue: "",
  SpaceBelow: -1,
  SpaceToRight: -1,
  Translations: [],
  ...more,
});
const form = (EFormDefNum, Description, FormType, Fields, more = {}) => ({
  EFormDef: {
    EFormDefNum,
    Description,
    FormType,
    DateTCreated: "2026-05-04T09:00:00",
    IsInternalHidden: false,
    MaxWidth: 450,
    RevID: 1,
    ShowLabelsBold: true,
    SpaceBelowEachField: -1,
    SpaceToRightEachField: -1,
    SaveImageCategory: null,
    ...more,
  },
  Fields: Fields.map((one, ItemOrder) => ({ ...one, EFormDefNum, ItemOrder })),
});

/** What fields can have, of the server after 1.0.0. Made up, and much less than there is. */
const link = (DbLink, more = {}) => ({
  DbLink,
  Label: "",
  NeedsName: false,
  Choices: [],
  StoredValues: [],
  CanAutoImport: false,
  CanPrefillFromGuar: false,
  CanBeRequired: true,
  ...more,
});
const named = { NeedsName: true, CanBeRequired: false };
const shown = (...pairs) => pairs.map(([Shown, Stored]) => ({ Shown, Stored }));
const kind = {
  BuiltIn: [],
  FieldTypes: [
    {
      FieldType: "TextField",
      New: { FontScale: 100 },
      SignerNames: ["SignerName", "SignerRelationship"],
      Links: [
        link(""),
        link("Address", { Label: "Address", CanPrefillFromGuar: true }),
        link("Email", { Label: "Email", CanAutoImport: true }),
      ],
    },
    { FieldType: "Label", New: {}, Links: [link("")] },
    {
      FieldType: "CheckBox",
      New: {},
      Links: [link("", { CanBeRequired: false }), link("allergy:", named), link("allergiesNone")],
    },
    {
      FieldType: "RadioButtons",
      New: {},
      Links: [
        link(""),
        link("Gender", {
          Label: "Gender",
          CanAutoImport: true,
          Choices: shown(["Male", "Male"], ["Female", "Female"], ["Nonbinary", "Other"]),
          StoredValues: ["Unknown", "Male", "Female", "Other"],
        }),
      ],
    },
    { FieldType: "SigBox", New: { ValueLabel: "Signature" }, Links: [link("")] },
    { FieldType: "PageBreak", New: {}, Links: [link("")] },
  ],
  Words: ["nameFL"],
  MinorCondition: "{PatientIsMinor}",
};

export function makeEForms({ lists, refuse, check, touch }) {
  let next = 8900;
  const all = new Map(
    [
      form(751, "Registration and insurance", "PatientForm", [
        field(8801, "TextField", "First name", {
          DbLink: "FName",
          IsRequired: true,
          Translations: [{ Language: "spa", Translation: "Nombre" }],
        }),
        field(8804, "TextField", "Last name", { DbLink: "LName", IsHorizStacking: true }),
        field(8805, "CheckBox", "Do you smoke?"),
        field(8806, "TextField", "How much?", { ConditionalParent: "Do you smoke?", ConditionalValue: "X" }),
        field(8807, "RadioButtons", "How did you hear of us?", { PickListVis: "A friend|A sign" }),
        field(8808, "TextField", "Who told you?", {
          ConditionalParent: "How did you hear of us?",
          ConditionalValue: "A neighbor",
        }),
        field(8802, "PageBreak", ""),
        field(8803, "SomethingNew", "later"),
        field(8809, "SigBox", "Signature"),
      ]),
      form(752, "Privacy notice", "Consent", [field(8811, "SigBox", "Signature")]),
      form(754, "Made-up lists", "PatientForm", [
        field(8831, "MedicationList", '{"Title":"Your medications","HeaderCol1":"Medication","Later":"kept"}'),
        field(8832, "InsPick", "Primary insurance", { PickListVis: "None|New|Existing", DbLink: "ins1PlanFromList" }),
        field(8833, "PatientList", '{"Label":"Subscriber"}', {
          ConditionalParent: "Primary insurance",
          ConditionalValue: "New",
        }),
        field(8834, "InsPick", "Secondary insurance", { PickListVis: "None|New|Existing" }),
        field(
          8835,
          "Label",
          '<FlowDocument><Paragraph TextAlignment="Center"><Run FontWeight="Bold">Made-up welcome</Run></Paragraph></FlowDocument>',
          {
            Translations: [
              { Language: "spa", Translation: "<FlowDocument><Paragraph>Hola</Paragraph></FlowDocument>" },
            ],
          },
        ),
        field(8836, "Label", "<FlowDocument><Table /></FlowDocument>"),
      ]),
      form(753, "Made-up health questions", "MedicalHistory", [field(8821, "CheckBox", "Made-up question")], {
        SpaceBelowEachField: 12,
      }),
    ].map((one) => [one.EFormDef.EFormDefNum, one]),
  );
  const rules = [
    {
      RuleNum: 2,
      EFormDefNum: 751,
      Trigger: "Appointment",
      Frequency: "EachVisit",
      AppointmentTypeNums: null,
      ItemOrder: 1,
    },
    { RuleNum: 1, EFormDefNum: 751, Trigger: "Patient", Frequency: "Once", MinAge: 18, MaxAge: null, ItemOrder: 0 },
  ];
  Object.defineProperty(lists, "EFormDefs", {
    enumerable: true,
    get: () => [...all.values()].map(({ EFormDef }) => ({ ...EFormDef })),
  });
  // No list: which one was saved last, for its version.
  Object.defineProperty(lists, "lastEFormSaved", { writable: true, value: "" });
  const one = (number) => {
    const found = all.get(number);
    if (!found) throw refuse(404, "not_found", "There is no such eForm");
    return found;
  };
  return {
    "GET /api/v1/forms/rules": () => ({ Items: rules, Next: null, ServerDateTime: "2027-01-12T11:59:00-08:00" }),
    "GET /api/v1/eformdefs/Kind": () => kind,
    "GET /api/v1/eformdefs/{}/Whole": (_user, _given, number) => structuredClone(one(number)),
    "POST /api/v1/eformdefs/Save": (_user, { EFormDefNum, EFormDef, Fields }, _number, ifMatch) => {
      if (!EFormDef.Description && !EFormDefNum) throw refuse(422, "required", "A description is needed");
      const before = EFormDefNum ? one(EFormDefNum) : undefined;
      if (before) check(`eformdefs ${EFormDefNum}`, ifMatch);
      if (before && before.Fields.length > 0 && Fields.length === 0)
        throw refuse(422, "fields_missing", "The fields are missing");
      next += 1;
      const number = EFormDefNum ?? next;
      const now = {
        EFormDef: {
          ...(before?.EFormDef ?? { RevID: 1, DateTCreated: "2027-01-12T11:59:00" }),
          ...EFormDef,
          EFormDefNum: number,
        },
        Fields: Fields.map((given, ItemOrder) => {
          next += 1;
          const old = before?.Fields.find((each) => each.EFormFieldDefNum === given.EFormFieldDefNum);
          return { EFormFieldDefNum: next, Translations: [], ...old, ...given, EFormDefNum: number, ItemOrder };
        }),
      };
      all.set(number, now);
      touch(`eformdefs ${number}`);
      lists.lastEFormSaved = `eformdefs ${number}`;
      return structuredClone(now);
    },
    "POST /api/v1/eformdefs/SaveNew": (_user, { EFormDefs }) => ({
      Items: EFormDefs.map(({ EFormDef, Fields }) => {
        const taken = new Set([...all.values()].map((each) => each.EFormDef.Description.toLowerCase()));
        let Description = EFormDef.Description;
        for (let at = 2; taken.has(Description.toLowerCase()); at += 1) Description = `${EFormDef.Description} (${at})`;
        if (Fields.some((each, at) => each.FieldType === "PageBreak" && Fields[at + 1]?.FieldType === "PageBreak"))
          throw refuse(422, "page_breaks", "Two page breaks follow each other");
        next += 1;
        const EFormDefNum = next;
        const rows = Fields.map((given, ItemOrder) => {
          next += 1;
          return { EFormFieldDefNum: next, Translations: [], ...given, EFormDefNum, ItemOrder };
        });
        all.set(EFormDefNum, { EFormDef: { RevID: 1, ...EFormDef, Description, EFormDefNum }, Fields: rows });
        return { EFormDefNum, Description };
      }),
    }),
    /** What the page can't see beforehand: patients are asked to sign the notice. */
    "DELETE /api/v1/eformdefs/{}": (_user, _given, number, ifMatch) => {
      one(number);
      check(`eformdefs ${number}`, ifMatch);
      if (number === 752) throw refuse(409, "in_use", "It is in use", { UsedBy: ["SharedDevice"] });
      all.delete(number);
    },
  };
}
