// SPDX-License-Identifier: AGPL-3.0-or-later
// The lists at the left: one's own first, then all of them as a tree. The number behind a list is what is new in it and below it.
import { type CSSProperties, type MouseEvent, useMemo, useState } from "react";
import { useApi } from "../../app/data";
import { Link } from "../../app/Link";
import type { Day } from "../../ui/dates";
import { Icon } from "../../ui/Icon";
import { Menu, type MenuEntries } from "../../ui/Menu";
import type { Point } from "../../ui/popover";
import type { Tree, TreeList } from "./answers";
import { above, type Branch, branches } from "./listsOf";
import { addressOf, atTop, inList, type OwnTab, type Place } from "./question";
import styles from "./Tasks.module.css";

type Trunk = "Main" | "Subscribed";

/** What is new in the lists of a trunk or of a list, by their numbers. */
function useCounts(of: { Trunk: Trunk } | { Parent: number }): ReadonlyMap<number, number> {
  const items = useApi("listTaskListCounts", { Query: { ...of, IncludeArchived: true } }).data?.data.Items;
  return useMemo(() => new Map(items?.map((one) => [one.TaskListNum, one.UnreadCount])), [items]);
}

interface Here {
  place: Place;
  today: Day;
  /** For a right click, and the button of a row. */
  menu: (list: TreeList, tab: OwnTab) => MenuEntries;
}

const addressText = (place: Place, today: Day): string => {
  const query = new URLSearchParams(
    Object.entries(addressOf(place, today)).flatMap(([name, value]) => (value === undefined ? [] : [[name, value]])),
  ).toString();
  return `/tasks${query && `?${query}`}`;
};

function Row({
  list,
  place,
  count,
  here,
  isHere,
  depth = 0,
}: {
  list: TreeList;
  place: Place;
  count: number | undefined;
  here: Here;
  isHere: boolean;
  depth?: number;
}) {
  const [at, setAt] = useState<Point | null>(null);
  const open = (event: MouseEvent) => {
    event.preventDefault();
    setAt({ x: event.clientX, y: event.clientY });
  };
  return (
    <>
      <Link
        to={addressText(place, here.today)}
        className={styles.listRow}
        style={{ "--depth": depth } as CSSProperties}
        aria-current={isHere ? "page" : undefined}
        onContextMenu={open}
      >
        <span className={styles.listName}>{list.Descript}</span>
        {list.IsBlocked && <Icon name="popup" />}
        {Boolean(count) && (
          <span className={styles.count}>
            {count}
            <span className="only-read"> new</span>
          </span>
        )}
      </Link>
      {at && <Menu label={list.Descript} entries={here.menu(list, place.tab)} at={at} onClose={() => setAt(null)} />}
    </>
  );
}

/** One level of the tree. What is below a list is asked for when it is opened. */
function Level({
  level,
  counts,
  here,
  path,
  depth,
}: {
  level: readonly Branch[];
  counts: ReadonlyMap<number, number>;
  here: Here;
  /** From the top down to the list that is open: these show what is in them. */
  path: readonly Place[];
  depth: number;
}) {
  return (
    <ul className={styles.level}>
      {level.map((branch) => (
        <Twig key={branch.list.TaskListNum} {...{ branch, counts, here, path, depth }} />
      ))}
    </ul>
  );
}

function Twig({
  branch: { list, children },
  counts,
  here,
  path,
  depth,
}: {
  branch: Branch;
  counts: ReadonlyMap<number, number>;
  here: Here;
  path: readonly Place[];
  depth: number;
}) {
  const number = list.TaskListNum;
  const onPath = path.some((one) => one.list === number);
  const [isOpen, setOpen] = useState<boolean | null>(null);
  const shows = isOpen ?? onPath;
  const top = depth === 0 ? number : (path[0]?.list ?? number);
  const isHere = here.place.tab !== "User" && here.place.list === number;
  return (
    <li className={styles.twig}>
      {children.length > 0 && (
        <button
          type="button"
          className={styles.twist}
          aria-expanded={shows}
          aria-label={`Lists in ${list.Descript}`}
          style={{ "--depth": depth } as CSSProperties}
          onClick={() => setOpen(!shows)}
        >
          <Icon name={shows ? "down" : "right"} />
        </button>
      )}
      <Row
        {...{ list, here, isHere, depth }}
        place={{ tab: "Main", list: number, top, day: null }}
        count={counts.get(number)}
      />
      {shows && children.length > 0 && <Below {...{ number, children, here, path, depth: depth + 1 }} />}
    </li>
  );
}

function Below({
  number,
  children,
  ...rest
}: {
  number: number;
  children: readonly Branch[];
  here: Here;
  path: readonly Place[];
  depth: number;
}) {
  return <Level level={children} counts={useCounts({ Parent: number })} {...rest} />;
}

/** A part that opens: the inboxes of the others, what is archived. */
function Fold({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <details className={styles.fold}>
      <summary>{title}</summary>
      {children}
    </details>
  );
}

const older = [
  ["Repeating", "Repeating (setup)"],
  ["Day", "By Date"],
  ["Week", "By Week"],
  ["Month", "By Month"],
] as const;

export function Lists({
  tree,
  inbox,
  usesRepeating,
  ...here
}: Here & { tree: Tree; inbox: number | null; usesRepeating: boolean }) {
  const { place, today } = here;
  const mine = useCounts({ Trunk: "Subscribed" });
  const main = useCounts({ Trunk: "Main" });
  const { own, inboxes, others, archived } = useMemo(() => {
    const undated = tree.filter(({ DateTL, IsRepeating }) => !DateTL && !IsRepeating);
    const active = branches(undated.filter(({ IsArchived }) => !IsArchived));
    return {
      // One's inbox first.
      own: tree
        .filter(({ IsSubscribed, IsArchived }) => IsSubscribed && !IsArchived)
        .sort((one, other) => Number(other.TaskListNum === inbox) - Number(one.TaskListNum === inbox)),
      inboxes: active.filter(({ list }) => list.InboxUserNums.length > 0),
      others: active.filter(({ list }) => list.InboxUserNums.length === 0),
      archived: branches(undated.filter(({ IsArchived }) => IsArchived)),
    };
  }, [tree, inbox]);
  const path = useMemo(() => {
    const list = tree.find(({ TaskListNum }) => TaskListNum === place.list);
    if (!list || place.tab === "User") return [];
    return [...above(tree, list), list].map(({ TaskListNum }) => ({ ...place, list: TaskListNum }));
  }, [tree, place]);
  const shared = { counts: main, here, path, depth: 0 };
  const start = atTop("User", today);
  const isAtTop = (tab: OwnTab) => place.tab === tab && !place.list;
  return (
    <nav aria-label="Task lists" className={styles.lists}>
      <h2 className={styles.heading}>My lists</h2>
      {own.length === 0 && <p className={styles.noList}>You follow no list yet. Right-click one below to subscribe.</p>}
      <ul className={styles.level}>
        {own.map((list) => (
          <li key={list.TaskListNum}>
            <Row
              {...{ list, here }}
              place={inList(start, list.TaskListNum)}
              count={mine.get(list.TaskListNum)}
              isHere={place.tab === "User" && place.list === list.TaskListNum}
            />
          </li>
        ))}
      </ul>
      <h2>
        <Link
          to={addressText(atTop("Main", today), today)}
          className={styles.heading}
          aria-current={isAtTop("Main") ? "page" : undefined}
        >
          All lists
        </Link>
      </h2>
      <Level level={others} {...shared} />
      {inboxes.length > 0 && (
        <Fold title="Inboxes">
          <Level level={inboxes} {...shared} />
        </Fold>
      )}
      {usesRepeating && (
        <ul className={styles.level}>
          {older.map(([tab, name]) => (
            <li key={tab}>
              <Link
                to={addressText(atTop(tab, today), today)}
                className={styles.listRow}
                aria-current={isAtTop(tab) ? "page" : undefined}
              >
                {name}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {archived.length > 0 && (
        <Fold title="Archived">
          <Level level={archived} {...shared} />
        </Fold>
      )}
    </nav>
  );
}
