// SPDX-License-Identifier: AGPL-3.0-or-later
// The row above the list: what is searched for, which goes with Enter or Search, and what is left out, which goes at once.
import { type KeyboardEvent, useState } from "react";
import { PatientField } from "../../../app/PatientField";
import { useSidePanel } from "../../../app/panel";
import { upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { DateField } from "../../../ui/DateField";
import { CheckField, TextField } from "../../../ui/Field";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { ifRead, useWrongFields } from "../../../ui/wrong";
import styles from "./inbox.module.css";
import { type Box, isNothing, type Left, type Search } from "./question";
import { everySource, groups, isEverySource, type Source } from "./rows";

/** With a message beside the list there is less room for the fields above it. */
const besidePanel = "(max-width: 110rem)";
/** What is filled in of the fields that are put away: nobody searches by them without knowing. */
const filled = ({ address, PatNum, from, to, hasAttachments }: Search) =>
  [address, PatNum, from, to, hasAttachments].filter(Boolean).length;

export function Filters({
  box,
  search,
  isSearched,
  left,
  onSearch,
  onClear,
  onLeft,
}: {
  box: Box;
  /** What the list shows now. */
  search: Search;
  isSearched: boolean;
  left: Left;
  onSearch: (search: Search) => void;
  onClear: () => void;
  onLeft: (left: Left) => void;
}) {
  const [draft, setDraft] = useState(search);
  const [wrong, setWrong] = useState<string | null>(null);
  const isUpright = useMedia(upright);
  const isNarrow = useMedia(besidePanel);
  const isBeside = useSidePanel().panel !== null;
  const isSmall = isUpright || (isBeside && isNarrow);
  const [isOpen, setOpen] = useState(false);
  const fields = useWrongFields();
  const set = (changes: Partial<Search>) => setDraft((before) => ({ ...before, ...changes }));

  const go = () => {
    const unread = fields.refuse();
    const nothing = isNothing(draft) ? "Please specify some search criteria before searching." : null;
    setWrong(unread ?? nothing);
    if (!unread && !nothing) onSearch(draft);
  };
  const onKeyDown = ({ key }: KeyboardEvent) => {
    if (key === "Enter") go();
  };
  const hasMore = !isSmall || isOpen;

  return (
    <search className={styles.search} aria-label="E-mails">
      <div className={styles.filters}>
        <TextField
          label="Subject or text"
          type="search"
          letters={18}
          maxLength={1000}
          value={draft.text}
          onChange={(text) => set({ text })}
          onKeyDown={onKeyDown}
        />
        {hasMore && (
          <>
            <TextField
              label="Address"
              type="search"
              letters={16}
              maxLength={255}
              value={draft.address}
              onChange={(address) => set({ address })}
              onKeyDown={onKeyDown}
            />
            <div className={styles.patient}>
              <PatientField
                label="Patient"
                canBeNone
                none="Any"
                value={draft.PatNum}
                onChange={(PatNum) => set({ PatNum })}
              />
            </div>
            <DateField label="From" value={draft.from} onChange={ifRead((from) => set({ from }))} />
            <DateField label="To" value={draft.to} onChange={ifRead((to) => set({ to }))} />
            <CheckField
              label="With attachments"
              checked={draft.hasAttachments}
              onChange={(hasAttachments) => set({ hasAttachments })}
            />
          </>
        )}
        <Button icon="search" onPress={go}>
          Search
        </Button>
        {isSearched && <Button onPress={onClear}>Clear</Button>}
        {isSmall && (
          <Button kind="subtle" aria={{ "aria-expanded": isOpen }} onPress={() => setOpen(!isOpen)}>
            {isOpen ? "Fewer fields" : `More fields${filled(draft) ? ` (${filled(draft)} filled in)` : ""}`}
          </Button>
        )}
        <span className={styles.shown}>
          <CheckField
            label="Hidden"
            checked={left.isHiddenShown}
            onChange={(isHiddenShown) => onLeft({ ...left, isHiddenShown })}
          />
          {box === "Sent" && (
            <>
              <CheckField
                label="Failed"
                checked={left.isFailedShown}
                onChange={(isFailedShown) => onLeft({ ...left, isFailedShown })}
              />
              <Sources chosen={left.sources} onChange={(sources) => onLeft({ ...left, sources })} />
            </>
          )}
        </span>
      </div>
      {wrong && (
        <Bar kind="warning" onClose={() => setWrong(null)}>
          {wrong}
        </Bar>
      )}
    </search>
  );
}

function Sources({
  chosen,
  onChange,
}: {
  chosen: ReadonlySet<Source>;
  onChange: (chosen: ReadonlySet<Source>) => void;
}) {
  const words = isEverySource(chosen)
    ? "All sources"
    : chosen.size === 0
      ? "No source"
      : `${chosen.size} of ${everySource.size} sources`;
  const entries: MenuEntries = groups.flatMap(({ name, sources }) => {
    const own = sources.map(({ source }) => source);
    return [
      { heading: name },
      { text: `All ${name.toLowerCase()}`, staysOpen: true, onSelect: () => onChange(new Set([...chosen, ...own])) },
      {
        text: `None ${name.toLowerCase()}`,
        staysOpen: true,
        onSelect: () => onChange(new Set([...chosen].filter((one) => !own.includes(one)))),
      },
      ...sources.map(({ source, text }) => ({
        text,
        isChecked: chosen.has(source),
        staysOpen: true,
        onSelect: () => {
          const next = new Set(chosen);
          if (!next.delete(source)) next.add(source);
          onChange(next);
        },
      })),
    ];
  });
  return (
    <MenuButton icon="filter" label={`Source: ${words}`} entries={entries}>
      {words}
    </MenuButton>
  );
}
