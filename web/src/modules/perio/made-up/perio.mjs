// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for the perio chart, in the shapes of the API's specification. All numbers are invented. What is typed is kept until this
// program ends, and each save moves the exam's version on, as the real server does.
//
//   912  four exams, the last of them of today and not finished; teeth 1, 16, 17 and 32 are skipped; an implant at 19
//   913  no exam yet
//   others  one exam

const sites = ["MBvalue", "Bvalue", "DBvalue", "MLvalue", "Lvalue", "DLvalue"];
const none = Object.fromEntries(sites.map((site) => [site, -1]));
const one = (SequenceType, IntTooth, values) => ({
  SequenceType,
  IntTooth,
  ToothValue: -1,
  ...none,
  ...Object.fromEntries(values.map((value, at) => [sites[at], value])),
});
const mobility = (IntTooth, ToothValue) => ({ SequenceType: "Mobility", IntTooth, ToothValue, ...none });
/** The same numbers each time, and no pattern that one sees. */
const mixed = (seed, tooth, at) => (seed * 31 + tooth * 17 + at * 7 + ((tooth * at) % 5)) % 11;
const teeth = Array.from({ length: 28 }, (_, at) => (at < 14 ? at + 2 : at + 4));
const isBack = (tooth) => [2, 3, 14, 15, 18, 19, 30, 31].includes(tooth);

function readings(seed, until = 32) {
  return teeth
    .filter((tooth) => tooth <= until)
    .flatMap((tooth) => {
      const depth = (at) =>
        2 + (mixed(seed, tooth, at) > 5 ? 1 : 0) + (isBack(tooth) && mixed(seed, tooth, at) > 7 ? 2 : 0);
      const marks = (at) => {
        const now = mixed(seed + 3, tooth, at);
        return (
          (now === 1 ? 1 : 0) + (now === 2 && isBack(tooth) ? 4 : 0) + (now === 3 && tooth > 22 && tooth < 28 ? 8 : 0)
        );
      };
      const six = [0, 1, 2, 3, 4, 5];
      return [
        one("Probing", tooth, six.map(depth)),
        one("BleedSupPlaqCalc", tooth, six.map(marks)),
        ...(seed === 4 ? [one("MGJ", tooth, [-1, 6 + (tooth % 2), -1, ...(tooth > 16 ? [-1, 6, -1] : [])])] : []),
        ...(tooth % 9 === 3 ? [one("GingMargin", tooth, [1, 1, 0])] : []),
        ...(tooth === 11 ? [one("GingMargin", tooth, [-1, 102])] : []),
        ...(tooth === 14 || tooth === 30 ? [one("Furcation", tooth, [-1, 1, -1, -1, 1])] : []),
        ...(tooth === 25 ? [mobility(tooth, 1)] : []),
      ];
    });
}

const skipped = [1, 16, 17, 32];
const notes = {
  4: "Made-up note: deeper at 14 and 30. Shown how to clean between the back teeth.",
  3: "Made-up note: more red places than in December.",
};

export const perioLists = {
  Prefs: [
    ["PerioRedProb", "4"],
    ["PerioRedMGJ", "3"],
    ["PerioRedGing", "2"],
    ["PerioRedCAL", "5"],
    ["PerioRedFurc", "1"],
    ["PerioRedMob", "1"],
    ["PerioRedAttGing", "1"],
    ["PerioDefaultProbeDepths", "323".repeat(64)],
  ].map(([PrefName, ValueString]) => ({ PrefName, ValueString })),
  ForkSettings: [{ SettingKey: "PerioAutoSaveSeconds", SettingValue: "60" }],
  Providers: [
    { ProvNum: 31, Abbr: "R. Muster", IsHidden: false },
    { ProvNum: 32, Abbr: "K. Pattern", IsHidden: false },
  ],
};

/** `problem(status, code, title)` makes a refusal, `tell(event)` an event, `beside(request, body)` the screen that comes with a save. */
export function perioRoutes({ today, problem, tell, beside }) {
  const patients = new Map();
  let last = 700;
  let saves = 0;
  /** With the offset of the practice, as the API writes each time. */
  const stamp = () => {
    saves += 1;
    return `${new Date(Date.now() + saves * 1000 - 8 * 3_600_000).toISOString().slice(0, 19)}-08:00`;
  };
  const exam = (PatNum, ExamDate, ProvNum, Measures, Note = "") => {
    last += 1;
    return {
      PerioExamNum: last,
      PatNum,
      ExamDate,
      ProvNum,
      Note,
      Measures,
      SkippedTeeth: skipped,
      DateTMeasureEdit: stamp(),
      version: 1,
    };
  };
  const of = (PatNum) => {
    if (!patients.has(PatNum))
      patients.set(
        PatNum,
        PatNum === 913
          ? []
          : PatNum === 912
            ? [
                exam(912, "2025-06-03", 32, readings(1)),
                exam(912, "2025-12-12", 32, readings(2)),
                exam(912, "2026-06-15", 31, readings(3), notes[3]),
                exam(912, today, 31, readings(4, 24), notes[4]),
              ]
            : [exam(PatNum, "2026-06-15", 31, readings(5))],
      );
    return patients.get(PatNum);
  };
  const shown = ({ version, ...rest }) => ({ ...rest, ETag: `"${rest.PerioExamNum}.${version}"` });
  const chart = (PatNum) => ({
    PatNum,
    Exams: of(PatNum).map(shown),
    MissingTeeth: ["1", "16", "17", "32"],
    ImplantTeeth: PatNum === 912 ? [19] : [],
    CrownTeeth: [],
    Covers: { PatNums: [PatNum] },
  });
  const find = (num) =>
    [...patients.values()].flat().find((each) => each.PerioExamNum === num) ?? fail(404, "not_found", "No such exam");
  const fail = (...why) => {
    throw problem(...why);
  };
  const saved = (found, answer, request) => {
    found.version += 1;
    tell({ Type: "perioexam.updated", Resource: "perioexams", Key: found.PerioExamNum, PatNum: found.PatNum });
    // As the server: one event for the exam, one for its readings, and both before the answer.
    tell({ Type: "periomeasure.updated", Resource: "periomeasures", Key: found.PerioExamNum, PatNum: found.PatNum });
    const { ETag, ...body } = shown(found);
    answer.setHeader("ETag", ETag);
    return { ...body, ...beside(request, "getPerioChart", () => chart(found.PatNum)) };
  };
  const checked = (num, request) => {
    const found = find(num);
    if (request.headers["if-match"] !== shown(found).ETag) fail(412, "precondition_failed", "Changed by somebody else");
    return found;
  };
  return {
    "GET /api/v1/patients/{}/PerioChart": (_session, _query, _answer, _request, PatNum) => chart(PatNum),
    "POST /api/v1/perioexams": (_session, body, answer, request) => {
      const all = of(body.PatNum);
      const before = body.Kind === "Copy" ? all.at(-1)?.Measures : undefined;
      const usual =
        body.Kind === "Default" ? teeth.map((tooth) => one("Probing", tooth, [3, 2, 3, 3, 2, 3])) : undefined;
      const made = exam(
        body.PatNum,
        body.ExamDate ?? today,
        body.ProvNum ?? 31,
        before ?? usual ?? body.Measures ?? [],
        body.Note ?? "",
      );
      made.SkippedTeeth = body.SkippedTeeth ?? all.at(-1)?.SkippedTeeth ?? skipped;
      all.push(made);
      return saved(made, answer, request);
    },
    "PUT /api/v1/perioexams/{}/Measures": (_session, { Measures }, answer, request, num) => {
      const found = checked(num, request);
      const isSame = (a, b) => a.SequenceType === b.SequenceType && a.IntTooth === b.IntTooth;
      found.Measures = [...found.Measures.filter((each) => !Measures.some((now) => isSame(each, now))), ...Measures];
      found.DateTMeasureEdit = stamp();
      return saved(found, answer, request);
    },
    "PUT /api/v1/perioexams/{}/SkippedTeeth": (_session, { ToothNums }, answer, request, num) => {
      const found = checked(num, request);
      found.SkippedTeeth = ToothNums;
      return saved(found, answer, request);
    },
    "PUT /api/v1/perioexams/{}": (_session, body, answer, request, num) =>
      saved(Object.assign(checked(num, request), body), answer, request),
    "DELETE /api/v1/perioexams/{}": (_session, _body, _answer, request, num) => {
      const { PatNum } = checked(num, request);
      patients.set(
        PatNum,
        of(PatNum).filter((each) => each.PerioExamNum !== num),
      );
      tell({ Type: "perioexam.deleted", Resource: "perioexams", Key: num, PatNum });
    },
  };
}
