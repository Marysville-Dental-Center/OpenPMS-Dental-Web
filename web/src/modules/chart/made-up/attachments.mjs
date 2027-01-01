// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up attachments for the claim: what the payers want for procedure 4711 of patient 912, and what is chosen for it. For every other procedure they
// want nothing.
const wanting = 4711;

export function attachmentRoutes(refuse) {
  let version = 1;
  let chosen = { DocNums: [], Narrative: null };
  let completedBy = null;
  const answer = (number) => {
    if (number !== wanting)
      return {
        ...{ ProcNum: number, PatNum: 912, ProvNum: 1, ProcCode: "EX110", State: "NotNeeded", Narrative: null },
        ...{ Requirements: [], Missing: [], DocNums: [], SuggestedDocNums: [], ETag: '"a0"' },
      };
    const isDraft = chosen.DocNums.length > 0 || chosen.Narrative !== null;
    return {
      ...{ ProcNum: number, PatNum: 912, ProvNum: 1, ProcCode: "EX274" },
      State: completedBy ? "Completed" : isDraft ? "Draft" : "Needed",
      Requirements: [
        { Ordinal: 1, PayerNum: 1, Required: ["RB", "03"], Recommended: ["XP"] },
        { Ordinal: 2, PayerNum: 2, Required: ["RB"] },
      ],
      Missing: [...(chosen.DocNums.length > 0 ? [] : ["RB"]), ...(chosen.Narrative ? [] : ["03"])],
      SuggestedDocNums: [],
      ...chosen,
      CompletedByUserNum: completedBy,
      DateTimeCompleted: null,
      ETag: `"a${version}"`,
    };
  };
  return [
    [/^GET \/api\/v1\/procedurelogs\/(\d+)\/Attachments$/, (_session, _query, number) => answer(Number(number))],
    [
      /^PUT \/api\/v1\/procedurelogs\/(\d+)\/Attachments$/,
      (_session, body, number) => {
        chosen = body;
        completedBy = null;
        version += 1;
        return answer(Number(number));
      },
    ],
    [
      /^POST \/api\/v1\/procedurelogs\/(\d+)\/Attachments\/Complete$/,
      (session, _query, number) => {
        const now = answer(Number(number));
        if (now.Missing.length > 0) throw refuse(409, "attachments_missing", "Something is still missing", now);
        completedBy = session.user.UserNum;
        version += 1;
        return answer(Number(number));
      },
    ],
  ];
}
