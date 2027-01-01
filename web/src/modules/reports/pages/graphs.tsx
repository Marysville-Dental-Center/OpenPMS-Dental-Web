// SPDX-License-Identifier: AGPL-3.0-or-later
// Graphic Reports: tabs of graphs, as the practice arranged them, and arranging them. docs/pages/graphs.md.
import { type CSSProperties, useMemo, useState } from "react";
import { useAddress } from "../../../app/address";
import { otherText, useBegun } from "../../../app/begun";
import { useApi } from "../../../app/data";
import { defsOf, isPrefOn, type Lists, prefOf, useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { useToday } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { Failed, Loading } from "../../../ui/States";
import { Tabs } from "../../../ui/Tabs";
import { EditGraph } from "../graphs/EditGraph";
import { GraphCard } from "../graphs/GraphCard";
import { seriesNames } from "../graphs/names";
import { usePrintGraphs } from "../graphs/PaperGraphs";
import { reportsOf } from "../graphs/series";
import { type BrokenCode, type Graph, kindOf, kinds, newGraph } from "../graphs/settings";
import {
  change,
  defaults,
  freeName,
  graphAt,
  group,
  moved,
  type Placed,
  put,
  readTabs,
  type Tab,
  type Way,
  without,
  withoutLine,
  writeTabs,
} from "../graphs/tabs";
import { useRows } from "../graphs/useRows";
import { aboutGraph } from "../graphs/words";
import styles from "./graphs.module.css";

const needed = ["Prefs", "Providers", "Clinics", "Defs"] as const;
const ways: readonly Way[] = ["Left", "Right", "Up", "Down"];
const inputs = { Path: { DashboardGroupName: group } };

export default function Graphs() {
  const { lists, error, refetch } = useLists(...needed);
  const stored = useApi("getDashboardGroup", inputs, { old: { types: ["dashboardlayout.*", "dashboardcell.*"] } });
  const wrong = error ?? stored.error;
  if (lists && stored.data) return <Arranged lists={lists} stored={stored.data} again={() => stored.refetch()} />;
  const trouble = wrong ? troubleOf(wrong) : undefined;
  return (
    <div className={styles.page}>
      <PageHead title="Graphic Reports" />
      {trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            refetch();
            void stored.refetch();
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading>Loading the graphs</Loading>
      )}
    </div>
  );
}

type Stored = NonNullable<ReturnType<typeof useApi<"getDashboardGroup">>["data"]>;

function Arranged({
  lists,
  stored,
  again,
}: {
  lists: Lists<(typeof needed)[number]>;
  stored: Stored;
  again: () => Promise<unknown>;
}) {
  const today = useToday();
  const { missing, may } = useRights();
  const ask = useAsk();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const [address, setAddress] = useAddress();
  const hasClinics = !isPrefOn(lists.Prefs, "EasyNoClinics");
  const saved = useMemo(() => {
    const read = readTabs(stored.data);
    return read.length > 0 ? read : defaults(hasClinics);
  }, [stored.data, hasClinics]);
  // The whole arrangement while somebody changes it.
  const [draft, setDraft] = useState<readonly Tab[] | null>(null);
  const [hasChanged, setChanged] = useState(false);
  // What somebody looks at in another way, until they leave.
  const [trials, setTrials] = useState<ReadonlyMap<Placed, Graph>>(new Map());
  const [wrong, setWrong] = useState<string | null>(null);
  const saving = useSave("setDashboardGroup");
  const resetting = useSave("resetAccountsReceivableMonths");
  const { save: note } = useSave("logAuditLines");
  useUnsaved(hasChanged);
  // The arrangement is everybody's: what somebody else has saved meanwhile isn't written over unseen.
  const { from, isOther, refused } = useBegun(draft !== null, { etag: stored.etag });

  const tabs = draft ?? saved;
  const at = Math.min(Math.max((Number(address.tab) || 1) - 1, 0), tabs.length - 1);
  const tab = tabs[at];
  const names = useMemo(() => seriesNames(lists), [lists]);
  const graphOf = (placed: Placed) => (draft ? undefined : trials.get(placed)) ?? placed.graph;
  const seesAll = may("ReportProdIncAllProviders");
  const isOfSomeClinics = useApi("getAuthMe", {}).data?.data.Clinics?.IsRestricted ?? false;
  const lockedOf = ({ type }: Graph) =>
    !kindOf(type)
      ? "This kind of graph isn't shown here."
      : type === "AccountsReceivableGraph" && (!seesAll || isOfSomeClinics)
        ? "Accounts receivable is one sum for the whole practice. It is shown only to users with the permission for all providers and all clinics."
        : undefined;
  const shown = (tab?.placed ?? []).map((placed) => ({ placed, graph: graphOf(placed) }));
  const { rows, isLoading, refresh } = useRows(
    shown.map(({ graph }) => graph).filter((graph) => !lockedOf(graph)),
    today,
  );
  const aboutOf = (graph: Graph) => aboutGraph(graph, names.adjType);
  const { print, paper } = usePrintGraphs({
    practice: prefOf(lists.Prefs, "PracticeTitle"),
    rows,
    today,
    names,
    aboutOf,
  });

  const arrange = (next: (tabs: readonly Tab[]) => readonly Tab[]) => {
    setDraft((before) => before && next(before));
    setChanged(true);
  };
  const onTab = (next: (tab: Tab) => Tab) =>
    arrange((all) => all.map((one, place) => (place === at ? next(one) : one)));
  const goTo = (place: number) =>
    setAddress({ tab: place === 0 ? undefined : String(place + 1) }, { replace: draft !== null });
  const add = (one: Tab) => {
    arrange((all) => [...all, one]);
    goTo(tabs.length);
  };
  const begin = () => {
    setDraft(saved);
    setChanged(false);
    setTrials(new Map());
    void note({ Body: { Lines: [{ Kind: "WindowOpened", Window: "GraphicalReportSetup" }] } });
  };
  const end = () => {
    setDraft(null);
    setChanged(false);
    setWrong(null);
    close();
  };
  const leave = async () => {
    const isSure =
      !hasChanged ||
      (await ask({
        title: "Discard your changes?",
        text: "The graphs go back to how they are saved.",
        yes: "Discard",
      }));
    if (!isSure) return;
    end();
    if (at >= saved.length) setAddress({ tab: undefined }, { replace: true });
  };
  const twice = tabs.find(({ name }, place) =>
    tabs.some((other, index) => index < place && other.name.trim().toLowerCase() === name.trim().toLowerCase()),
  );
  const store = async () => {
    setWrong(null);
    if (!draft) return;
    if (draft.some(({ name }) => !name.trim())) return setWrong("A tab has no name.");
    if (twice) return setWrong(`Two tabs have the name "${twice.name}".`);
    const sent = await saving.save({ ...inputs, Body: writeTabs(draft, today) }, { etag: from.etag });
    if (!sent.ok) {
      refused(sent.error);
      void again();
      const { title, text } = troubleOf(sent.error);
      return setWrong([title, text].filter(Boolean).join(". "));
    }
    await again();
    end();
    tell({ kind: "done", text: "The graphs are saved for everybody." });
  };
  const reset = async () => {
    const isSure = await ask({
      title: "Reset Accounts Receivable?",
      text: "The sums of past months are worked out anew, for the whole practice. This can take long.",
      yes: "Reset",
    });
    if (!isSure) return;
    const sent = await resetting.save({});
    if (!sent.ok) {
      const { title, text } = troubleOf(sent.error);
      return tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
    }
    refresh(["Graph.AccountsReceivable"]);
  };
  const edit = (placed: Placed) =>
    void open(
      <EditGraph
        graph={graphOf(placed)}
        today={today}
        hasClinics={hasClinics}
        adjTypes={defsOf(lists.Defs, "AdjTypes")
          .filter(({ ItemValue }) => ItemValue === "+")
          .map(({ DefNum, ItemName }) => ({ number: DefNum, name: ItemName }))}
        brokenCodes={brokenCodesOf(prefOf(lists.Prefs, "BrokenApptProcedure"))}
        onDone={(graph) =>
          draft
            ? onTab((one) => change(one, placed, graph))
            : setTrials((before) => new Map([...before, [placed, graph]]))
        }
        onClose={close}
      />,
      { keepsPage: true },
    );

  const lineOut = async (line: "row" | "column", place: number) => {
    const count = tab?.placed.filter((one) => one[line] === place).length ?? 0;
    const isSure =
      count === 0 ||
      (await ask({
        title: `Delete this ${line}?`,
        text: count === 1 ? "The graph in it goes too." : `The ${count} graphs in it go too.`,
        yes: "Delete",
      }));
    if (isSure) onTab((one) => withoutLine(one, line, place));
  };
  const linesOut = (row: number, column: number): MenuEntries => [
    {
      text: "Delete This Row",
      ...((tab?.rows ?? 1) <= 1 && { why: "A tab has one row at least." }),
      onSelect: () => void lineOut("row", row),
    },
    {
      text: "Delete This Column",
      ...((tab?.columns ?? 1) <= 1 && { why: "A tab has one column at least." }),
      onSelect: () => void lineOut("column", column),
    },
  ];
  const entriesOf = (placed: Placed): MenuEntries => {
    const unknown = kindOf(placed.graph.type) ? {} : { why: "This kind of graph isn't shown here." };
    if (!draft)
      return [
        "line",
        {
          text: "Look at It Another Way",
          note: "Only for you, until you leave",
          ...unknown,
          onSelect: () => edit(placed),
        },
        ...(trials.has(placed)
          ? [
              {
                text: "As It Was",
                onSelect: () => setTrials((before) => new Map([...before].filter(([one]) => one !== placed))),
              },
            ]
          : []),
      ];
    return [
      "line",
      { text: "Edit", ...unknown, onSelect: () => edit(placed) },
      ...ways.map((way) => ({
        text: `Move ${way}`,
        ...(tab && !moved(tab, placed, way) && { why: "It stands at the edge." }),
        onSelect: () => onTab((one) => moved(one, placed, way) ?? one),
      })),
      { text: "Delete", isDanger: true, onSelect: () => onTab((one) => without(one, placed)) },
      "line",
      ...linesOut(placed.row, placed.column),
    ];
  };
  const dropTab = async () => {
    const count = tab?.placed.length ?? 0;
    const isSure =
      count === 0 ||
      (await ask({
        title: `Delete the tab "${tab?.name}"?`,
        text: count === 1 ? "The graph in it goes too." : `The ${count} graphs in it go too.`,
        yes: "Delete",
      }));
    if (!isSure) return;
    arrange((all) => all.filter((_, place) => place !== at));
    goTo(Math.max(at - 1, 0));
  };
  const swapTab = (by: 1 | -1) => {
    arrange((all) => {
      const next = [...all];
      const [one] = next.splice(at, 1);
      if (one) next.splice(at + by, 0, one);
      return next;
    });
    goTo(at + by);
  };

  if (!tab) return null;
  const cells = Array.from({ length: tab.rows * tab.columns }, (_, index) => ({
    row: Math.floor(index / tab.columns),
    column: index % tab.columns,
  }));
  const addressOf = (place: number) => `/reports/graphs${place === 0 ? "" : `?tab=${place + 1}`}`;
  return (
    <div className={styles.page}>
      <PageHead
        title="Graphic Reports"
        actions={
          draft ? (
            <>
              <Button kind="primary" busy={saving.isSaving} onPress={() => void store()}>
                Save
              </Button>
              <Button onPress={() => void leave()}>Cancel</Button>
            </>
          ) : (
            <>
              <Button busy={isLoading} onPress={() => refresh()}>
                Refresh Data
              </Button>
              <Button
                icon="print"
                {...(isLoading && { why: "The graphs aren't there yet." })}
                onPress={() =>
                  print({
                    title: `Graphic Reports - ${tab.name}`,
                    columns: tab.columns,
                    graphs: shown
                      .filter(({ graph }) => !lockedOf(graph))
                      .map(({ placed: { row, column }, graph }) => ({ graph, row, column })),
                  })
                }
              >
                Print Page
              </Button>
              <Button {...missing("GraphicalReportSetup")} onPress={begin}>
                Setup
              </Button>
            </>
          )
        }
      >
        {!seesAll && <Mark>Only your own provider's numbers</Mark>}
      </PageHead>
      {isOther && (
        <Bar kind="warning">
          {`${otherText()} What they saved shows when you discard yours; saving again puts yours in its place.`}
        </Bar>
      )}
      {wrong && (
        <Bar kind="danger" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
      <Tabs
        label="Tabs of graphs"
        tabs={tabs.map(({ name }, place) => ({ text: name || "Without a name", address: addressOf(place) }))}
        now={addressOf(at)}
        onGo={(next) => goTo(tabs.findIndex((_, place) => addressOf(place) === next))}
      />
      {draft && (
        <section className={styles.arranging} aria-label="Arranging the graphs">
          <TextField
            label="Name of this tab"
            letters={22}
            maxLength={255}
            value={tab.name}
            onChange={(name) => onTab((one) => ({ ...one, name }))}
          />
          <Button icon="add" onPress={() => onTab((one) => ({ ...one, rows: one.rows + 1 }))}>
            Row
          </Button>
          <Button icon="add" onPress={() => onTab((one) => ({ ...one, columns: one.columns + 1 }))}>
            Column
          </Button>
          <MenuButton
            entries={[
              {
                text: "Empty Tab",
                onSelect: () => add({ name: freeName(tabs), rows: 1, columns: 1, placed: [] }),
              },
              ...defaults(hasClinics).map((one) => ({
                text: one.name,
                ...(tabs.some(({ name }) => name === one.name) && { why: "There is a tab with this name already." }),
                onSelect: () => add(one),
              })),
            ]}
          >
            Add Tab
          </MenuButton>
          <MenuButton
            icon="more"
            iconOnly
            entries={[
              { text: "Move Tab Left", ...(at === 0 && { why: "It is the first." }), onSelect: () => swapTab(-1) },
              {
                text: "Move Tab Right",
                ...(at === tabs.length - 1 && { why: "It is the last." }),
                onSelect: () => swapTab(1),
              },
              {
                text: "Delete Tab",
                isDanger: true,
                ...(tabs.length === 1 && { why: "One tab at least must stay." }),
                onSelect: () => void dropTab(),
              },
              "line",
              {
                text: "Reset Accounts Receivable",
                note: "Works out past months anew",
                ...missing("GraphicalReportSetup"),
                onSelect: () => void reset(),
              },
            ]}
          >
            More for this tab
          </MenuButton>
        </section>
      )}
      <div className={styles.grid} style={{ "--columns": tab.columns } as CSSProperties}>
        {cells.map(({ row, column }) => {
          const placed = graphAt(tab, row, column);
          const graph = placed && graphOf(placed);
          if (placed && graph)
            return (
              <GraphCard
                // Another graph at the same place begins anew.
                key={`${at} ${row} ${column} ${graph.type}`}
                graph={graph}
                rows={rows}
                today={today}
                names={names}
                about={[graph.subtitle, aboutOf(graph), trials.has(placed) && !draft && "changed for now"]
                  .filter(Boolean)
                  .join(" · ")}
                locked={lockedOf(graph)}
                entries={entriesOf(placed)}
                onRefresh={() => refresh(reportsOf(graph))}
                onPrint={(off) =>
                  print({ title: graph.title, columns: 1, graphs: [{ graph, row: 0, column: 0, off }] })
                }
              />
            );
          return draft ? (
            <div key={`${row} ${column}`} className={styles.free}>
              <MenuButton
                icon="add"
                label={`Add a graph in row ${row + 1}, column ${column + 1}`}
                entries={[
                  ...kinds.map(({ type, name }) => ({
                    text: name,
                    onSelect: () => onTab((one) => put(one, row, column, newGraph(type))),
                  })),
                  "line",
                  ...linesOut(row, column),
                ]}
              >
                Add a Graph
              </MenuButton>
            </div>
          ) : (
            <div key={`${row} ${column}`} className={styles.gap} />
          );
        })}
      </div>
      {paper}
    </div>
  );
}

/** Which codes a practice uses for a broken visit (BrokenApptProcedure): none is as missed. */
function brokenCodesOf(pref: string): readonly BrokenCode[] {
  if (pref === "3" || pref === "Both") return ["missed", "canceled", "both"];
  return pref === "2" || pref === "Cancelled" ? ["canceled"] : ["missed"];
}
