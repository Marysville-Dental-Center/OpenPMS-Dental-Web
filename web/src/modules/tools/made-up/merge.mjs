// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up records of which some are there twice, and the merges that make one of them.
import { people } from "../../../../dev/people.mjs";

const provider = (ProvNum, Abbr, FName, LName, more) => ({
  ProvNum,
  Abbr,
  FName,
  LName,
  NationalProvID: `10000000${ProvNum}`,
  IsHidden: false,
  ProvStatus: "Active",
  ...more,
});
const referral = (ReferralNum, LName, FName, more) => ({
  ReferralNum,
  LName,
  FName,
  Title: "",
  City: "Sampletown",
  NotPerson: false,
  IsDoctor: false,
  IsHidden: false,
  ...more,
});
const medication = (MedicationNum, MedName, GenericNum = MedicationNum, more = {}) => ({
  MedicationNum,
  MedName,
  GenericNum,
  RxCui: null,
  IsHidden: false,
  ...more,
});
const def = (DefNum, Category, ItemName, ItemValue = "") => ({
  DefNum,
  Category,
  ItemName,
  ItemValue,
  ItemOrder: DefNum,
  IsHidden: false,
});
const carrier = (CarrierNum, CarrierName, more) => ({
  CarrierNum,
  CarrierName,
  Address: "1 Example Street",
  Address2: "",
  City: "Sampletown",
  State: "OR",
  Zip: "97000",
  Phone: "(503)555-0190",
  ElectID: "99999",
  TIN: "",
  IsHidden: false,
  IsCDA: false,
  NoSendElect: "SendElect",
  ...more,
});

/** The practice's lists, as the tests give them to the page. */
export const makeLists = () => ({
  Providers: [
    provider(1, "EXAM", "Erin", "Example"),
    provider(12, "EXAM2", "Erin", "Example", { NationalProvID: "1000000099" }),
    provider(3, "OLD", "Sam", "Sample", { IsHidden: true, ProvStatus: "Deleted" }),
  ],
  Referrals: [
    referral(51, "Trial", "Gina", { Title: "DDS", IsDoctor: true }),
    referral(52, "Trial", "G.", { IsDoctor: true }),
  ],
  Medications: [
    medication(71, "Sample tablets"),
    medication(72, "Sample tabs", 72, { RxCui: 123 }),
    medication(73, "Brandsample", 71),
  ],
  Defs: [
    def(201, "BillingTypes", "Standard Account"),
    def(202, "BillingTypes", "Collection", "C"),
    def(203, "BillingTypes", "Sent to collection", "C"),
    def(301, "ImageCats", "Patient Pictures"),
    def(302, "ImageCats", "Photos"),
    def(401, "AdjTypes", "Discount"),
  ],
  DiseaseDefs: [
    { DiseaseDefNum: 81, DiseaseName: "Example condition", Icd10Code: "X00", SnomedCode: "", IsHidden: false },
    { DiseaseDefNum: 82, DiseaseName: "Example cond.", Icd10Code: "", SnomedCode: "", IsHidden: false },
  ],
  Carriers: [
    carrier(61, "Sample Insurance"),
    carrier(62, "Sample Ins.", { Phone: "", ElectID: "88888", NoSendElect: "NoSendElect" }),
  ],
  Employers: [
    { EmployerNum: 91, EmpName: "Example Works" },
    { EmployerNum: 92, EmpName: "Example Works Inc." },
  ],
  FeeScheds: [
    { FeeSchedNum: 11, Description: "Standard" },
    { FeeSchedNum: 12, Description: "Sample PPO" },
  ],
  ClaimForms: [{ ClaimFormNum: 1, Description: "Example form" }],
  InsFilingCodes: [{ InsFilingCodeNum: 1, Descript: "Commercial" }],
  InsFilingCodeSubtypes: [],
  Programs: [],
});

const plan = (PlanNum, more) => ({
  PlanNum,
  CarrierNum: 61,
  EmployerNum: 91,
  GroupNum: "4711",
  GroupName: "Example group",
  PlanType: "",
  FeeSched: 11,
  MonthRenew: 0,
  IsHidden: false,
  PlanNote: "",
  CobRule: "Basic",
  ...more,
});

export function mergeRoutes({ refuse, needs, lists = makeLists() }) {
  const merged = new Map();
  const take = (name, key, number) => {
    const at = lists[name].findIndex((one) => one[key] === number);
    if (at < 0) throw refuse(404, "not_found", "No such record");
    return lists[name].splice(at, 1)[0];
  };
  const discountPlans = [
    { DiscountPlanNum: 31, Description: "Sample Savings", FeeSchedNum: 12, DefNum: 401, IsHidden: false, PatCount: 14 },
    {
      DiscountPlanNum: 32,
      Description: "Sample Savings old",
      FeeSchedNum: 11,
      DefNum: 401,
      IsHidden: false,
      PatCount: 3,
    },
  ];
  const allergies = [
    { AllergyDefNum: 41, Description: "Made-up pills", IsHidden: false, MedicationNum: null, UniiCode: "" },
    { AllergyDefNum: 42, Description: "Made up pills", IsHidden: false, MedicationNum: null, UniiCode: "" },
  ];
  const plans = [
    plan(801),
    plan(802, { GroupName: "", PlanType: "p", FeeSched: 12, MonthRenew: 7, PlanNote: "Call before crowns." }),
  ];
  const benefits = [
    { BenefitNum: 1, PlanNum: 801, PatPlanNum: null, BenefitType: "CoInsurance", Percent: 80, MonetaryAmt: -1 },
    { BenefitNum: 2, PlanNum: 802, PatPlanNum: null, BenefitType: "CoInsurance", Percent: 50, MonetaryAmt: -1 },
  ];
  const whole = (PatNum) => people.find((one) => one.PatNum === PatNum);
  const nameOf = ({ PatNum, LName, FName }) => ({ PatNum, LName, FName, MiddleI: "", Preferred: "" });
  /** Ines Sample (287) is the same person as Ines Demo (912), and Jon Demo (911) heads the family. */
  const fields = {
    287: { "Preferred day": "Friday", "Found us by": "Friend", School: "Example School" },
    912: { "Preferred day": "Thursday", "Found us by": "Friend" },
  };
  return {
    "GET /patients/Merge": ({ query, session }) => {
      needs(session, "PatientMerge");
      return {
        Patients: query
          .getAll("PatNums")
          .flatMap((each) => each.split(","))
          .map((each) => {
            const one = whole(Number(each));
            if (!one) throw refuse(409, "patient_deleted", "Deleted");
            return {
              ...nameOf(one),
              Title: "",
              Birthdate: one.Birthdate,
              Gender: "Unknown",
              Age: 2026 - Number(one.Birthdate.slice(0, 4)),
            };
          }),
      };
    },
    "GET /patients/{}/MergedInto": ({ nums: [PatNum] }) => ({
      PatNum,
      IsMerged: merged.has(PatNum),
      Into: merged.has(PatNum) ? [nameOf(whole(merged.get(PatNum)))] : [],
    }),
    "GET /familymodules/{}": ({ nums: [PatNum] }) => {
      const own = whole(PatNum);
      const Guarantor = own.Guarantor ?? PatNum;
      const Members = people.filter((one) => one.PatNum === Guarantor || one.Guarantor === Guarantor);
      return {
        PatNum,
        Family: {
          Guarantor,
          SuperFamily: null,
          Members: Members.map((one) => ({ ...nameOf(one), Guarantor, PatStatus: "Patient" })),
        },
        MemberFacts: [],
        OtherPatients: [],
        Insurance: [{ PatNum, Items: PatNum === 440 ? [{ PatPlan: {} }] : [] }],
        DiscountPlanSub: PatNum === 533 || PatNum === 655 ? { DiscountSubNum: PatNum, PatNum } : null,
        PatFields: Object.entries(fields[PatNum] ?? {}).map(([FieldName, FieldValue], at) => ({
          PatFieldNum: PatNum * 10 + at,
          PatNum,
          FieldName,
          FieldValue,
        })),
        Covers: [PatNum],
        ETags: [],
      };
    },
    "POST /patients/Merge": ({ body, session }) => {
      needs(session, "PatientMerge");
      merged.set(body.PatNumFrom, body.PatNumInto);
      return { ...whole(body.PatNumInto), FilesNotMoved: 0 };
    },
    "GET /patients/RecordUses": ({ query }) => ({
      Uses: {
        Medication: [{ Use: "Patients", Count: 7, Items: [], HasMore: false }],
        Referral: [{ Use: "Patients", Count: 1, Items: [], HasMore: false }],
        Carrier: [{ Use: "Subscribers", Count: 1204, Items: [], HasMore: false }],
        Employer: [
          { Use: "Patients", Count: 3, Items: [], HasMore: false },
          { Use: "Subscribers", Count: 2, Items: [], HasMore: false },
        ],
      }[query.get("Kind")],
    }),
    "GET /providers/{}/Uses": ({ session }) => {
      needs(session, "ProviderMerge");
      return { CountPatients: 42, CountClaims: 118 };
    },
    "POST /providers/Merge": ({ body }) => {
      const gone = lists.Providers.find((one) => one.ProvNum === body.ProvNumFrom);
      Object.assign(gone ?? {}, { IsHidden: true, ProvStatus: "Deleted" });
      return lists.Providers.find((one) => one.ProvNum === body.ProvNumInto) ?? {};
    },
    "POST /referrals/Merge": ({ body }) => take("Referrals", "ReferralNum", body.ReferralNumFrom),
    "POST /medications/Merge": ({ body }) => {
      take("Medications", "MedicationNum", body.FromNum);
      return { RowsChanged: 7 };
    },
    "POST /definitions/Merge": ({ body }) => {
      const gone = lists.Defs.find((one) => one.DefNum === body.DefNumFrom);
      if (gone) gone.IsHidden = true;
    },
    "POST /diseasedefs/Merge": ({ body }) => {
      const gone = take("DiseaseDefs", "DiseaseDefNum", body.FromNum);
      return {
        DiseaseNameDiscarded: gone.DiseaseName,
        DiseaseNameKept: lists.DiseaseDefs[0]?.DiseaseName,
        CountProblemsMoved: 5,
        CountPatientsWithBoth: 1,
        CountSheetFieldDefsNamingDiscarded: 2,
      };
    },
    "POST /carriers/{}/Combine": ({ nums: [CarrierNum], body }) => {
      for (const number of body.CarrierNums) take("Carriers", "CarrierNum", number);
      return { CarrierNum, DeletedCarrierNums: body.CarrierNums, PlansMoved: 3, Refused: [] };
    },
    "POST /employers/Combine": ({ body }) => {
      for (const number of body.EmployerNums.slice(1)) take("Employers", "EmployerNum", number);
      return lists.Employers[0];
    },
    "GET /discountplans": () => ({ Items: [...discountPlans], Next: null }),
    "POST /discountplans/{}/Merge": ({ nums: [number], body }) => {
      discountPlans.splice(
        discountPlans.findIndex((one) => one.DiscountPlanNum === body.FromDiscountPlanNum),
        1,
      );
      return discountPlans.find((one) => one.DiscountPlanNum === number);
    },
    "GET /allergydefs": () => ({ Items: [...allergies], Next: null }),
    "POST /allergydefs/Merge": ({ body }) => {
      allergies.splice(
        allergies.findIndex((one) => one.AllergyDefNum === body.FromNums[0]),
        1,
      );
      return allergies[0];
    },
    "GET /insplans/Shown": ({ query }) => {
      const Items = plans
        .map((one) => ({
          ...one,
          ETag: '"1"',
          CarrierName: "Sample Insurance",
          EmpName: "Example Works",
          Phone: "(503)555-0190",
          Address: "1 Example Street",
          City: "Sampletown",
          State: "OR",
          Zip: "97000",
          SubscriberCount: one.PlanNum === 801 ? 12 : 1,
        }))
        .filter(
          (one) =>
            String(one.PlanNum).includes(query.get("PlanNumHas") ?? "") &&
            one.CarrierName.toLowerCase().includes((query.get("CarrierName") ?? "").toLowerCase()) &&
            one.EmpName.toLowerCase().includes((query.get("EmpName") ?? "").toLowerCase()),
        );
      return { Items, Count: Items.length, Next: null, Covers: { PatNums: [] } };
    },
    "GET /insplans/{}": ({ nums: [PlanNum], pass }) => {
      const one = plans.find((each) => each.PlanNum === PlanNum);
      if (!one && pass !== undefined && PlanNum < 800) return pass;
      if (!one) throw refuse(404, "not_found", "No such plan");
      return one;
    },
    "GET /benefits": ({ query }) => ({
      Items: benefits.filter(({ PlanNum }) => PlanNum === Number(query.get("PlanNum"))),
      Next: null,
    }),
    "POST /insplans/{}/Merge": ({ nums: [PlanNum], body }) => {
      for (const number of body.PlanNums)
        plans.splice(
          plans.findIndex((one) => one.PlanNum === number),
          1,
        );
      return { PlanNum, MergedPlanNums: body.PlanNums, Refused: [] };
    },
  };
}
