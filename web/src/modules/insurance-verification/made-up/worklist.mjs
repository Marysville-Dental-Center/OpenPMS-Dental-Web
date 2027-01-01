// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up verifications, and the saves that change them.
const add = (day, count) => new Date(Date.parse(`${day}T12:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10);

const status = (DefNum, ItemName, ItemColor, ItemOrder) => ({
  DefNum,
  Category: "InsuranceVerificationStatus",
  ItemName,
  ItemColor,
  ItemOrder,
  ItemValue: "",
  IsHidden: false,
});
export const statuses = [
  status(7401, "Called, wait", -2_184_448, 0),
  status(7402, "Fax sent", -6_250_336, 1),
  status(7403, "Ready to check", -14_722_070, 2),
];
export const prefs = {
  InsVerifyAppointmentScheduledDays: "7",
  InsVerifyAppointmentScheduledDaysMedicaid: "14",
  InsVerifyPatientEnrollmentDays: "30",
  InsVerifyPatientEnrollmentDaysMedicaid: "1",
  InsVerifyBenefitEligibilityDays: "180",
  InsVerifyBenefitEligibilityDaysMedicaid: "90",
  InsVerifyDaysFromPastDueAppt: "7",
  InsVerifyDaysFromPastDueApptMedicaid: "7",
  InsVerifyMedicaidFilingCodes: "3",
};
const carriers = {
  1: ["Sample Insurance", "5035550199"],
  2: ["Example Dental", "5035550198"],
  3: ["Model State Plan", "5035550197"],
};

/** `people`: who has a visit. `change`: tells the others that something changed. */
export function makeWorklist({ today, people, refuse, needs, change = () => {} }) {
  const verification = (InsVerifyNum, VerifyType, FKey, more) => ({
    InsVerifyNum,
    VerifyType,
    FKey,
    DateLastVerified: null,
    UserNum: null,
    DefNum: null,
    DateLastAssigned: null,
    Note: "",
    DateTimeEntry: `${add(today, -400)}T08:00:00-08:00`,
    HoursAvailableForVerification: 0,
    SecDateTEdit: `${add(today, -3)}T08:00:00-08:00`,
    ...more,
  });
  /** day, time, whose, carrier, what is due ("p" patient, "i" plan, "b" both), verified so many days ago, more of the verification. */
  const lines = [
    [1, "08:00", 0, 1, "b", 210, { UserNum: 1, DateLastAssigned: `${add(today, -1)}T15:20:00-08:00` }],
    [1, "10:00", 1, 2, "p", 45, { UserNum: 1, DefNum: 7401, Note: "Asked about the waiting period." }],
    [1, "13:00", 2, 1, "i", 200, { UserNum: 2, DefNum: 7403 }],
    [1, "14:00", 3, 2, "b", null, {}],
    [2, "08:30", 4, 3, "p", 31, {}],
    [2, "09:00", 5, 1, "p", 60, { UserNum: 2 }],
    [3, "11:00", 6, 2, "i", 190, { DefNum: 7402, Note: "Fax of the benefits is on its way." }],
    [4, "09:00", 7, 3, "b", null, {}],
    [-2, "09:30", 8, 1, "p", 50, { UserNum: 1 }],
    [-5, "15:00", 9, 2, "b", 300, {}],
  ];
  let rows = lines.map(([ahead, time, at, CarrierNum, due, ago, more], index) => {
    const who = people[at % people.length];
    const DateLastVerified = ago === null ? null : add(today, -ago);
    const number = 300 + index * 2;
    const of = (VerifyType, InsVerifyNum, FKey) =>
      verification(InsVerifyNum, VerifyType, FKey, { DateLastVerified, ...more });
    const coverage = of("PatientEnrollment", number, 500 + index);
    const plan = of("InsuranceBenefit", number + 1, 600 + index);
    const [CarrierName, CarrierPhone] = carriers[CarrierNum];
    return {
      InsVerify: due === "i" ? plan : coverage,
      PlanInsVerify: due === "b" ? plan : null,
      PlanInsVerifyETag: null,
      ETag: '"1"',
      PatNum: who.PatNum,
      AptNum: 800 + index,
      AptDateTime: `${add(today, ahead)}T${time}:00-08:00`,
      ClinicNum: null,
      PatPlanNum: 500 + index,
      InsSubNum: 550 + index,
      PlanNum: 600 + index,
      CarrierNum,
      CarrierName,
      CarrierPhone,
      IsMedicaid: CarrierNum === 3,
      LName: who.LName,
      FName: who.FName,
      MiddleI: "",
      Preferred: "",
      Birthdate: "xx/xx/xxxx",
      Subscriber: who.PatNum,
      SubscriberID: `SAMPLE-44${10 + index}`,
      SubscriberLName: who.LName,
      SubscriberFName: who.FName,
      SubscriberMiddleI: "",
      SubscriberPreferred: "",
      SubscriberBirthdate: who.Birthdate,
      SubscriberSSN: "xxxxx1234",
      GroupName: "Sample Works",
      GroupNum: "1001",
      PlanNote: index % 3 === 0 ? "Ask for the department of benefits." : "",
      EmpName: "Example Works",
    };
  });
  const both = (row) => [row.InsVerify, row.PlanInsVerify].filter(Boolean);
  let history = [
    {
      InsVerifyHistNum: 1,
      InsVerifyNum: 300,
      VerifyUserNum: 2,
      UserNum: 1,
      DefNum: 7401,
      VerifyType: "PatientEnrollment",
      FKey: 500,
      DateLastVerified: add(today, -210),
      DateLastAssigned: null,
      Note: "Active, no waiting period.",
    },
  ];
  const numbers = (query, name) => (query.get(name) ?? "").split(",").filter(Boolean).map(Number);
  const read = (query) => {
    const isPast = query.get("PastDue") === "true";
    const user = query.get("UserNum");
    const [wanted, of] = [numbers(query, "CarrierNums"), query.get("DefNum")];
    const Items = rows.filter((row) => {
      const day = row.AptDateTime.slice(0, 10);
      const kind = row.IsMedicaid ? "Medicaid" : "";
      const last = query.get(`DateTo${kind}`) ?? add(today, Number(prefs[`InsVerifyAppointmentScheduledDays${kind}`]));
      return (
        (isPast ? day < today : day >= (query.get(`DateFrom${kind}`) ?? today) && day <= last) &&
        (user === null || (row.InsVerify.UserNum ?? 0) === Number(user)) &&
        (of === null || row.InsVerify.DefNum === Number(of)) &&
        (wanted.length === 0 || wanted.includes(row.CarrierNum)) &&
        (!query.get("Filing") || (query.get("Filing") === "Medicaid") === row.IsMedicaid)
      );
    });
    Items.sort((one, other) => (one.AptDateTime < other.AptDateTime ? -1 : 1));
    return {
      Items,
      Covers: { PatNums: [...new Set(Items.map(({ PatNum }) => PatNum))] },
      ServerDateTime: `${today}T09:00:00-08:00`,
    };
  };
  const tell = () => change({ Type: "insverify.updated", Resource: "insverifies" });
  return {
    read,
    rows: () => rows,
    routes: {
      "GET /insverifies/Worklist": ({ query }) => read(query),
      "POST /insverifies/ClearExpired": ({ session }) => {
        needs(session, "InsuranceVerification");
        return { Count: 0 };
      },
      "POST /insverifies/Assign": ({ session, body }) => {
        needs(session, "InsuranceVerification");
        const wanted = new Set(body.InsVerifyNums);
        const found = rows.flatMap(both).filter((one) => wanted.has(one.InsVerifyNum));
        if (found.length < wanted.size) throw refuse(409, "gone", "One of them is there no more");
        const { InsVerifyNums: _, ...changes } = body;
        const set = { ...changes, DateLastAssigned: `${today}T09:05:00-08:00` };
        const next = (one) => (one && wanted.has(one.InsVerifyNum) ? { ...one, ...set } : one);
        rows = rows.map((row) => ({ ...row, InsVerify: next(row.InsVerify), PlanInsVerify: next(row.PlanInsVerify) }));
        tell();
        return { Count: found.length };
      },
      "GET /insverifyhists": ({ query }) => ({
        Items: history.filter((one) => one.InsVerifyNum === Number(query.get("InsVerifyNum"))),
        Next: null,
        ServerDateTime: `${today}T09:00:00-08:00`,
      }),
    },
    /** POST /insverifies/{InsVerifyNum}/Verify */
    verify(session, number) {
      needs(session, "InsuranceVerification");
      const one = rows.flatMap(both).find((each) => each.InsVerifyNum === number);
      if (!one) throw refuse(404, "not_found", "It is there no more");
      history = [
        { ...one, InsVerifyHistNum: history.length + 1, VerifyUserNum: 1, DateLastVerified: today },
        ...history,
      ];
      rows = rows
        .map((row) =>
          row.InsVerify === one
            ? { ...row, InsVerify: row.PlanInsVerify, PlanInsVerify: null }
            : row.PlanInsVerify === one
              ? { ...row, PlanInsVerify: null }
              : row,
        )
        .filter((row) => row.InsVerify);
      tell();
      return { ...one, DateLastVerified: today, UserNum: null, DefNum: null, Note: "" };
    },
  };
}
