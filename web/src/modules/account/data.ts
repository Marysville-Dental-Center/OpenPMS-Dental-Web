// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page reads: the lists of the practice, and the account of one patient or family in one answer. Older entries follow by themselves.
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import type { Day } from "../../ui/dates";
import type { CommRow } from "./comm-log";
import type { Entry } from "./entry-words";
import { hasSigned } from "./ledger-rows";
import { type Lists, useAccountLists } from "./lists";
import type { Options } from "./options";
import { hasPatFields } from "./patient-information";
import type { View } from "./view";

type Part = Schemas["AccountModulePart"];

/** Only what shows is asked for. */
export function partsFor(
  lists: Lists,
  { isSuper, hasBreakdown, isByServiceDate }: { isSuper: boolean } & Pick<Options, "hasBreakdown" | "isByServiceDate">,
): Part[] {
  const parts: readonly (Part | false)[] = [
    "CommLog",
    "Insurance",
    "HiddenSplits",
    (lists.isOn("OrthoEnabled") || lists.hasOrthoCases) && "Ortho",
    isSuper && "SuperFamily",
    hasPatFields(lists) && "PatFields",
    hasBreakdown && "Breakdown",
    isByServiceDate && "ServiceDateView",
    hasSigned(lists) && "Signatures",
  ];
  return parts.filter((part) => part !== false);
}

const pause = 10_000;
/** After so many it waits for somebody, so that a page nobody looks at doesn't keep the session alive for ever. */
const most = 30;

interface Asked {
  error: unknown;
  isSuccess: boolean;
  refetch: () => unknown;
}

/**
 * What went wrong, until there is an answer again. Without one it asks by itself for a while; an answer that says no (4xx) stays what it is.
 */
function useTrouble({ error: now, isSuccess, refetch }: Asked) {
  const [trouble, setTrouble] = useState<{ error: unknown; count: number } | null>(null);
  useEffect(() => {
    if (now) setTrouble((before) => ({ error: now, count: (before?.count ?? 0) + 1 }));
    else if (isSuccess) setTrouble(null);
  }, [now, isSuccess]);

  const isFinal = trouble?.error instanceof ApiError && trouble.error.status < 500;
  const isTrying = trouble !== null && !isFinal && trouble.count <= most;
  const ask = useRef(refetch);
  useEffect(() => {
    ask.current = refetch;
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: each failure begins another pause
  useEffect(() => {
    if (!isTrying) return;
    const timer = setTimeout(() => void ask.current(), pause);
    return () => clearTimeout(timer);
  }, [isTrying, trouble]);
  const again = () => {
    setTrouble((before) => before && { ...before, count: 0 });
    void refetch();
  };
  return trouble && { error: trouble.error, isTrying, again };
}
export type Trouble = NonNullable<ReturnType<typeof useTrouble>>;

type Answer = Schemas["AccountModule"];
type Question = { IsFamily: boolean; DateFrom?: Day; DateTo?: Day; Parts: Part[] };

/** Rows that come in several answers, the newest first. */
interface Paged<Row> {
  before: "EntriesBefore" | "CommLogBefore";
  rows: (answer: Answer) => readonly Row[] | undefined;
  next: (answer: Answer) => Day | null | undefined;
  day: (row: Row) => string;
}
const entries: Paged<Entry> = {
  before: "EntriesBefore",
  rows: (answer) => answer.Entries,
  next: (answer) => answer.EntriesNext,
  day: (row) => row.Date ?? "",
};
const communication: Paged<CommRow> = {
  before: "CommLogBefore",
  rows: (answer) => answer.CommLog,
  next: (answer) => answer.CommLogNext,
  day: (row) => row.DateTime?.slice(0, 10) ?? "",
};

interface Chain<Row> {
  /** The question whose older rows these are, and the answer they follow. */
  about: string;
  at: number;
  /** What lies before this day is still to come. */
  before: Day | null;
  rows: readonly Row[];
  /** All of them as they were before the last reading: they show until they are there anew. */
  last: readonly Row[];
}

/**
 * All rows of an answer and of those that follow it. When something has changed, they are read again from the newest on, as the API wants
 * it: balances of two readings don't go together.
 */
function useOlder<Row>(
  PatNum: number,
  question: Question,
  first: { answer: Answer | undefined; at: number },
  { before: name, rows, next, day }: Paged<Row>,
) {
  const about = JSON.stringify(question);
  const begun = (last: readonly Row[]): Chain<Row> => ({
    about,
    at: first.at,
    before: (first.answer && next(first.answer)) ?? null,
    rows: [],
    last,
  });
  const [chain, setChain] = useState<Chain<Row>>(() => begun([]));
  let now = chain;
  if (chain.about !== about || chain.at !== first.at) {
    const isSame = chain.about === about;
    now = begun(!isSame ? [] : chain.before === null ? chain.rows : chain.last);
    setChain(now);
  }

  const { before } = now;
  const older = useApi(
    "getAccountModule",
    // Without older rows nothing is asked, whatever the day.
    { Path: { PatNum }, Query: { ...question, [name]: before ?? "0001-01-01" } },
    { isOn: before !== null, isReread: true },
  );
  const answer = older.isFetching || older.isError ? undefined : older.data?.data;
  useEffect(() => {
    if (!answer || before === null) return;
    setChain((chain) =>
      chain.before === before
        ? { ...chain, before: next(answer) ?? null, rows: [...(rows(answer) ?? []), ...chain.rows] }
        : chain,
    );
  }, [answer, before, rows, next]);

  const newest = first.answer && rows(first.answer);
  const all = useMemo(() => {
    const waiting = before === null ? [] : now.last.filter((row) => day(row) < before);
    return [...waiting, ...now.rows, ...(newest ?? [])];
  }, [before, now.last, now.rows, newest, day]);
  return { rows: all, hasOlder: before !== null, older };
}

export function useAccount(PatNum: number, view: View, optionsOf: (lists: Lists) => Options) {
  const reference = useAccountLists();
  const { lists } = reference;
  const options = lists && optionsOf(lists);
  const [hasBreakdown, isByServiceDate] = [options?.hasBreakdown ?? false, options?.isByServiceDate ?? false];
  const question = useMemo(
    (): Question => ({
      IsFamily: view.isFamily,
      ...(view.from && { DateFrom: view.from }),
      ...(view.to && { DateTo: view.to }),
      Parts: lists ? partsFor(lists, { isSuper: view.isSuper, hasBreakdown, isByServiceDate }) : [],
    }),
    [lists, view.isFamily, view.isSuper, view.from, view.to, hasBreakdown, isByServiceDate],
  );
  // The first answer is the opening of the patient. What follows only shows another part of the same.
  const [isOpened, setOpened] = useState(false);
  const module = useApi(
    "getAccountModule",
    { Path: { PatNum }, Query: question },
    { isOn: lists !== undefined, keepsLast: true, isReread: isOpened },
  );
  useEffect(() => {
    if (module.isSuccess) setOpened(true);
  }, [module.isSuccess]);

  // While another view is on its way, the last one stays as it is.
  const isOther = module.isPlaceholderData;
  const first = { answer: isOther ? undefined : module.data?.data, at: isOther ? 0 : module.dataUpdatedAt };
  const ofEntries = useOlder(PatNum, question, first, entries);
  const ofCommunication = useOlder(PatNum, question, first, communication);
  const now = first.answer && {
    answer: first.answer,
    entries: ofEntries.rows,
    hasOlderEntries: ofEntries.hasOlder,
    communication: ofCommunication.rows,
    hasOlderCommunication: ofCommunication.hasOlder,
  };
  const last = useRef(now);
  useEffect(() => {
    if (now) last.current = now;
  });

  const troubles = [
    useTrouble(reference),
    useTrouble(module),
    useTrouble(ofEntries.older),
    useTrouble(ofCommunication.older),
  ];
  return {
    lists,
    account: now ?? (isOther ? last.current : undefined),
    isOther,
    trouble: troubles.find((one) => one !== null) ?? null,
  };
}
export type Account = NonNullable<ReturnType<typeof useAccount>["account"]>;
