// SPDX-License-Identifier: AGPL-3.0-or-later
// Patient Dashboards in the patient's header: those that the practice has designed and that one may open. One alone opens at once.
import { useEffect } from "react";
import { Button, blockedText } from "../ui/Button";
import { Panel } from "../ui/Panel";
import { Empty, Loading } from "../ui/States";
import { Link } from "./Link";
import { useLists } from "./lists";
import { NotRead } from "./NotRead";
import { useSidePanel } from "./panel";
import { useOpenPanel } from "./panels";
import { useRights } from "./rights";

export default function Dashboards({ PatNum }: { PatNum: number }) {
  const { close } = useSidePanel();
  const openPanel = useOpenPanel();
  const { missing, isKnown } = useRights();
  const { lists, error, refetch } = useLists("SheetDefs");
  const all = (lists?.SheetDefs ?? [])
    .filter(({ SheetType }) => SheetType === "PatientDashboardWidget")
    .toSorted((one, other) => one.Description.localeCompare(other.Description, "en-US"));
  const allowed = isKnown
    ? all.filter(({ SheetDefNum }) => !blockedText(missing("DashboardWidget", { key: SheetDefNum })))
    : [];
  const start = (SheetDefNum: number) =>
    void openPanel("patient-dashboard", { PatNum, SheetDefNum }, { staysOpen: true });
  const only = allowed.length === 1 ? allowed[0]?.SheetDefNum : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once it is known that there is just one
  useEffect(() => {
    if (only !== undefined) start(only);
  }, [only]);
  return (
    <Panel title="Patient Dashboards" onClose={close}>
      {error ? (
        <NotRead error={error} onRetry={refetch} />
      ) : !lists || !isKnown || only !== undefined ? (
        <Loading />
      ) : allowed.length === 0 ? (
        <Empty title={all.length === 0 ? "No dashboard is designed yet" : "You may open none of the dashboards"}>
          <p>
            {all.length === 0
              ? "They are designed, and given to groups of users, in "
              : "Who may open which is set in "}
            <Link to="/setup/forms?view=dashboards">Setup, Dashboards</Link>.
          </p>
        </Empty>
      ) : (
        allowed.map(({ SheetDefNum, Description }) => (
          <Button key={SheetDefNum} onPress={() => start(SheetDefNum)}>
            {Description}
          </Button>
        ))
      )}
    </Panel>
  );
}
