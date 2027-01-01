// SPDX-License-Identifier: AGPL-3.0-or-later
// The five things that one does with alerts, and why one of them can't be done now: in the menu of a row, in the bar of several, and in the
// panel of one (FormAlerts.UpdateButtons).
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import type { Blocked } from "../../../ui/Button";
import { AlertPanel } from "./AlertPanel";
import { canDelete, isProgram, isWorkflow, type Line, needsSetup, notByHand } from "./alerts";
import { SettlePanel } from "./SettlePanel";
import { acknowledgeProgram, useAlertActions } from "./useAlerts";

export interface Way extends Blocked {
  onPress: () => void;
  busy?: boolean;
}

export function useDoing(refetch: () => Promise<void>) {
  const { open: openPanel } = useSidePanel();
  const { missing } = useRights();
  const actions = useAlertActions(refetch);
  const busy = actions.isBusy;

  const details = (one: Line) => {
    // Reading what it says in full is reading it, where the alert has more to say than its line.
    if (isProgram(one) && one.isNew && one.of.Actions?.includes("ShowItemValue")) void actions.read([one]);
    void openPanel((close) => <AlertPanel of={one.key} onClose={close} />, { name: `alert ${one.key}` });
  };
  const settle = (how: "acknowledge" | "resolve", lines: readonly Line[]) => {
    const own = lines.filter(isWorkflow).filter((one) => how === "resolve" || one.isNew);
    if (own.length > 0)
      void openPanel((close) => <SettlePanel how={how} lines={own} onClose={close} />, {
        name: `${how} ${own.map(({ key }) => key).join()}`,
      });
  };

  return {
    details,
    readAll: actions.readAll,
    isBusy: busy,
    of: (lines: readonly Line[]) => {
      const [first] = lines;
      const single = lines.length === 1 ? first : undefined;
      const own = lines.filter(isProgram);
      const theirs = lines.filter(isWorkflow);
      const open = theirs.filter(({ isNew }) => isNew);
      const setup = missing("WorkflowSetup");
      const one = { why: "Please select one alert." };

      const openWay: Way = {
        onPress: () => single && actions.open(single),
        ...(!single ? one : !single.target && { why: "It leads nowhere. View Details shows what it says." }),
      };
      const acknowledge: Way = {
        busy,
        onPress: () =>
          void acknowledgeProgram(lines, actions).then((goesOn) => {
            if (goesOn) settle("acknowledge", lines);
          }),
        ...(own.length === 0 && open.length === 0
          ? { why: "It is acknowledged already." }
          : open.length > 0 && needsSetup(open) && setup),
      };
      const resolve: Way = {
        onPress: () => settle("resolve", lines),
        ...(!single ? one : notByHand(single) ? { why: notByHand(single) } : setup),
      };
      const unread = own.filter(({ isNew }) => isNew);
      const markRead: Way = {
        busy,
        onPress: () => void actions.read(unread),
        ...(own.length === 0
          ? { why: "An alert of the workflow is acknowledged, for everybody." }
          : unread.length === 0 && { why: "It is read already." }),
      };
      const deletable = own.filter(canDelete);
      const remove: Way = {
        busy,
        onPress: () => void actions.remove(deletable).then((isDone) => isDone && close()),
        ...(own.length === 0
          ? { why: "An alert of the workflow is resolved, not deleted." }
          : deletable.length < lines.length && {
              why: single ? "This alert can't be deleted." : "Some of these alerts can't be deleted.",
            }),
      };
      return { open: openWay, acknowledge, resolve, markRead, remove };
    },
  };
}
export type Doing = ReturnType<typeof useDoing>;
