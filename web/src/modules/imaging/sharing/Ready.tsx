// SPDX-License-Identifier: AGPL-3.0-or-later
// What the server has made of the pictures that staff took: a finished before and after, and one press with which the patient gets it
// (docs/pages/before-and-after.md). Nobody has chosen, lined up, cropped or named anything.
import { useState } from "react";
import type { Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { useTell } from "../../../app/notice";
import { wordsFor } from "../../../app/problems";
import { type Permission, type Rights, useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { CheckField } from "../../../ui/Field";
import { Segments } from "../../../ui/Segments";
import { Compare } from "./Compare";
import styles from "./Ready.module.css";
import { type Comparison, type Item, type Share, type Shares, useSaveShares } from "./server";
import { liveOf, noticeOf, type Person, reasons, standingOf, type Together, viewOf, whoSees } from "./sets";

/** The page's list of permissions gets it with the specification; until then its name in the security window stands here. */
export const mayShare = (
  { missing }: Pick<Rights, "missing">,
  { CannotShare: why }: Partial<Pick<Shares, "CannotShare">> = {},
): Blocked => ({
  ...(missing("ImageShare" as Permission).needs && { needs: "Share Images With Patients" }),
  ...(why && { why: noPlace[why] }),
});
const noPlace = {
  ImagesInDatabase: "Sharing needs the images in a folder. This practice keeps them in the database.",
  StoreNotSetUp: "Sharing needs the images in a folder that the server can use. None is set up.",
};
/** Ending is always allowed to whoever may change an image, whatever day it is from. */
export const mayStop = (rights: Pick<Rights, "missing">): Blocked => {
  const no = mayShare(rights);
  return !no.needs || !rights.missing("ImageEdit").needs ? {} : { needs: ["Share Images With Patients", "Image Edit"] };
};

export const peopleOf = (family: Schemas["ImagesModule"]["Family"] | undefined): Person[] =>
  (family?.Members ?? []).flatMap(({ PatNum, FName, LName }) =>
    PatNum ? [{ PatNum, name: [FName, LName].filter(Boolean).join(" ") || `patient #${PatNum}` }] : [],
  );

const daysOf = ({ Before, After }: Comparison): string =>
  [Before, After].map(({ DateCreated }) => shortDate(DateCreated?.slice(0, 10)) || "no date").join(" and ");

export function Ready({
  patNum,
  shares,
  people,
  onOpen,
}: {
  patNum: number;
  shares: Shares;
  people: readonly Person[];
  /** Look closer: the page on which it can be changed. */
  onOpen: (comparisonNum: number) => void;
}) {
  const { ready, toLookAt, shared } = standingOf(shares);
  /** The one that somebody has open stays there when it is shared, with the way to end it. */
  const [opened, setOpened] = useState<string | null>(null);
  const all = [...ready, ...shared];
  const shown = all.find((one) => one.key === opened) ?? ready[0];
  const lines = all.filter((one) => one !== shown);
  if (!shown && toLookAt.length === 0 && lines.length === 0) return null;
  const isReady = (one: Together) => ready.includes(one);
  return (
    <div className={styles.all}>
      {shown && (
        <Finished
          key={shown.key}
          {...{ patNum, shares, people, onOpen }}
          set={shown}
          onTouched={() => setOpened(shown.key)}
        />
      )}
      {lines.map((one) => (
        <Line
          key={one.key}
          {...{ patNum, shares }}
          set={one}
          isReady={isReady(one)}
          onShow={() => setOpened(one.key)}
        />
      ))}
      {toLookAt.map((one) => (
        <ToLookAt key={one.ComparisonNum} {...{ patNum, onOpen }} one={one} />
      ))}
    </div>
  );
}

function useDoing(patNum: number) {
  const { save, isSaving } = useSaveShares(patNum);
  const [trouble, setTrouble] = useState<string | null>(null);
  const tell = useTell();
  const does = async (items: readonly Item[], said: string, notify = true) => {
    setTrouble(null);
    const saved = await save(items, notify);
    if (saved.ok) tell({ kind: "done", text: said });
    else setTrouble(wordsFor(saved.error));
    return saved.ok;
  };
  const bar = trouble && (
    <Bar kind="danger" onClose={() => setTrouble(null)}>
      {trouble}
    </Bar>
  );
  return { does, isSaving, bar };
}

const numbersOf = (set: Together) =>
  set.all.flatMap(({ ComparisonNum, Version }) =>
    ComparisonNum === null ? [] : [{ ComparisonNum, ...(Version && { Version }) }],
  );
const sharesIn = (set: Together, { Shares: all }: Shares): Share[] => set.all.flatMap((one) => liveOf(all, one) ?? []);

/** "Not opened yet", "Opened 2 times, last 12/29/2026" */
export function Looks({ all }: { all: readonly Share[] }): string {
  const inPractice = useInPractice();
  const looks = all.reduce((sum, one) => sum + one.Looks, 0);
  if (looks === 0) return "Not opened yet";
  const last = all
    .map((one) => one.DateTimeLastLook ?? "")
    .sort()
    .at(-1);
  return `Opened ${looks === 1 ? "once" : `${looks} times`}${last ? `, last ${shortDate(inPractice(last).day)}` : ""}`;
}

function Finished({
  patNum,
  shares,
  people,
  set,
  onOpen,
  onTouched,
}: {
  patNum: number;
  shares: Shares;
  people: readonly Person[];
  set: Together;
  onOpen: (comparisonNum: number) => void;
  onTouched: () => void;
}) {
  const rights = useRights();
  const { does, isSaving, bar } = useDoing(patNum);
  const [view, setView] = useState(0);
  const [tells, setTells] = useState(true);
  const one = (set.all[view] ?? set.all[0]) as Comparison;
  const live = sharesIn(set, shares);
  const isShared = live.length === set.all.length;
  const name = people.find((who) => who.PatNum === patNum)?.name ?? `patient #${patNum}`;
  const many = set.all.length;
  const notice = noticeOf(shares.PortalReaders);

  const share = () => {
    onTouched();
    const items = numbersOf(set).map((of) => ({ Do: "Share" as const, ...of }));
    void does(items, `Shared with ${name}.`, notice !== null && "by" in notice && tells);
  };
  const stop = () => {
    onTouched();
    void does(
      live.map(({ ShareNum }) => ({ Do: "Stop", ShareNum })),
      "No longer shared. The patient doesn't see it any more.",
    );
  };
  const putAway = () =>
    void does(
      numbersOf(set).map((of) => ({ Do: "PutAway", ...of })),
      "Put away. It isn't made again from these pictures.",
    );

  return (
    <section className={styles.ready} aria-label={isShared ? "Before and after" : "Before and after, ready"}>
      <Compare key={one.ComparisonNum} comparison={one} />
      <div className={styles.beside}>
        <h2>{isShared ? "Before and after" : "Before and after, ready"}</h2>
        <p>
          <strong>{one.Title}</strong>
          <br />
          {daysOf(one)}
          {many > 1 && ` · ${many} views`}
        </p>
        {many > 1 && (
          <Segments
            label="View"
            value={view}
            segments={set.all.map((each, at) => ({ value: at, text: viewOf(each, at) }))}
            onChange={setView}
          />
        )}
        {bar}
        {isShared ? (
          <>
            <p role="status">
              <strong>Shared with {name}.</strong> <Looks all={live} />
            </p>
            {one.State === "ToLookAt" && one.Reason && (
              <p>{reasons[one.Reason]} Until then the patient keeps what was shared.</p>
            )}
            <Button {...mayStop(rights)} busy={isSaving} onPress={stop}>
              Stop sharing
            </Button>
          </>
        ) : (
          <>
            <p>{whoSees(shares.PortalReaders, people, patNum)}</p>
            <div className={styles.share}>
              <Button kind="primary" {...mayShare(rights, shares)} busy={isSaving} onPress={share}>
                {many > 1 ? `Share all ${many} with ${name}` : `Share with ${name}`}
              </Button>
              {notice && "by" in notice && (
                <CheckField label={`Tell the patient ${notice.by}`} checked={tells} onChange={setTells} />
              )}
              {notice && "why" in notice && <span className={styles.small}>{notice.why}</span>}
            </div>
          </>
        )}
        <div className={styles.buttons}>
          <Button kind="subtle" onPress={() => one.ComparisonNum !== null && onOpen(one.ComparisonNum)}>
            Look closer
          </Button>
          {!isShared && (
            <Button kind="subtle" {...mayMake(rights)} busy={isSaving} onPress={putAway}>
              Put away
            </Button>
          )}
        </div>
        <p className={styles.small}>
          {set.all.every((each) => each.State === "Ready") && "Made by itself. "}
          Colors as the camera took them, nothing touched up.
        </p>
      </div>
    </section>
  );
}

/** Whoever makes images may put one of these away, and whoever shares them. */
export const mayMake = (rights: Pick<Rights, "missing">): Blocked =>
  !mayShare(rights).needs || !rights.missing("ImageCreate").needs
    ? {}
    : { needs: ["Image Create", "Share Images With Patients"] };

/** One more, in a line. */
function Line({
  patNum,
  shares,
  set,
  isReady,
  onShow,
}: {
  patNum: number;
  shares: Shares;
  set: Together;
  isReady: boolean;
  onShow: () => void;
}) {
  const rights = useRights();
  const { does, isSaving, bar } = useDoing(patNum);
  const [one] = set.all as [Comparison];
  const live = sharesIn(set, shares);
  return (
    <div className={styles.line}>
      <p>
        <strong>{isReady ? "Before and after, ready:" : "Before and after, shared:"}</strong> {one.Title}, {daysOf(one)}
        {!isReady && (
          <>
            {" · "}
            <Looks all={live} />
          </>
        )}
      </p>
      <Button onPress={onShow}>Show</Button>
      {!isReady && (
        <Button
          kind="subtle"
          {...mayStop(rights)}
          busy={isSaving}
          onPress={() =>
            void does(
              live.map(({ ShareNum }) => ({ Do: "Stop", ShareNum })),
              "No longer shared. The patient doesn't see it any more.",
            )
          }
        >
          Stop sharing
        </Button>
      )}
      {bar}
    </div>
  );
}

function ToLookAt({
  patNum,
  one,
  onOpen,
}: {
  patNum: number;
  one: Comparison;
  onOpen: (comparisonNum: number) => void;
}) {
  const rights = useRights();
  const { does, isSaving, bar } = useDoing(patNum);
  const { ComparisonNum } = one;
  if (ComparisonNum === null) return null;
  return (
    <div className={styles.line}>
      <p>
        <strong>Before and after, to look at:</strong> {one.Title}, {daysOf(one)}.{" "}
        {one.Reason ? reasons[one.Reason] : "The server isn't sure that they lie right."}
      </p>
      <Button onPress={() => onOpen(ComparisonNum)}>Look</Button>
      <Button
        kind="subtle"
        {...mayMake(rights)}
        busy={isSaving}
        onPress={() =>
          void does(
            numbersOf({ key: "", all: [one] }).map((of) => ({ Do: "PutAway", ...of })),
            "Put away. It isn't made again from these pictures.",
          )
        }
      >
        Put away
      </Button>
      {bar}
    </div>
  );
}
