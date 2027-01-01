// SPDX-License-Identifier: AGPL-3.0-or-later
// Import: what a filled sheet says beside what the chart has, and what is ticked goes to the chart in one save (docs/pages/patient-forms.md).
// It stands in the place of the patient's list of forms, which has opened the patient.
import { useMemo } from "react";
import { ApiError } from "../../../api/client";
import { useApi } from "../../../app/data";
import { prefOf, useLists } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { shortDate, useToday } from "../../../ui/dates";
import { Empty, Failed, Loading } from "../../../ui/States";
import { isImportable } from "../list";
import { pendingOf } from "./eform-rows";
import { ImportAnswers, Shell, type Source } from "./ImportAnswers";
import { type Around, bodyOf, listsOf, rowsOf } from "./rows";
import { withPending } from "./typed-insurance";

const needed = ["Referrals", "Medications", "DiseaseDefs", "Prefs"] as const;

interface Place {
  PatNum: number;
  SheetNum: number;
  /** It is done: back to the list of forms. */
  onClose: () => void;
}

export function ImportSheet({ PatNum, SheetNum, onClose }: Place) {
  const source = useMemo(
    (): Source<Around> => ({
      form: { SheetNum },
      address: `/forms/${SheetNum}?PatNum=${PatNum}`,
      rowsOf: (around, edits) => withPending(rowsOf(around, edits), around, edits),
      pendingOf,
      bodyOf: (rows, around, how) => bodyOf(SheetNum, rows, around, how),
    }),
    [PatNum, SheetNum],
  );
  const { lists, error: listError, refetch } = useLists(...needed);
  const sheet = useApi("getSheetWhole", { Path: { SheetNum } }, { old: { types: ["sheet.*"], PatNum } });
  const chart = useApi("getPatientFormImport", { Path: { PatNum }, Query: { SheetNum } });
  const today = useToday();
  const { Sheet, Fields } = sheet.data?.data ?? {};
  const now = chart.data?.data;
  // A name that the list doesn't have goes another way, so the lines wait for it.
  const isHistory = Sheet?.SheetType === "MedicalHistory";
  const definitions = useApi(
    "listAllergyDefs",
    { Query: { Limit: 1000 } },
    { isOn: isHistory, old: { types: ["allergydef.*"] } },
  );
  const allergies = definitions.data?.data.Items;
  const around = useMemo(
    (): Around | null =>
      Sheet && Fields && now && lists && (!isHistory || allergies)
        ? {
            sheet: Sheet,
            fields: Fields,
            chart: now,
            ...listsOf(lists, allergies ?? []),
            region: prefOf(lists.Prefs, "LanguageAndRegion"),
            today,
          }
        : null,
    [Sheet, Fields, now, lists, isHistory, allergies, today],
  );
  const words = (heading: string, text: string) => (
    <Shell PatNum={PatNum}>
      <Empty title={heading}>
        <p>{text}</p>
      </Empty>
    </Shell>
  );
  const error =
    (sheet.data ? null : sheet.error) ??
    (chart.data ? null : chart.error) ??
    (definitions.data ? null : definitions.error) ??
    listError;
  const isGone = error instanceof ApiError && error.status === 404;
  if (isGone || (Sheet && (Sheet.IsDeleted || Sheet.PatNum !== PatNum)))
    return words("This patient has no such sheet", "It may have been deleted, or the number in the address is wrong.");
  if (Sheet && !isImportable({ SheetNum, SheetType: Sheet.SheetType } as Parameters<typeof isImportable>[0]))
    return words("This sheet can't be imported", "Only patient form and medical history sheets can be imported.");
  if (error) {
    const trouble = troubleOf(error);
    const again = () => {
      refetch();
      if (sheet.error) void sheet.refetch();
      if (chart.error) void chart.refetch();
    };
    return (
      <Shell PatNum={PatNum}>
        <Failed title={trouble.title} request={trouble.request} onRetry={again}>
          <p>{trouble.text}</p>
        </Failed>
      </Shell>
    );
  }
  if (!around || !Sheet)
    return (
      <Shell PatNum={PatNum}>
        <Loading>Reading the form</Loading>
      </Shell>
    );
  const about = [Sheet.Description, shortDate(Sheet.DateTimeSheet?.slice(0, 10))].filter(Boolean).join(", ");
  return <ImportAnswers PatNum={PatNum} onClose={onClose} around={around} about={about} source={source} />;
}
