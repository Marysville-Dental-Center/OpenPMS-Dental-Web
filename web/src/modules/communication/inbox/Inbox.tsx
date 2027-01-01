// SPDX-License-Identifier: AGPL-3.0-or-later
// What the practice's addresses have received and sent (docs/pages/email.md), one box of one address at a time. What is searched for stands
// in no address and no title.
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, currentSession } from "../../../api/client";
import { useAddress } from "../../../app/address";
import { useInPractice } from "../../../app/clock";
import { readAgain, useApi } from "../../../app/data";
import { type Lists, prefOf, useLists } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import type { Screen } from "../../../app/saving";
import { upright, useMedia } from "../../../app/useMedia";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { shortDate, useToday } from "../../../ui/dates";
import { Grid } from "../../../ui/grid/Grid";
import type { Key } from "../../../ui/grid/select";
import { MenuButton, type MenuEntries } from "../../../ui/Menu";
import { PickField } from "../../../ui/PickField";
import { Segments } from "../../../ui/Segments";
import { Failed, Loading, Nothing } from "../../../ui/States";
import type { Answering } from "../email/EmailRead";
import { emptyDraft } from "../email/message";
import { EmailViews } from "../panels/email-compose";
import { Beside } from "./Beside";
import { columnsOf } from "./columns";
import { Filters } from "./Filters";
import styles from "./inbox.module.css";
import {
  atFirst,
  type Body,
  type Box,
  comesWithSaves,
  type Left,
  most,
  nothingSearched,
  pageSize,
  questionOf,
  type Row,
  type Search,
} from "./question";
import { everySource, isUnread } from "./rows";
import { useNewMail } from "./useNewMail";
import { useSeveral } from "./useSeveral";

const setup = "/setup/manage/e-mail";
const keyOf = (row: Row) => row.EmailMessageNum;
const lookOf = (row: Row) => (isUnread(row) ? { isBold: true } : undefined);
const noRows: readonly Row[] = [];

/** "Default <office@example.com>", "Me <fran@example.com>", or the address alone, as the window names them. */
function nameOfAddress(number: number, lists: Lists<"EmailAddresses" | "Prefs"> | undefined, me: number | undefined) {
  const one = lists?.EmailAddresses.find(({ EmailAddressNum }) => EmailAddressNum === number);
  if (!lists || !one) return `#${number}`;
  if (Number(prefOf(lists.Prefs, "EmailDefaultAddressNum")) === number) return `Default <${one.EmailUsername}>`;
  return me !== undefined && one.UserNum === me ? `Me <${one.EmailUsername}>` : one.EmailUsername;
}

export function Inbox() {
  const memory = useQueryClient();
  const router = useRouter();
  const today = useToday();
  const [address, setAddress] = useAddress();
  const { open, close, isUnsaved } = useSidePanel();
  const box: Box = address.box === "sent" ? "Sent" : "Inbox";
  const chosen = Number(address.address) || null;
  const { lists } = useLists("EmailAddresses", "Prefs");
  const [search, setSearch] = useState<Search>(() => atFirst(today));
  const [isSearched, setSearched] = useState(false);
  /** One more, and the fields above the list begin anew. */
  const [times, setTimes] = useState(0);
  const [left, setLeft] = useState<Left>({ isHiddenShown: false, isFailedShown: false, sources: everySource });
  const [count, setCount] = useState(pageSize);

  const Body = useMemo(() => questionOf(chosen, box, search, left, count), [chosen, box, search, left, count]);
  const isNoSource = box === "Sent" && left.sources.size === 0;
  const answer = useApi("searchEmailMessages", { Body }, { keepsLast: true, isOn: !isNoSource });
  const data = answer.data?.data;
  // While another box or address is on its way, the rows of the one before aren't shown under its name.
  const of = `${box} ${chosen}`;
  const [shownOf, setShownOf] = useState<string | null>(null);
  if (data && !answer.isPlaceholderData && shownOf !== of) setShownOf(of);
  const isHere = data !== undefined && (shownOf === of || !answer.isPlaceholderData);

  const numbers = data?.EmailAddressNums ?? [];
  const now = chosen ?? data?.EmailAddressNum ?? null;
  const own = lists?.EmailAddresses.find(({ EmailAddressNum }) => EmailAddressNum === now);
  // Only what the API names as one of the caller's own is fetched.
  const { fetchNow, isFetching } = useNewMail(own && numbers.includes(own.EmailAddressNum) ? own : undefined);
  const { missing } = useRights();
  const mayAddresses = missing("Setup");
  /** To nobody yet, from the address that is open. */
  const write = () =>
    void open(
      <EmailViews
        first={{ is: "new", PatNum: null, start: { ...emptyDraft, from: now }, MsgType: "Manual" }}
        onClose={close}
      />,
      { name: "new e-mail" },
    );
  const me = currentSession()?.User.UserNum;
  const nameFor = (number: number) => nameOfAddress(number, lists, me);

  const goTo = (changes: Record<string, string | undefined>) => {
    setCount(pageSize);
    // A message of the box that is left. What somebody writes stays.
    if (!isUnsaved()) close();
    setAddress(changes);
  };
  const begin = (next: Search, isNext: boolean) => {
    setCount(pageSize);
    setSearch(next);
    setSearched(isNext);
    // The same words once more: what is new since.
    if (isNext) readAgain(memory, ["searchEmailMessages", { Body: questionOf(chosen, box, next, left, pageSize) }]);
  };
  const toSetup = () => router.history.push(setup);

  const head = (
    <PageHead
      title="E-mail inbox"
      about={
        isFetching ? (
          <span role="status">Fetching new mail…</span>
        ) : box === "Inbox" && own && numbers.includes(own.EmailAddressNum) && !own.CanReceive ? (
          "This address isn't set up to receive e-mail."
        ) : undefined
      }
      actions={
        <>
          <Button kind="primary" icon="mail" {...missing("EmailSend")} onPress={write}>
            New E-mail
          </Button>
          <Button
            busy={answer.isFetching}
            onPress={() => {
              if (box === "Inbox") fetchNow();
              if (!isNoSource) void answer.refetch();
            }}
          >
            Refresh
          </Button>
          <MenuButton
            icon="more"
            iconOnly
            iconAfter={undefined}
            entries={[{ text: "Addresses", onSelect: toSetup, ...mayAddresses }]}
          >
            More for e-mails
          </MenuButton>
        </>
      }
    >
      {now !== null && numbers.length > 1 ? (
        <PickField
          label="E-mail address"
          labelHidden
          value={now}
          choices={numbers.map((value) => ({ value, text: nameFor(value) }))}
          onChange={(value) => goTo({ address: value === null ? undefined : String(value) })}
        />
      ) : (
        now !== null && <span>{nameFor(now)}</span>
      )}
    </PageHead>
  );

  if (data && numbers.length === 0)
    return (
      <div className={styles.page}>
        {head}
        <Nothing
          action={
            <Button onPress={toSetup} {...mayAddresses}>
              Addresses
            </Button>
          }
        >
          No email addresses available for current user.
        </Nothing>
      </div>
    );
  const trouble = answer.error ? troubleOf(answer.error) : null;
  const isAnothers = answer.error instanceof ApiError && answer.error.code === "another_mailbox";
  const since =
    search.from && !search.to ? ` since ${shortDate(search.from)}` : search.from || search.to ? " on these days" : "";
  const items = isHere && !isNoSource ? data.Items : noRows;
  const empty = isNoSource ? "No source is chosen." : isSearched ? "No e-mail fits the search." : `No e-mails${since}.`;
  return (
    <div className={styles.page}>
      {head}
      <div className={styles.boxes}>
        <Segments
          label="Box"
          value={box}
          segments={[
            { value: "Inbox", text: "Inbox" },
            { value: "Sent", text: "Sent" },
          ]}
          onChange={(value) => goTo({ box: value === "Sent" ? "sent" : undefined })}
        />
      </div>
      <Filters
        key={times}
        box={box}
        search={search}
        isSearched={isSearched}
        left={left}
        onSearch={(next) => begin(next, true)}
        onClear={() => {
          setTimes(times + 1);
          begin(nothingSearched, false);
        }}
        onLeft={(next) => {
          setCount(pageSize);
          setLeft(next);
        }}
      />
      {isSearched && <Bar kind="info">These are only the e-mails that fit the search, in Inbox and in Sent.</Bar>}
      {trouble && isHere && !isAnothers && (
        <Bar kind="danger" actions={<Button onPress={() => void answer.refetch()}>Retry</Button>}>
          {`${trouble.title}. What you see may have changed since.`}
        </Bar>
      )}
      {isAnothers ? (
        <Nothing action={<Button onPress={() => goTo({ address: undefined })}>Show my own</Button>}>
          This mailbox isn't one of yours.
        </Nothing>
      ) : isHere || isNoSource ? (
        <List
          key={of}
          box={box}
          rows={items}
          Body={Body}
          isFailedShown={left.isFailedShown}
          isOld={answer.isPlaceholderData}
          empty={empty}
        />
      ) : trouble ? (
        <Failed title={trouble.title} request={trouble.request} onRetry={() => void answer.refetch()}>
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading>Reading the e-mails</Loading>
      )}
      {isHere && !isNoSource && data.HasMore && (
        <div className={styles.more}>
          <span>{`The newest ${items.length.toLocaleString("en-US")}.`}</span>
          {count < most ? (
            <Button busy={answer.isFetching} onPress={() => setCount(Math.min(most, count + pageSize))}>
              Show more
            </Button>
          ) : (
            <span>Search to see older ones.</span>
          )}
        </div>
      )}
    </div>
  );
}

/** So long the arrow keys rest on a row before its message shows, in milliseconds. */
const rest = 300;

function List({
  box,
  rows,
  Body,
  isFailedShown,
  isOld,
  empty,
}: {
  box: Box;
  rows: readonly Row[];
  Body: Body;
  isFailedShown: boolean;
  isOld: boolean;
  empty: string;
}) {
  const inPractice = useInPractice();
  const { open, close, isUnsaved } = useSidePanel();
  const { missing } = useRights();
  const covers = useMedia(upright);
  const columns = useMemo(() => columnsOf(box, isFailedShown, inPractice), [box, isFailedShown, inPractice]);
  const [selected, setSelected] = useState<ReadonlySet<Key>>(new Set());
  const list = useRef<HTMLDivElement>(null);
  /** What selects: only a click and the arrow keys show a message, and a right click doesn't. */
  const by = useRef<"pointer" | "keys" | "menu">("pointer");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Whether the cursor goes into the message. It stays in the list while one goes through it. */
  const goesIn = useRef(false);

  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    const stay = ({ target, relatedTarget }: FocusEvent) => {
      if (goesIn.current || covers || !(target instanceof HTMLElement) || !target.matches("[data-panel] h2")) return;
      if (relatedTarget instanceof HTMLElement && list.current?.contains(relatedTarget))
        relatedTarget.focus({ preventScroll: true });
    };
    document.addEventListener("focusin", stay);
    return () => document.removeEventListener("focusin", stay);
  }, [covers]);

  const screens = useMemo<Screen[]>(
    () => (comesWithSaves(Body) ? [{ name: "searchEmailMessages", inputs: { Body } }] : []),
    [Body],
  );
  /** Beside the list now, or the last that was. */
  const beside = useRef<number | null>(null);
  const show = (EmailMessageNum: number, isInto: boolean, answering?: Answering) => {
    clearTimeout(timer.current);
    goesIn.current = isInto;
    void open(
      <Beside
        key={`${EmailMessageNum} ${answering ?? ""}`}
        EmailMessageNum={EmailMessageNum}
        answering={answering}
        marksRead={box === "Inbox"}
        screens={screens}
        onClose={close}
      />,
      { name: [`e-mail ${EmailMessageNum}`, answering].filter(Boolean).join(" ") },
    ).then((isOpen) => {
      if (isOpen) beside.current = EmailMessageNum;
      // It was there already.
      if (isInto && isOpen) document.querySelector<HTMLElement>("[data-panel] h2")?.focus();
    });
  };
  const select = (next: ReadonlySet<Key>, { withControl }: { withControl: boolean }) => {
    setSelected(next);
    clearTimeout(timer.current);
    const [only] = next;
    // Ticked boxes and several rows are for what is done with them, and mark nothing as read.
    if (next.size !== 1 || only === undefined || withControl || by.current === "menu") return;
    if (by.current === "keys") timer.current = setTimeout(() => show(Number(only), false), rest);
    else show(Number(only), false);
  };

  const { entries, buttons, dialog } = useSeveral({
    box,
    screens,
    onDone: (done) =>
      setSelected((before) => new Set([...before].filter((key) => !done.some((row) => keyOf(row) === key)))),
    onGone: (gone) => {
      if (gone.some((row) => keyOf(row) === beside.current) && !isUnsaved()) close();
    },
  });
  const menu = (marked: readonly Row[]): MenuEntries => {
    const [only] = marked;
    if (!only) return [];
    const answers: readonly Answering[] =
      box === "Inbox" && marked.length === 1 ? ["Reply", "Reply All", "Forward"] : [];
    return [
      ...(marked.length === 1
        ? [{ text: "Open", icon: "mail" as const, onSelect: () => show(only.EmailMessageNum, true) }]
        : []),
      ...answers.map((text) => ({
        text,
        ...missing("EmailSend"),
        onSelect: () => show(only.EmailMessageNum, true, text),
      })),
      ...(marked.length === 1 ? (["line"] as const) : []),
      ...entries(marked),
    ];
  };

  return (
    <div
      ref={list}
      className={styles.grid}
      aria-busy={isOld}
      onPointerDownCapture={({ button }) => {
        by.current = button === 0 ? "pointer" : "menu";
      }}
      onKeyDownCapture={() => {
        by.current = "keys";
      }}
      onContextMenuCapture={() => {
        by.current = "menu";
      }}
    >
      <Grid
        label={box}
        rows={rows}
        columns={columns}
        rowKey={keyOf}
        rowLook={lookOf}
        selection="many"
        selected={selected}
        onSelect={select}
        onOpen={(row) => show(row.EmailMessageNum, true)}
        menu={menu}
        actions={buttons}
        empty={empty}
      />
      {dialog}
    </div>
  );
}
