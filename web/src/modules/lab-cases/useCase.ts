// SPDX-License-Identifier: AGPL-3.0-or-later
// One lab case: what is stored and what is typed, for the page and for the panel alike.
import { useMemo } from "react";
import type { Operations } from "../../api/types";
import { useApi } from "../../app/data";
import { type Faults, type Form, type Stored, useForm } from "../../app/form";
import { type Lists, useLists } from "../../app/lists";
import { useRights } from "../../app/rights";
import { type Screen, useSave } from "../../app/saving";
import { blockedText } from "../../ui/Button";
import { type Cents, toCents, toDollars } from "../../ui/money";
import type { LabCase, Laboratory, Product, StepField, Turnaround, Window } from "./cases";

export interface CaseFields extends Record<StepField | "DateTimeDue", string | null> {
  LaboratoryNum: number | null;
  ProvNum: number | null;
  AptNum: number | null;
  PlannedAptNum: number | null;
  Instructions: string;
  LabFee: Cents | null;
  InvoiceNum: string;
  Products: readonly Product[];
}
export const fieldsOf = (one: Partial<LabCase>): CaseFields => ({
  LaboratoryNum: one.LaboratoryNum ?? null,
  ProvNum: one.ProvNum ?? null,
  AptNum: one.AptNum ?? null,
  PlannedAptNum: one.PlannedAptNum ?? null,
  DateTimeCreated: one.DateTimeCreated ?? null,
  DateTimeSent: one.DateTimeSent ?? null,
  DateTimeRecd: one.DateTimeRecd ?? null,
  DateTimeChecked: one.DateTimeChecked ?? null,
  DateTimeDue: one.DateTimeDue ?? null,
  Instructions: one.Instructions ?? "",
  LabFee: toCents(one.LabFee ?? 0),
  InvoiceNum: one.InvoiceNum ?? "",
  Products: one.Products ?? [],
});
export const caseFaults = ({ LaboratoryNum, ProvNum }: CaseFields): Faults<CaseFields> => ({
  LaboratoryNum: LaboratoryNum ? null : "Please select a lab first.",
  ProvNum: ProvNum ? null : "Please select a provider first.",
});

type Body = Operations["saveLabCase"]["Body"];
/** Every product has to be named, or the API deletes it: one that is as it was by its number alone. */
export const productsBody = (products: readonly Product[], before: readonly Product[]): Body["Products"] =>
  products.map((one) =>
    before.includes(one) && one.LabCaseProductNum
      ? { LabCaseProductNum: one.LabCaseProductNum }
      : {
          ...(one.LabCaseProductNum && { LabCaseProductNum: one.LabCaseProductNum }),
          Material: one.Material ?? "",
          Shade: one.Shade ?? "",
          ToothRange: one.ToothRange ?? "",
          Notes: one.Notes ?? "",
        },
  );
export function bodyOf(changes: Partial<CaseFields>, mine: CaseFields, before: readonly Product[]): Body {
  const { LabFee, Products: _, ...others } = changes;
  return {
    ...others,
    ...(LabFee !== undefined && { LabFee: toDollars(LabFee ?? 0) }),
    Products: productsBody(mine.Products, before),
  };
}

export const allowed = ["AppointmentsModule", "ChartModule", "TPModule"] as const;
/** The definitions of the laboratories are in no list of the practice; each changes by an event. */
export function useLaboratories(): {
  laboratories: readonly Laboratory[] | undefined;
  error: unknown;
  refetch: () => void;
} {
  const answer = useApi("listLaboratories", { Query: { Limit: 1000 } }, { old: { types: ["laboratory.*"] } });
  return { laboratories: answer.data?.data.Items, error: answer.error, refetch: () => void answer.refetch() };
}
export function useTurnarounds(LaboratoryNum: number | null): readonly Turnaround[] {
  const Query = { LaboratoryNum: LaboratoryNum ?? 0, Limit: 1000 };
  const isOn = LaboratoryNum !== null;
  const old = { types: ["labturnaround.*", "laboratory.*"] };
  return useApi("listLabTurnarounds", { Query }, { isOn, old }).data?.data.Items ?? [];
}

export interface Case {
  form: Form<CaseFields>;
  PatNum: number | null;
  /** The case's window as it is stored; nothing for a new one. */
  window: Window | undefined;
  laboratories: readonly Laboratory[];
  providers: Lists<"Providers">["Providers"];
  /** Nothing can be changed, and why. */
  why: string | undefined;
  remove: () => Promise<boolean>;
}

const nobody: readonly Product[] = [];

/** `first`: what a new one begins with. */
export function useCase({
  window,
  PatNum,
  laboratories,
  providers,
  first,
  readAgain,
}: {
  window: Window | undefined;
  PatNum: number | null;
  laboratories: readonly Laboratory[];
  providers: Lists<"Providers">["Providers"];
  first: Partial<LabCase>;
  readAgain: () => Promise<Window | null | undefined>;
}): Case {
  const number = window?.LabCase.LabCaseNum;
  const screens = useMemo<readonly Screen[]>(
    () => (number ? [{ name: "getLabCaseEdit", inputs: { Path: { LabCaseNum: number } } }] : []),
    [number],
  );
  const { save } = useSave("saveLabCase");
  const { save: erase } = useSave("deleteLabCase");
  const stored = useMemo<Stored<CaseFields>>(
    () => ({ fields: fieldsOf(window?.LabCase ?? first), etag: window?.LabCase.ETag }),
    [window, first],
  );
  const form = useForm<CaseFields>({
    stored,
    isNew: !window,
    check: caseFaults,
    send: (mine, changes, etag) =>
      number
        ? save(
            { Body: { LabCaseNum: number, ...bodyOf(changes, mine, window?.LabCase.Products ?? nobody) } },
            { etag, screens },
          )
        : save({ Body: { PatNum: PatNum ?? 0, ...bodyOf(mine, mine, nobody) } }),
    readAgain: async () => {
      const now = await readAgain();
      return now && { fields: fieldsOf(now.LabCase), etag: now.LabCase.ETag };
    },
  });
  const blocked = blockedText(useRights().missingAny(allowed));
  const isGone = window !== undefined && window.Patient === null;
  return {
    form,
    PatNum,
    window,
    laboratories,
    providers,
    why:
      blocked ??
      (isGone
        ? "There is no valid Patient attached to this Labcase. Labcase can only be viewed or deleted."
        : undefined),
    remove: () =>
      form.sendWith((_, etag) => erase({ Path: { LabCaseNum: number ?? 0 } }, { etag }), { isAnyway: true }),
  };
}

/** What both need before anything shows. */
export function useStored(LabCaseNum: number | null) {
  const { lists, error: listError, refetch } = useLists("Providers");
  const { laboratories, error: labError, refetch: readLabs } = useLaboratories();
  const answer = useApi("getLabCaseEdit", { Path: { LabCaseNum: LabCaseNum ?? 0 } }, { isOn: LabCaseNum !== null });
  return {
    window: LabCaseNum === null ? undefined : answer.data?.data,
    isReady: lists !== undefined && laboratories !== undefined && (LabCaseNum === null || answer.data !== undefined),
    laboratories: laboratories ?? [],
    providers: lists?.Providers ?? [],
    error: (LabCaseNum === null ? null : answer.error) ?? listError ?? labError,
    retry: () => {
      if (answer.error) void answer.refetch();
      if (listError) refetch();
      if (labError) readLabs();
    },
    readAgain: async (): Promise<Window | null | undefined> => {
      const { data, error } = await answer.refetch();
      return (error as { status?: number } | null)?.status === 404 ? null : data?.data;
    },
  };
}
