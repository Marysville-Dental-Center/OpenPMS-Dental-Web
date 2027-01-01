// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page reads. Each card has a read of its own and waits for no other: it shows its own content, its own trouble, or the permission
// that is missing. When the API has one read for the whole page, only this file changes: `useOverview` gives the same cards.
import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { type Answer, ApiError, ask } from "../../api/client";
import type { Operations } from "../../api/types";
import { nowIn } from "../../app/clock";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { type Trouble, troubleOf } from "../../app/problems";
import { type Permission, permissionName, type Rights, useRights } from "../../app/rights";
import { addMonths, useToday } from "../../ui/dates";
import { fromAccount, fromCommlogs, fromCommunications, fromVisits, type Happening, sorted } from "./activity";
import { listNames, listsOf } from "./lists";
import { type BalanceFacts, balanceFacts, type CoverageFacts, coverageFacts, discountPlanOf } from "./money";
import { type FormToDo, formsToDo, type TaskToDo, tasksToDo } from "./todo";
import {
  familyFacts,
  type LabFacts,
  labFacts,
  type Member,
  nextOf,
  statusWords,
  type VisitFacts,
  visitFacts,
} from "./visit";

type Name = keyof Operations;
type Inputs<N extends Name> = Omit<Operations[N], "Answer">;
type Read<N extends Name> = UseQueryResult<Answer<Operations[N]["Answer"]>>;

/** What a card, or a part of one, has to show. */
export type Card<Facts> =
  | { is: "Reading" }
  | { is: "There"; facts: Facts }
  /** Any one of these permissions would be enough; by the names of the security window. */
  | { is: "NotAllowed"; needs: readonly string[] }
  | { is: "Failed"; trouble: Trouble; retry: () => void };

/** A part of a card that comes by another read than the rest. */
export interface Gap {
  /** What is missing, as in "Payments and claims". */
  what: string;
  card: Exclude<Card<never>, { is: "There" }>;
}

export interface Overview {
  /**
   * Nobody is shown: the person may open neither Account nor Family, the patient is archived and the person may not see such, or was deleted,
   * or the number is no patient's.
   */
  refusal: { title: string; text: string } | null;
  visit: Card<VisitFacts>;
  /** The practice's word for where the next visit is; "" without one. */
  status: Card<string>;
  lab: Card<readonly LabFacts[]>;
  balance: Card<BalanceFacts>;
  /** Null: the practice has insurance turned off. */
  insurance: Card<{
    coverages: readonly CoverageFacts[];
    discountPlan: ReturnType<typeof discountPlanOf>;
  }> | null;
  /** What came so far. `gaps` says what is not among it yet, or not at all. */
  activity: Card<{ rows: readonly Happening[]; gaps: readonly Gap[] }>;
  forms: Card<readonly FormToDo[]>;
  tasks: Card<readonly TaskToDo[]>;
  family: Card<readonly Member[]>;
}

/** The permissions of each read, any one of which is enough. The API decides; this saves a request that it would refuse. */
const allowedBy = {
  page: ["AccountModule", "FamilyModule"],
  account: ["AccountModule"],
  appointment: ["AppointmentsModule", "ChartModule"],
  commlogs: ["FamilyModule", "ChartModule", "AccountModule", "AppointmentsModule", "TPModule"],
  formsDue: ["FamilyModule", "EFormEdit"],
  insurance: ["FamilyModule", "TPModule", "ClaimView", "AccountModule"],
  labCases: ["AppointmentsModule", "ChartModule", "TPModule"],
} as const satisfies Record<string, readonly Permission[]>;

const mayAny = ({ may }: Rights, any: readonly Permission[]): boolean => any.some((one) => may(one));
const notAllowed = (any: readonly Permission[]) => ({ is: "NotAllowed", needs: any.map(permissionName) }) as const;
const reading = { is: "Reading" } as const;

/**
 * A read for which the specification names no events. It is old when an answer of `as` for this patient would be, or after events of these
 * `types`, whoever's they are.
 */
function useBeside<N extends Name>(
  name: N,
  inputs: Inputs<N>,
  old: { as: Name; PatNum: number } | { types: readonly string[] },
  isOn: boolean,
): Read<N> {
  return useQuery({
    queryKey: [name, inputs],
    enabled: isOn,
    meta: "as" in old ? { operation: old.as, shown: { PatNums: [old.PatNum] } } : { types: old.types },
    queryFn: ({ client, queryKey, signal }) =>
      (ask as (name: N, inputs: Inputs<N>, options: object) => Promise<Answer<Operations[N]["Answer"]>>)(name, inputs, {
        signal,
        background: client.getQueryData(queryKey) !== undefined,
      }),
  }) as Read<N>;
}

/** What a read has to show. What was read before stays when reading it again fails, unless the API says no. */
function cardOf<Said, Facts>(
  { data, error, refetch }: Pick<UseQueryResult<Answer<Said>>, "data" | "error" | "refetch">,
  isAllowed: boolean,
  needs: readonly Permission[],
  facts: (answer: Said) => Facts | undefined,
): Card<Facts> {
  if (!isAllowed) return notAllowed(needs);
  const isNo = error instanceof ApiError && error.status === 403;
  if (isNo && error.problem.Permissions?.length)
    return { is: "NotAllowed", needs: error.problem.Permissions.map(permissionName) };
  const there = data && !isNo ? facts(data.data) : undefined;
  if (there !== undefined) return { is: "There", facts: there };
  if (error) return { is: "Failed", trouble: troubleOf(error), retry: () => void refetch() };
  return reading;
}

/** What a read may still show: nothing once the API says no. */
const given = <Said>({ data, error }: Pick<UseQueryResult<Answer<Said>>, "data" | "error">): Said | undefined =>
  error instanceof ApiError && error.status === 403 ? undefined : data?.data;

const isArchived = (error: unknown): boolean => error instanceof ApiError && error.code === "patient_archived";
const isNobody = (error: unknown): boolean => error instanceof ApiError && error.status === 404;

/** So far back the card Recent activity goes. What is older is on the patient's other pages. */
const months = 12;

export const commlogsAsked = (PatNum: number, DateStart: string) => ({ Query: { PatNum, DateStart, Limit: 1000 } });
export const tasksAsked = (PatNum: number) => ({
  Query: { ObjectType: "Patient" as const, KeyNum: PatNum, ExcludeDone: true, Limit: 1000 },
});

export function useOverview(PatNum: number): Overview {
  const today = useToday();
  const from = addMonths(today, -months);
  const rights = useRights();
  const { lists: all, error: listsError, refetch: readLists } = useLists(...listNames);
  const lists = useMemo(() => all && listsOf(all), [all]);
  const timeZone = useApi("getCapabilities", {}).data?.data.TimeZone;
  const zone = useCallback((at: number) => nowIn(timeZone, at), [timeZone]);

  // The page opens the patient by the account or the family. Who may see neither doesn't get the page, and nothing of the patient is asked.
  const isClosed = rights.isKnown && !mayAny(rights, allowedBy.page);
  const isOn = rights.isKnown && !isClosed;
  const may = {
    account: rights.may("AccountModule"),
    appointment: mayAny(rights, allowedBy.appointment),
    commlogs: mayAny(rights, allowedBy.commlogs),
    formsDue: mayAny(rights, allowedBy.formsDue),
    insurance: mayAny(rights, allowedBy.insurance),
    labCases: mayAny(rights, allowedBy.labCases),
  };
  const visits = useApi("getPatientAppointments", { Path: { PatNum } }, { isOn });
  // To enter this page is to open the patient, and one read enters that in the audit trail: the account where the person may see it.
  const account = useApi(
    "getAccountModule",
    { Path: { PatNum }, Query: { DateFrom: from, Parts: ["CommLog", "Insurance", "Signatures"] } },
    { isOn: isOn && may.account, opens: PatNum },
  );
  const family = useApi(
    "getFamilyModule",
    { Path: { PatNum }, Query: { Parts: ["DiscountPlan"] } },
    { isOn: isOn && !may.account, opens: PatNum },
  );
  const insurance = useBeside(
    "getPatientInsuranceSummary",
    { Query: { PatNum } },
    { as: "getTreatPlanModule", PatNum },
    isOn && may.insurance,
  );
  const commlogs = useBeside(
    "listCommlogs",
    commlogsAsked(PatNum, from),
    { as: "getAccountModule", PatNum },
    isOn && may.commlogs,
  );
  const tasks = useBeside(
    "listTasks",
    tasksAsked(PatNum),
    { types: ["task.created", "task.updated", "task.deleted"] },
    isOn,
  );

  // What belongs to the next visit is asked when it is known which one that is.
  const shown = given(visits);
  const written = given(commlogs);
  const booked = given(account);
  const AptNum = shown && nextOf(shown, today)?.AptNum;
  const hasVisit = isOn && AptNum !== undefined;
  const times = useBeside(
    "getAppointment",
    { Path: { AptNum: AptNum ?? 0 } },
    { as: "getPatientAppointments", PatNum },
    hasVisit && may.appointment,
  );
  const visitTimes = given(times);
  const labCases = useBeside(
    "listLabCases",
    { Query: { AptNum: AptNum ?? 0 } },
    { types: ["labcase.*"] },
    hasVisit && may.labCases,
  );
  // Some forms are due only for a visit. When the visits can't be read, the others still show.
  const formsDue = useBeside(
    "listFormsDue",
    { Query: { PatNum, ...(AptNum !== undefined && { AptNum }) } },
    { types: ["eform.*", "form.*", "sheet.*"] },
    isOn && may.formsDue && !visits.isPending,
  );

  const refusal = useMemo(() => {
    if (isClosed)
      return {
        title: "You may not do this",
        text: `You need the permission ${allowedBy.page.map((one) => `"${permissionName(one)}"`).join(" or ")}.`,
      };
    const errors = [visits.error, account.error, family.error];
    if (errors.some(isArchived))
      return {
        title: "This patient is archived",
        text: `You need the permission "${permissionName("ArchivedPatientSelect")}".`,
      };
    if (errors.some(isNobody))
      return { title: "There is no such patient", text: "The number in the address may be wrong." };
    if (shown?.Patient.PatStatus === "Deleted")
      return { title: "This patient was deleted", text: "Select another patient." };
    return null;
  }, [isClosed, visits.error, account.error, family.error, shown]);

  // A patient of many years has hundreds of rows, so they are made only when an answer is new.
  const ofVisits = useMemo(
    () => (shown && lists ? fromVisits(shown, visitTimes, lists, zone) : undefined),
    [shown, visitTimes, lists, zone],
  );
  const name = shown?.Patient.Preferred || shown?.Patient.FName || "the patient";
  const ofCommlogs = useMemo(
    () => (written && lists ? fromCommlogs(written.Items, name, lists, zone) : undefined),
    [written, name, lists, zone],
  );
  const ofAccount = useMemo(
    () => (booked && lists ? [...fromAccount(booked, lists), ...fromCommunications(booked, zone)] : undefined),
    [booked, lists, zone],
  );
  const activity = useMemo(
    () => sorted([...(ofVisits ?? []), ...(ofCommlogs ?? []), ...(ofAccount ?? [])], today),
    [ofVisits, ofCommlogs, ofAccount, today],
  );

  if (!lists || !isOn || refusal) {
    // Without the practice's lists nothing has its name. They are in memory nearly always.
    const wait = listsError ? ({ is: "Failed", trouble: troubleOf(listsError), retry: readLists } as const) : reading;
    return {
      refusal,
      visit: wait,
      status: wait,
      lab: wait,
      balance: wait,
      insurance: wait,
      activity: wait,
      forms: wait,
      tasks: wait,
      family: wait,
    };
  }
  const visitCard = cardOf(visits, true, [], (answer) => visitFacts(answer, lists, today, zone));
  /** What hangs on the next visit: nothing when there is none, and as the visits when those can't be read. */
  const ofVisit = <Facts>(card: Card<Facts>, nothing: Facts): Card<Facts> =>
    hasVisit ? card : visitCard.is === "There" ? { is: "There", facts: nothing } : visitCard;
  const opened = may.account ? booked : given(family);

  const parts: readonly { what: string; card: Card<unknown> }[] = [
    { what: "Visits", card: cardOf(visits, true, [], () => ofVisits) },
    { what: "Commlogs", card: cardOf(commlogs, may.commlogs, allowedBy.commlogs, () => ofCommlogs) },
    {
      what: "Treatment, claims, payments, e-mails and forms",
      card: cardOf(account, may.account, allowedBy.account, () => ofAccount),
    },
  ];
  const gaps = parts.flatMap(({ what, card }): Gap[] => (card.is === "There" ? [] : [{ what, card }]));
  return {
    refusal: null,
    visit: visitCard,
    status: ofVisit(
      cardOf(times, may.appointment, allowedBy.appointment, (answer) => statusWords(answer, lists, zone)),
      "",
    ),
    lab: ofVisit(
      cardOf(labCases, may.labCases, allowedBy.labCases, (answer) => labFacts(answer.Items)),
      [],
    ),
    balance: cardOf(account, may.account, allowedBy.account, balanceFacts),
    insurance: lists.hidesInsurance
      ? null
      : cardOf(insurance, may.insurance, allowedBy.insurance, (answer) => ({
          coverages: coverageFacts(answer),
          discountPlan: discountPlanOf(opened, today),
        })),
    activity: gaps.length === parts.length && gaps[0] ? gaps[0].card : { is: "There", facts: { rows: activity, gaps } },
    forms: cardOf(formsDue, may.formsDue, allowedBy.formsDue, (answer) => formsToDo(answer, zone)),
    tasks: cardOf(tasks, true, [], (answer) => tasksToDo(answer.Items, lists, today, zone)),
    family: cardOf(visits, true, [], (answer) => familyFacts(answer, today)),
  };
}
