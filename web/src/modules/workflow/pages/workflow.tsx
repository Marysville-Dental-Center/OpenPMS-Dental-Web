// SPDX-License-Identifier: AGPL-3.0-or-later
// Workflow: what the practice's jobs did and do, their texts and their rules. docs/pages/workflow.md.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useAddress } from "../../../app/address";
import { useIsZoned } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useSidePanel } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { Loading, Locked } from "../../../ui/States";
import { Tabs } from "../../../ui/Tabs";
import { History } from "../History";
import { AddJobPanel } from "../JobPanel";
import { Jobs } from "../Jobs";
import { Trouble } from "../parts";
import { Runs } from "../Runs";
import { Settings } from "../Settings";
import { OneTemplate, Templates } from "../Templates";
import styles from "../Workflow.module.css";

const views = {
  runs: { text: "Runs", Part: Runs, permissions: ["WorkflowSetup"] },
  history: { text: "History", Part: History, permissions: ["WorkflowSetup", "FamilyModule"] },
  jobs: { text: "Jobs", Part: Jobs, permissions: ["WorkflowSetup"] },
  templates: { text: "Templates", Part: Templates, permissions: ["WorkflowSetup"] },
  settings: { text: "Settings", Part: Settings, permissions: [] },
} as const;
type View = keyof typeof views;

export default function Workflow() {
  const [{ tab }] = useAddress();
  const router = useRouter();
  const memory = useQueryClient();
  const { isKnown, missing } = useRights();
  const { open, close } = useSidePanel();
  // Everything here has a time, and it is the practice's.
  const isZoned = useIsZoned();
  const practice = useApi("getCapabilities", {});
  const view: View = tab && Object.hasOwn(views, tab) ? (tab as View) : "runs";
  const { Part, permissions } = views[view];
  const blocked = permissions.map((one) => missing(one)).find(({ needs, why }) => needs || why);
  const canAdd = !blocked && (view === "jobs" || view === "templates");
  const addressOf = (one: string) => (one === "runs" ? "/workflow" : `/workflow?tab=${one}`);
  const again = () =>
    void memory.invalidateQueries({ predicate: ({ queryKey: [name] }) => String(name).includes("Workflow") });
  return (
    <div className={styles.page}>
      <PageHead
        title="Workflow"
        actions={
          <>
            {canAdd && (
              <Button
                icon="add"
                onPress={() =>
                  void open(view === "jobs" ? <AddJobPanel onClose={close} /> : <OneTemplate onClose={close} />, {
                    name: `workflow new ${view}`,
                  })
                }
              >
                Add
              </Button>
            )}
            <Button onPress={again}>Refresh</Button>
          </>
        }
      />
      <Tabs
        label="Workflow"
        now={addressOf(view)}
        onGo={(address) => router.history.push(address)}
        tabs={Object.entries(views).map(([name, { text }]) => ({ text, address: addressOf(name) }))}
      />
      {!isZoned && practice.error ? (
        <Trouble error={practice.error} onRetry={() => void practice.refetch()} />
      ) : !isKnown || !isZoned ? (
        <Loading />
      ) : blocked ? (
        <Locked {...blocked} />
      ) : (
        <Part key={view} />
      )}
    </div>
  );
}
