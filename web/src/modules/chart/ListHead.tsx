// SPDX-License-Identifier: AGPL-3.0-or-later
// Above the list: notes or plans, the practice's views, dates, boxes and the search, and what there is to say about the list.
import { useSidePanel } from "../../app/panel";
import { useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useToday } from "../../ui/dates";
import { TextField } from "../../ui/Field";
import { Mark } from "../../ui/Mark";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { Segments } from "../../ui/Segments";
import styles from "./Chart.module.css";
import { dateChoices, datesOf, ticked } from "./filters";
import type { Kept } from "./kept";
import { laterEntry } from "./Later";
import type { ChartView, Lists } from "./lists";
import type { Live } from "./live";
import { ShowPanel } from "./ShowPanel";
import { boxGroups, datesText, type Limits, type Showing, viewKeys } from "./showing";
import { ViewsPanel } from "./views/ViewsPanel";

const noView = 0;

export function ListHead({
  live,
  lists,
  showing: { view, boxes, dates, isCustom, hasPlans },
  limits,
  showsPlans,
  countPlans,
  isNotesOnly,
  isCompact,
  words,
  onWords,
  status,
  drafts,
  keep,
  onView,
  onGroupNote,
  onRetry,
  onPrint,
}: {
  live: Live;
  lists: Lists;
  showing: Showing;
  limits: Limits;
  showsPlans: boolean;
  /** Null as long as they aren't read. */
  countPlans: number | null;
  isNotesOnly: boolean;
  isCompact: boolean;
  words: string;
  onWords: (words: string) => void;
  status: string;
  /** How many notes are typed and not saved. */
  drafts: string;
  keep: (change: Partial<Kept>) => void;
  onView: (view: ChartView) => void;
  onGroupNote: () => void;
  /** The older rows couldn't be read. */
  onRetry?: () => void;
  /** Left out as long as no server draws the paper. */
  onPrint?: (() => void) | undefined;
}) {
  const today = useToday();
  const { open } = useSidePanel();
  const { missing } = useRights();
  const views = viewKeys(lists.views);
  const datesShown = datesText(dates, today);
  const showAll = () => void open(<ShowPanel live={live} />, { name: "chart show" });
  const editViews = () =>
    void open(
      <ViewsPanel live={live} boxes={boxes} onSaved={(number) => keep({ view: number, boxes: null, dates: null })} />,
      { name: "chart views" },
    );
  const boxEntries: MenuEntries = [
    ...boxGroups(boxes, limits).flatMap((group) => [
      ...group.boxes.map(({ box, name, isOn, why }) => ({
        text: name,
        isChecked: isOn,
        ...(why && { why }),
        onSelect: () => keep({ boxes: ticked(boxes, box, !isOn) }),
      })),
      "line" as const,
    ]),
    { text: "Several at once...", onSelect: showAll },
  ];
  const dateEntries: MenuEntries = [
    ...dateChoices.map(([choice, text]) => ({
      text,
      isChecked: datesShown === text,
      onSelect: () => keep({ dates: datesOf(choice, today) }),
    })),
    "line",
    { text: "From and to...", onSelect: showAll },
  ];
  const hasViewsAsMenu = isCompact || views.length > 5;
  const viewsShown = views.map(({ view: one, keys }) => ({
    value: one.ChartViewNum,
    text: [keys, one.Description].filter(Boolean).join(" "),
  }));
  return (
    <>
      <div className={styles.listHead}>
        {hasPlans ? (
          <Segments
            label="What the list shows"
            value={showsPlans ? "plans" : "notes"}
            segments={[
              { value: "notes", text: "Progress Notes" },
              { value: "plans", text: countPlans === null ? "Treatment Plans" : `Treatment Plans ${countPlans}` },
            ]}
            onChange={(what) => keep({ showsPlans: what === "plans" })}
          />
        ) : (
          <h2>Progress Notes</h2>
        )}
        {!showsPlans && (
          <>
            {views.length > 0 &&
              (hasViewsAsMenu ? (
                <MenuButton
                  entries={views.map(({ view: one, keys }) => ({
                    text: one.Description,
                    isChecked: !isCustom && one === view,
                    onSelect: () => onView(one),
                    ...(keys && { keys }),
                  }))}
                >
                  {`View: ${isCustom ? "Custom" : (view?.Description ?? "")}`}
                </MenuButton>
              ) : (
                <Segments
                  label="Chart view"
                  value={isCustom ? noView : (view?.ChartViewNum ?? noView)}
                  segments={viewsShown}
                  onChange={(number) => {
                    const next = lists.views.find((one) => one.ChartViewNum === number);
                    if (next) onView(next);
                  }}
                />
              ))}
            {isCustom && views.length > 0 && !hasViewsAsMenu && <Mark>Custom View</Mark>}
            <div className={styles.filters}>
              <MenuButton entries={dateEntries}>{datesShown}</MenuButton>
              <MenuButton entries={boxEntries}>Boxes</MenuButton>
              <TextField
                label="Search the progress notes"
                labelHidden
                type="search"
                placeholder="Search"
                value={words}
                onChange={onWords}
              />
              <MenuButton
                icon="more"
                iconOnly
                entries={[
                  {
                    text: "New Group Note",
                    ...(boxes.audit && { why: "Not allowed in audit mode." }),
                    onSelect: onGroupNote,
                  },
                  onPrint
                    ? { text: "Print Progress Notes...", onSelect: onPrint }
                    : laterEntry("Print Progress Notes..."),
                  "line",
                  { text: "Edit Chart Views...", ...missing("ChartViewsEdit"), onSelect: editViews },
                ]}
              >
                More for the progress notes
              </MenuButton>
            </div>
          </>
        )}
        <Button icon={isNotesOnly ? "down" : "up"} iconOnly onPress={() => keep({ isNotesOnly: !isNotesOnly })}>
          {isNotesOnly ? "Show the teeth again" : "The list on the whole page"}
        </Button>
      </div>
      {!showsPlans && (status || drafts) && (
        <div className={styles.status}>
          <p role="status">{status}</p>
          {onRetry && <Button onPress={onRetry}>Try again</Button>}
          {drafts && <Mark kind="attention">{drafts}</Mark>}
        </div>
      )}
      {!showsPlans && boxes.audit && (
        <div className={styles.audit}>
          <Bar
            kind="warning"
            actions={lists.views[0] && <Button onPress={() => onView(lists.views[0] as ChartView)}>Back</Button>}
          >
            Audit: deleted entries and every version of a note show. Nothing can be changed here.
          </Bar>
        </div>
      )}
    </>
  );
}
