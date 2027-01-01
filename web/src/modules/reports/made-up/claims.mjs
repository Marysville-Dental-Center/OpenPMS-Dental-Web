// SPDX-License-Identifier: AGPL-3.0-or-later
// Outstanding Insurance Claims with invented rows that can be given to somebody, tracked and cleared, for the made-up web server and the tests.

const days = 86_400_000;
const before = (today, count) => new Date(Date.parse(`${today}T00:00:00Z`) - count * days).toISOString().slice(0, 10);

const option = (Name, Kind, more = {}) => ({
  Name,
  Kind,
  Values: null,
  Category: null,
  Conditions: null,
  Default: Kind === "YesNo" ? false : null,
  DefaultPreference: null,
  MayBeEmpty: false,
  Description: "",
  ...more,
});

export const claimOptions = [
  option("DateBy", "Choice", { Values: ["DateSent", "DateSentOrig", "DateService"], Default: "DateSent" }),
  option("PreAuths", "Choice", { Values: ["Include", "Exclude", "Only"], Default: "Include" }),
  option("Users", "Users"),
  option("Tracking", "Definition", { Category: "ClaimCustomTracking" }),
  option("TrackingError", "Definition", { Category: "ClaimErrorCode" }),
  option("IncludeSuppressed", "YesNo"),
];
export const claimColumns =
  "ClaimNum:Claim CarrierNum:Carrier Carrier:Text CarrierPhone:Text ClaimType:Text UserNum:User PatNum:Patient Patient:Text PatientBirthdate:Date DateService:Date DateSent:Date DateSentOrig:Date TrackingDefNum:Definition TrackingDate:Date TrackingErrorDefNum:Definition SuppressedUntil:Date Amount:Money+ GroupNum:Text GroupName:Text Subscriber:Text SubscriberBirthdate:Date SubscriberID:Text";

const def = (DefNum, Category, ItemName, ItemValue, ItemOrder) => ({
  DefNum,
  Category,
  ItemName,
  ItemValue,
  ItemOrder,
  IsHidden: false,
});
export const claimLists = {
  Defs: [
    def(9321, "ClaimCustomTracking", "Called, in process", "", 10),
    def(9322, "ClaimCustomTracking", "Waiting for EOB", "", 11),
    def(9331, "ClaimErrorCode", "Missing X-ray", "The payer asks for an X-ray of the tooth.", 0),
    def(9332, "ClaimErrorCode", "Subscriber ID", "The payer doesn't know the subscriber.", 1),
  ],
  // Who may be given a claim: the first two users.
  GroupPermissions: [{ GroupPermKey: "9301", UserGroupNum: 9301, PermType: "ClaimSentEdit" }],
  UserGroupAttaches: [
    { UserGroupAttachNum: 9301, UserNum: 1, UserGroupNum: 9301 },
    { UserGroupAttachNum: 9302, UserNum: 2, UserGroupNum: 9301 },
  ],
};

const carriers = ["Example Dental Plan", "Placeholder Mutual", "Sample Insurance"];
// Carrier, type, user, patient, name, age in days, fee, tracking, error
const first = [
  [0, "P", 2, 913, "Blank, Finn", 72, 865, 9322, 9331],
  [0, "S", 2, 914, "Testcase, Kim", 70, 148.5, null, null],
  [0, "P", null, 912, "Mockup, Ada", 51, 438, 9321, null],
  [0, "PreAuth", null, 915, "Stencil, Dan", 44, 1180, null, null],
  [1, "P", null, 916, "Mock, Ivo", 63, 224, null, null],
  [1, "P", null, 917, "Filler, Ben", 55, 96, null, 9332],
  [1, "P", 1, 918, "Sketch, Leo", 37, 187, null, null],
  [2, "P", 1, 912, "Mockup, Ada", 86, 1240, 9321, null],
  [2, "P", 1, 914, "Testcase, Kim", 78, 312, 9322, null],
  [2, "S", null, 913, "Blank, Finn", 49, 75, null, null],
  [2, "P", 1, 916, "Mock, Ivo", 41, 1310, null, null],
  [2, "P", null, 918, "Sketch, Leo", 33, 342.5, null, null],
];
/** Those of the made-up deliveries: two held, one that failed, one to mail. */
const numbers = [48830, 48824, 48828];

/** The claims of one made-up server. They go when they are cleared. */
export function makeClaims(today) {
  let claims = first.map(
    ([carrier, ClaimType, UserNum, PatNum, Patient, age, Amount, TrackingDefNum, TrackingErrorDefNum], at) => {
      const sent = before(today, age);
      return {
        ClaimNum: numbers[at] ?? 9_400 + at,
        CarrierNum: carrier + 1,
        Carrier: carriers[carrier],
        CarrierPhone: `555-017${carrier}`,
        ClaimType,
        UserNum,
        PatNum,
        Patient,
        PatientBirthdate: `19${70 + at}-04-0${1 + (at % 9)}`,
        DateService: before(today, age + 1),
        DateSent: sent,
        DateSentOrig: sent,
        TrackingDefNum,
        TrackingDate: TrackingDefNum && before(today, 20 + at),
        TrackingErrorDefNum,
        SuppressedUntil: null,
        Amount,
        GroupNum: `EX-${100 + at}`,
        GroupName: "Example Works",
        Subscriber: Patient,
        SubscriberBirthdate: `19${70 + at}-04-0${1 + (at % 9)}`,
        SubscriberID: `EX00${1000 + at}`,
      };
    },
  );
  // ProcNum, who, code, place, diagnoses, coverages, claims made, fee
  let procs = [
    [9601, 0, "EX001", "Office", [], ["Primary"], [], 180],
    [9602, 0, "EX002", "Office", [], ["Primary"], [], 95.5],
    [9603, 2, "EX001", "Office", [], ["Primary", "Secondary"], [], 180],
    [9604, 3, "EX003", "Office", [], ["Primary", "Secondary"], ["Primary"], 1240],
    [9605, 5, "EX002", "Office", [], ["Primary"], [], 95.5],
  ];
  let overcharged = [
    [
      51,
      "Procedure",
      9651,
      912,
      "Mockup, Ada",
      912,
      "Mockup, Ada",
      before(today, 20),
      1,
      "EX003",
      false,
      400,
      0,
      400,
      460,
      60,
      460,
      60,
    ],
    [
      52,
      "Adjustment",
      9652,
      914,
      "Testcase, Kim",
      913,
      "Blank, Finn",
      before(today, 12),
      2,
      null,
      true,
      90,
      10,
      80,
      92.5,
      12.5,
      0,
      0,
    ],
  ];
  const change = (ClaimNums, more) => {
    claims = claims.map((one) => (ClaimNums.includes(one.ClaimNum) ? { ...one, ...more } : one));
  };
  const fits = {
    DateFrom: (one, day, by) => one[by] >= day,
    DateTo: (one, day, by) => one[by] <= day,
    PatNums: ({ PatNum }, all) => all.includes(PatNum),
    Text: ({ Carrier }, text) => Carrier.toLowerCase().includes(text.toLowerCase()),
    PreAuths: ({ ClaimType }, which) => which === "Include" || (ClaimType === "PreAuth") === (which === "Only"),
    Users: ({ UserNum }, all) => all.includes(UserNum ?? 0),
    Tracking: ({ TrackingDefNum }, one) => (TrackingDefNum ?? 0) === one,
    TrackingError: ({ TrackingErrorDefNum }, one) => TrackingErrorDefNum === one,
  };
  return {
    rows: (body) => {
      const { Options = {}, ...asked } = { DateTo: before(today, 30), ...body };
      const choices = Object.entries({ ...asked, ...Options }).filter(([name, value]) => fits[name] && value !== null);
      return claims.filter((one) =>
        choices.every(([name, value]) => fits[name](one, value, Options.DateBy ?? "DateSent")),
      );
    },
    usualTo: before(today, 30),
    notBilled: () => procs,
    overcharged: () => overcharged,
    routes: {
      "POST /claimtrackings/Assign": ({ given: { ClaimNums, UserNum } }) => {
        change(ClaimNums, { UserNum: UserNum || null });
        return { Items: [], Next: null, ServerDateTime: new Date().toISOString() };
      },
      "POST /claims/CustomTracking": ({ given: { ClaimNums, TrackingDefNum, TrackingErrorDefNum } }) => {
        change(ClaimNums, {
          TrackingDefNum: TrackingDefNum || null,
          TrackingErrorDefNum: TrackingErrorDefNum || null,
          TrackingDate: TrackingDefNum ? today : null,
        });
      },
      "POST /payplans/OffsetOvercharged": ({ given: { Items } }) => {
        overcharged = overcharged.filter(([, , FKey]) => !Items.some((one) => one.FKey === FKey));
        return { Offset: Items.map((one) => ({ ...one, PayPlanChargeNum: 1, Principal: -60 })), NotOffset: [] };
      },
      "POST /claims/FromProcedures": ({ given: { ProcNums, HasPriClaim } }) => {
        const own = procs.filter(([ProcNum]) => ProcNums.includes(ProcNum));
        procs = procs.filter((one) => !own.includes(one));
        const count = (own[0]?.[5].length ?? 0) - (HasPriClaim ? 1 : 0);
        return { Claims: Array.from({ length: count }, (_, at) => ({ ClaimNum: 9_700 + at })), Messages: [] };
      },
      "POST /claims/ZeroOut": ({ given: { ClaimNums } }) => {
        claims = claims.filter(({ ClaimNum }) => !ClaimNums.includes(ClaimNum));
      },
    },
  };
}
