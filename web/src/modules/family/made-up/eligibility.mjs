// SPDX-License-Identifier: AGPL-3.0-or-later
// Asking a payer, for the made-up web server: nobody is asked, and the same invented answer comes at once. Until the first request there is none.
const fixed = [
  ["ISA", "00", " ".repeat(10), "00", " ".repeat(10), "ZZ", "EXPAYER".padEnd(15), "ZZ", "EXPRACTICE".padEnd(15)],
  ["261201", "0900", "^", "00501", "000000001", "0", "T", ":"],
].flat();
const message = (name) =>
  [
    fixed.join("*"),
    "GS*HB*EXPAYER*EXPRACTICE*20261201*0900*1*X*005010X279A1",
    "ST*271*0001*005010X279A1",
    "HL*1**20*1",
    "NM1*PR*2*EXAMPLE DENTAL PLAN*****PI*EX001",
    "HL*2*1*21*1",
    "HL*3*2*22*0",
    `NM1*IL*1*${name.LName}*${name.FName}****MI*EX-12345`.toUpperCase(),
    "DMG*D8*19800101",
    "DTP*346*D8*20260101",
    "EB*1*IND*35**EXAMPLE PPO",
    "EB*C*IND*30***23*75",
    "EB*C*FAM*30***23*225",
    "EB*C*IND*30***29*25",
    "EB*F*IND*30***23*2000",
    "EB*F*IND*30***29*1480",
    "EB*A*IND*23^4^41*****0",
    "EB*A*IND*25*****0.2",
    "EB*A*IND*36*****0.5",
    "EB*I*IND*38",
    "EB*F*IND*41",
    "HSD*VS*2***34*6",
    "EB*D*IND*35",
    "MSG*Ask for an estimate before large work",
    "SE*22*0001",
    "GE*1*1",
    "IEA*1*000000001",
  ]
    .map((one) => `${one}~`)
    .join("\n");

/** `names`: who a patient is. `subscriberOf`: whose a subscription is. */
export function eligibilityAnswers({ names, subscriberOf, refuse }) {
  const requests = [];
  const find = (number) => {
    const found = requests.find((one) => one.EtransNum === Number(number));
    if (!found) throw refuse(404, "not_found", "No such request");
    return found;
  };
  const etagOf = (one) => `"request-${one.EtransNum}-${one.version}"`;
  const check = ({ request }, one) => {
    if (request.headers["if-match"] !== etagOf(one))
      throw refuse(412, "precondition_failed", "Changed by somebody else");
  };
  const shown = ({ version: _, ...one }) => ({ ...one, ETag: etagOf({ ...one, version: _ }) });
  return [
    [
      /^GET \/api\/v1\/insplans\/(\d+)\/BenefitRequests$/,
      (_, query, number) => ({
        Items: requests
          .filter((one) => one.PlanNum === Number(number) && one.InsSubNum === Number(query.get("InsSubNum")))
          .map(({ EtransNum, Etype, DateTimeTrans, Note, PatNum }) => ({
            ...{ EtransNum, Etype, DateTimeTrans, Note, PatNum },
            PatientName: PatNum === null ? null : names(PatNum),
          }))
          .toReversed(),
        Covers: [],
      }),
    ],
    [
      /^POST \/api\/v1\/etranss\/Eligibility$/,
      ({ given: { PatNum, PlanNum, InsSubNum } }) => {
        const EtransNum = 7001 + requests.length * 2;
        requests.push({
          ...{ EtransNum, PlanNum, InsSubNum, version: 1, Etype: "BenefitInquiry270", MessageText: "" },
          PatNum: PatNum === subscriberOf(InsSubNum) ? null : PatNum,
          DateTimeTrans: new Date().toISOString().slice(0, 19),
          AckEtransNum: EtransNum + 1,
          Note: "Normal 271 response.",
        });
        return { EtransNum, AckEtransNum: EtransNum + 1, AckEtype: "BenefitResponse271", Pending: false };
      },
    ],
    [
      /^GET \/api\/v1\/etranss\/(700\d)\/Edit$/,
      (_, __, number) => {
        const one = find(number);
        const Ack = {
          ...{ EtransNum: one.AckEtransNum, Etype: "BenefitResponse271", DateTimeTrans: one.DateTimeTrans },
          ...{ MessageText: message(names(subscriberOf(one.InsSubNum))), ETag: '"answer"' },
        };
        const SubscriberDates = [{ Qualifier: "346", DateFrom: "2026-01-01", DateTo: null }];
        return {
          ...{ Etrans: shown(one), Ack, Claim: null, IsClaimGone: false, HasErasNotListed: false },
          BenefitAnswer: { SubscriberDates, IsGroupNumMatch: true },
          Covers: [],
        };
      },
    ],
    [
      /^POST \/api\/v1\/etranss\/(700\d)\/Note$/,
      (from, _, number) => {
        const one = find(number);
        check(from, one);
        Object.assign(one, from.given, { version: one.version + 1 });
        return shown(one);
      },
    ],
    [
      /^POST \/api\/v1\/etranss\/(700\d)\/DeleteEligibility$/,
      (from, _, number) => {
        const one = find(number);
        check(from, one);
        requests.splice(requests.indexOf(one), 1);
        return undefined;
      },
    ],
  ];
}
