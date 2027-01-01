// SPDX-License-Identifier: AGPL-3.0-or-later
// Referred Procedure Tracking: whom patients were sent to for a procedure, and whether it is done.
import { useRouter } from "@tanstack/react-router";
import { api } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { useLists } from "../../app/lists";
import { usePatient } from "../../app/patient";
import { addressFor } from "../../app/places";
import { Button } from "../../ui/Button";
import { addMonths, shortDate, useToday } from "../../ui/dates";
import { CheckField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import styles from "./ClaimsList.module.css";
import { ListReport, sheetOf, useOpened } from "./ListReport";
import type { Names } from "./names";
import { PeriodRow } from "./PeriodRow";
import { rangeIn } from "./period";

type Referred = Schemas["ProcedureReferred"];

const title = "Referred Procedure Tracking";
const Limit = 1000;
const day = (text: string | null | undefined): string => (text ? shortDate(text.slice(0, 10)) : "");
const statuses: Readonly<Record<string, string>> = { None: "", InTreatment: "In Treatment" };

/** "Mockup, Ada B", with the name they prefer. */
export const patientText = ({ LName, FName, MiddleI, Preferred }: Referred): string =>
  [`${LName},`, Preferred ? `'${Preferred}'` : "", FName, MiddleI].filter(Boolean).join(" ");

const columnsOf = (termOf: (CodeNum: number) => string): readonly Column<Referred>[] => [
  { id: "patient", head: "Patient", width: 130, grow: 1, isWrapped: true, text: patientText },
  {
    id: "to",
    head: "Referred To",
    width: 130,
    grow: 1,
    isWrapped: true,
    text: ({ ReferralLName, ReferralFName, ReferralMName }) =>
      [[ReferralLName, ReferralFName].filter(Boolean).join(", "), ReferralMName].filter(Boolean).join(" "),
  },
  { id: "what", head: "Description", width: 130, grow: 1, isWrapped: true, text: ({ CodeNum }) => termOf(CodeNum) },
  { id: "note", head: "Note", width: 130, grow: 2, isWrapped: true, text: ({ Note }) => Note ?? "" },
  {
    id: "referred",
    head: "Date Referred",
    width: 104,
    text: ({ RefDate }) => day(RefDate),
    sortBy: ({ RefDate }) => RefDate ?? "",
  },
  {
    id: "done",
    head: "Date Done",
    width: 92,
    text: ({ DateProcComplete }) => day(DateProcComplete),
    sortBy: ({ DateProcComplete }) => DateProcComplete ?? "",
  },
  {
    id: "status",
    head: "Status",
    width: 96,
    text: ({ RefToStatus = "None" }) => statuses[RefToStatus] ?? RefToStatus,
  },
];

export function ReferredReport({ names }: { names: Names }) {
  const today = useToday();
  const [address, setAddress] = useAddress();
  const range = rangeIn(address) ?? { from: addMonths(today, -1), to: today };
  const withDone = address.done === "1";
  const page = Math.max(0, Number(address.page) || 0);
  const opened = useOpened(() =>
    api("listProceduresReferred", { Query: { DateFrom: today, DateTo: today, Limit: 1, Opened: true } }),
  );
  const answer = useApi(
    "listProceduresReferred",
    {
      Query: {
        DateFrom: range.from,
        DateTo: range.to,
        ...(withDone && { WithCompleted: true }),
        Offset: page * Limit,
        Limit,
      },
    },
    { isOn: opened.isOpened, keepsLast: true },
  );
  const { lists } = useLists("ProcedureCodes");
  const { select } = usePatient();
  const router = useRouter();
  const data = answer.data?.data;
  const codes = new Map(lists?.ProcedureCodes.map((one) => [one.CodeNum, one]));
  const termOf = (CodeNum: number): string => {
    const code = codes.get(CodeNum);
    return code?.LaymanTerm || code?.Descript || "";
  };
  const sheet = data && lists && sheetOf(title, data.Items, ({ RefAttachNum }) => RefAttachNum ?? 0, columnsOf(termOf));
  const patientOf = (key: string) => data?.Items.find(({ RefAttachNum }) => String(RefAttachNum) === key)?.PatNum;
  const go = async (key: string) => {
    const PatNum = patientOf(key);
    if (!PatNum) return;
    await select(PatNum);
    router.history.push(addressFor("family", "", PatNum) ?? "/");
  };
  return (
    <ListReport
      title={title}
      kind={{ Kind: "ReferredProcedures" }}
      range={range}
      said={[
        withDone ? "With completed referrals" : "Without completed referrals",
        ...(data ? [`Total Referrals: ${data.Count}`] : []),
      ]}
      names={names}
      sheet={sheet}
      isOld={answer.isPlaceholderData}
      error={opened.error ?? answer.error}
      refetch={opened.isOpened ? () => void answer.refetch() : opened.again}
      filters={
        <>
          <PeriodRow
            range={range}
            onChange={({ from, to }) => setAddress({ from, to, page: undefined }, { replace: true })}
          />
          <CheckField
            label="Show Completed Procedures"
            checked={withDone}
            onChange={(is) => setAddress({ done: is ? "1" : undefined, page: undefined }, { replace: true })}
          />
          {data && (page > 0 || data.Next) && (
            <>
              <Button
                why={page === 0 ? "This is the first page." : undefined}
                onPress={() => setAddress({ page: page > 1 ? String(page - 1) : undefined })}
              >
                Previous
              </Button>
              <Button
                why={data.Next ? undefined : "This is the last page."}
                onPress={() => setAddress({ page: String(page + 1) })}
              >
                Next
              </Button>
            </>
          )}
        </>
      }
    >
      {sheet && (
        <div className={styles.both}>
          <div className={styles.list}>
            <Grid
              label={title}
              rows={sheet.lines}
              columns={sheet.columns}
              rowKey={({ key }) => key}
              onOpen={({ key }) => void go(key)}
              menu={([one]) => (one ? [{ text: "Go to Family", onSelect: () => void go(one.key) }] : [])}
              empty="Nobody was referred for a procedure in this period."
            />
          </div>
        </div>
      )}
    </ListReport>
  );
}
