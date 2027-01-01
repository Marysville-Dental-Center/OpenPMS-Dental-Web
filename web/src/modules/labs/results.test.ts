// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, test } from "vitest";
import {
  eachOnce,
  flagsOf,
  messagePatient,
  orderFlags,
  orderResults,
  orderRows,
  panelResults,
  type Report,
  reportFlags,
  reportResults,
  resultsIn,
  timeIn,
  timeShown,
  timeTo,
  valueText,
  whoseWords,
  withoutSigns,
} from "./results";
import { bodyOf, type Edits } from "./useOrder";

test("times as HL7 writes them", () => {
  expect(timeIn("20261112113000-0800")).toEqual({ day: "2026-11-12", minutes: 690 });
  expect(timeIn("202611121130")).toEqual({ day: "2026-11-12", minutes: 690 });
  expect(timeIn("20261112")).toEqual({ day: "2026-11-12", minutes: null });
  // A month alone, or another system's own way, is shown as it came.
  expect([timeIn("202611"), timeIn("in the morning"), timeIn(""), timeIn(undefined)]).toEqual([null, null, null, null]);
  expect(timeShown("20261112113000")).toBe("11/12/2026 11:30 AM");
  expect(timeShown("20261112")).toBe("11/12/2026");
  expect(timeShown("202611")).toBe("202611");
  expect(timeTo({ day: "2026-11-12", minutes: 545 })).toBe("20261112090500");
  expect(timeTo({ day: "2026-11-12", minutes: null })).toBe("20261112");
});

test("the value depends on its type", () => {
  expect(valueText({ ValueType: "NM", ObservationValueNumeric: 11.8 })).toBe("11.8");
  expect(valueText({ ValueType: "NM", ObservationValueNumeric: 0 })).toBe("0");
  const range = { ObservationValueComparator: ">", ObservationValueNumber1: 1, ObservationValueNumber2: 64 };
  expect(valueText({ ValueType: "SN", ...range })).toBe(">1");
  expect(valueText({ ValueType: "SN", ...range, ObservationValueSeparatorOrSuffix: ":" })).toBe(">1:64");
  expect(valueText({ ValueType: "CWE", ObservationValueCodedElementTextAlt: "Other" })).toBe("Other");
  expect(valueText({ ValueType: "TS", ObservationValueDateTime: "20261112" })).toBe("11/12/2026");
  expect(valueText({ ValueType: "ST", ObservationValueText: "Clear" })).toBe("Clear");
  expect(valueText({ ValueType: null, ObservationValueText: "Clear" })).toBe("");
});

test("what is out of range is red and always has a word", () => {
  const isRed = (flags: string) => flagsOf(flags).map((one) => [one.text, one.kind === "danger"]);
  expect(isRed("H")).toEqual([["High", true]]);
  expect(isRed("L,AA")).toEqual([
    ["Low", true],
    ["Very Abnormal", true],
  ]);
  expect(isRed("N")).toEqual([]);
  expect(isRed("")).toEqual([]);
  // One that the page doesn't know isn't swallowed.
  expect(isRed("ZZ")).toEqual([["ZZ", false]]);
  for (const flag of [...Object.values(orderFlags), ...Object.values(reportFlags)])
    if (flag) expect(flag.text).toMatch(/\w/);
});

test("an order's results, and those of 2011", () => {
  const [one] = orderResults([
    {
      EhrLabResultNum: 5,
      ObservationIdentifierTextAlt: "Sample value",
      ValueType: "NM",
      ObservationValueNumeric: 3,
      UnitsText: "g",
      AbnormalFlags: "L",
      Notes: [{ Comments: "One^Two" }, { Comments: "Three" }],
    },
  ]);
  expect(one).toMatchObject({ key: 5, name: "Sample value", value: "3", units: "g", comments: "One · Two · Three" });
  expect(panelResults([{ LabResultNum: 1, TestName: "A", AbnormalFlag: "Above" }])[0]?.flags).toEqual([
    { text: "High", kind: "danger" },
  ]);
  expect(panelResults([{ LabResultNum: 1, TestName: "A", AbnormalFlag: "Normal" }])[0]?.flags).toEqual([]);
});

test("how far an order is", () => {
  const words = (ResultCount: number, ResultStatus: "F" | "P" | "X" | "C" | "O") =>
    resultsIn({ ResultCount, ResultStatus });
  expect(words(4, "F")).toEqual({ text: "4 results", kind: "good" });
  expect(words(1, "P")).toEqual({ text: "1 result, preliminary", kind: "attention" });
  expect(words(1, "C")).toEqual({ text: "1 result, corrected", kind: "good" });
  expect(words(0, "O")).toEqual({ text: "Waiting", kind: "attention" });
  expect(words(0, "X").text).toBe("Canceled");
});

test("orders and the panels of 2011 in one list, the newest first", () => {
  const rows = orderRows(
    [
      { EhrLabNum: 1, UsiText: "Old", ResultDateTime: "20190603150000", FillerOrderNum: "F1" },
      { EhrLabNum: 2, UsiText: "Waits", ResultDateTime: "", ObservationDateTimeStart: "20261112" },
    ],
    [{ LabPanelNum: 9, ServiceName: "Panel" }],
    [{ LabResultNum: 1, LabPanelNum: 9, DateTimeTest: "2011-09-20T08:30:00-07:00" }],
    () => "09/20/2011 8:30 AM",
  );
  expect(rows.map((row) => [row.test, row.time, row.number])).toEqual([
    ["Waits", "11/12/2026", ""],
    ["Old", "06/03/2019 3:00 PM", "F1"],
    ["Panel", "09/20/2011 8:30 AM", ""],
  ]);
  expect(rows[2]?.state.text).toBe("1 result, 2011");
});

const report = (more: object): Report =>
  ({ Reports: [], Results: [], Facilities: [], Patient: null, ...more }) as never;

test("a report's results: under their test, without what was never done, with the laboratory's number", () => {
  const result = (MedLabResultNum: number, MedLabNum: number, more: object) => ({
    MedLabResultNum,
    MedLabNum,
    ObsText: `Value ${MedLabResultNum}`,
    ObsValue: "1",
    ResultStatus: "F",
    FacilityNums: [7],
    ...more,
  });
  const rows = reportResults(
    report({
      Reports: [
        { MedLabNum: 1, ObsTestDescript: "Blood", ActionCode: "None" },
        { MedLabNum: 2, ObsTestDescript: "Added", ActionCode: "G" },
        { MedLabNum: 3, ObsTestDescript: "Value 6", ActionCode: "None" },
      ],
      Results: [
        result(1, 1, { AbnormalFlag: "H" }),
        result(2, 1, { ObsValue: "", Note: "" }),
        result(3, 1, { ObsValue: "", ResultStatus: "P" }),
        result(4, 2, { FacilityNums: [5, 7], ObsValue: "TNP" }),
        result(5, 2, { ObsText: "", ObsValue: "", DocNum: 44 }),
        result(6, 3, {}),
      ],
      Facilities: [{ MedLabFacilityNum: 7 }, { MedLabFacilityNum: 5 }],
    }),
  );
  expect(rows.map((row) => [row.key, row.group, row.name, row.value, row.lab])).toEqual([
    [1, "Blood", "Value 1", "1", "01"],
    [3, undefined, "Value 3", "", "01"],
    [4, undefined, "Value 4", "Test Not Performed", "02, 01"],
    [5, undefined, "File", "", "01"],
    [6, undefined, "Value 6", "1", "01"],
  ]);
  expect(rows[0]?.flags).toEqual([{ text: "High", kind: "danger" }]);
});

test("whose report it is", () => {
  const segment = "PID|1||||Nobody^Made Up^X||19660606^060|F";
  expect(messagePatient(segment)).toBe("Nobody, Made Up X, born 06/06/1966");
  expect(messagePatient("PID|1||||Nobody^Made Up|||F")).toBe("Nobody, Made Up");
  expect(messagePatient(undefined)).toBe("");
  const Reports = [{ OriginalPIDSegment: segment, PatientDifference: null }];
  expect(whoseWords(report({ Reports }))).toEqual({
    text: "The laboratory's message is for Nobody, Made Up X, born 06/06/1966.",
    isAnother: false,
  });
  expect(whoseWords(report({ Reports, Patient: { PatNum: 1 } }))).toBeNull();
  const another = [{ OriginalPIDSegment: segment, PatientDifference: "NameAndBirthdate" }];
  const words = whoseWords(report({ Reports: another, Patient: { PatNum: 1 } }));
  expect(words?.isAnother).toBe(true);
  expect(words?.text).toContain("It has another name and birth date than this chart.");
});

test("texts that the laboratory repeats stand there once, and signs of a message not at all", () => {
  expect(eachOnce(["One remark", " one remark", "", undefined, "Two"])).toEqual(["One remark", "Two"]);
  expect(withoutSigns("a|b^c~d\\e&f#g")).toBe("abcdefg");
});

test("a save names every row, sends only what is changed, and leaves out what is deleted", () => {
  const stored = {
    EhrLabNum: 1,
    Notes: [{ EhrLabNoteNum: 10 }],
    Results: [
      { EhrLabResultNum: 20, Notes: [{ EhrLabNoteNum: 11 }] },
      { EhrLabResultNum: 21, Notes: [] },
      { EhrLabResultNum: 22, Notes: [] },
    ],
    CopyTos: [{ EhrLabResultsCopyToNum: 30 }],
    ClinicalInfos: [{ EhrLabClinicalInfoNum: 40 }],
    Specimens: [
      {
        EhrLabSpecimenNum: 50,
        Conditions: [{ EhrLabSpecimenConditionNum: 51 }],
        RejectReasons: [{ EhrLabSpecimenRejectReasonNum: 52 }],
      },
    ],
  };
  const edits: Edits = {
    order: { UsiText: "New" },
    notes: ["A note"],
    results: new Map([[20, { changes: { UnitsID: "g" }, notes: ["Seen"] }]]),
    added: [{ changes: { ObservationIdentifierText: "Added" }, notes: [] }],
    deleted: new Set([22]),
  };
  expect(bodyOf(stored, edits, { PatNum: 912, isAuto: false })).toEqual({
    EhrLabNum: 1,
    UsiText: "New",
    Notes: [{ EhrLabNoteNum: 10 }, { Comments: "A note" }],
    Results: [
      { EhrLabResultNum: 20, UnitsID: "g", Notes: [{ EhrLabNoteNum: 11 }, { Comments: "Seen" }] },
      { EhrLabResultNum: 21, Notes: [] },
      { ObservationIdentifierText: "Added", Notes: [] },
    ],
    CopyTos: [{ EhrLabResultsCopyToNum: 30 }],
    ClinicalInfos: [{ EhrLabClinicalInfoNum: 40 }],
    Specimens: [
      {
        EhrLabSpecimenNum: 50,
        Conditions: [{ EhrLabSpecimenConditionNum: 51 }],
        RejectReasons: [{ EhrLabSpecimenRejectReasonNum: 52 }],
      },
    ],
  });
  const fresh: Edits = { order: {}, notes: [], results: new Map(), added: [], deleted: new Set() };
  expect(bodyOf(undefined, fresh, { PatNum: 912, isAuto: true })).toEqual({
    PatNum: 912,
    IsNewOrder: true,
    AutoOrderNumber: true,
    Notes: [],
    Results: [],
    CopyTos: [],
    ClinicalInfos: [],
    Specimens: [],
  });
});
