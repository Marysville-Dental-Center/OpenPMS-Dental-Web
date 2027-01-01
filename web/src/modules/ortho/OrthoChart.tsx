// SPDX-License-Identifier: AGPL-3.0-or-later
// The ortho chart of a patient (docs/pages/ortho-chart.md): the hardware on the teeth, and the visits in the practice's own tabs and fields.
import { type ReactNode, useMemo, useRef, useState } from "react";
import type { Schemas } from "../../api/types";
import { AutoNotePanel } from "../../app/AutoNote";
import { useAddress } from "../../app/address";
import { insertAt } from "../../app/autoNotes";
import type { PageProps } from "../../app/built";
import { useApi } from "../../app/data";
import { later } from "../../app/later";
import { useOpening } from "../../app/opening";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { useRights } from "../../app/rights";
import { useSession } from "../../app/session";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { PageHead } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { useToday } from "../../ui/dates";
import { useKeys } from "../../ui/keys";
import { MenuButton, type MenuEntries } from "../../ui/Menu";
import { askNoteHelp, type NoteAct } from "../../ui/noteHelp";
import { Segments } from "../../ui/Segments";
import { Empty, Failed, Loading, Nothing } from "../../ui/States";
import { AuditTrail } from "./AuditTrail";
import { AddRow, FieldsCard, RangeForm, rangeWords, TreatmentCard } from "./Cards";
import { Hardware } from "./hardware/Hardware";
import { type Lists, useOrthoLists } from "./lists";
import styles from "./Ortho.module.css";
import { usePrinting } from "./Paper";
import { SignCard } from "./SignCard";
import { holderName, useVisits, type Visits, windowInputs } from "./useVisits";
import { type Place, VisitTable, whenShown } from "./VisitTable";
import {
  dayOf,
  deleted,
  editRights,
  hasSignature,
  isChanged,
  type Range,
  showsOn,
  tabsOf,
  textIn,
  typed,
  type Visit,
  whyNotEdit,
} from "./visits";

type Window = Schemas["OrthoChartWindow"];

export function OrthoChart({ number }: PageProps) {
  // Nothing of one patient is left for the next.
  if (number && Number.isSafeInteger(number)) return <OfPatient key={number} PatNum={number} />;
  return (
    <>
      <h1 className="only-read">Ortho Chart</h1>
      <Empty title="No patient is selected">
        <p>Choose one with Select Patient.</p>
      </Empty>
    </>
  );
}

function OfPatient({ PatNum }: { PatNum: number }) {
  const opening = useOpening(PatNum);
  const { lists, error, refetch } = useOrthoLists();
  const rights = useRights();
  const answer = useApi("getOrthoChartWindow", windowInputs(PatNum), { isOn: opening.isOpen });
  const window = answer.data?.data;
  // What was read stays on the screen, with what was typed, when it can't be read again.
  if (window && lists && rights.isKnown) return <Whole window={window} lists={lists} />;
  const failed = opening.error ?? answer.error ?? error;
  const trouble = failed ? troubleOf(failed) : null;
  return (
    <>
      <h1 className="only-read">Ortho Chart</h1>
      {trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            if (opening.error) opening.retry();
            else if (answer.error) void answer.refetch();
            else refetch();
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading>Reading the ortho chart</Loading>
      )}
    </>
  );
}

const hardware = 0;
function Whole({ window, lists }: { window: Window; lists: Lists }) {
  const { PatNum, Patient } = window;
  const today = useToday();
  const ask = useAsk();
  const rights = useRights();
  const { User } = useSession().session;
  const tabs = useMemo(() => tabsOf(lists), [lists]);
  const [address, setAddress] = useAddress();
  const wanted = address.tab === undefined ? undefined : Number(address.tab);
  const tab = wanted === hardware ? null : (tabs.find(({ key }) => key === wanted) ?? tabs[0] ?? null);
  const title = tabs[0]?.name ?? "Ortho Chart";

  const isGone = Patient.IsMerged || Patient.PatStatus === "Deleted" || Patient.PatStatus === "Archived";
  const mayEdit = !isGone && editRights.some((one) => rights.may(one));
  const visits = useVisits(window, lists, { today, mayEdit });
  const { lock, changes } = visits;
  const { open, close } = useSidePanel();
  const now = useRef(visits.visits);
  now.current = visits.visits;
  const isMine = lock.hold === "mine" && !visits.isSaving;
  const canSign = hasSignature(lists);

  const [range, setRange] = useState<Range>({ from: null, to: null });
  const [form, setForm] = useState<"add" | "range" | null>(null);
  const [activeKey, setActive] = useState<number | null>(null);
  const [place, setPlace] = useState<Place | null>(null);

  const shown = tab
    ? visits.visits.filter((visit) =>
        showsOn(visit, changes.get(visit.key), tab, { known: visits.known, range, today }),
      )
    : [];
  // Today's, as long as nobody has chosen another: that is what one is here for.
  const active =
    shown.find(({ key }) => key === activeKey) ??
    (isMine ? shown.findLast((visit) => dayOf(visit) === today) : undefined);
  const whyNot = (visit: Visit): string | undefined => {
    if (lock.hold === "readOnly") return whyNotEdit(visit, rights, { UserNum: User.UserNum, canSign });
    if (!isMine) return "Somebody else has this ortho chart.";
    return whyNotEdit(visit, rights, { UserNum: User.UserNum, canSign });
  };
  const write = (visit: Visit, name: string, value: string) =>
    visits.change(visit, (before) => typed(visit, before, { [name]: value }));
  const save = () => void visits.save();
  useKeys(isMine ? [{ keys: "Ctrl+S", does: "Save the ortho chart", run: save }] : []);

  const name = [Patient.FName, Patient.LName].filter(Boolean).join(" ");
  const { print, paper } = usePrinting(PatNum, {
    title,
    tab: tab ?? { key: 0, name: "", columns: [] },
    name,
    today,
    visits: shown,
    changes,
    lists,
  });

  const menuOf = (visit: Visit): MenuEntries => {
    const change = changes.get(visit.key);
    const why = isMine ? undefined : (whyNot(visit) ?? "Nothing was changed.");
    const full = isMine ? rights.missing("OrthoChartEditFull", { day: dayOf(visit) }) : { why };
    return [
      {
        text: "Undo Changes",
        icon: "undo",
        onSelect: () => (visit.key < -1 ? visits.drop(visit.key) : visits.change(visit, () => null)),
        // Also when somebody else has the chart now: then it is the way to let go what couldn't be saved.
        why: isChanged(visit, change) || visit.key < -1 ? undefined : "Nothing was changed.",
      },
      {
        text: "Delete",
        icon: "delete",
        isDanger: true,
        onSelect: () => void remove(visit),
        ...(change?.isDeleted ? { why: "It is deleted with Save." } : full),
      },
    ];
  };
  const remove = async (visit: Visit) => {
    if (!tab) return;
    const next = deleted(visit, changes.get(visit.key), tab);
    const isSure = await ask({
      title: "Delete entire row?",
      text: next.isDeleted
        ? `The visit of ${whenShown(visit)}. It is gone with Save; until then Undo Changes brings it back.`
        : `What stands in ${tab.name} for ${whenShown(visit)}. What is in the other tabs stays.`,
      yes: "Delete",
      isDanger: true,
    });
    if (!isSure) return;
    if (visit.key < -1 && next.isDeleted) visits.drop(visit.key);
    // Today's, which isn't stored yet, is only empty again.
    else visits.change(visit, () => (visit.key < 0 && next.isDeleted ? null : next));
  };

  /** The field in which somebody was last. */
  const written = useRef<HTMLTextAreaElement>(null);
  const helpWith = (act: NoteAct) => void (written.current && askNoteHelp(written.current, act));
  const noteAt = place && shown.find(({ key }) => key === place.key) && place.column;
  const whyNoNote = !isMine
    ? "Somebody else has this ortho chart."
    : !noteAt
      ? "Choose a field of the table first."
      : noteAt.kind === "pick"
        ? "Cannot add auto notes to a field with a pick list."
        : undefined;
  /** Beside the page: what is typed in the table stays as it is meanwhile. */
  const composeNote = ({ key, column, caret }: Place) =>
    void open(
      <AutoNotePanel
        onClose={close}
        onInsert={(words) => {
          const visit = now.current.find((one) => one.key === key);
          if (visit && words)
            visits.change(visit, (before) =>
              typed(visit, before, { [column.name]: insertAt(textIn(visit, before, column.name), words, caret) }),
            );
          close();
        }}
      />,
      { name: "auto note", keepsPage: true },
    );
  const showAudit = () =>
    void open(<AuditTrail PatNum={PatNum} days={shown.map(dayOf)} onClose={close} />, {
      name: "ortho audit",
      keepsPage: true,
    });

  const count = `${shown.length} ${shown.length === 1 ? "visit" : "visits"}`;
  const actions = tab && (
    <>
      {isMine && (
        <Button icon="add" onPress={() => setForm("add")}>
          Add Row
        </Button>
      )}
      <MenuButton
        icon="more"
        iconOnly
        entries={[
          {
            text: "Auto Note",
            onSelect: () => place && composeNote(place),
            why: whyNoNote,
          },
          { text: "Insert Date", keys: "Ctrl+D", why: whyNoNote, onSelect: () => helpWith("date") },
          { text: "Insert Quick Paste Note", keys: "Ctrl+Q", why: whyNoNote, onSelect: () => helpWith("quick") },
          { text: "Range of Dates", onSelect: () => setForm("range") },
          { text: "Print", icon: "print", onSelect: print },
          { text: "Audit Trail", icon: "history", onSelect: showAudit },
          "line",
          { text: "Setup", icon: "settings", onSelect: () => {}, ...setupOf(rights) },
        ]}
      >
        More for the ortho chart
      </MenuButton>
      {(isMine || visits.isSaving) && (
        <Button
          kind="primary"
          busy={visits.isSaving}
          onPress={save}
          why={visits.isUnsaved || visits.isSaving ? undefined : "There is nothing to save."}
        >
          Save
        </Button>
      )}
    </>
  );

  const segments = [
    { value: hardware, text: "Hardware" },
    ...tabs.map(({ key, name }) => ({ value: key, text: name })),
  ];
  const head = (more: ReactNode) => (
    <PageHead title="Ortho Chart" actions={more}>
      <Segments
        label="Tabs of the ortho chart"
        value={tab?.key ?? hardware}
        segments={segments}
        onChange={(next) => setAddress({ tab: next === tabs[0]?.key ? undefined : String(next) }, { replace: true })}
      />
    </PageHead>
  );

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only notes where somebody writes
    <div
      className={styles.page}
      onFocus={({ target }) => {
        if (target instanceof HTMLTextAreaElement) written.current = target;
      }}
    >
      {paper}
      {/* A change of tab loses nothing: what was typed stays with its row. */}
      {tab === null ? (
        <Hardware
          PatNum={PatNum}
          lists={lists}
          today={today}
          head={head}
          bar={<Holding visits={visits} lists={lists} isGone={isGone} isQuiet />}
        />
      ) : (
        <>
          {head(actions)}
          <Holding visits={visits} lists={lists} isGone={isGone} />
          <div className={styles.whole}>
            <div className={styles.main}>
              <section className={styles.card} aria-label={tab.name}>
                {form === "add" && isMine && (
                  <AddRow
                    lists={lists}
                    today={today}
                    onCancel={() => setForm(null)}
                    onAdd={(time, ProvNum) => {
                      setActive(visits.add(time, ProvNum));
                      setRange({ from: null, to: null });
                      setForm(null);
                    }}
                  />
                )}
                {form === "range" && <RangeForm range={range} onRange={setRange} onClose={() => setForm(null)} />}
                {shown.length > 0 ? (
                  <VisitTable
                    tab={tab}
                    visits={shown}
                    changes={changes}
                    lists={lists}
                    canSign={canSign}
                    whyNot={whyNot}
                    active={active?.key ?? null}
                    onActive={setActive}
                    onPlace={setPlace}
                    onValue={write}
                    menu={menuOf}
                  />
                ) : (
                  <Nothing>{range.from || range.to ? "No visit in this range of dates." : "No visit yet."}</Nothing>
                )}
                <p className={styles.foot}>
                  {rangeWords(range)}, {count}.
                  {canSign &&
                    shown.some(({ isSigned, fits }) => isSigned && fits === undefined) &&
                    " Whether a row was changed after it was signed, this server doesn't say yet; the Windows app shows it."}
                </p>
              </section>
              {canSign && lock.hold !== "readOnly" && (isMine || visits.isSaving || active) && (
                <SignCard
                  visit={active ?? null}
                  change={active && changes.get(active.key)}
                  lists={lists}
                  user={User}
                  signer={visits.signer}
                  why={active && whyNot(active)}
                  onChange={(how) => active && visits.change(active, how)}
                />
              )}
            </div>
            <div className={styles.side}>
              {lists.isOn("OrthoCaseInfoInOrthoChart") && window.Ortho && (
                <TreatmentCard ortho={window.Ortho} today={today} />
              )}
              <FieldsCard
                window={window}
                lists={lists}
                isOpen={isMine}
                screens={[{ name: "getOrthoChartWindow", inputs: windowInputs(PatNum) }]}
                onOld={visits.readAgain}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

const setupOf = (rights: ReturnType<typeof useRights>) =>
  rights.may("Setup") ? { why: later } : rights.missing("Setup");

/** Who has the chart, when it isn't oneself, and the way to take it. */
function Holding({
  visits,
  lists,
  isGone,
  isQuiet,
}: {
  visits: Visits;
  lists: Lists;
  isGone: boolean;
  /** Where the visits don't show: only what was left unsaved is worth a word. */
  isQuiet?: boolean;
}) {
  const { UserNum } = useSession().session.User;
  const { lock, isLeftUnsaved } = visits;
  if (isGone)
    return <Bar kind="warning">This patient was merged, archived or deleted. The ortho chart can only be read.</Bar>;
  if (isQuiet && !isLeftUnsaved) return null;
  if (lock.hold === "readOnly")
    return (
      <Bar kind="info">
        You may read this ortho chart. To change it, you need the permission Ortho Chart Edit (full) or Ortho Chart Edit
        (same user, signed).
      </Bar>
    );
  if (lock.hold === "taking")
    return <Bar kind="info">Taking control. Whoever had the chart saves first; that takes a few seconds.</Bar>;
  if (lock.hold !== "others") return null;
  const trouble = lock.trouble ? troubleOf(lock.trouble) : null;
  const isOwn = lock.lock?.Holder === "User" && lock.lock.UserNum === UserNum;
  return (
    <Bar
      kind={isLeftUnsaved || trouble ? "warning" : "info"}
      actions={<Button onPress={() => void visits.takeControl()}>Take Control</Button>}
    >
      <strong>Locked by: {holderName(lock.lock, lists)}.</strong>{" "}
      {isLeftUnsaved
        ? "What you entered isn't saved yet and still stands here. Take control, then save it."
        : trouble
          ? `${trouble.title}. ${trouble.text}`
          : isOwn
            ? "You have it open in another window, or that one was closed without leaving the page. If you take control, what you have entered there is saved first."
            : lock.lock?.Holder === "Free"
              ? "To change something, take control."
              : "You can read. If you take control, what they have entered is saved first."}
    </Bar>
  );
}
