// SPDX-License-Identifier: AGPL-3.0-or-later
// A made-up dental school: two classes, two courses, three students, one instructor, their requirements and one evaluation. Saves change them.
const person = (ProvNum, LName, FName, more) => ({
  ProvNum,
  Abbr: `SCH${ProvNum}`,
  LName,
  FName,
  IsHidden: false,
  IsInstructor: false,
  SchoolClassNum: null,
  ...more,
});
/** `instructor`: the user's provider is the instructor of the school. */
export const lists = {
  Providers: [
    person(9001, "Teacher", "Tess", { IsInstructor: true }),
    person(9011, "Sample", "Stu", { SchoolClassNum: 1 }),
    person(9012, "Example", "Eli", { SchoolClassNum: 1 }),
    person(9013, "Demo", "Dee", { SchoolClassNum: 2 }),
  ],
};
const usual = {
  SchoolClasses: [
    { SchoolClassNum: 1, GradYear: 2028, Descript: "Dental" },
    { SchoolClassNum: 2, GradYear: 2027, Descript: "Hygiene" },
  ],
  SchoolCourses: [
    { SchoolCourseNum: 1, CourseID: "EX 101", Descript: "Sample Clinic I" },
    { SchoolCourseNum: 2, CourseID: "EX 202", Descript: "Sample Clinic II" },
  ],
};

export function makeSchool({ today, refuse }) {
  let last = 500;
  const nextNumber = () => {
    last += 1;
    return last;
  };
  let version = 1;
  const etag = () => `"${version}"`;
  const rows = {
    Providers: structuredClone(lists.Providers),
    SchoolClasses: structuredClone(usual.SchoolClasses),
    SchoolCourses: structuredClone(usual.SchoolCourses),
    needed: [
      { ReqNeededNum: 11, Descript: "Two crowns", SchoolClassNum: 1, SchoolCourseNum: 1 },
      { ReqNeededNum: 12, Descript: "Five fillings", SchoolClassNum: 1, SchoolCourseNum: 1 },
    ],
    scales: [
      {
        GradingScaleNum: 21,
        ScaleType: "PickList",
        Description: "A to F",
        IsInUse: true,
        Items: [
          { GradingScaleItemNum: 211, GradeShowing: "A", GradeNumber: 4, Description: "Excellent" },
          { GradingScaleItemNum: 212, GradeShowing: "B", GradeNumber: 3, Description: "Good" },
          { GradingScaleItemNum: 213, GradeShowing: "F", GradeNumber: 0, Description: "Failed" },
        ],
      },
      { GradingScaleNum: 22, ScaleType: "Weighted", Description: "Points", IsInUse: false, Items: [] },
    ],
    forms: [
      {
        EvaluationDefNum: 31,
        SchoolCourseNum: 1,
        EvalTitle: "Crown preparation",
        GradingScaleNum: 21,
        Criterions: [
          {
            EvaluationCriterionDefNum: 311,
            CriterionDescript: "Margins",
            IsCategoryName: false,
            GradingScaleNum: 21,
            ItemOrder: 0,
            MaxPointsPoss: 0,
          },
          {
            EvaluationCriterionDefNum: 312,
            CriterionDescript: "Reduction",
            IsCategoryName: false,
            GradingScaleNum: 21,
            ItemOrder: 1,
            MaxPointsPoss: 0,
          },
        ],
      },
    ],
    evaluations: [
      {
        EvaluationNum: 41,
        InstructNum: 9001,
        StudentNum: 9011,
        SchoolCourseNum: 1,
        EvalTitle: "Crown preparation",
        DateEval: today,
        GradingScaleNum: 21,
        OverallGradeShowing: "A",
        OverallGradeNumber: 4,
        Notes: "",
        Criterions: [
          {
            EvaluationCriterionNum: 411,
            CriterionDescript: "Margins",
            IsCategoryName: false,
            GradingScaleNum: 21,
            GradeShowing: "A",
            GradeNumber: 4,
            Notes: "",
            ItemOrder: 0,
            MaxPointsPoss: 0,
          },
          {
            EvaluationCriterionNum: 412,
            CriterionDescript: "Reduction",
            IsCategoryName: false,
            GradingScaleNum: 21,
            GradeShowing: "A",
            GradeNumber: 4,
            Notes: "",
            ItemOrder: 1,
            MaxPointsPoss: 0,
          },
        ],
      },
    ],
    required: [
      {
        ReqStudentNum: 51,
        ReqNeededNum: 11,
        Descript: "Two crowns",
        SchoolCourseNum: 1,
        ProvNum: 9011,
        AptNum: null,
        PatNum: null,
        InstructorNum: null,
        DateCompleted: null,
      },
      {
        ReqStudentNum: 52,
        ReqNeededNum: 12,
        Descript: "Five fillings",
        SchoolCourseNum: 1,
        ProvNum: 9011,
        AptNum: null,
        PatNum: null,
        InstructorNum: 9001,
        DateCompleted: today,
      },
    ],
  };
  const all = (Items, more) => ({
    Items,
    Next: null,
    ServerDateTime: `${today}T09:00:00-08:00`,
    Covers: { PatNums: [] },
    ...more,
  });
  const find = (kind, key, num) => {
    const one = rows[kind].find((each) => each[key] === num);
    if (!one) throw refuse(404, "not_found", "It isn't there.");
    return one;
  };
  const isOld = (ifMatch) => ifMatch && ifMatch !== etag();
  const guard = (ifMatch) => {
    if (isOld(ifMatch)) throw refuse(412, "changed_meanwhile", "It has changed since.");
  };
  const change = (kind, key, num, body) => {
    const next = { ...(num ? find(kind, key, num) : {}), ...body, [key]: num || nextNumber() };
    rows[kind] = num ? rows[kind].map((one) => (one[key] === num ? next : one)) : [...rows[kind], next];
    version += 1;
    return { body: next, etag: etag() };
  };
  const drop = (kind, key, num) => {
    find(kind, key, num);
    rows[kind] = rows[kind].filter((one) => one[key] !== num);
    return {};
  };
  /** A whole record: rows that are named keep what isn't sent, and one that isn't named goes. */
  const store = (kind, key, part, partKey, { body: sent, ifMatch }) => {
    guard(ifMatch);
    const num = sent[key] || 0;
    const old = num ? (find(kind, key, num)[part] ?? []) : [];
    const parts = sent[part].map((one) => ({
      ...old.find((each) => one[partKey] && each[partKey] === one[partKey]),
      ...one,
      [partKey]: one[partKey] || nextNumber(),
    }));
    return change(kind, key, num, { ...sent, [part]: parts });
  };
  const table = (path, kind, key) => ({
    [`GET /${path}/{}`]: ({ num }) => ({ body: find(kind, key, num), etag: etag() }),
    [`POST /${path}`]: ({ body }) => change(kind, key, 0, body),
    [`PUT /${path}/{}`]: ({ num, body, ifMatch }) => {
      guard(ifMatch);
      return change(kind, key, num, body);
    },
    [`DELETE /${path}/{}`]: ({ num, ifMatch }) => {
      guard(ifMatch);
      return drop(kind, key, num);
    },
  });
  const studentOf = (num) => lists.Providers.find((one) => one.ProvNum === num);
  const routes = {
    ...table("schoolclasses", "SchoolClasses", "SchoolClassNum"),
    ...table("schoolcourses", "SchoolCourses", "SchoolCourseNum"),
    ...table("reqneededs", "needed", "ReqNeededNum"),
    ...table("reqstudents", "required", "ReqStudentNum"),
    "GET /reqneededs/All": () => ({ body: { Items: rows.needed }, etag: etag() }),
    "PUT /reqneededs": ({ body, ifMatch }) => {
      guard(ifMatch);
      rows.needed = body.Items.map((one) => ({ ...one, ReqNeededNum: one.ReqNeededNum || nextNumber() }));
      version += 1;
      return { body: { Items: rows.needed }, etag: etag() };
    },
    "GET /reqstudents": ({ query }) => ({
      body: all(
        rows.required.filter((one) =>
          query.get("ReqNeededNum")
            ? one.ReqNeededNum === Number(query.get("ReqNeededNum"))
            : one.AptNum === Number(query.get("AptNum")),
        ),
      ),
    }),
    "POST /reqstudents/SaveForAppointment": ({ body: { AptNum, Items, Removed } }) => {
      rows.required = rows.required.filter((one) => !Removed.includes(one.ReqStudentNum));
      for (const one of Items)
        if (one.ReqStudentNum) Object.assign(find("required", "ReqStudentNum", one.ReqStudentNum), one);
        else
          rows.required.push({
            ...one,
            ...{ ReqStudentNum: nextNumber(), AptNum, PatNum: 912, DateCompleted: null, SchoolCourseNum: 1 },
            Descript: find("needed", "ReqNeededNum", one.ReqNeededNum).Descript,
          });
      return { body: { Items: rows.required } };
    },
    "GET /reqstudents/ClassCounts": ({ query }) => ({
      body: all(
        lists.Providers.filter((one) => one.SchoolClassNum === Number(query.get("SchoolClassNum"))).map((one) => {
          const own = rows.required.filter(
            (each) => each.ProvNum === one.ProvNum && each.SchoolCourseNum === Number(query.get("SchoolCourseNum")),
          );
          const { ProvNum, LName, FName } = one;
          return {
            ProvNum,
            LName,
            FName,
            Count: own.length,
            CountCompleted: own.filter((each) => each.DateCompleted).length,
          };
        }),
      ),
    }),
    "GET /reqstudents/OfStudent": ({ query }) => ({
      body: all(
        rows.required
          .filter((one) => one.ProvNum === Number(query.get("ProvNum")))
          .map((one) => ({
            ...one,
            ETag: etag(),
            CourseID: rows.SchoolCourses.find((each) => each.SchoolCourseNum === one.SchoolCourseNum)?.CourseID ?? "",
            LName: "",
            FName: "",
            MiddleI: "",
            Preferred: "",
            AptDateTime: null,
            ProcDescript: "",
          })),
        { ProvNum: Number(query.get("ProvNum")) },
      ),
    }),
    "GET /providers/{}/Whole": ({ num }) => {
      const Provider = rows.Providers.find((one) => one.ProvNum === num);
      if (!Provider) return undefined;
      const User = num === 9013 ? null : { UserNum: num, UserName: `user${num}` };
      return { body: { Provider, User }, etag: etag() };
    },
    "POST /providers/Save": ({ body: { ProvNum, Provider }, ifMatch }) => {
      if (ProvNum) guard(ifMatch);
      const num = ProvNum || nextNumber();
      const next = { ...(rows.Providers.find((one) => one.ProvNum === num) ?? person(num, "", "", {})), ...Provider };
      rows.Providers = [...rows.Providers.filter((one) => one.ProvNum !== num), next];
      version += 1;
      return { body: { ProvNum: num, KeptClinicNums: [] } };
    },
    "POST /providers/SetColors": ({ body: { ProvNums, ...colors } }) => {
      rows.Providers = rows.Providers.map((one) => (ProvNums.includes(one.ProvNum) ? { ...one, ...colors } : one));
      return {};
    },
    "GET /gradingscales": () => ({ body: all(rows.scales) }),
    "GET /gradingscales/{}/Whole": ({ num }) => ({ body: find("scales", "GradingScaleNum", num), etag: etag() }),
    "POST /gradingscales/Save": (asked) => store("scales", "GradingScaleNum", "Items", "GradingScaleItemNum", asked),
    "DELETE /gradingscales/{}": ({ num }) => drop("scales", "GradingScaleNum", num),
    "GET /evaluationdefs": () => ({ body: all(rows.forms) }),
    "GET /evaluationdefs/{}/Whole": ({ num }) => ({ body: find("forms", "EvaluationDefNum", num), etag: etag() }),
    "POST /evaluationdefs/Save": (asked) =>
      store("forms", "EvaluationDefNum", "Criterions", "EvaluationCriterionDefNum", asked),
    "POST /evaluationdefs/{}/Copy": ({ num }) => {
      const { EvaluationDefNum: _, ...form } = find("forms", "EvaluationDefNum", num);
      return change("forms", "EvaluationDefNum", 0, { ...form, EvalTitle: `${form.EvalTitle}-copy` });
    },
    "DELETE /evaluationdefs/{}": ({ num }) => drop("forms", "EvaluationDefNum", num),
    "GET /evaluations": ({ query }) => ({
      body: all(
        rows.evaluations.filter(
          (one) =>
            one.DateEval >= query.get("DateStart") &&
            one.DateEval <= query.get("DateEnd") &&
            (!query.get("InstructNum") || one.InstructNum === Number(query.get("InstructNum"))) &&
            (!query.get("SchoolCourseNum") || one.SchoolCourseNum === Number(query.get("SchoolCourseNum"))),
        ),
      ),
    }),
    "GET /evaluations/{}/Whole": ({ num }) => ({ body: find("evaluations", "EvaluationNum", num), etag: etag() }),
    "POST /evaluations/Save": (asked) =>
      store("evaluations", "EvaluationNum", "Criterions", "EvaluationCriterionNum", {
        ...asked,
        body: { ...(!asked.body.EvaluationNum && { InstructNum: 9001 }), ...asked.body },
      }),
    "DELETE /evaluations/{}": ({ num }) => drop("evaluations", "EvaluationNum", num),
    "GET /dispsupplies/Shown": ({ query }) => ({
      body: all(
        studentOf(Number(query.get("ProvNum")))?.ProvNum === 9011
          ? [
              {
                DispSupplyNum: 61,
                SupplyNum: 1,
                ProvNum: 9011,
                DateDispensed: today,
                DispQuantity: 2,
                Note: "",
                Descript: "Sample burs",
              },
            ]
          : [],
        { Count: 0 },
      ),
    }),
    "POST /usergroups/SetDentalSchool": ({ body }) => ({ body: { Count: 3, ...(body.IsDryRun && { Refusals: [] }) } }),
  };
  return {
    lists: () => ({
      Providers: rows.Providers,
      SchoolClasses: rows.SchoolClasses,
      SchoolCourses: rows.SchoolCourses,
    }),
    /** Nothing where the name is none of these. */
    answer: (name, asked) => {
      const num = Number(/\/(\d+)(\/|$)/.exec(name)?.[1]) || undefined;
      return routes[name.replace(/\/\d+(?=\/|$)/, "/{}")]?.({ ...asked, num });
    },
  };
}
