// SPDX-License-Identifier: AGPL-3.0-or-later
// A made-up school's screening: two classes, who is expected, and who was screened. Saves change them as the API does.
export const lists = {
  Counties: [
    { CountyNum: 1, CountyName: "Sample County" },
    { CountyNum: 2, CountyName: "Example County" },
  ],
  Sites: [{ SiteNum: 1, Description: "Sampletown Elementary" }],
};
const none = {
  HasCaries: "Unknown",
  EarlyChildCaries: "Unknown",
  CariesExperience: "Unknown",
  ExistingSealants: "Unknown",
  NeedsSealants: "Unknown",
  MissingAllTeeth: "Unknown",
};

/** `people`: at least three patients. */
export function makeScreenings({ today, people, refuse }) {
  const group = (ScreenGroupNum, Description) => ({
    ScreenGroupNum,
    Description,
    SGDate: today,
    ProvName: "Sample, Sam",
    ProvNum: null,
    PlaceService: "School",
    County: "Sample County",
    GradeSchool: "Sampletown Elementary",
    SheetDefNum: null,
  });
  let groups = [group(11, "Class 2A"), group(12, "Class 2B")];
  let expected = people.slice(0, 3).map(({ PatNum }, at) => ({
    ScreenPatNum: 21 + at,
    PatNum,
    ScreenGroupNum: 11,
    SheetNum: null,
    PatScreenPerm: ["Allowed", "Absent", "Allowed"][at],
  }));
  let screens = [
    {
      ...none,
      ScreenNum: 31,
      ScreenGroupNum: 11,
      ScreenGroupOrder: 1,
      ScreenPatNum: 21,
      Gender: "Female",
      RaceOld: "Unknown",
      GradeLevel: "Second",
      Age: 8,
      Urgency: "NeedsCare",
      HasCaries: "Yes",
      NeedsSealants: "Yes",
      Birthdate: null,
      Comments: "Lower left",
      SheetNum: null,
    },
  ];
  let version = 1;
  let last = 100;
  const nextNumber = () => {
    last += 1;
    return last;
  };
  const etag = () => `"${version}"`;
  const change = () => {
    version += 1;
  };
  const find = (rows, key, num) => {
    const one = rows.find((each) => each[key] === num);
    if (!one) throw refuse(404, "not_found", "It isn't there.");
    return one;
  };
  const nameOf = (PatNum) => {
    const one = people.find((each) => each.PatNum === PatNum);
    return one
      ? { PatNum, LName: one.LName, FName: one.FName, MiddleI: one.MiddleI ?? "", Preferred: one.Preferred ?? "" }
      : null;
  };
  const whole = (num) => ({
    ...find(groups, "ScreenGroupNum", num),
    Patients: expected.filter((one) => one.ScreenGroupNum === num),
  });
  /** By name, with {} in the place of the number: { body, etag }. */
  const routes = {
    "GET /screengroups": ({ query }) => ({
      body: {
        Items: groups.filter(
          ({ SGDate }) => SGDate >= (query.get("DateFrom") ?? "") && SGDate <= (query.get("DateTo") ?? "9999"),
        ),
        Next: null,
        ServerDateTime: `${today}T09:00:00-08:00`,
      },
    }),
    "GET /screengroups/{}/Edit": ({ num }) => {
      const { Patients, ...Group } = whole(num);
      return {
        body: {
          Group,
          GroupETag: etag(),
          Patients: Patients.map((one) => ({ ...one, Name: nameOf(one.PatNum), Withheld: false })),
          Screens: screens
            .filter((one) => one.ScreenGroupNum === num)
            .map((one) => ({ ...one, SheetPatNum: null }))
            .toSorted((one, other) => one.ScreenGroupOrder - other.ScreenGroupOrder),
          Covers: { PatNums: Patients.map(({ PatNum }) => PatNum) },
        },
      };
    },
    "POST /screengroups/Save": ({ body: { Patients, ...sent } }) => {
      const num = sent.ScreenGroupNum || nextNumber();
      groups = sent.ScreenGroupNum
        ? groups.map((one) => (one.ScreenGroupNum === num ? { ...one, ...sent } : one))
        : [...groups, { ...group(num, ""), ...sent, ScreenGroupNum: num }];
      expected = [
        ...expected.filter((one) => one.ScreenGroupNum !== num),
        ...Patients.map((one) => ({
          SheetNum: null,
          ...one,
          ScreenGroupNum: num,
          ScreenPatNum: one.ScreenPatNum || nextNumber(),
        })),
      ];
      change();
      return { body: whole(num), etag: etag() };
    },
    "DELETE /screengroups/{}": ({ num }) => {
      groups = groups.filter((one) => one.ScreenGroupNum !== num);
      expected = expected.filter((one) => one.ScreenGroupNum !== num);
      screens = screens.filter((one) => one.ScreenGroupNum !== num);
      return {};
    },
    "GET /screens/{}": ({ num }) => ({ body: find(screens, "ScreenNum", num), etag: etag() }),
    "POST /screens": ({ body: { BirthdateFromPatient, ...sent } }) => {
      const made = { ...none, ...sent, ScreenNum: nextNumber() };
      if (BirthdateFromPatient) made.Age ??= 9;
      screens = [...screens, made];
      return { body: made, etag: etag() };
    },
    "PUT /screens/{}": ({ num, body }) => {
      const next = { ...find(screens, "ScreenNum", num), ...body };
      screens = screens.map((one) => (one.ScreenNum === num ? next : one));
      change();
      return { body: next, etag: etag() };
    },
    "DELETE /screens/{}": ({ num }) => {
      screens = screens.filter((one) => one.ScreenNum !== num);
      return {};
    },
  };
  /** Nothing where the name is none of these. */
  return (name, asked) => {
    if (/^(PUT|DELETE)|Save$/.test(name) && asked.ifMatch && asked.ifMatch !== etag())
      throw refuse(412, "changed_meanwhile", "It has changed since.");
    const num = Number(/\/(\d+)(\/|$)/.exec(name)?.[1]) || undefined;
    return routes[name.replace(/\/\d+(?=\/|$)/, "/{}")]?.({ ...asked, num });
  };
}
