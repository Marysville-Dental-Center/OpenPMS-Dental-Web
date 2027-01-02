// SPDX-License-Identifier: AGPL-3.0-or-later
// What a filled eForm says beside what the chart has, line by line, in the import window. Patient, emergency contact and referral go as those of a
// sheet; allergies, problems, medications, insurance, vital signs and patient fields are an eForm's own. After the eForm parts of FormSheetImport and
// HealthImportMatch of the Windows app. Nobody can undo an import: so what a line does stands in it, and what is in doubt isn't ticked.
import type { Schemas } from "../../../api/types";
import { type Day, parts, readDate, shortDate } from "../../../ui/dates";
import type { Family } from "../eform/family";
import {
  type Field,
  insuranceChildren,
  medicationsIn,
  nameOf,
  ordinalOf,
  type Says,
  saysOf,
  wordsOf,
} from "../eform/rules";
import type { Wait } from "../eform/waits";
import { hintFor, isSameName } from "./alike";
import type { Answers } from "./reading-form";
import {
  type Around,
  type Choice,
  type Edits,
  edited,
  insuranceRows,
  isNew,
  patientPart,
  patientRows,
  type Row,
  referralName,
  unlistedEntry,
  unlistedIn,
  vagueWords,
} from "./rows";

type Body = Schemas["PatientFormImport"];
type Health = NonNullable<Body["Health"]>;
type Pending = Schemas["InsPendingToCreate"];

/** An insurance that was picked on the form, with what its record has. */
export interface Picked {
  PatNumSubscriber: number | null;
  CarrierName: string;
  SubscriberID: string;
  GroupName?: string | undefined;
  GroupNum?: string | undefined;
  Employer?: string | undefined;
  Phone?: string | undefined;
}
export interface AroundEForm extends Around {
  form: { EFormNum: number; PatNum: number; Status: string; DateTimeShown: string | null };
  given: readonly Field[];
  /** The keys of what doesn't show on the form with these answers. */
  hidden: ReadonlySet<string>;
  /** The day of its vital signs: when it was given in, else its own. */
  takenOn: Day;
  family: Family;
  /** By the answer, "InsSubNum:12". One that is missing is gone. */
  picked: ReadonlyMap<string, Picked>;
  patFields: {
    defs: readonly Schemas["PatFieldDef"][];
    items: readonly Schemas["PatFieldPickItem"][];
  };
  /** What the practice's list doesn't have is added as "Other". */
  asOther: { allergies: boolean; problems: boolean };
  /** What the API says waits of this form. None, where it says nothing of it: then the answers alone count. */
  waits?: Waits | undefined;
}
type Section = "Allergies" | "Problems" | "Medications";
export type Waits = Readonly<
  Partial<Record<Section, readonly (Wait & Partial<Record<(typeof keys)[number], number>>)[]>>
>;
const keys = ["AllergyNum", "DiseaseNum", "MedicationPatNum"] as const;

const hiddenWords = "The form doesn't show this question any more, because of another answer.";

/** Of several questions about the same the one that shows and has an answer counts, then one that shows. */
function pick({ hidden }: AroundEForm, fields: readonly Field[]): Field | undefined {
  const shown = fields.filter(({ key }) => !hidden.has(key));
  return shown.find(({ ValueString }) => ValueString.trim()) ?? shown[0] ?? fields[0];
}
const linked = (around: AroundEForm, link: string, ...types: readonly Field["FieldType"][]): Field | undefined =>
  pick(
    around,
    around.given.filter((one) => one.DbLink === link && types.includes(one.FieldType)),
  );
/** A hidden answer is offered and never ticked at the start. A hidden question without an answer asks nothing. */
function marked(around: AroundEForm, field: Field | undefined, row: Row): Row[] {
  if (!field || !around.hidden.has(field.key)) return [row];
  return field.ValueString.trim() ? [{ ...row, isTicked: false, hint: hiddenWords }] : [];
}

// ---- The patient -----------------------------------------------------------------------------------------------------------------------

const answersIn = (around: AroundEForm): Answers => ({
  has: (...names) => around.given.some(({ DbLink }) => names.includes(DbLink)),
  typed: (name) => linked(around, name, "TextField", "DateField")?.ValueString.trim() ?? null,
  ticked: (name) => linked(around, name, "RadioButtons", "CheckBox")?.ValueString ?? null,
  isTicked: (name) => linked(around, name, "CheckBox")?.ValueString === "X",
  startingWith: () => [],
  isTransfer: false,
});
const anyKind = ["TextField", "DateField", "RadioButtons", "CheckBox"] as const;

function personRows(around: AroundEForm, said: Answers): Row[] {
  const sources = around.lists.Referrals.filter(({ IsHidden }) => !IsHidden);
  const rows = patientRows(around, said).map((row): Row => {
    if (row.kind !== "referral" || !row.given) return row;
    // The one source of that name. Of several nobody can tell.
    const named = sources.filter((one) => isSameName(referralName(one), row.given));
    const [only] = named;
    if (!only || named.length > 1) return row;
    return { ...row, value: String(only.ReferralNum), valueText: referralName(only), isTicked: true, why: undefined };
  });
  return rows.flatMap((row) => {
    const link = row.key === "family" ? "addressAndHmPhoneIsSameEntireFamily" : row.key;
    const field = linked(around, link, ...anyKind) ?? linked(around, "StateNoValidation", ...anyKind);
    return marked(around, field, row);
  });
}

// ---- Allergies and problems --------------------------------------------------------------------------------------------------------------

interface Entry {
  number: number;
  name: string;
  /** What tells two of the same name apart, and what an "Other" one is called. */
  text: string;
  changedAt: string | null | undefined;
}
interface Group {
  list: "Allergies" | "Problems";
  boxes: string;
  typed: string;
  none: string;
  asOther: boolean;
  active: readonly Entry[];
  stopped: readonly Entry[];
  listed: readonly string[];
  /** With the hidden ones: those are the practice's too. */
  known: readonly string[];
  stop: (number: number) => Row["does"];
  add: (Name: string) => Row["does"];
}

const isOther = ({ name }: Pick<Entry, "name">) => isSameName(name, "Other");
const calledOf = (one: Entry) => (isOther(one) && one.text.trim() ? `Other - ${one.text}` : one.name);
const plainText = (text: string) => text.replaceAll("\r\n", "\n").trim().toLowerCase();

/** An entry that came, or was changed, after the form. The form keeps its time without the seconds. */
function isNewer({ form }: AroundEForm, changedAt: string | null | undefined): boolean {
  if (!form.DateTimeShown || !changedAt) return false;
  return Date.parse(changedAt) >= Date.parse(form.DateTimeShown) + 60_000;
}
/** Whether the patient is known to have seen it on the form. One that was filled on another device doesn't say what it showed. */
const wasShown = (around: AroundEForm, changedAt: string | null | undefined): boolean =>
  around.form.Status === "None" && Boolean(changedAt) && !isNewer(around, changedAt);

const whichOne = "The patient has several of this name: choose which one is meant.";
const newerWords = "It was entered or changed in the chart after the form.";
const noneToo = 'The form says "None" as well: ask the patient.';
/** The question says No, and the patient wrote the name all the same. */
const writtenHint = "The form says both: ask the patient. Until then the chart stays as it is.";
const andWritten = (answer: string, typed: string) => `${answer}, and written: ${typed}`;
/** An answer that is neither Yes nor No for certain. */
const unclearWords = (answer: string, isInChart: boolean) =>
  `The patient's answer is “${answer}”, and the form doesn't say for certain whether that is a Yes or a No. Look at the form, or ask the patient: ${
    isInChart ? "until then the chart keeps it." : "tick it if it is a Yes."
  }`;
const notChecked = "The form may not have shown that the chart has it. Ask the patient before you make it inactive.";
const askFirst =
  "The chart has it, and the patient's list on the form doesn't. Ask the patient: until then nothing is changed.";

const entryRow = (group: { list: Section }, entry: Entry, given: string | null): Row => ({
  key: `${group.list} ${entry.number}`,
  section: group.list,
  name: calledOf(entry),
  kind: "shown",
  now: "Y",
  nowText: "Yes",
  given,
  value: "",
  valueText: "",
  isTicked: false,
  entry: entry.number,
});
const acting = (row: Row, valueText: string, does: Row["does"], isTicked: boolean, hint?: string): Row => ({
  ...row,
  kind: "act",
  value: valueText,
  valueText,
  does,
  isTicked,
  hint,
});

const ofNone =
  (none: "stops" | "keeps") =>
  (row: Row): Row => ({ ...row, none });

const splitTyped = (text: string) =>
  text
    .split(",")
    .map((one) => one.trim())
    .filter(Boolean);
const has = (names: readonly string[], name: string) => names.some((one) => isSameName(one, name));

/** What the patient read, where that isn't the name itself. */
function questionOf(field: Field | undefined, name: string): string | undefined {
  const asked = field ? nameOf(field).trim() : "";
  return !asked || asked === field?.DbLink || isSameName(asked, name) ? undefined : asked;
}
/** As the API reads the answer: one that it can't tell for certain waits with it, though the question is set to import by itself. */
function saidOf({ waits }: AroundEForm, list: Section, field: Field): Says {
  const says = saysOf(field);
  const isLeft = waits?.[list]?.some(
    ({ EFormFieldNum, Reason }) => EFormFieldNum === field.EFormFieldNum && Reason === "by_hand",
  );
  return says && field.ValueString.trim() && field.AutoImport && isLeft ? "unclear" : says;
}

function namedRows(around: AroundEForm, group: Group): Row[] {
  const { given } = around;
  const ofGroup = given.filter(({ DbLink }) => DbLink.startsWith(group.boxes));
  const boxNames = [...new Set(ofGroup.map(({ DbLink }) => DbLink.slice(group.boxes.length)))];
  const boxes = boxNames.flatMap((name) => {
    const field = pick(
      around,
      ofGroup.filter(({ DbLink }) => DbLink.slice(group.boxes.length) === name),
    );
    if (!field) return [];
    const says = saidOf(around, group.list, field);
    const isHidden = around.hidden.has(field.key);
    return [
      {
        name,
        field,
        words: wordsOf(field),
        question: questionOf(field, name),
        isYes: says === "yes",
        // No answer to Yes or No says nothing. A box that isn't checked does, when the patient saw the check mark.
        isEmpty: says === "",
        isNo: says === "no" && Boolean(field.ValueString.trim()),
        // What stands in a question that isn't shown any more is no answer beside what the patient typed.
        isClearNo: says === "no" && Boolean(field.ValueString.trim()) && !isHidden,
        isUnclear: says === "unclear",
      },
    ];
  });
  // A form may have several: the built-in medical history asks for the type of tobacco in one, and for other problems in the other.
  const typedFields = given.filter(({ DbLink, FieldType }) => DbLink === group.typed && FieldType === "TextField");
  const typedField = linked(around, group.typed, "TextField");
  const noneField = linked(around, group.none, "CheckBox");
  if (boxes.length === 0 && !typedField && !noneField) return [];

  const written = typedFields.flatMap((field) => splitTyped(field.ValueString).map((name) => ({ name, field })));
  const inSight = written.filter(({ field }) => !around.hidden.has(field.key));
  // What stands in a field that isn't shown any more is offered, and says nothing of its own where another one is answered.
  const typed = (inSight.length > 0 ? inSight : written).map(({ name }) => name);
  const named = [...boxes.filter(({ isYes }) => isYes).map(({ name }) => name), ...typed];
  const saysNone = noneField?.ValueString.trim().toUpperCase() === "X";
  // What the form names counts then, and "None" stops nothing. So may an answer that nobody can tell.
  const saysBoth = saysNone && (named.length > 0 || boxes.some(({ isUnclear }) => isUnclear));
  // "Other" alone names none of those that the chart calls by a text.
  const isNamed = (entry: Entry) =>
    isOther(entry) && entry.text.trim() ? has(named, entry.text) : has(named, entry.name);

  const ofEntry = (entry: Entry): Row[] => {
    const box =
      boxes.find(({ name }) => isSameName(name, entry.name)) ??
      (isOther(entry) ? boxes.find(({ name }) => isSameName(name, entry.text)) : undefined);
    const row: Row = {
      ...entryRow(group, entry, isNamed(entry) ? (box?.isYes ? box.words : "Yes") : null),
      unlisted: isNamed(entry) ? unlistedEntry(group.known, entry) : undefined,
      question: box?.question,
    };
    const stop = (field: Field | undefined, said: string, isTicked: boolean, hint?: string) =>
      marked(
        around,
        field && { ...field, ValueString: field.ValueString || "-" },
        acting({ ...row, given: said }, "Make inactive", group.stop(entry.number), isTicked, hint),
      );
    const isLater = isNewer(around, entry.changedAt);
    if (saysNone && !saysBoth)
      return stop(noneField, "None", !isLater, isLater ? newerWords : undefined).map(ofNone("stops"));
    const typedToo = typed.find((one) => isSameName(one, box?.name ?? entry.name));
    if (box?.isClearNo && typedToo) return stop(box.field, andWritten(box.words, typedToo), false, writtenHint);
    if (box?.isUnclear) return stop(box.field, box.words, false, unclearWords(box.words, true));
    if (box && !box.isYes && !box.isEmpty && !typedToo) {
      const same = group.active.filter(({ name }) => isSameName(name, entry.name));
      const isUnknown = isSameName(box.name, "Other") && new Set(same.map(({ text }) => plainText(text))).size > 1;
      if (isUnknown) return stop(box.field, box.isNo ? box.words : "Not checked", false, whichOne);
      if (box.isNo) return stop(box.field, box.words, !isLater, isLater ? newerWords : undefined);
      const isSeen = wasShown(around, entry.changedAt);
      return stop(box.field, "Not checked", isSeen, isSeen ? undefined : isLater ? newerWords : notChecked);
    }
    if (box && !box.isEmpty) return [row];
    if (saysBoth && !isNamed(entry))
      return stop(noneField, "None", false, `The form says "None", and names others: ask the patient.`).map(
        ofNone("keeps"),
      );
    if (!typedField || box || isNamed(entry)) return [box ? { ...row, given: row.given ?? "" } : row];
    // The box holds names between commas, so one with a comma in it was never there.
    const own = isOther(entry) ? entry.text : entry.name;
    if (!own.trim() || own.includes(",")) return [row];
    return stop({ ...typedField, ValueString: "-" }, "Not on the form", false, isLater ? newerWords : askFirst);
  };

  const names = {
    active: group.active.map((one) => (isOther(one) ? one.text : one.name)),
    stopped: group.stopped.map((one) => (isOther(one) ? one.text : one.name)),
    listed: group.listed,
    isMedication: false,
  };
  const add = (field: Field | undefined, name: string, box?: (typeof boxes)[number], no?: string): Row[] => {
    const unlisted = unlistedIn(group.known, name);
    const isVague = isSameName(name, "Other");
    const hints = [
      isVague && vagueWords([]),
      box?.isUnclear && unclearWords(box.words, false),
      no && writtenHint,
      hintFor(name, names),
      saysBoth && noneToo,
    ].filter(Boolean);
    const row: Row = {
      ...entryRow(
        group,
        { number: 0, name, text: "", changedAt: null },
        box?.words ?? (no ? andWritten(no, name) : "Yes"),
      ),
      key: `${group.list} add ${name.toLowerCase()}`,
      name,
      question: box?.question,
      now: "",
      nowText: "",
      entry: null,
    };
    const isTicked = !isVague && !no && !box?.isUnclear && (!unlisted || group.asOther);
    const line = acting(row, "Add", group.add(name), isTicked, hints.join(" ") || undefined);
    return marked(around, field, { ...line, unlisted });
  };
  const ofChart = (name: string) =>
    group.active.some((one) => isSameName(one.name, name) || (isOther(one) && isSameName(one.text, name)));
  const fromBoxes = boxes.filter(({ name, isYes, isUnclear }) => (isYes || isUnclear) && !ofChart(name));
  // Nothing is to be done with these, and the patient has said them.
  const said = (key: string, name: string, given: string, field: Field | undefined, more: Partial<Row> = {}) =>
    marked(around, field, {
      ...entryRow(group, { number: 0, name, text: "", changedAt: null }, given),
      key: `${group.list} said ${key}`,
      name,
      now: "",
      nowText: "",
      entry: null,
      ...more,
    });
  const saidNo = boxes
    .filter(({ name, isNo }) => isNo && !ofChart(name) && !has(typed, name))
    .flatMap(({ name, words, field, question }) => said(name.toLowerCase(), name, words, field, { question }));
  const saidNone =
    saysNone && (saysBoth || group.active.length === 0)
      ? said("none", group.list === "Allergies" ? "No allergies" : "No problems", "Yes", noneField, {
          question: questionOf(noneField, group.list === "Allergies" ? "No allergies" : "No problems"),
          hint: saysBoth ? "The form names some as well: ask the patient." : undefined,
          none: saysBoth
            ? [...named, ...boxes.filter(({ isUnclear }) => isUnclear).map(({ name }) => name)]
            : undefined,
        })
      : [];
  const fromText = written.filter(
    ({ name }, at) =>
      // A ticked box of that name has its line, and so has one whose answer nobody can tell. Beside an empty one the patient wrote it.
      !boxes.some((box) => (box.isYes || box.isUnclear) && isSameName(box.name, name)) &&
      !ofChart(name) &&
      written.findIndex((one) => isSameName(one.name, name)) === at,
  );
  // The chart's own "Other" isn't the one of the form. It would vanish with nothing to do, so it has a line of its own to be looked at.
  const vague =
    has(named, "Other") && ofChart("Other") && vagueWords(group.active.filter(isOther).map(({ text }) => text));
  return [
    ...group.active.flatMap(ofEntry),
    ...(vague
      ? [
          {
            ...entryRow(group, { number: 0, name: "Other", text: "", changedAt: null }, "Yes"),
            key: `${group.list} other`,
            name: "Other",
            now: "",
            nowText: "",
            entry: null,
            hint: vague,
          },
        ]
      : []),
    ...fromBoxes.flatMap((box) => add(box.field, box.name, box)),
    ...fromText.flatMap(({ name, field }) =>
      add(field, name, undefined, boxes.find((box) => box.isClearNo && isSameName(box.name, name))?.words),
    ),
    ...saidNo,
    ...saidNone,
  ];
}

function groupsOf({ chart, lists, known, asOther }: AroundEForm): readonly Group[] {
  const allergies = chart.Allergies.map((one) => ({
    number: one.AllergyNum,
    name: one.Description ?? "",
    text: one.Reaction,
    changedAt: one.DateTStamp,
    isActive: one.IsActive,
  }));
  const problems = chart.Problems.map((one) => ({
    number: one.DiseaseNum,
    name: one.Description ?? "",
    text: one.PatNote,
    changedAt: one.DateTStamp,
    isActive: one.IsActive,
  }));
  return [
    {
      list: "Allergies",
      boxes: "allergy:",
      typed: "allergiesOther",
      none: "allergiesNone",
      asOther: asOther.allergies,
      active: allergies.filter(({ isActive }) => isActive),
      stopped: allergies.filter(({ isActive }) => !isActive),
      listed: lists.allergies,
      known: known.allergies,
      stop: (AllergyNum) => ({ to: "Allergies", item: { Do: "Stop", AllergyNum } }),
      add: (Name) => ({ to: "Allergies", item: { Do: "Add", Name } }),
    },
    {
      list: "Problems",
      boxes: "problem:",
      typed: "problemsOther",
      none: "problemsNone",
      asOther: asOther.problems,
      active: problems.filter(({ isActive }) => isActive),
      stopped: problems.filter(({ isActive }) => !isActive),
      listed: lists.DiseaseDefs.filter(({ IsHidden }) => !IsHidden).map(({ DiseaseName }) => DiseaseName ?? ""),
      known: known.problems,
      stop: (DiseaseNum) => ({ to: "Problems", item: { Do: "Stop", DiseaseNum } }),
      add: (Name) => ({ to: "Problems", item: { Do: "Add", Name } }),
    },
  ];
}

// ---- Medications -------------------------------------------------------------------------------------------------------------------------

/** What the layout of the list, kept in its label, says about the import. */
function medicationRules(label: string) {
  let all: Record<string, unknown> = {};
  try {
    all = Object(JSON.parse(label));
  } catch {
    // A label that is no JSON is the title alone.
  }
  const isOn = (name: string) => all[name] === true;
  const isOver = isOn("ImportCol2Overwrite");
  const isAdded = isOn("ImportCol2Append");
  const isDated = !isOver && !isAdded;
  return {
    isPrefilled: all.PrefillCol1 !== false,
    isImported: all.ImportCol1 !== false,
    hasStrength: isOver || isAdded || isOn("ImportCol2OverwriteDate") || isOn("ImportCol2AppendDate"),
    isDated,
    isAppended: !isOver && !(isDated && isOn("ImportCol2OverwriteDate")),
  };
}
/** The list was filled, maybe with nothing. A text, or none at all, doesn't say what the patient left out. */
const isList = (text: string): boolean => {
  try {
    return Array.isArray(JSON.parse(text));
  } catch {
    return false;
  }
};

interface Match {
  name: string;
  strengths: string[];
  isOnForm: boolean;
}
/**
 * Which lines of the form are about which of the patient's medications. A line goes with the one of its name that has the same strength, else with the
 * first of its name that has no line yet. What is left over is new, each name once.
 */
export function matchMedications(
  ofPatient: readonly { name: string; note: string }[],
  onForm: readonly { MedName: string; StrengthFreq: string }[],
): { matches: readonly Match[]; added: readonly Match[] } {
  const matches = ofPatient.map((): Match => ({ name: "", strengths: [], isOnForm: false }));
  const added: Match[] = [];
  const take = (match: Match, { MedName, StrengthFreq }: (typeof onForm)[number]) => {
    if (!match.isOnForm) Object.assign(match, { name: MedName.trim(), isOnForm: true });
    if (StrengthFreq.trim() && !has(match.strengths, StrengthFreq)) match.strengths.push(StrengthFreq.trim());
  };
  let left = onForm.filter(({ MedName }) => MedName.trim());
  for (const isSame of [true, false])
    left = left.filter((line) => {
      const match = matches.find(
        (one, at) =>
          !one.isOnForm &&
          isSameName(ofPatient[at]?.name, line.MedName) &&
          (!isSame || plainText(ofPatient[at]?.note ?? "") === plainText(line.StrengthFreq)),
      );
      if (match) take(match, line);
      return !match;
    });
  for (const line of left) {
    const at = ofPatient.findIndex(({ name }) => isSameName(name, line.MedName));
    let match = at >= 0 ? matches[at] : added.find(({ name }) => isSameName(name, line.MedName));
    if (!match) {
      match = { name: "", strengths: [], isOnForm: false };
      added.push(match);
    }
    take(match, line);
  }
  return { matches, added };
}

/** A line of a note, with or without the day in front that an import puts there: a strength that is there already isn't put there twice. */
const isInNote = (note: string, strength: string): boolean =>
  note
    .split(/\r?\n/)
    .some((line) => [line, line.replace(/^\d+[/.-]\d+[/.-]\d+-/, "")].some((one) => isSameName(one, strength)));

/** The chart keeps no longer name. All of it goes into the note then. */
const longestName = 255;

function medicationRows(around: AroundEForm): Row[] {
  const all = around.given.filter(({ FieldType }) => FieldType === "MedicationList");
  const field = pick(around, all);
  if (!field) return [];
  // Of several that show each counts. The layout is the first one's.
  const inSight = all.filter(({ key }) => !around.hidden.has(key));
  const lists = inSight.length > 0 ? inSight : [field];
  const rules = medicationRules((inSight[0] ?? field).ValueLabel);
  const ofChart = around.chart.Medications.map((one) => ({
    number: one.MedicationPatNum,
    name: one.MedName,
    text: one.PatNote,
    changedAt: one.DateTStamp,
    isActive: one.IsActive,
  }));
  const active = ofChart.filter(({ isActive }) => isActive);
  const lines = lists
    .flatMap(({ ValueString }) => medicationsIn(ValueString))
    .filter(
      (one, at, every) =>
        every.findIndex(
          (other) => isSameName(other.MedName, one.MedName) && isSameName(other.StrengthFreq, one.StrengthFreq),
        ) === at,
    );
  const { matches, added } = matchMedications(
    active.map(({ name, text }) => ({ name, note: text })),
    lines,
  );
  const group = { list: "Medications" as const };
  const withText = (text: string) => (text ? `Yes (${text.replaceAll(/\r?\n/g, "; ")})` : "Yes");
  const before = rules.isDated ? `${shortDate(around.today)}-` : "";

  const ofEntry = (entry: (typeof active)[number], at: number): Row[] => {
    const match = matches[at] as Match;
    const row: Row = {
      ...entryRow(group as never, entry, match.isOnForm ? withText(match.strengths.join("; ")) : null),
      name: entry.name || "A medication without a name",
      // Its note is what an answer may change.
      now: entry.text,
      nowText: withText(entry.text),
    };
    if (match.isOnForm) {
      const fresh = match.strengths.filter((one) => !isInNote(entry.text, one));
      const isAlready =
        fresh.length === 0 && (rules.isAppended || entry.text.split(/\r?\n/).length <= match.strengths.length);
      if (!rules.hasStrength || !rules.isImported || isAlready) return [row];
      const text = (rules.isAppended ? fresh : match.strengths).map((one) => before + one);
      const Text = [rules.isAppended && entry.text, ...text].filter(Boolean).join("\r\n");
      return marked(
        around,
        field,
        acting(
          row,
          `${rules.isAppended ? "Add to the note" : "Replace the note"}: ${text.join("; ")}`,
          { to: "Medications", item: { Do: "SetNote", MedicationPatNum: entry.number, Text } },
          true,
        ),
      );
    }
    if (!lists.every(({ ValueString }) => isList(ValueString)) || !entry.name.trim()) return [row];
    const isNameThere = has(
      lines.map(({ MedName }) => MedName),
      entry.name,
    );
    const isSeen = rules.isPrefilled && wasShown(around, entry.changedAt);
    return marked(
      around,
      field,
      acting(
        { ...row, given: isNameThere ? "Another one of this name" : "Not on the form" },
        "Make inactive",
        { to: "Medications", item: { Do: "Stop", MedicationPatNum: entry.number } },
        !isNameThere && isSeen && rules.isImported,
        isNameThere ? whichOne : isSeen ? undefined : isNewer(around, entry.changedAt) ? newerWords : askFirst,
      ),
    );
  };
  const names = {
    active: active.map(({ name }) => name),
    stopped: ofChart.filter(({ isActive }) => !isActive).map(({ name }) => name),
    listed: around.lists.Medications.filter(({ IsHidden }) => !IsHidden).map(({ MedName }) => MedName ?? ""),
    isMedication: true,
  };
  const ofNew = ({ name, strengths }: Match): Row[] => {
    const isLong = name.length > longestName;
    const Text = [isLong && name, ...(rules.hasStrength ? strengths : [])].filter(Boolean).join("\r\n");
    const Name = isLong ? `${name.slice(0, longestName - 3)}...` : name;
    const hint = [!rules.isImported && "This form is set not to import medications.", hintFor(name, names)].filter(
      Boolean,
    );
    return marked(
      around,
      field,
      acting(
        {
          ...entryRow(group as never, { number: 0, name, text: "", changedAt: null }, withText(strengths.join("; "))),
          key: `Medications add ${name.toLowerCase()}`,
          name,
          now: "",
          nowText: "",
          entry: null,
        },
        Text && !isLong ? `Add: ${Text.replaceAll("\r\n", "; ")}` : "Add",
        { to: "Medications", item: { Do: "Add", Name, ...(Text && { Text }) } },
        rules.isImported,
        hint.join(" ") || undefined,
      ),
    );
  };
  return [...active.flatMap(ofEntry), ...added.flatMap(ofNew)];
}

// ---- Insurance that waits ------------------------------------------------------------------------------------------------------------------

export const relations: readonly Choice[] = [
  { value: "Self", text: "Self" },
  { value: "Spouse", text: "Spouse" },
  { value: "Child", text: "Child" },
  { value: "Employee", text: "Employee" },
  { value: "HandicapDep", text: "Handicapped dependent" },
  { value: "SignifOther", text: "Significant other" },
  { value: "InjuredPlaintiff", text: "Injured plaintiff" },
  { value: "LifePartner", text: "Life partner" },
  { value: "Dependent", text: "Dependent" },
];
export const plainNumber = (text: string) => text.replace(/[- ]/g, "").toLowerCase();

function pickedRows(around: AroundEForm): Row[] {
  const { given, hidden, chart, form, family } = around;
  return given
    .filter(({ FieldType }) => FieldType === "InsPick")
    .flatMap((field): Row[] => {
      const Ordinal = ordinalOf(field.DbLink);
      const own = chart.Coverages[Ordinal - 1];
      const row = (said: string): Row => ({
        key: `insurance ${field.key}`,
        section: "Pending Insurance",
        name: nameOf(field) || "Insurance",
        kind: "shown",
        now: "",
        nowText: own?.CarrierName ?? "",
        given: said,
        value: "",
        valueText: "",
        isTicked: false,
      });
      const answer = field.ValueString;
      if (!answer || answer === "None") return hidden.has(field.key) ? [] : [row("None")];
      const nameIn = (PatNum: number | null) => family.people.find((one) => one.PatNum === PatNum)?.name ?? "";
      let from: Picked | undefined;
      let relation = "";
      if (answer === "New") {
        const children = insuranceChildren(field, given).filter(({ key }) => !hidden.has(key));
        const saidOf = (what: string) =>
          children.find(({ DbLink }) => /^ins[12]/.test(DbLink) && DbLink.slice(4) === what)?.ValueString.trim() ?? "";
        relation = relations.some(({ value }) => value === saidOf("Relat")) ? saidOf("Relat") : "";
        const typed = saidOf("SubscriberNameF");
        const alike = typed
          ? family.people.filter(({ name }) => isSameName(name, typed) || isSameName(name.split(" ")[0], typed))
          : [];
        const chosen = Number(children.find(({ FieldType }) => FieldType === "PatientList")?.ValueString) || null;
        const PatNumSubscriber =
          chosen ?? (relation === "Self" ? form.PatNum : alike.length === 1 ? (alike[0]?.PatNum ?? null) : null);
        from = {
          PatNumSubscriber,
          CarrierName: saidOf("CarrierName"),
          SubscriberID: saidOf("SubscriberID"),
          GroupName: saidOf("GroupName"),
          GroupNum: saidOf("GroupNum"),
          Employer: saidOf("EmployerName"),
          Phone: saidOf("CarrierPhone"),
        };
      } else from = around.picked.get(answer);
      const gone = "The insurance that was picked isn't there any more.";
      if (!from) return [{ ...row("Existing"), hint: gone, isWaiting: true }];
      const { PatNumSubscriber, CarrierName, SubscriberID, ...others } = from;
      const subscriber = nameIn(PatNumSubscriber);
      const said = [
        CarrierName || "A new insurance",
        subscriber && `subscriber: ${subscriber}`,
        SubscriberID && `ID: ${SubscriberID}`,
      ];
      const shown = row(said.filter(Boolean).join(", "));
      const InsSubNum = Number(/^InsSubNum:(\d+)$/.exec(answer)?.[1]);
      if (InsSubNum && chart.Coverages.some((one) => one.InsSubNum === InsSubNum))
        return [{ ...shown, hint: "The patient has this insurance already." }];
      const isThere = chart.InsPendings.some(
        (one) =>
          one.PatNumSubscriber === PatNumSubscriber &&
          plainNumber(one.SubscriberID ?? "") === plainNumber(SubscriberID) &&
          isSameName(one.CarrierName, CarrierName),
      );
      if (isThere) return [{ ...shown, hint: "It waits already among the pending insurance of the patient." }];
      if (!PatNumSubscriber || !subscriber)
        return [
          {
            ...shown,
            hint: PatNumSubscriber ? "The subscriber isn't in the patient's family." : "No subscriber was picked.",
          },
        ];
      if (!plainNumber(SubscriberID)) return [{ ...shown, hint: "The subscriber ID is blank, so it can't be added." }];
      const isOwn = PatNumSubscriber === form.PatNum;
      // Who has it from somebody else isn't "Self", and who has it from himself is nothing else.
      const value = isOwn ? "Self" : relation === "Self" ? "" : relation;
      const body: Omit<Pending, "Relationship"> = {
        PatNum: form.PatNum,
        PatNumSubscriber,
        Ordinal,
        CarrierName,
        SubscriberID: SubscriberID.replace(/[- ]/g, ""),
        ...Object.fromEntries(Object.entries(others).filter(([, text]) => text)),
        EFormNum: form.EFormNum,
      };
      return marked(around, field, {
        ...shown,
        kind: "relation",
        choices: relations.filter((one) => (one.value === "Self") === isOwn),
        value,
        valueText: relations.find((one) => one.value === value)?.text ?? "",
        isTicked: value !== "",
        does: { to: "Insurance", item: body },
      });
    });
}
/** What is ticked, each a save of its own. */
export const pendingOf = (rows: readonly Row[]): readonly { row: Row; body: Pending }[] =>
  rows.flatMap((row) =>
    row.isTicked && row.does?.to === "Insurance"
      ? [{ row, body: { ...row.does.item, Relationship: row.value as Schemas["Relat"] } }]
      : [],
  );

// ---- Vital signs and patient fields --------------------------------------------------------------------------------------------------------

type VitalName = "Height" | "Weight" | "BpSystolic" | "BpDiastolic" | "Pulse";
const vitals: readonly {
  name: VitalName;
  text: string;
  least: number;
  most: number;
  unit: RegExp;
  isWhole: boolean;
}[] = [
  { name: "Height", text: "Height (in)", least: 10, most: 108, unit: /(?:inches|inch|in\.?|"|'')$/, isWhole: false },
  { name: "Weight", text: "Weight (lb)", least: 1, most: 1500, unit: /(?:pounds?|lbs?\.?|#)$/, isWhole: false },
  { name: "BpSystolic", text: "BP Systolic", least: 50, most: 300, unit: /mm ?hg$/, isWhole: true },
  { name: "BpDiastolic", text: "BP Diastolic", least: 20, most: 200, unit: /mm ?hg$/, isWhole: true },
  { name: "Pulse", text: "Pulse", least: 20, most: 300, unit: /(?:bpm|beats per minute|\/min)$/, isWhole: true },
];
const numberIn = (text: string): number | null =>
  /^\d+(?:[.,]\d+)?$/.test(text.trim()) ? Number(text.trim().replace(",", ".")) : null;
const feet = /^(\d+(?:[.,]\d+)?)\s*(?:'|ft\.?|feet|foot)\s*(?:(\d+(?:[.,]\d+)?)\s*(?:"|''|in\.?|inch|inches)?)?$/;

/** As a patient writes it: 5'10", 160 lbs, 72 bpm. A text says why it can't be taken. */
export function vitalIn(name: VitalName, typed: string): number | string {
  const text = typed.trim().toLowerCase();
  const rule = vitals.find((one) => one.name === name);
  if (!rule) return "not a number";
  const inFeet = name === "Height" ? feet.exec(text) : null;
  const inches = inFeet?.[2] ? numberIn(inFeet[2]) : 0;
  const value = inFeet
    ? inches === null || inches >= 12
      ? null
      : (numberIn(inFeet[1] ?? "") ?? 0) * 12 + inches
    : numberIn(text.replace(rule.unit, ""));
  if (value === null) return "not a number";
  if (rule.isWhole && !Number.isInteger(value)) return "not a whole number";
  return value < rule.least || value > rule.most ? `outside ${rule.least} to ${rule.most}` : value;
}
const faultOf = (name: VitalName) => (typed: string) => {
  const read = vitalIn(name, typed);
  return typeof read === "string" ? `It can't be taken: ${read}.` : undefined;
};

/** A new measurement, also when it is the same as the last one. */
function vitalRows(around: AroundEForm): Row[] {
  const last = around.chart.Vitalsign;
  return vitals.flatMap(({ name, text }): Row[] => {
    const fields = around.given.filter((one) => one.DbLink === `vital${name}` && one.FieldType === "TextField");
    const shown = fields.filter(({ key, ValueString }) => !around.hidden.has(key) && ValueString.trim());
    // Of two that are answered the later one counts.
    const field = shown.at(-1) ?? fields.findLast(({ ValueString }) => ValueString.trim());
    if (!field) return [];
    const given = field.ValueString.trim();
    const read = vitalIn(name, given);
    const fault = faultOf(name)(given);
    const before = last?.[name];
    const nowText = before ? `${before} (${shortDate(last.DateTaken?.slice(0, 10))})` : "";
    return marked(around, field, {
      key: `vital ${name}`,
      section: `Vital Signs, taken ${shortDate(around.takenOn)}`,
      name: text,
      kind: "text",
      now: nowText,
      nowText,
      given,
      value: typeof read === "number" ? String(read) : given,
      valueText: typeof read === "number" ? String(read) : given,
      isTicked: !fault,
      hint: fault,
      check: faultOf(name),
      does: { to: "Vital", item: name },
    });
  });
}

const fitting: Partial<Record<Field["FieldType"], readonly string[]>> = {
  TextField: ["Text", "Currency"],
  DateField: ["Date"],
  CheckBox: ["Checkbox"],
  RadioButtons: ["PickList"],
};
const moneyIn = (text: string): number | null => {
  const plain = text.replace(/[$,\s]/g, "");
  return /^-?\d+(?:\.\d+)?$/.test(plain) ? Number(plain) : null;
};
const boxChoices: readonly Choice[] = [
  { value: "1", text: "Checked" },
  { value: "0", text: "Not checked" },
];

function patFieldRows(around: AroundEForm): Row[] {
  const { given, chart, patFields, today } = around;
  const start = "PatField:";
  const links = [...new Set(given.map(({ DbLink }) => DbLink).filter((link) => link.startsWith(start)))];
  return links.flatMap((link): Row[] => {
    const field = linked(around, link, "TextField", "DateField", "CheckBox", "RadioButtons");
    if (!field) return [];
    const name = link.slice(start.length);
    const def =
      patFields.defs.find((one) => one.FieldName === name) ??
      patFields.defs.find((one) => isSameName(one.FieldName, name));
    const row: Row = {
      key: `field ${name.toLowerCase()}`,
      section: "Patient Fields",
      name: def?.FieldName ?? name,
      kind: "shown",
      now: "",
      nowText: "",
      given: field.ValueString,
      value: "",
      valueText: "",
      isTicked: false,
    };
    const type = def?.FieldType ?? "";
    if (!def || def.IsHidden || !fitting[field.FieldType]?.includes(type))
      return marked(around, field, { ...row, hint: "The practice has no such patient field any more." });
    const now = chart.PatFields.find((one) => isSameName(one.FieldName, def.FieldName))?.FieldValue ?? "";
    const said = field.ValueString.trim();
    const does: Row["does"] = { to: "PatField", item: { FieldName: def.FieldName ?? name, FieldValue: "" } };
    if (type === "Checkbox") {
      const [is, was] = [said === "X" ? "1" : "0", now === "1" ? "1" : "0"];
      const text = (value: string) => boxChoices.find((one) => one.value === value)?.text ?? "";
      // A box that isn't checked takes nothing away by itself.
      const line = {
        ...row,
        kind: "choice" as const,
        choices: boxChoices,
        now: was,
        nowText: text(was),
        given: text(is),
      };
      return marked(around, field, {
        ...line,
        value: is,
        valueText: text(is),
        isTicked: is === "1" && was === "0",
        does,
      });
    }
    if (type === "PickList") {
      if (!said) return [];
      const items = patFields.items
        .filter((one) => one.PatFieldDefNum === def.PatFieldDefNum)
        .map(({ Name = "" }) => Name);
      const item = items.find((one) => one === said) ?? items.find((one) => isSameName(one, said));
      const choices = items.map((value) => ({ value, text: value }));
      const value = item ?? now;
      const line = { ...row, kind: "choice" as const, choices, now, nowText: now, value, valueText: value, does };
      const hint = item ? undefined : "It is none of the choices that the practice has.";
      return marked(around, field, { ...line, isTicked: value !== now, hint });
    }
    const check =
      type === "Currency"
        ? (text: string) => (text && moneyIn(text) === null ? "It can't be taken: not a number." : undefined)
        : type === "Date"
          ? (text: string) => (text && !readDate(text, today).value ? "It can't be taken: not a date." : undefined)
          : undefined;
    const isSame =
      type === "Currency"
        ? moneyIn(said) === moneyIn(now)
        : type === "Date"
          ? readDate(said, today).value === readDate(now, today).value
          : said === now;
    const fault = check?.(said);
    const value = said && !isSame ? (type === "Currency" && !fault ? (moneyIn(said) ?? 0).toFixed(2) : said) : now;
    const line = { ...row, kind: "text" as const, now, nowText: now, given: said, value, valueText: value, does };
    return marked(around, field, { ...line, isTicked: value !== now && !fault, hint: fault, check });
  });
}

// ---- All of them, and what is sent ---------------------------------------------------------------------------------------------------------

type WaitOf = NonNullable<Waits[Section]>[number];
const fieldOf = ({ given }: AroundEForm, { EFormFieldNum }: WaitOf): Field | undefined =>
  given.find((one) => EFormFieldNum && one.EFormFieldNum === EFormFieldNum);
/**
 * Everything that the API says waits has a line, whatever its reason is, also one that this page doesn't know: nobody is to close the form without
 * having seen it. A line that is there and offers nothing says that it waits.
 */
function withWaiting(around: AroundEForm, section: Section, rows: readonly Row[]): readonly Row[] {
  const waits = around.waits?.[section] ?? [];
  const nameIn = (wait: WaitOf): string => {
    const field = fieldOf(around, wait);
    return wait.Name?.trim() || (field ? nameOf(field) : "") || "An answer";
  };
  const isAbout = (wait: WaitOf, row: Row): boolean => {
    const entry = keys.map((key) => wait[key]).find(Boolean);
    if (entry && row.entry === entry) return true;
    if (!wait.Name?.trim()) return wait.Reason === "none_and_named" && row.key === `${section} said none`;
    return [nameIn(wait), `Other - ${nameIn(wait)}`].some((one) => isSameName(row.name, one));
  };
  return [
    ...rows.map((row) =>
      row.kind === "shown" && waits.some((wait) => isAbout(wait, row)) ? { ...row, isWaiting: true } : row,
    ),
    ...waits
      .filter((wait) => !rows.some((row) => isAbout(wait, row)))
      .map((wait, at): Row => {
        const field = fieldOf(around, wait);
        const name = nameIn(wait);
        return {
          ...entryRow({ list: section }, { number: 0, name, text: "", changedAt: null }, field ? wordsOf(field) : null),
          key: `${section} waits ${at}`,
          now: "",
          nowText: "",
          entry: null,
          question: questionOf(field, name),
          hint: "It waits for a decision: look at the form, and enter in the chart what is right.",
          isWaiting: true,
        };
      }),
  ];
}

export function rowsOfEForm(around: AroundEForm, edits: Edits = {}): Row[] {
  const said = answersIn(around);
  const [allergies, problems] = groupsOf(around);
  const picks = around.given.filter(({ FieldType }) => FieldType === "InsPick").map(({ DbLink }) => ordinalOf(DbLink));
  // Where a place of the insurance is picked, its questions belong to what is picked.
  const typedInsurance = insuranceRows(around, said)
    .filter(({ key }) => !picks.some((one) => one === Number(key[3])))
    .flatMap((row) => marked(around, linked(around, row.key, ...anyKind), row));
  const rows = [
    ...personRows(around, said),
    ...typedInsurance,
    ...withWaiting(around, "Allergies", allergies ? namedRows(around, allergies) : []),
    ...withWaiting(around, "Medications", medicationRows(around)),
    ...withWaiting(around, "Problems", problems ? namedRows(around, problems) : []),
    ...pickedRows(around),
    ...patFieldRows(around),
    ...vitalRows(around),
  ].map((row) => edited(row, edits[row.key], around));
  const pressure = (name: string) =>
    rows.find(({ key, isTicked, fault }) => key === `vital ${name}` && isTicked && !fault);
  const [upper, lower] = [pressure("BpSystolic"), pressure("BpDiastolic")];
  const fault = "It can't be taken: not higher than the diastolic value.";
  if (
    !upper ||
    !lower ||
    (vitalIn("BpSystolic", upper.value) as number) > (vitalIn("BpDiastolic", lower.value) as number)
  )
    return rows;
  // Without a tick at the start, and a fault where somebody has set it.
  const isMeant = edits[upper.key] !== undefined;
  return rows.map((row) =>
    row === upper ? { ...row, hint: fault, ...(isMeant ? { fault } : { isTicked: false }) } : row,
  );
}

/** One save for all but the insurance. What is stopped comes before what is added. */
export function bodyOfEForm(rows: readonly Row[], around: AroundEForm, { isDone }: { isDone: boolean }): Body {
  const health: Required<Pick<Health, "Allergies" | "Problems" | "Medications">> = {
    Allergies: [],
    Problems: [],
    Medications: [],
  };
  const PatFields: NonNullable<Body["PatFields"]> = [];
  const Vitals: NonNullable<Health["Vitals"]> = { DateTaken: around.takenOn };
  const ticked = rows.filter(isNew);
  const isStop = ({ does }: Row) =>
    Number(typeof does?.item === "object" && "Do" in does.item && does.item.Do === "Stop");
  for (const { does, value, kind, choices } of [...ticked].sort((one, other) => isStop(other) - isStop(one))) {
    if (does?.to === "Allergies") health.Allergies.push(does.item);
    else if (does?.to === "Problems") health.Problems.push(does.item);
    else if (does?.to === "Medications") health.Medications.push(does.item);
    else if (does?.to === "Vital") Vitals[does.item] = vitalIn(does.item, value) as number;
    else if (does?.to === "PatField")
      PatFields.push({
        ...does.item,
        FieldValue: kind === "choice" && choices === boxChoices && value === "0" ? "" : value,
      });
  }
  const hasVitals = Object.keys(Vitals).length > 1;
  const Health = {
    ...Object.fromEntries(Object.entries(health).filter(([, items]) => items.length > 0)),
    ...(hasVitals && { Vitals }),
  };
  return {
    Source: "EForm",
    EFormNum: around.form.EFormNum,
    ...patientPart(rows, around),
    ...(PatFields.length > 0 && { PatFields }),
    ...(Object.keys(Health).length > 0 && { Health }),
    ...(isDone && { IsImported: true }),
  };
}

/** Its vital signs are of the day when it was given in, else of its own day. */
export const takenOn = (submitted: Day | undefined, shown: Day | undefined, today: Day): Day =>
  [submitted, shown].find((day) => day && parts(day).year > 1880) ?? today;
