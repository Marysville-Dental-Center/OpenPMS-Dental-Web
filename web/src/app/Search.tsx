// SPDX-License-Identifier: AGPL-3.0-or-later
// The one search at the top: patients, pages, settings, reports, and all of it by its old name.
import { useRouter } from "@tanstack/react-router";
import { type KeyboardEvent, type Ref, type RefObject, useId, useMemo, useRef, useState } from "react";
import { Bar } from "../ui/Bar";
import { shortDate, useToday } from "../ui/dates";
import { Icon, type IconName } from "../ui/Icon";
import { usePopover } from "../ui/popover";
import popover from "../ui/popover.module.css";
import { find, index } from "./find";
import { useOldNames } from "./NotBuilt";
import { nameOf, notOpen, usePatient } from "./patient";
import { searchesFor } from "./patient-search";
import styles from "./Search.module.css";
import { usePatientSearch, useSettled } from "./usePatientSearch";

interface Item {
  key: string;
  icon: IconName;
  title: string;
  about: string;
  run: () => void;
  /** In place of `run`: it says why not. */
  refuses?: () => void;
}

/** So many patients stand in the list. */
const most = 6;

export function Search({ ref }: { ref: Ref<HTMLInputElement> }) {
  const [text, setText] = useState("");
  const [isOpen, setOpen] = useState(false);
  const box = useRef<HTMLElement>(null);
  const isWanted = isOpen && text.trim().length > 1;
  return (
    <search ref={box} className={styles.search} data-search="">
      <Icon name="search" />
      <Field ref={ref} text={text} isWanted={isWanted} anchor={box} onType={setText} onOpen={setOpen} />
      <span className={styles.keys}>Ctrl K</span>
    </search>
  );
}

function Field({
  ref,
  text,
  isWanted,
  anchor,
  onType,
  onOpen,
}: {
  ref: Ref<HTMLInputElement>;
  text: string;
  isWanted: boolean;
  anchor: RefObject<HTMLElement | null>;
  onType: (text: string) => void;
  onOpen: (isOpen: boolean) => void;
}) {
  const id = useId();
  const router = useRouter();
  const today = useToday();
  const { PatNum, select } = usePatient();
  const [at, setAt] = useState(0);
  const names = useOldNames(isWanted);
  const lines = useMemo(() => (names ? index(names, PatNum) : []), [names, PatNum]);

  const searches = useMemo(() => (isWanted ? searchesFor(text, today) : []), [isWanted, text, today]);
  const settled = useSettled(searches);
  const found = usePatientSearch(settled, most);
  const isCurrent = settled === searches && !found.isPlaceholderData;
  const patients = searches.length > 0 && isCurrent ? (found.data?.rows ?? []) : [];

  /** Somebody of another clinic was chosen: why not stands in the list, which stays open. */
  const [refused, setRefused] = useState<number | null>(null);
  const hasMore = patients.length > most || (isCurrent && found.data?.hasMore === true);
  const items: readonly Item[] = isWanted
    ? [
        ...patients.slice(0, most).map((row) => ({
          key: `patient ${row.PatNum}`,
          icon: "person" as const,
          title: nameOf(row),
          about: [
            row.Birthdate && shortDate(row.Birthdate),
            row.Age && `age ${row.Age}`,
            row.WirelessPhone || row.HmPhone,
            `#${row.PatNum}`,
          ]
            .filter(Boolean)
            .join(" · "),
          run: () => void select(row.PatNum),
          ...(row.MayOpen === false && { refuses: () => setRefused(row.PatNum) }),
        })),
        ...find(lines, text).map((hit) => ({
          key: `${hit.title} ${hit.about}`,
          icon: "right" as const,
          title: hit.title,
          about: hit.about,
          run: () => router.history.push(hit.address),
        })),
      ]
    : [];
  const now = Math.min(at, items.length - 1);

  const close = () => {
    onOpen(false);
    setAt(0);
  };
  const choose = (item: Item | undefined) => {
    if (!item) return;
    if (item.refuses) {
      item.refuses();
      return;
    }
    onType("");
    close();
    item.run();
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") setAt((now + 1) % Math.max(items.length, 1));
    else if (event.key === "ArrowUp") setAt(Math.max(now - 1, 0));
    else if (event.key === "Enter") choose(items[now]);
    else if (event.key === "Escape") {
      if (!isWanted) event.currentTarget.blur();
      onType("");
      close();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  const isSearching = searches.length > 0 && (!isCurrent || found.isFetching);
  return (
    <>
      <input
        ref={ref}
        type="text"
        role="combobox"
        aria-label="Search patients, pages, settings"
        aria-expanded={isWanted}
        aria-controls={isWanted ? `${id}-list` : undefined}
        aria-activedescendant={items[now] ? `${id}-${now}` : undefined}
        aria-autocomplete="list"
        aria-keyshortcuts="Control+K"
        placeholder="Search or jump to"
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(event) => {
          onType(event.target.value);
          onOpen(true);
          setAt(0);
          setRefused(null);
        }}
        onFocus={() => onOpen(true)}
        onBlur={close}
        onKeyDown={onKeyDown}
      />
      {isWanted && (
        <Results
          id={id}
          anchor={anchor}
          items={items}
          now={now}
          isSearching={isSearching}
          firstPatients={hasMore ? Math.min(patients.length, most) : null}
          why={patients.some((row) => row.PatNum === refused) ? notOpen : null}
          onClose={close}
          onChoose={choose}
        />
      )}
    </>
  );
}

function Results({
  id,
  anchor,
  items,
  now,
  isSearching,
  firstPatients,
  why,
  onClose,
  onChoose,
}: {
  id: string;
  anchor: RefObject<HTMLElement | null>;
  items: readonly Item[];
  now: number;
  isSearching: boolean;
  /** So many patients of more that there are. Null: all. */
  firstPatients: number | null;
  /** Why the one that was chosen can't be opened. */
  why: string | null;
  onClose: () => void;
  onChoose: (item: Item) => void;
}) {
  const box = usePopover(anchor, onClose);
  return (
    <div ref={box} popover="manual" className={`${popover.box} ${styles.results}`}>
      <div role="alert">{why && <Bar kind="warning">{why}</Bar>}</div>
      <div role="listbox" id={`${id}-list`} aria-label="Found">
        {items.map((item, index) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/useFocusableInteractive: the field has the focus and hears the keys
          <div
            key={item.key}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === now}
            aria-disabled={item.refuses ? true : undefined}
            className={styles.item}
            // The field keeps the focus, or the list would close before the click.
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => onChoose(item)}
          >
            <Icon name={item.icon} />
            <span className={styles.title}>{item.title}</span>
            <span className={styles.about}>{item.about}</span>
          </div>
        ))}
      </div>
      <p role="status" className={styles.status}>
        {firstPatients ? (
          `The first ${firstPatients} patients. Type more of the name for the others.`
        ) : items.length > 0 ? (
          <span className="only-read">{`${items.length} found`}</span>
        ) : isSearching ? (
          "Searching"
        ) : (
          "Nothing found."
        )}
      </p>
    </div>
  );
}
