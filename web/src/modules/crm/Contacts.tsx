// SPDX-License-Identifier: AGPL-3.0-or-later
// The contacts of one status, or all of them: search, filters, and who was found. What is typed for a name or a number isn't in the address.
import { type KeyboardEvent, useState } from "react";
import { currentSession } from "../../api/client";
import { useAddress } from "../../app/address";
import { useApi } from "../../app/data";
import { useRights } from "../../app/rights";
import { Button } from "../../ui/Button";
import { CheckField, TextField } from "../../ui/Field";
import type { Column } from "../../ui/grid/arrange";
import { Grid } from "../../ui/grid/Grid";
import { Mark } from "../../ui/Mark";
import { MenuButton } from "../../ui/Menu";
import { Empty, Loading } from "../../ui/States";
import styles from "./Crm.module.css";
import {
  bookedChoices,
  type ContactFilters,
  type ContactTab,
  isFiltered,
  nobody,
  noFilters,
  pageSize,
  reachedChoices,
  searchFault,
  searchOf,
  sortChoices,
} from "./contact-lists";
import { Trouble, two, useAddNumber, useOpenContact } from "./parts";
import { ofInbox, useAround, useCrmUsers, useSettings } from "./use";
import {
  type Around,
  bookedText,
  type Contact,
  callerId,
  contactName,
  numberBelow,
  reachedText,
  reasonText,
  shortMoment,
  statuses,
  statusLines,
} from "./words";

/** One of a few, as a menu that says what it is for. */
function Choose<T extends string>({
  label,
  value,
  choices,
  onChange,
}: {
  label?: string;
  value: T;
  choices: readonly { value: T; text: string }[];
  onChange: (value: T) => void;
}) {
  const now = choices.find((one) => one.value === value)?.text ?? value;
  return (
    <MenuButton
      entries={choices.map((one) => ({
        text: one.text,
        isChecked: one.value === value,
        onSelect: () => onChange(one.value),
      }))}
    >
      {label ? `${label}: ${now}` : now}
    </MenuButton>
  );
}

const unknownSource = " ";

export function Contacts({
  tab,
  search,
  onSearch,
  onSearchAll,
}: {
  tab: ContactTab;
  /** Stays while one goes from tab to tab. */
  search: string;
  onSearch: (search: string) => void;
  onSearchAll: () => void;
}) {
  const [address, setAddress] = useAddress();
  const offset = Math.max(0, Number(address.page) || 0) * pageSize;
  const pick = <T extends string>(all: readonly { value: T }[], value: string | undefined): T | undefined =>
    all.find((one) => one.value === value)?.value;
  const filters: ContactFilters = {
    search,
    status: statuses.find(({ stage }) => stage === address.status)?.stage ?? "",
    assigned: /^\d+$/.test(address.assigned ?? "") ? Number(address.assigned) : null,
    reached: pick(reachedChoices, address.reached) ?? noFilters.reached,
    booked: pick(bookedChoices, address.booked) ?? noFilters.booked,
    source: address.source === undefined ? null : address.source.trim(),
    isDue: address.due === "1",
    sort: pick(sortChoices, address.sort) ?? noFilters.sort,
  };
  const change = (next: Record<string, string | undefined>) =>
    setAddress({ page: undefined, ...next }, { replace: true });
  const answer = useApi(
    "searchCommContacts",
    { Body: searchOf(tab, filters, offset) },
    { old: ofInbox, keepsLast: true },
  );
  const data = answer.data?.data;
  const around = useAround(data?.ServerDateTime);
  const { users, nameOf } = useCrmUsers();
  const settings = useSettings();
  const { missing } = useRights();
  const { addAndOpen, isSaving } = useAddNumber();
  const me = currentSession()?.User.UserNum;
  const open = useOpenContact();
  const empty = nobody(tab, filters);
  const isFirst = offset === 0;
  return (
    <>
      <div className={styles.filters}>
        <Search key={search} text={search} onDone={onSearch} />
        {tab === "All" && (
          <Choose
            label="Status"
            value={filters.status}
            choices={[{ value: "", text: "Any" }, ...statuses.map(({ stage, text }) => ({ value: stage, text }))]}
            onChange={(status) => change({ status: status || undefined })}
          />
        )}
        <Choose
          label="Assigned to"
          value={filters.assigned === null ? "" : String(filters.assigned)}
          choices={[
            { value: "", text: "Anyone" },
            ...(me === undefined ? [] : [{ value: String(me), text: "Me" }]),
            { value: "0", text: "Nobody" },
            ...users
              .filter(({ number }) => number !== me)
              .map(({ number, name }) => ({ value: String(number), text: name })),
          ]}
          onChange={(assigned) => change({ assigned: assigned || undefined })}
        />
        <Choose
          value={filters.reached}
          choices={reachedChoices}
          onChange={(reached) => change({ reached: reached || undefined })}
        />
        <Choose
          value={filters.booked}
          choices={bookedChoices}
          onChange={(booked) => change({ booked: booked || undefined })}
        />
        {settings && (
          <Choose
            label="Heard of us"
            value={address.source ?? ""}
            choices={[
              { value: "", text: "Any" },
              { value: unknownSource, text: "Not known" },
              ...(settings.LeadSources ?? []).map((one) => ({ value: one, text: one })),
            ]}
            onChange={(source) => change({ source: source || undefined })}
          />
        )}
        <CheckField
          label="Follow-up due"
          checked={filters.isDue}
          onChange={(isDue) => change({ due: isDue ? "1" : undefined })}
        />
        {isFiltered(filters) && (
          <Button
            kind="subtle"
            onPress={() => {
              onSearch("");
              change(
                Object.fromEntries(
                  ["status", "assigned", "reached", "booked", "source", "due"].map((one) => [one, undefined]),
                ),
              );
            }}
          >
            Clear filters
          </Button>
        )}
        <span className={styles.end}>
          <Choose
            label="Sort"
            value={filters.sort}
            choices={sortChoices}
            onChange={(sort) => change({ sort: sort === noFilters.sort ? undefined : sort })}
          />
          <Button onPress={() => void answer.refetch()}>Refresh</Button>
        </span>
      </div>
      {answer.error && !data ? (
        <Trouble error={answer.error} onRetry={() => void answer.refetch()} />
      ) : !data ? (
        <Loading>Loading the contacts</Loading>
      ) : data.Items.length === 0 && isFirst ? (
        <Empty title={empty.title}>
          {empty.about && <p>{empty.about}</p>}
          <div className={styles.buttons}>
            {empty.canSearchAll && <Button onPress={onSearchAll}>Search all contacts</Button>}
            {empty.canAdd && (
              <Button
                kind="primary"
                busy={isSaving}
                {...missing("CommContacts")}
                onPress={() => empty.canAdd && void addAndOpen({ Phone: empty.canAdd })}
              >
                Add this number
              </Button>
            )}
          </div>
        </Empty>
      ) : (
        <div className={styles.list} aria-busy={answer.isPlaceholderData}>
          <Grid
            label="Contacts"
            rows={data.Items}
            columns={columnsOf(around, nameOf)}
            rowKey={({ ContactNum }) => ContactNum}
            keepsOrder
            onOpen={({ ContactNum }) => open(ContactNum)}
            menu={([one]) => (one ? [{ text: "Open", keys: "Enter", onSelect: () => open(one.ContactNum) }] : [])}
          />
        </div>
      )}
      {data && (!isFirst || data.HasMore) && (
        <div className={styles.pages}>
          <Button
            why={isFirst ? "This is the first page." : undefined}
            onPress={() => setAddress({ page: offset === pageSize ? undefined : String(offset / pageSize - 1) })}
          >
            Previous
          </Button>
          <span className={styles.quiet}>{`${offset + 1}-${offset + data.Items.length}`}</span>
          <Button
            why={data.HasMore ? undefined : "This is the last page."}
            onPress={() => setAddress({ page: String(offset / pageSize + 1) })}
          >
            Next
          </Button>
        </div>
      )}
    </>
  );
}

function Search({ text: first, onDone }: { text: string; onDone: (text: string) => void }) {
  const [text, setText] = useState(first);
  const [fault, setFault] = useState<string>();
  const done = () => {
    const wrong = searchFault(text);
    setFault(wrong);
    if (!wrong && text.trim() !== first) onDone(text.trim());
  };
  return (
    <TextField
      label="Search contacts"
      labelHidden
      placeholder="Name or number"
      letters={20}
      maxLength={100}
      value={text}
      onChange={setText}
      fault={fault}
      onBlur={done}
      onKeyDown={(event: KeyboardEvent) => event.key === "Enter" && done()}
    />
  );
}

const columnsOf = (around: Around, nameOf: (user: number) => string): readonly Column<Contact>[] => {
  const moment = (at: string | null | undefined) => (at ? shortMoment(at, around) : "");
  const isDue = ({ FollowUpAt }: Contact) => Boolean(FollowUpAt) && Date.parse(FollowUpAt ?? "") <= around.now;
  return [
    {
      id: "contact",
      head: "Contact",
      width: 150,
      grow: 2,
      isWrapped: true,
      text: (one) => [contactName(one), numberBelow(one)].filter(Boolean).join(" "),
      show: (one) => two(contactName(one), numberBelow(one)),
      look: () => ({ isBold: true }),
    },
    { id: "callerId", head: "Caller ID", width: 90, grow: 1, isWrapped: true, text: (one) => callerId(one) },
    {
      id: "source",
      head: "Heard of us",
      width: 90,
      grow: 1,
      isWrapped: true,
      text: ({ ReferralSource, IsReferralSourceListed }) => {
        const source = ReferralSource?.trim() ?? "";
        return source && IsReferralSourceListed === false ? `${source} (not on the practice's list)` : source;
      },
    },
    {
      id: "status",
      head: "Status",
      width: 108,
      grow: 1,
      isWrapped: true,
      text: (one) => {
        const { text, about } = statusLines(one);
        return [text, about].filter(Boolean).join(", ");
      },
      show: (one) => {
        const { text, about } = statusLines(one);
        return two(text, about);
      },
    },
    { id: "reached", head: "Reached", width: 112, isWrapped: true, text: (one) => reachedText(one, around) },
    { id: "booked", head: "Booked", width: 96, isWrapped: true, text: (one) => bookedText(one, around) },
    {
      id: "assigned",
      head: "Assigned",
      width: 84,
      isWrapped: true,
      text: ({ AssignedUserNum }) => (AssignedUserNum ? nameOf(AssignedUserNum) : ""),
    },
    {
      id: "followUp",
      head: "Follow-up",
      width: 104,
      isWrapped: true,
      text: (one) => moment(one.FollowUpAt) + (isDue(one) ? ", Due" : ""),
      show: (one) =>
        isDue(one) ? (
          <span className={styles.two}>
            <span>{moment(one.FollowUpAt)}</span>
            <span>
              <Mark kind="danger">Due</Mark>
            </span>
          </span>
        ) : (
          moment(one.FollowUpAt)
        ),
    },
    {
      id: "heard",
      head: "Last heard from",
      width: 108,
      isWrapped: true,
      text: ({ DateTimeLastInbound }) => moment(DateTimeLastInbound) || "-",
    },
    {
      id: "inbox",
      head: "In the inbox",
      width: 100,
      grow: 1,
      isWrapped: true,
      text: ({ OpenInboxReasons }) => (OpenInboxReasons ?? []).map(reasonText).join(", "),
    },
  ];
};
