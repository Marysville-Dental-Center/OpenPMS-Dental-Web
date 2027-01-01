// SPDX-License-Identifier: AGPL-3.0-or-later
// Which verifications the page asks for (FormInsVerificationList, VerifyWorklists.Ask). In the address stand numbers only.
import type { Operations } from "../../api/types";
import type { InAddress } from "../../app/address";
import { isPrefOn, type Lists, prefOf } from "../../app/lists";
import { addDays, type Day } from "../../ui/dates";

type Prefs = Lists<"Prefs">["Prefs"];
export type Query = NonNullable<Operations["listInsVerifyWorklist"]["Query"]>;

export const parts = [
  { value: "mine", text: "Mine" },
  { value: "all", text: "All" },
  { value: "past", text: "Past due" },
  { value: "assign", text: "To assign" },
] as const;
export type Part = (typeof parts)[number]["value"];

/** The numbers of the window, once for standard plans and once for those of Medicaid. */
export interface Days {
  /** Appointments from so many days ahead to so many. */
  min: number;
  max: number;
  /** So long a verification holds. */
  enrollment: number;
  benefits: number;
}
export const dayNames = ["min", "max", "enrollment", "benefits"] as const;
export type Filing = "Standard" | "Medicaid";
export const filings: readonly Filing[] = ["Standard", "Medicaid"];

export interface Filter {
  part: Part;
  /** 0: nobody has it. Null: whoever has it. Only for the parts that don't say it themselves. */
  user: number | null;
  status: number | null;
  filing: Filing | null;
  carriers: readonly number[];
  clinics: readonly number[];
  regions: readonly number[];
  days: Readonly<Record<Filing, Days>>;
}

/** What a day field takes. */
export const mostDays = 99_999;
const numberIn = (text: string | undefined): number | null => (/^\d{1,15}$/.test(text ?? "") ? Number(text) : null);
const numbersIn = (text: string | undefined): readonly number[] =>
  text && /^\d{1,15}(,\d{1,15})*$/.test(text) ? text.split(",").map(Number) : [];

/** As the practice has set them. The first day is today, each time. */
export function usualDays(prefs: Prefs, filing: Filing): Days {
  const of = (name: string) => Number(prefOf(prefs, `InsVerify${name}${filing === "Medicaid" ? filing : ""}`)) || 0;
  return {
    min: 0,
    max: of("AppointmentScheduledDays"),
    enrollment: of("PatientEnrollmentDays"),
    benefits: of("BenefitEligibilityDays"),
  };
}
/** Whether the practice has plans with numbers of their own. */
export const hasMedicaid = (prefs: Prefs): boolean => prefOf(prefs, "InsVerifyMedicaidFilingCodes") !== "";

const nameInAddress = (filing: Filing, name: keyof Days): string => (filing === "Medicaid" ? `m-${name}` : name);

export function filterOf(address: InAddress, prefs: Prefs, me: number | undefined): Filter {
  const isMine = isPrefOn(prefs, "InsVerifyDefaultToCurrentUser");
  const part = parts.find(({ value }) => value === address.list)?.value ?? (isMine ? "mine" : "all");
  const daysOf = (filing: Filing): Days => {
    const usual = usualDays(prefs, filing);
    const own = (name: keyof Days) => {
      const typed = numberIn(address[nameInAddress(filing, name)]);
      return typed === null || typed > mostDays ? usual[name] : typed;
    };
    const days = { min: own("min"), max: own("max"), enrollment: own("enrollment"), benefits: own("benefits") };
    return days.min > days.max ? { ...days, min: 0 } : days;
  };
  return {
    part,
    user: address.user === "all" ? null : (numberIn(address.user) ?? (isMine && part === "past" ? (me ?? null) : null)),
    status: numberIn(address.status),
    filing: filings.find((one) => one.toLowerCase() === address.filing) ?? null,
    carriers: numbersIn(address.carriers),
    clinics: numbersIn(address.clinics),
    regions: numbersIn(address.regions),
    days: { Standard: daysOf("Standard"), Medicaid: daysOf("Medicaid") },
  };
}

/** For `setAddress`. What is as usual doesn't stand there. */
export function addressFor(filter: Filter, prefs: Prefs, me: number | undefined): InAddress {
  const usual = filterOf({ list: filter.part }, prefs, me);
  const list = (numbers: readonly number[]) => (numbers.length > 0 ? numbers.join(",") : undefined);
  return {
    list: filterOf({}, prefs, me).part === filter.part ? undefined : filter.part,
    user: filter.user === usual.user ? undefined : String(filter.user ?? "all"),
    status: filter.status ? String(filter.status) : undefined,
    filing: filter.filing?.toLowerCase(),
    carriers: list(filter.carriers),
    clinics: list(filter.clinics),
    regions: list(filter.regions),
    ...Object.fromEntries(
      filings.flatMap((filing) =>
        dayNames.map((name) => [
          nameInAddress(filing, name),
          filter.days[filing][name] === usual.days[filing][name] ? undefined : String(filter.days[filing][name]),
        ]),
      ),
    ),
  };
}

/** How many choices stand behind "Filters". */
export function countOf(filter: Filter, prefs: Prefs, me: number | undefined): number {
  const { list: _, ...others } = addressFor(filter, prefs, me);
  return Object.values(others).filter((one) => one !== undefined).length;
}

/** What was typed goes along; what the practice has set the server knows itself. */
export function queryFor(filter: Filter, prefs: Prefs, me: number | undefined, today: Day): Query {
  const query: Query = {};
  for (const filing of filings) {
    const [days, usual] = [filter.days[filing], usualDays(prefs, filing)];
    const end = filing === "Medicaid" ? "Medicaid" : "";
    if (filter.part !== "past") {
      if (days.min !== usual.min) query[`DateFrom${end}`] = addDays(today, days.min);
      if (days.max !== usual.max) query[`DateTo${end}`] = addDays(today, days.max);
    }
    if (days.enrollment !== usual.enrollment) query[`PatientEnrollmentDays${end}`] = days.enrollment;
    if (days.benefits !== usual.benefits) query[`BenefitEligibilityDays${end}`] = days.benefits;
  }
  const user = { mine: me ?? null, assign: 0, all: filter.user, past: filter.user }[filter.part];
  return {
    ...query,
    ...(filter.part === "past" && { PastDue: true }),
    ...(user !== null && { UserNum: user }),
    ...(filter.status && { DefNum: filter.status }),
    ...(filter.filing && { Filing: filter.filing }),
    ...(filter.carriers.length > 0 && { CarrierNums: [...filter.carriers] }),
    // The clinics that can be chosen are those of the regions, so beside them the regions say nothing more.
    ...(filter.clinics.length > 0
      ? { ClinicNums: [...filter.clinics] }
      : filter.regions.length > 0 && { Regions: [...filter.regions] }),
  };
}

/** The days of the appointments, for both kinds of plans together unless only one shows. */
export function rangeOf(filter: Filter, prefs: Prefs, today: Day): { from: Day; to: Day } {
  const of = filter.filing ? [filter.filing] : hasMedicaid(prefs) ? filings : (["Standard"] as const);
  if (filter.part === "past") {
    const back = of.map((one) =>
      Number(prefOf(prefs, `InsVerifyDaysFromPastDueAppt${one === "Medicaid" ? one : ""}`) || 0),
    );
    return { from: addDays(today, -Math.max(...back)), to: addDays(today, -1) };
  }
  const days = of.map((one) => filter.days[one]);
  return {
    from: addDays(today, Math.min(...days.map(({ min }) => min))),
    to: addDays(today, Math.max(...days.map(({ max }) => max))),
  };
}
