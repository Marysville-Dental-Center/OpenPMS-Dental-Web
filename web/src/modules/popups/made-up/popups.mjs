// SPDX-License-Identifier: AGPL-3.0-or-later
// Made-up popups for `npm run pretend` and for the tests, in the shapes of the API. Nobody in them exists.

/** `people`: the patients with their guarantors. */
export function makePopups({ today, offset = "-08:00", people }) {
  let next = 40;
  let version = 1;
  const etag = () => {
    version += 1;
    return `"${version}"`;
  };
  const popup = (PopupNum, PatNum, UserNum, PopupLevel, Description, DateTimeEntry, more) => ({
    PopupNum,
    PatNum,
    Description,
    IsDisabled: false,
    PopupLevel,
    UserNum,
    DateTimeEntry,
    IsArchived: false,
    PopupNumArchive: null,
    DateTimeDisabled: null,
    ETag: etag(),
    ...more,
  });
  const all = [
    popup(
      31,
      912,
      2,
      "Patient",
      "Needs a ride home after longer visits. Ask who picks her up.",
      "2026-06-14T09:12:00-07:00",
    ),
    popup(32, 911, 5, "Family", "Payment plan ends in March. Jay decides about money.", "2026-11-03T15:40:00-08:00"),
    popup(33, 913, 5, "Patient", "Afraid of the chair. Let him sit up first.", "2026-09-09T11:05:00-07:00"),
    popup(34, 912, 1, "Patient", "Moved to 12 Example Street, check the address.", "2026-08-20T10:00:00-07:00", {
      DateTimeDisabled: "2026-10-08T00:00:00-07:00",
    }),
    popup(35, 912, 1, "Patient", "Needs a ride home.", "2026-11-03T10:00:00-08:00", {
      IsArchived: true,
      PopupNumArchive: 31,
    }),
  ];
  const now = () => `${today}T11:30:00${offset}`;
  const guarantorOf = (number) => people.find(({ PatNum }) => PatNum === number)?.Guarantor;
  const refuse = (status, code, title) => Object.assign(new Error(title), { status, code });
  const isOver = ({ DateTimeDisabled }) =>
    DateTimeDisabled !== null && Date.parse(DateTimeDisabled) <= Date.parse(now());
  const plain = ({ ETag: _, ...one }) => one;

  const routes = {
    "GET /api/v1/popups/ByFamily": (_user, { PatNum, WithArchived }) => {
      const number = Number(PatNum);
      const rows = all
        .filter((one) => guarantorOf(one.PatNum) === guarantorOf(number))
        .filter((one) => one.PopupNumArchive === null && (WithArchived || !one.IsArchived))
        .map((one) => {
          const {
            LName = "",
            FName = "",
            MiddleI = "",
            Preferred = "",
          } = people.find((person) => person.PatNum === one.PatNum) ?? {};
          const IsForPatient = one.PatNum === number || one.PopupLevel !== "Patient";
          return { ...one, LName, FName, MiddleI, Preferred, IsOver: isOver(one), IsForPatient };
        });
      rows.sort(
        (one, other) =>
          Number(one.IsOver) - Number(other.IsOver) || Number(other.IsForPatient) - Number(one.IsForPatient),
      );
      return { PatNum: number, Items: rows, Covers: { PatNums: [number] }, ServerDateTime: now() };
    },
    "GET /api/v1/popups": (_user, { PopupNumArchive }) => ({
      Items: all.filter((one) => one.PopupNumArchive === Number(PopupNumArchive)).map(plain),
      Next: null,
      ServerDateTime: now(),
    }),
    "POST /api/v1/popups": (user, given) => {
      next += 1;
      const one = popup(next, given.PatNum, user, given.PopupLevel, given.Description, now(), {
        DateTimeDisabled: given.DateTimeDisabled ?? null,
      });
      all.push(one);
      return plain(one);
    },
    "PUT /api/v1/popups/{}": (user, given, number, ifMatch) => {
      const one = all.find(({ PopupNum }) => PopupNum === number);
      if (!one) throw refuse(404, "not_found", "There is no such popup");
      if (ifMatch && ifMatch !== one.ETag) throw refuse(412, "precondition_failed", "Changed by somebody else");
      if (given.Description !== undefined && given.Description !== one.Description) {
        next += 1;
        all.push({ ...one, PopupNum: next, IsArchived: true, PopupNumArchive: number, DateTimeEntry: now() });
        one.UserNum = user;
      }
      Object.assign(one, given, { ETag: etag() });
      return plain(one);
    },
  };
  return { routes };
}
