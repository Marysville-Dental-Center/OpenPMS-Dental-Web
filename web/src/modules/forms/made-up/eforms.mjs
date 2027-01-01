// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up eForms for the made-up web server and the tests: one with each kind of question, and a short notice. What is saved is kept until the server
// ends. A signed one is locked, as the API has it.

const field = (FieldType, ValueLabel = "", more = {}) => ({
  FieldType,
  ValueLabel,
  ValueString: "",
  DbLink: "",
  PickListVis: "",
  PickListDb: "",
  IsHorizStacking: false,
  IsTextWrap: false,
  Width: 0,
  FontScale: 100,
  IsRequired: false,
  ConditionalParent: "",
  ConditionalValue: "",
  LabelAlign: "TopLeft",
  SpaceBelow: -1,
  ReportableName: "",
  IsLocked: false,
  Border: "ThreeD",
  IsWidthPercentage: false,
  MinWidth: 0,
  WidthLabel: 0,
  SpaceToRight: -1,
  AutoImport: false,
  PrefillFromGuar: false,
  ValueLabelEnglish: ValueLabel,
  PickListVisEnglish: more.PickListVis ?? "",
  DateTimeSig: null,
  ...more,
});
const rich = (...paragraphs) => `<FlowDocument>${paragraphs.join("")}</FlowDocument>`;
const title = (text) =>
  `<Paragraph TextAlignment="Center"><Run FontWeight="Bold" FontSize="16">${text}</Run></Paragraph>`;
const words = (text) => `<Paragraph>${text}</Paragraph>`;
const half = { IsWidthPercentage: true, Width: 50, MinWidth: 120 };
const beside = { ...half, IsHorizStacking: true };
const under = (ConditionalParent, ConditionalValue) => ({ ConditionalParent, ConditionalValue });
const required = { IsRequired: true };

const registration = () => [
  field("Label", rich(title("Registration"), words("Please fill in what is <Bold>missing</Bold>."))),
  field("TextField", "First Name", { ...half, ...required, DbLink: "FName", ValueString: "Ines" }),
  field("TextField", "Last Name", { ...beside, ...required, DbLink: "LName", ValueString: "Demo" }),
  field("DateField", "Birthdate", { ...half, DbLink: "Birthdate", ValueString: "04/03/1984" }),
  field("TextField", "Wireless Phone", { ...beside, DbLink: "WirelessPhone", ValueString: "(503)555-0142" }),
  field("TextField", "Guardian", under("Birthdate", "<18")),
  field("RadioButtons", "Marital status", {
    PickListVis: "Married|Single",
    PickListDb: "Married|Single",
    DbLink: "Position",
  }),
  field("TextField", "Office use", { IsLocked: true, ValueString: "Made-up note" }),
  field("PageBreak"),
  field("Label", rich(title("Insurance"))),
  field("InsPick", "Primary insurance", { PickListVis: "None|New|Existing", DbLink: "ins1PlanFromList" }),
  field("TextField", "Insurance company", {
    ...required,
    ...under("Primary insurance", "New"),
    DbLink: "ins1CarrierName",
  }),
  field("PatientList", '{"Label":"Subscriber"}', { ...under("Primary insurance", "New"), ValueLabelEnglish: "" }),
  field("PageBreak"),
  field("Label", rich(title("Health"))),
  field("CheckBox", "I have no allergies", { ...required, DbLink: "allergiesNone" }),
  field("CheckBox", "Made-up pills", { DbLink: "allergy:Made-up pills" }),
  field("MedicationList", '{"Title":"Your medications","HeaderCol1":"Medication","HeaderCol2":"Strength/Freq"}', {
    ...required,
    ValueLabelEnglish: "",
  }),
  field("CheckBox", "I smoke"),
  field("TextField", "How much?", { ...under("I smoke", "X"), IsTextWrap: true }),
  field("SigBox", "Signature", required),
];
const notice = () => [
  field("Label", rich(title("Privacy notice"), words("This made-up notice says what is kept, and for how long."))),
  field("CheckBox", "I have read this", required),
  field("SigBox", "Signature", required),
];
const defs = {
  751: { Description: "Registration and insurance", fields: registration },
  752: { Description: "Privacy notice", fields: notice },
};
const scrawl = [
  [
    [40, 52],
    [58, 20],
    [70, 55],
    [92, 30],
    [110, 54],
    [150, 44],
  ],
  [[170, 40]],
];
const isBox = ({ FieldType }) => FieldType === "SigBox";

/** `tell(type, form)`: something has changed. */
export function eFormAnswers({ refuse, tell, now }) {
  const forms = new Map();
  let last = 7600;
  let lastForm = 790;
  const keep = (EFormNum, EForm, Fields) => {
    const one = {
      EForm: { EFormNum, FormType: "PatientForm", MaxWidth: 450, Status: "None", SaveImageCategory: null, ...EForm },
      Fields: Fields.map((each, ItemOrder) => ({ ...each, ItemOrder, EFormFieldNum: ++last, EFormNum })),
      version: 1,
    };
    forms.set(EFormNum, one);
    return one;
  };
  const filled = registration().map((one) =>
    one.ValueLabel === "I smoke"
      ? { ...one, ValueString: "X" }
      : one.ValueLabel === "How much?"
        ? { ...one, ValueString: "Rarely" }
        : one,
  );
  const seen = "2026-12-29T19:48:00-08:00";
  keep(
    761,
    {
      PatNum: 912,
      EFormDefNum: 751,
      Description: "Registration and insurance",
      DateTimeShown: seen,
      DateTimeSubmitted: seen,
      SaveImageCategory: 741,
    },
    filled,
  );
  const old = "2025-11-17T18:30:00-08:00";
  const signed = notice().map((one) =>
    isBox(one)
      ? { ...one, ValueString: "0signed", DateTimeSig: old }
      : one.FieldType === "CheckBox"
        ? { ...one, ValueString: "X" }
        : one,
  );
  keep(
    762,
    { PatNum: 912, EFormDefNum: 752, Description: "Privacy notice", DateTimeShown: old, DateTimeSubmitted: old },
    signed,
  );

  const find = (number) => {
    const one = forms.get(number);
    if (!one) throw refuse(404, "not_found", "There is no such form");
    return one;
  };
  const etagOf = ({ EForm, version }) => `"${EForm.EFormNum}-${version}"`;
  /** What was signed is only in what is read, and not in the answer to a save. */
  const wholeOf = (one, IsAutoImportDue = false, isRead = false) => ({
    etag: etagOf(one),
    body: {
      EForm: one.EForm,
      Fields: one.Fields.map((each) => (isBox(each) && each.ValueString ? { ...each, ValueString: "0" } : each)),
      Signatures: one.Fields.filter(isBox).map(({ EFormFieldNum, ValueString }) => ({
        EFormFieldNum,
        IsSigned: ValueString !== "",
        Valid: ValueString ? true : null,
        ...(ValueString && isRead && { Strokes: scrawl, BoxWidth: 362, BoxHeight: 79 }),
      })),
      IsAutoImportDue,
      IsUnfinished: one.isUnfinished ?? false,
      IsMinor: false,
    },
  });
  const sign = (each, Signature) => {
    if (!Signature) return each;
    return Signature.Clear
      ? { ...each, ValueString: "", DateTimeSig: null }
      : { ...each, ValueString: "0signed", DateTimeSig: now() };
  };
  const checked = (one, isSkipped) => {
    const missing = one.Fields.find(
      (each) =>
        each.IsRequired &&
        !each.ConditionalParent &&
        ["TextField", "SigBox"].includes(each.FieldType) &&
        !each.ValueString,
    );
    if (missing && !isSkipped) throw refuse(422, "field_required", `${missing.ValueLabel} is required`);
    return one;
  };

  const save = ({ given, request }) => {
    const { EFormNum, EForm, Fields = [], ClearSignatures, RequiredSkipped } = given;
    if (!EFormNum) {
      const fields = Fields.map(({ Signature, ...each }) => sign({ ValueString: "", ...each }, Signature));
      checked({ Fields: fields }, RequiredSkipped);
      const one = keep(++lastForm, { ...EForm, DateTimeShown: now() }, fields);
      one.isUnfinished = Boolean(RequiredSkipped);
      tell("eform.created", one.EForm);
      return wholeOf(one, !RequiredSkipped && fields.some(({ AutoImport }) => AutoImport));
    }
    const one = find(EFormNum);
    if (request.headers["if-match"] !== etagOf(one))
      throw refuse(412, "precondition_failed", "Changed by somebody else");
    const sent = new Map(Fields.map((each) => [each.EFormFieldNum, each]));
    const isOther = ({ EFormFieldNum, ValueString }) => {
      const value = sent.get(EFormFieldNum)?.ValueString;
      return value !== undefined && value !== ValueString;
    };
    const hasOther = one.Fields.some(isOther);
    const wasSigned = one.Fields.some((each) => isBox(each) && each.ValueString);
    if (wasSigned && hasOther && !ClearSignatures) throw refuse(409, "signed", "The form is signed");
    const next = {
      // What was being filled is filled with the first save that asks for everything.
      EForm: { ...one.EForm, ...EForm, ...(one.isUnfinished && !RequiredSkipped && { Status: "Filled" }) },
      isUnfinished: one.isUnfinished && Boolean(RequiredSkipped),
      Fields: one.Fields.map((each) => {
        const { Signature, ...changes } = sent.get(each.EFormFieldNum) ?? {};
        const kept = wasSigned && hasOther && isBox(each) ? { ...each, ValueString: "", DateTimeSig: null } : each;
        return sign({ ...kept, ...changes }, Signature);
      }),
      version: one.version + 1,
    };
    forms.set(EFormNum, checked(next, RequiredSkipped));
    tell("eform.updated", next.EForm);
    return wholeOf(next, one.isUnfinished && !next.isUnfinished && next.Fields.some(({ AutoImport }) => AutoImport));
  };

  const fill = ({ given }) => {
    const def = defs[given.EFormDefNum];
    if (!def) throw refuse(404, "not_found", "There is no such form");
    return {
      body: {
        EForm: {
          FormType: "PatientForm",
          PatNum: given.PatNum,
          Description: def.Description,
          MaxWidth: 450,
          EFormDefNum: given.EFormDefNum,
          Status: "None",
          SaveImageCategory: 741,
          DateTimeShown: now(),
        },
        Fields: def.fields().map((each, ItemOrder) => ({ ...each, ItemOrder })),
        IsMinor: false,
      },
    };
  };
  /** `asked` as dev/world.mjs says it; nothing where the address isn't one of these. */
  return (asked) => {
    const { method, path } = asked;
    const [, number, part] = /^\/eforms\/(\d+)(\/Whole)?$/.exec(path) ?? [];
    if (method === "POST" && path === "/eforms/Fill") return fill(asked);
    if (method === "POST" && path === "/eforms/Save") return save(asked);
    if (method === "GET" && part) return wholeOf(find(Number(number)), false, true);
    if (method === "DELETE" && number) {
      const { EForm } = find(Number(number));
      forms.delete(Number(number));
      tell("eform.deleted", EForm);
      return { body: undefined };
    }
    return undefined;
  };
}
