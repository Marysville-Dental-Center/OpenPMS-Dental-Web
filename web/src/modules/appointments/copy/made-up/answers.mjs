// SPDX-License-Identifier: AGPL-3.0-or-later
// The copy of the schedule, for the made-up web server (dev/world.mjs): the made-up day's appointments as the real one would keep them.
import { allergiesOf } from "../../../../../dev/people.mjs";
import { refuse } from "../../../../../dev/world.mjs";
import { at, lists, now, period } from "../../made-up/day.mjs";

export const looks = ["/offline"];

const rooms = new Map(lists.Operatories.map((one) => [one.OperatoryNum, one]));
const providers = new Map(lists.Providers.map((one) => [one.ProvNum, one.Abbr]));
const confirmations = new Map(
  lists.Defs.filter((one) => one.Category === "ApptConfirmed").map((one) => [one.DefNum, one.ItemName]),
);
/** By turns, so that each of its words shows somewhere. */
const medical = [
  {
    AllergiesState: "Listed",
    Allergies: [{ Description: "Penicillin", Reaction: "Hives", IsUnknown: false }],
    ProblemsState: "None",
    Problems: [],
  },
  { AllergiesState: "NotEntered", Allergies: [], ProblemsState: "NoneActive", Problems: [] },
  {
    AllergiesState: "None",
    Allergies: [],
    ProblemsState: "Listed",
    Problems: [{ DiseaseName: "Asthma", IsUnknown: false }],
  },
];

/** Whose allergy is known has it here too. */
const medicalOf = (PatNum) => {
  const one = medical[PatNum % medical.length];
  const Allergies = allergiesOf(PatNum).map(({ Description, Reaction }) => ({
    Description,
    Reaction,
    IsUnknown: false,
  }));
  return Allergies.length > 0 ? { ...one, AllergiesState: "Listed", Allergies } : one;
};

/** The rows of a day. */
export function rowsOf(day, patients) {
  const { Appointments, Patients } = period({ DateFrom: day, DateTo: day, ApptViewNum: 0 }, patients);
  const people = new Map(Patients.map((one) => [one.PatNum, one]));
  return Appointments.filter((one) => rooms.has(one.Op)).map((one) => {
    const {
      LName,
      FName,
      MiddleI,
      Preferred,
      Birthdate,
      WirelessPhone,
      HmPhone,
      WkPhone,
      MedUrgNote,
      Premed,
      HasMedicalAlert,
    } = people.get(one.PatNum) ?? {};
    const room = rooms.get(one.Op);
    return {
      Time: one.AptDateTime.slice(11, 16),
      Minutes: one.Pattern.length * 5,
      Operatory: room.Abbrev || room.OpName,
      OperatoryOrder: room.ItemOrder ?? 0,
      Provider: providers.get(one.IsHygiene ? one.ProvHyg : one.ProvNum) ?? "",
      Status: one.AptStatus,
      Confirmation: confirmations.get(one.Confirmed) ?? "",
      PatNum: one.PatNum,
      LName: LName ?? "",
      FName: FName ?? "",
      MiddleI: MiddleI ?? "",
      Preferred: Preferred ?? "",
      Birthdate: Birthdate ?? null,
      WirelessPhone: WirelessPhone ?? "",
      HmPhone: HmPhone ?? "",
      WkPhone: WkPhone ?? "",
      Procedures: one.ProcDescript ?? "",
      Note: one.Note ?? "",
      MedUrgNote: MedUrgNote ?? "",
      Premed: Premed ?? false,
      HasMedicalAlert: HasMedicalAlert ?? false,
      Medical: { IsShown: true, ...medicalOf(one.PatNum) },
    };
  });
}

export function begin({ patients, today }) {
  const next = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const Days = [today, next];
  const ReadAt = at(today, Math.max(0, now().minutes - 12));
  return ({ method, path }) => {
    const [, day, printed] = /^\/app\/schedule-copy(?:\/([\d-]+))?(\/printed)?$/.exec(path) ?? [null];
    if (!path.startsWith("/app/schedule-copy")) return undefined;
    if (path === "/app/schedule-copy/Back") return { body: { IsBack: false } };
    if (day === undefined) return { body: { ReadAt, Days } };
    if (!Days.includes(day)) throw refuse(404, "no_copy", "There is no copy of your schedule.");
    if (printed) return method === "POST" ? { body: undefined } : undefined;
    return { body: { ReadAt, Date: day, Rows: rowsOf(day, patients), NotShown: [] } };
  };
}
