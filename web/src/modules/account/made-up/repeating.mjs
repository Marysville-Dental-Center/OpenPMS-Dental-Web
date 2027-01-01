// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up answers for repeating charges: they open, and are changed, made and deleted. Manual adds nothing here. All of it is invented.
export function repeatAnswers({ of, all, refuse }) {
  let last = 2790;
  const versions = new Map();
  const tagOf = (number) => `"repeat ${versions.get(number) ?? 1}"`;
  const stored = (number) => {
    const one = all()
      .flat()
      .find(({ RepeatChargeNum }) => RepeatChargeNum === Number(number));
    if (!one) throw refuse(404, "not_found", "The charge has been deleted.");
    return one;
  };
  const isSeen = ({ request }, number) => {
    if (request.headers["if-match"] !== tagOf(Number(number)))
      throw refuse(412, "precondition_failed", "Somebody else changed it");
  };
  return [
    [
      /^GET \/api\/v1\/repeatcharges\/(\d+)$/,
      ({ answer }, _, number) => {
        const one = stored(number);
        answer.setHeader("ETag", tagOf(one.RepeatChargeNum));
        return one;
      },
    ],
    [
      /^POST \/api\/v1\/repeatcharges\/Save$/,
      (session, { PatNum, RepeatChargeNum, Answers, UnearnedTypes, BillingCycleDay, ...body }) => {
        const more = { ...body, ...(UnearnedTypes && { UnearnedTypes: UnearnedTypes.join(",") }) };
        if (!RepeatChargeNum) {
          const made = { RepeatChargeNum: ++last, PatNum, ...more };
          of(PatNum).push(made);
          return made;
        }
        isSeen(session, RepeatChargeNum);
        versions.set(RepeatChargeNum, (versions.get(RepeatChargeNum) ?? 1) + 1);
        return Object.assign(stored(RepeatChargeNum), more);
      },
    ],
    [
      /^DELETE \/api\/v1\/repeatcharges\/(\d+)$/,
      (session, _, number) => {
        const one = stored(number);
        isSeen(session, number);
        for (const charges of all()) if (charges.includes(one)) charges.splice(charges.indexOf(one), 1);
      },
    ],
    [
      /^POST \/api\/v1\/repeatcharges\/(\d+)\/AddNow$/,
      (_, __, number) => ({ ProcNum: 0, RepeatChargeNum: stored(number).RepeatChargeNum }),
    ],
  ];
}
