// SPDX-License-Identifier: AGPL-3.0-or-later
// The panels of a time card: a clock event, an adjustment, a new one; and why one of them doesn't open.
import { serverNow, useInPractice } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { permissionName, useRights } from "../../../app/rights";
import { useSession } from "../../../app/session";
import { type Blocked, blockedText } from "../../../ui/Button";
import { useToday } from "../../../ui/dates";
import { AdjustPanel } from "./AdjustPanel";
import { ClockEventPanel } from "./ClockEventPanel";
import type { Card, Row } from "./card";
import type { HoursLook } from "./hours";
import type { Period } from "./periods";
import type { Practice } from "./TimeCardPage";

export function useCardPanels({
  lists,
  EmployeeNum,
  isOwn,
  look,
  closed,
  period,
  read,
}: {
  lists: Practice;
  EmployeeNum: number;
  isOwn: boolean;
  look: HoursLook;
  closed: Blocked;
  period: Period;
  read: () => Promise<{ data: { data: Card } | undefined; isError: boolean }>;
}) {
  const { open: openPanel, close } = useSidePanel();
  const { may } = useRights();
  const tell = useTell();
  const today = useToday();
  const inPractice = useInPractice();
  const { session } = useSession();
  const hasClinics = lists.Prefs.some((one) => one.PrefName === "EasyNoClinics" && one.ValueString === "0");
  const clinics = hasClinics
    ? [
        { value: 0, text: "Headquarters" },
        ...lists.Clinics.map((one) => ({ value: one.ClinicNum, text: one.Abbr, isHidden: one.IsHidden })),
      ]
    : [];
  const again = async (): Promise<Card | undefined> => {
    const { data, isError } = await read();
    return isError ? undefined : data?.data;
  };
  /** Why a row can't be changed. */
  const closedOf = (row: Row): Blocked => {
    if (closed.why || closed.needs) return closed;
    // Another's protected leave has a permission of its own.
    return row.adjust?.IsUnpaidProtectedLeave && !isOwn && !may("ProtectedLeaveAdjustmentEdit")
      ? { needs: permissionName("ProtectedLeaveAdjustmentEdit") }
      : {};
  };
  const open = (row: Row) => {
    const reason = blockedText(closedOf(row));
    if (reason) {
      tell({ kind: "warning", text: reason });
      return;
    }
    const { event, adjust } = row;
    if (event)
      void openPanel(
        <ClockEventPanel
          event={event}
          look={look}
          hasBreaks={lists.Prefs.some((one) => one.PrefName === "ClockEventAllowBreak" && one.ValueString === "1")}
          clinics={clinics}
          readAgain={async () => {
            const card = await again();
            return card && (card.ClockEvents.find((one) => one.ClockEventNum === event.ClockEventNum) ?? null);
          }}
          onClose={close}
        />,
        { name: `clock event ${event.ClockEventNum}` },
      );
    else if (adjust)
      void openPanel(
        <AdjustPanel
          of={{ row: adjust }}
          isOwn={isOwn}
          look={look}
          Defs={lists.Defs}
          userName={lists.Userods.find((one) => one.UserNum === adjust.SecuUserNumEntry)?.UserName ?? ""}
          readAgain={async (number) => {
            const card = await again();
            return card && (card.TimeAdjusts.find((one) => one.TimeAdjustNum === number) ?? null);
          }}
          onClose={close}
        />,
        { name: `time adjustment ${adjust.TimeAdjustNum}` },
      );
  };
  /** At this moment, or in another pay period on its last day at this time. */
  const add = () => {
    const now = inPractice(serverNow() ?? Date.now());
    const isNow = (period.DateStart ?? "") <= today && today <= (period.DateStop ?? "");
    void openPanel(
      <AdjustPanel
        of={{
          EmployeeNum,
          at: { day: isNow ? now.day : (period.DateStop ?? null), minutes: now.minutes },
          ClinicNum: null,
        }}
        isOwn={isOwn}
        look={look}
        Defs={lists.Defs}
        userName={session.User.UserName}
        readAgain={async () => {
          await again();
          return undefined;
        }}
        onClose={close}
      />,
      { name: "new time adjustment" },
    );
  };
  return { open, add, closedOf };
}
