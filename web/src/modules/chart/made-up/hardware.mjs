// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up ortho hardware for the Chart and the ortho chart: the kinds and sets of a made-up practice, three exams of Leo Demo, and the saves.

const argb = (hex) => (0xff000000 | Number.parseInt(hex, 16)) >> 0;
export const hardwareLists = {
  OrthoHardwareSpecs: [
    ["Bracket", "Sample bracket", "5b6b85"],
    ["Bracket", "Sample bracket, clear", "8492aa"],
    ["Wire", "0.012", "4f86e8"],
    ["Wire", "0.016", "1d5bdb"],
    ["Elastic", "Sample elastic", "1a7a45"],
  ].map(([OrthoHardwareType, Description, color], ItemOrder) => ({
    OrthoHardwareSpecNum: 9101 + ItemOrder,
    OrthoHardwareType,
    Description,
    ItemColor: argb(color),
    IsHidden: false,
    ItemOrder,
  })),
  OrthoRxs: [
    [9101, "Upper brackets", "3,4,5,6,7,8,9,10,11,12,13,14"],
    [9101, "Lower brackets", "19,20,21,22,23,24,25,26,27,28,29,30"],
    [9104, "Upper wire 0.016", "3-14"],
    [9104, "Lower wire 0.016", "19-30"],
  ].map(([OrthoHardwareSpecNum, Description, ToothRange], ItemOrder) => ({
    OrthoRxNum: 9201 + ItemOrder,
    OrthoHardwareSpecNum,
    Description,
    ToothRange,
    ItemOrder,
  })),
};

const kindOf = (number) =>
  hardwareLists.OrthoHardwareSpecs.find((one) => one.OrthoHardwareSpecNum === number)?.OrthoHardwareType;
const teeth = (from, to) => Array.from({ length: to - from + 1 }, (_, at) => String(from + at));
let last = 9300;
const piece = (PatNum, DateExam, OrthoHardwareSpecNum, ToothRange, more) => {
  last += 1;
  return {
    OrthoHardwareNum: last,
    PatNum,
    DateExam,
    OrthoHardwareType: kindOf(OrthoHardwareSpecNum),
    OrthoHardwareSpecNum,
    ToothRange,
    Note: "",
    IsHidden: false,
    ...more,
  };
};

/** Brackets on both arches, and with each exam a wire that is stronger. */
function examOf(PatNum, day, wire, more = []) {
  return [
    ...[...teeth(3, 14), ...teeth(19, 30)].map((tooth) =>
      piece(PatNum, day, 9101, tooth, tooth === "5" && day > "2026-06" ? { Note: "New on 6/18" } : {}),
    ),
    piece(PatNum, day, wire, "3-14"),
    piece(PatNum, day, wire, "19-30"),
    ...more.map(([kind, range, rest]) => piece(PatNum, day, kind, range, rest)),
  ];
}
export const firstHardware = (PatNum) =>
  PatNum === 913
    ? [
        ...examOf(913, "2026-03-12", 9103),
        ...examOf(913, "2026-08-20", 9103),
        ...examOf(913, "2026-12-10", 9104, [
          [9105, "6,27,28", { Note: "At night" }],
          [9105, "11,22,21", { Note: "No longer worn", IsHidden: true }],
        ]),
      ]
    : [];

/** `hardwareOf(PatNum)`: the patient's own list, which the saves change. */
export function hardwareRoutes({ today, hardwareOf, all, refuse, change }) {
  const find = (numbers) => {
    const found = all().filter((one) => numbers.includes(one.OrthoHardwareNum));
    if (found.length === 0) throw refuse(404, "not_found", "It isn't there any more.");
    return found;
  };
  const told = (PatNum) => change({ Type: "orthohardware.updated", Resource: "/orthohardwares/0", Key: null, PatNum });
  return [
    [/^GET \/api\/v1\/orthohardwares\/(\d+)$/, (_session, _query, number) => find([Number(number)])[0]],
    [
      /^PUT \/api\/v1\/orthohardwares\/(\d+)$/,
      (_session, given, number) => {
        const [item] = find([Number(number)]);
        Object.assign(item, given);
        told(item.PatNum);
        return item;
      },
    ],
    [
      /^POST \/api\/v1\/orthohardwares\/Add$/,
      (_session, { PatNum, Teeth = [], OrthoHardwareSpecNums = [], OrthoRxNums = [], CopyFrom = [] }) => {
        const places = Teeth.map(Number);
        const arches = [places.filter((one) => one <= 16), places.filter((one) => one > 16)];
        const rangesOf = (kind) =>
          kind === "Bracket"
            ? Teeth
            : kind === "Elastic"
              ? [Teeth.join(",")]
              : arches.filter((arch) => arch.length > 1).map((arch) => `${arch[0]}-${arch.at(-1)}`);
        const Items = [
          ...OrthoHardwareSpecNums.flatMap((spec) => rangesOf(kindOf(spec)).map((range) => [spec, range, {}])),
          ...hardwareLists.OrthoRxs.filter((one) => OrthoRxNums.includes(one.OrthoRxNum)).flatMap((one) =>
            (kindOf(one.OrthoHardwareSpecNum) === "Bracket" ? one.ToothRange.split(",") : [one.ToothRange]).map(
              (range) => [one.OrthoHardwareSpecNum, range, {}],
            ),
          ),
          ...(CopyFrom.length > 0 ? find(CopyFrom) : []).map(({ OrthoHardwareSpecNum, ToothRange, Note, IsHidden }) => [
            OrthoHardwareSpecNum,
            ToothRange,
            { Note, IsHidden },
          ]),
        ].map(([spec, range, more]) => piece(PatNum, today, spec, range, more));
        hardwareOf(PatNum).push(...Items);
        told(PatNum);
        return { Items };
      },
    ],
    [
      /^POST \/api\/v1\/orthohardwares\/SetHidden$/,
      (_session, { OrthoHardwareNums, IsHidden }) => {
        const Items = find(OrthoHardwareNums);
        for (const item of Items) item.IsHidden = IsHidden;
        told(Items[0].PatNum);
        return { Items };
      },
    ],
    [
      /^POST \/api\/v1\/orthohardwares\/Delete$/,
      (_session, { OrthoHardwareNums }) => {
        const [{ PatNum }] = find(OrthoHardwareNums);
        const own = hardwareOf(PatNum);
        own.splice(0, own.length, ...own.filter((one) => !OrthoHardwareNums.includes(one.OrthoHardwareNum)));
        told(PatNum);
        return {};
      },
    ],
  ];
}
