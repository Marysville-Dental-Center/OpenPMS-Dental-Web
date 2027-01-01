// SPDX-License-Identifier: AGPL-3.0-or-later
// An enrollment file (834) and who its members are: made up.

const line = (...parts) => `${parts.join("*")}~`;
const envelope = (kind, body) =>
  [
    `ISA*00*${" ".repeat(10)}*00*${" ".repeat(10)}*ZZ*${"SAMPLE".padEnd(15)}*ZZ*${"EXAMPLE".padEnd(15)}*261230*0900*^*00501*000000001*0*T*:~`,
    line("GS", kind, "SAMPLE", "EXAMPLE", "20261230", "0900", "1", "X", "005010X220A1"),
    line("ST", "834", "0001", "005010X220A1"),
    line("BGN", "00", "1", "20261230", "0900", "", "", "", "4"),
    ...body,
    line("SE", "99", "0001"),
    line("GE", "1", "1"),
    line("IEA", "1", "000000001"),
  ].join("\n");

const member = (relation, id, last, first, birth, gender, ssn, covered, more = [], after = []) => [
  line("INS", relation === "18" ? "Y" : "N", relation, "021", "", "A", "", "", "FT"),
  line("REF", "0F", id),
  line("REF", "1L", "G-100"),
  line("NM1", "IL", "1", last, first, "", "", "", ...(ssn ? ["34", ssn] : [])),
  ...more,
  line("DMG", "D8", birth, gender),
  ...after,
  ...covered.flatMap(([code, from, to]) => [
    line("HD", code, "", "DEN", "SAMPLE PLAN"),
    ...(from ? [line("DTP", "348", "D8", from)] : []),
    ...(to ? [line("DTP", "349", "D8", to)] : []),
  ]),
];
const begins = [["021", "20270101"]];
const payer = [
  line("N1", "P5", "Sample Employer", "FI", "000000000"),
  line("N1", "IN", "Sample Insurance", "FI", "000000001"),
];

export const memberFile = envelope("BE", [
  ...payer,
  ...member("18", "TEST0912", "Demo", "Ines", "19790314", "F", "000000912", begins, [
    line("PER", "IP", "", "HP", "5555550112", "EM", "ines@example.com"),
    line("N3", "1 Sample Street"),
    line("N4", "Sampletown", "WA", "00000"),
  ]),
  ...member("19", "TEST0912", "Demo", "Leo", "20140602", "M", "", begins),
  ...member("18", "TEST0440", "Model", "Carla", "19650217", "F", "000000440", [["002", "", "20261231"]]),
  ...member(
    "18",
    "TEST0821",
    "Example",
    "Eva",
    "19720430",
    "F",
    "000000821",
    begins,
    [],
    [
      line("NM1", "36", "2", "Sample Employer"),
      line("PER", "EP", "", "TE", "5555550100"),
      line("N3", "2 Sample Street"),
      line("N4", "Sampletown", "WA", "00000"),
    ],
  ),
  ...member("18", "TEST0663", "Mock", "Hugo", "19590521", "M", "000000663", begins),
]);
/** X12 too, but an answer to a claim. */
export const otherFile = envelope("HP", payer);

const known = { demo: { ines: [912], leo: [913] }, model: { carla: [440] }, mock: { hugo: [663, 1663] } };

/** For the tests only: the made-up web server answers for its own patients. */
export const patientAnswers = (today) => {
  const patient = (PatNum) => ({
    PatNum,
    LName: { 440: "Model", 912: "Demo", 913: "Demo" }[PatNum] ?? "Example",
    FName: { 440: "Carla", 912: "Ines", 913: "Leo" }[PatNum] ?? "Eva",
    MiddleI: "",
    Birthdate: { 440: "1965-02-17", 912: "1979-03-14", 913: "2014-06-02" }[PatNum] ?? "1972-04-30",
    Gender: PatNum === 913 ? "Male" : "Female",
    SSN: PatNum === 913 ? "" : `•••-••-0${PatNum}`,
    HmPhone: "",
    Email: "",
  });
  return Object.entries({
    "POST /patients/Search": ({ body }) => ({
      Items: [],
      HasMore: false,
      Matches: (body.Members ?? []).map(({ LName, FName }) => ({
        PatNums: known[LName.toLowerCase()]?.[FName.toLowerCase()] ?? [],
      })),
      ServerDateTime: `${today}T09:08:00-08:00`,
    }),
    "GET /patients/{}": ({ nums: [PatNum] }) => patient(PatNum),
    "PUT /patients/{}": ({ nums: [PatNum], body }) => ({ ...patient(PatNum), ...body }),
    "POST /patients": ({ body }) => ({ ...body, PatNum: 1821 }),
    "GET /employers": () => ({ Items: [], Next: null, ServerDateTime: `${today}T09:08:00-08:00` }),
    "POST /employers": ({ body }) => ({ ...body, EmployerNum: 31 }),
  });
};

export const memberAnswers = () =>
  Object.entries({
    "POST /insplans/ImportMember": ({ body: { PatNum, Coverages } }) => ({
      CarrierNum: 3,
      IsCarrierCreated: false,
      Coverages: Coverages.map(({ IsDropped = false }) => ({
        // Of one of them the plan here has another group number.
        Result: IsDropped ? "Dropped" : PatNum === 913 ? "PlanDiffers" : "Written",
        PlanNum: 41,
        InsSubNum: 42,
        PatPlanNum: 43,
        IsPlanCreated: false,
        IsInsSubCreated: true,
        IsPatPlanCreated: true,
        Differs: PatNum === 913 ? ["GroupNum"] : [],
      })),
      DroppedPatPlanNums: [],
    }),
  });
