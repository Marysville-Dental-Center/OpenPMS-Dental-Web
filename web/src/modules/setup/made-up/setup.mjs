// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up settings of a practice that nobody has, for `npm run pretend` and for the tests. It keeps what one changes as long as it runs.

const def = (DefNum, Category, ItemName, ItemValue = "", color = 0, more = {}) => ({
  DefNum,
  Category,
  ItemOrder: DefNum,
  ItemName,
  ItemValue,
  // As the Windows app writes a color: dense, so below zero. 0 is none.
  ItemColor: color && color - 0x1000000,
  IsHidden: false,
  Supp: "",
  ...more,
});

export function makeSetup() {
  const lists = {
    Defs: [
      def(3001, "ApptConfirmed", "Unconfirmed", "Unconf", 0xc0262d),
      def(3002, "ApptConfirmed", "Left message", "LM", 0xe0a100),
      def(3003, "ApptConfirmed", "Texted", "Text", 0xe0a100),
      def(3004, "ApptConfirmed", "Confirmed", "Conf", 0x1d5bdb),
      def(3005, "ApptConfirmed", "Arrived", "Here", 0x1a7a45),
      def(3006, "ApptConfirmed", "Ready for the doctor", "Ready", 0x7a4fc4),
      def(3007, "ApptConfirmed", "Wrong number", "Wrong", 0xc0262d, { IsHidden: true }),
      def(3101, "AdjTypes", "Made-up discount", "-", 0, { Supp: "10" }),
      def(3102, "AdjTypes", "Made-up charge", "+"),
      def(3201, "ImageCats", "Pictures of patients", "XP"),
      def(3202, "ImageCats", "Statements", "S"),
      def(3203, "ImageCats", "Letters", "X"),
      def(3301, "AutoNoteCats", "Fillings"),
      def(3302, "AutoNoteCats", "Large ones", "3301"),
      def(3401, "MiscColors", "Coverage of the family", "", 0xe6eefc),
      def(3501, "OperatoryTypes", "Hygiene"),
    ],
    ForkSettings: [{ SettingKey: "ClaimAttachImageCats", SettingValue: "3203" }],
    Operatories: [
      [1, "Op 1", "OP1", 1, 4, false],
      [2, "Op 2", "OP2", 1, 4, false],
      [3, "Op 3", "OP3", 2, null, false],
      [4, "Hygiene 1", "HYG1", 1, 4, true],
      [5, "Overflow", "OVER", null, null, false],
      [6, "Old lab room", "LAB", null, null, false, { IsHidden: true }],
    ].map(([OperatoryNum, OpName, Abbrev, ProvDentist, ProvHygienist, IsHygiene, more]) => ({
      OperatoryNum,
      OpName,
      Abbrev,
      ItemOrder: OperatoryNum - 1,
      IsHidden: false,
      ProvDentist,
      ProvHygienist,
      IsHygiene,
      ClinicNum: null,
      SetProspective: false,
      DateTStamp: null,
      IsWebSched: false,
      OperatoryType: null,
      ...more,
    })),
  };
  let next = 9000;
  let version = 1;
  const versions = new Map();
  const etagAt = (key) => {
    if (!versions.has(key)) versions.set(key, `"${version}"`);
    return versions.get(key);
  };
  const touch = (key) => {
    version += 1;
    versions.set(key, `"${version}"`);
  };
  const refuse = (status, code, title, more) => Object.assign(new Error(title), { status, code, more });
  const check = (key, ifMatch) => {
    if (ifMatch && ifMatch !== etagAt(key)) throw refuse(412, "precondition_failed", "Changed by somebody else");
  };

  /** The five plain operations of a table. */
  const table = (path, name, key, start = {}) => {
    const one = (number) => {
      const row = lists[name].find((each) => each[key] === number);
      if (!row) throw refuse(404, "not_found", "There is no such row");
      return row;
    };
    return {
      [`GET /api/v1/${path}/{}`]: (_user, _given, number) => ({ ...one(number) }),
      [`POST /api/v1/${path}`]: (_user, given) => {
        next += 1;
        const row = { ...start, ItemOrder: next, ...given, [key]: next };
        lists[name].push(row);
        return { ...row };
      },
      [`PUT /api/v1/${path}/{}`]: (_user, given, number, ifMatch) => {
        check(`${path} ${number}`, ifMatch);
        const row = one(number);
        const { Confirm: _, ...fields } = given;
        Object.assign(row, fields);
        touch(`${path} ${number}`);
        return { ...row };
      },
      [`DELETE /api/v1/${path}/{}`]: (_user, _given, number, ifMatch) => {
        check(`${path} ${number}`, ifMatch);
        lists[name].splice(lists[name].indexOf(one(number)), 1);
      },
    };
  };
  const defs = table("definitions", "Defs", "DefNum", { ItemValue: "", ItemColor: 0, IsHidden: false, Supp: "" });
  const putDef = defs["PUT /api/v1/definitions/{}"];
  const wholeOperatories = () => ({
    Items: lists.Operatories.map((one) => ({ ...one })).sort((one, other) => one.ItemOrder - other.ItemOrder),
  });
  const routes = {
    ...defs,
    /** "Confirmed" is in use, so hiding it is asked about. */
    "PUT /api/v1/definitions/{}": (user, given, number, ifMatch, query) => {
      if (given.IsHidden && number === 3004 && !String(query?.Confirm ?? "").includes("definition_in_use"))
        throw refuse(409, "confirm_required", "In use", { Reason: "definition_in_use" });
      return putDef(user, given, number, ifMatch);
    },
    "POST /api/v1/definitions/SetOrder": (_user, { DefNums }) => {
      for (const one of lists.Defs) if (DefNums.includes(one.DefNum)) one.ItemOrder = DefNums.indexOf(one.DefNum);
    },
    "POST /api/v1/definitions/{}/ShowForClaimAttach": (_user, { IsShown }, number) => {
      const [setting] = lists.ForkSettings;
      const others = setting.SettingValue.split(",").filter((one) => one && Number(one) !== number);
      setting.SettingValue = [...others, ...(IsShown ? [number] : [])].join(",");
    },
    ...table("operatories", "Operatories", "OperatoryNum", lists.Operatories[4]),
    "GET /api/v1/operatories/All": wholeOperatories,
    "PUT /api/v1/operatories": (_user, { Items }, _number, ifMatch) => {
      check("operatories all", ifMatch);
      lists.Operatories = Items.map((one, ItemOrder) => ({ ...one, ItemOrder }));
      touch("operatories all");
      return wholeOperatories();
    },
    "POST /api/v1/operatories/{}/UpdateProviders": () => ({ AptNumsChanged: [71, 72], AptNumsSkipped: [] }),
    "POST /api/v1/operatories/Merge": (_user, { OperatoryNumInto, OperatoryNums }) => {
      for (const one of lists.Operatories)
        if (OperatoryNums.includes(one.OperatoryNum) && one.OperatoryNum !== OperatoryNumInto) one.IsHidden = true;
      return {};
    },
  };
  const etagOf = (name, number) => {
    const path = /\/api\/v1\/([^/]+)/.exec(name)?.[1];
    if (name.endsWith("/All")) return etagAt(`${path} all`);
    return number ? etagAt(`${path} ${number}`) : undefined;
  };
  return { lists, routes, etagOf };
}
