// SPDX-License-Identifier: AGPL-3.0-or-later
// The practice's lists: providers, operatories, definitions, preferences. Each is read once, when somebody needs it, and again when it
// changes. What several parts of a page ask for at the same moment goes in one request.
import { type QueryClient, type UseQueryResult, useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { api } from "../api/client";
import type { Schemas } from "../api/types";
import { noteServerTime } from "./clock";

/**
 * The rows of the lists that pages use so far, with the fields they need. Written by hand until tools/api_types.py makes them for all.
 * No number of another record is `null`.
 */
export interface ListRows {
  ApptViews: {
    ApptViewNum: number;
    Description: string;
    ItemOrder: number;
    RowsPerIncr: number;
    OnlyScheduledProvs: boolean;
    OnlySchedBeforeTime: string;
    OnlySchedAfterTime: string;
    StackBehavUR: "Vertical" | "Horizontal";
    StackBehavLR: "Vertical" | "Horizontal";
    ClinicNum: number | null;
    ApptTimeScrollStart: string;
    IsScrollStartDynamic: boolean;
    IsApptBubblesDisabled: boolean;
    WidthOpMinimum: number;
    OnlyScheduledProvDays: boolean;
  };
  ApptViewItems: {
    ApptViewItemNum: number;
    ApptViewNum: number | null;
    OpNum: number | null;
    ProvNum: number | null;
    ElementDesc: string;
    ElementOrder: number;
    ElementColor: number;
    ElementAlignment: "Main" | "UR" | "LR";
    ApptFieldDefNum: number | null;
    PatFieldDefNum: number | null;
    IsMobile: boolean;
  };
  ApptFieldDefs: { ApptFieldDefNum: number; FieldName: string };
  Defs: {
    DefNum: number;
    Category: string;
    ItemOrder: number;
    ItemName: string;
    ItemValue: string;
    ItemColor: number;
    IsHidden: boolean;
  };
  Operatories: {
    OperatoryNum: number;
    OpName: string;
    Abbrev: string;
    ItemOrder: number;
    IsHidden: boolean;
    ProvDentist: number | null;
    ProvHygienist: number | null;
    IsHygiene: boolean;
    ClinicNum: number | null;
  };
  PatFieldDefs: { PatFieldDefNum: number; FieldName: string };
  Prefs: { PrefName: string; ValueString: string };
  Providers: {
    ProvNum: number;
    Abbr: string;
    ItemOrder: number;
    LName: string;
    FName: string;
    IsSecondary: boolean;
    ProvColor: number;
    OutlineColor: number;
    IsHidden: boolean;
  };
}
export type ListName = keyof ListRows & Schemas["ReferenceListName"];

/** After which events a list is read again. */
const changedBy: Record<ListName, readonly string[]> = {
  ApptViews: ["apptview.*"],
  ApptViewItems: ["apptview.*"],
  ApptFieldDefs: ["apptfielddef.*"],
  Defs: ["definition.*"],
  Operatories: ["operatory.*"],
  PatFieldDefs: ["patfielddef.*"],
  Prefs: ["preference.*"],
  Providers: ["provider.*"],
};

interface List {
  version: string;
  rows: readonly unknown[];
}
interface Waiting {
  name: ListName;
  have: List | undefined;
  done: (list: List) => void;
  failed: (error: unknown) => void;
}

/** One for each person who signs in, as some lists depend on who asks. */
const waiting = new WeakMap<QueryClient, Waiting[]>();

async function readTogether(asked: readonly Waiting[]): Promise<void> {
  try {
    const names = [...new Set(asked.map(({ name }) => name))];
    const have = asked.flatMap(({ name, have }) => (have ? [`${name}:${have.version}`] : []));
    const isAgain = asked.every((one) => one.have);
    const { Items, ServerDateTime } = await api(
      "getReferenceData",
      { Query: { Lists: names, ...(have.length > 0 && { Have: [...new Set(have)] }) } },
      { background: isAgain },
    );
    noteServerTime(ServerDateTime);
    for (const one of asked) {
      const list = Items.find(({ Name }) => Name === one.name);
      if (list?.Rows) one.done({ version: list.Version, rows: list.Rows });
      else if (one.have) one.done(one.have);
      else one.failed(new Error(`The server has no list ${one.name}.`));
    }
  } catch (error) {
    for (const one of asked) one.failed(error);
  }
}

function read(memory: QueryClient, name: ListName, have: List | undefined): Promise<List> {
  return new Promise((done, failed) => {
    const entry = { name, have, done, failed };
    const others = waiting.get(memory);
    if (others) {
      others.push(entry);
      return;
    }
    const asked: Waiting[] = [entry];
    waiting.set(memory, asked);
    setTimeout(() => {
      waiting.delete(memory);
      void readTogether(asked);
    });
  });
}

export type Lists<Name extends ListName> = { readonly [N in Name]: readonly ListRows[N][] };

/** The named lists, `undefined` until all are there. `names` may be written in place. */
export function useLists<const Name extends ListName>(
  ...names: readonly Name[]
): { lists: Lists<Name> | undefined; error: unknown; refetch: () => void } {
  const answers = useQueries({
    queries: names.map((name) => ({
      queryKey: ["getReferenceData", name],
      meta: { types: changedBy[name] },
      queryFn: ({ client, queryKey }: { client: QueryClient; queryKey: readonly string[] }) =>
        read(client, name, client.getQueryData<List>(queryKey)),
      // The version says whether anything changed; comparing thousands of rows would only take time.
      structuralSharing: false,
    })),
  }) as UseQueryResult<List>[];
  const rows = answers.map((answer) => answer.data?.rows);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the lists themselves are what it depends on
  const lists = useMemo(
    () =>
      rows.every((one) => one !== undefined)
        ? (Object.fromEntries(names.map((name, at) => [name, rows[at]])) as unknown as Lists<Name>)
        : undefined,
    [names.join(), ...rows],
  );
  return {
    lists,
    error: answers.find((answer) => answer.error)?.error ?? null,
    refetch: () => {
      for (const answer of answers) if (answer.error) void answer.refetch();
    },
  };
}

// ---- What is asked of them all the time ---------------------------------------------------------------------------------------------

/** The value of a preference; empty when it isn't there. */
export const prefOf = (prefs: Lists<"Prefs">["Prefs"], name: string): string =>
  prefs.find((one) => one.PrefName === name)?.ValueString ?? "";

export const isPrefOn = (prefs: Lists<"Prefs">["Prefs"], name: string): boolean => prefOf(prefs, name) === "1";

/** The definitions of a category, in the practice's order. Hidden ones only where an old record may still name one. */
export const defsOf = (
  defs: Lists<"Defs">["Defs"],
  category: string,
  { withHidden = false } = {},
): readonly ListRows["Defs"][] =>
  defs
    .filter((one) => one.Category === category && (withHidden || !one.IsHidden))
    .sort((one, other) => one.ItemOrder - other.ItemOrder);
