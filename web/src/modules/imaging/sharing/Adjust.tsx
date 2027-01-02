// SPDX-License-Identifier: AGPL-3.0-or-later
// One before and after, large, and everything that can be changed about it (docs/pages/before-and-after.md). For the rare case: what the server
// proposes mostly needs nothing. The two images stay as they are; only how they lie in the frame is kept.
import { type ReactNode, useReducer, useState } from "react";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { troubleOf, wordsFor } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { CheckField, NoteField, TextField } from "../../../ui/Field";
import { useKeys } from "../../../ui/keys";
import { Segments } from "../../../ui/Segments";
import { Empty, Failed, Loading } from "../../../ui/States";
import { Slider } from "../Slider";
import { useAddress } from "../Still";
import { useLoaded } from "../useLoaded";
import styles from "./Adjust.module.css";
import { Compare } from "./Compare";
import { turnOf } from "./frame";
import { type Mark, Points } from "./Points";
import { Looks, mayMake, mayShare, mayStop } from "./Ready";
import { type Look, Stage } from "./Stage";
import { type Comparison, type Item, loadSide, readComparison, type Shares, useSaveShares } from "./server";
import { liveOf, noticeOf, type Person, reasons, whoSees } from "./sets";
import {
  begin,
  type Draft,
  draftOf,
  flip,
  framed,
  move,
  reset,
  saveOf,
  shape,
  step,
  swap,
  type Target,
  turn,
  zoom,
} from "./work";

/** One that is there, or two images that somebody has chosen. */
export type Wanted = { ComparisonNum: number } | { CompareDocNums: readonly [number, number] };
/** As large as the page needs the whole pictures: sharp on a large screen, and light enough to follow the finger. */
const LARGE = 1600;

interface Around {
  patNum: number;
  shares: Shares;
  people: readonly Person[];
  onClose: () => void;
}

export function Adjust({ wanted, ...around }: Around & { wanted: Wanted }) {
  const { patNum } = around;
  const read = useLoaded((signal) => readComparison(patNum, wanted, signal), JSON.stringify(wanted));
  if (read.is === "waiting") return <Loading />;
  if (read.is === "failed") {
    const { title, text, request } = troubleOf(read.error);
    return (
      <Failed title={title} request={request} onRetry={read.again}>
        <p>{text}</p>
        <Button onPress={around.onClose}>Back</Button>
      </Failed>
    );
  }
  const one = read.value;
  if (!one)
    return (
      <Empty title="This before and after is gone">
        <p>It was deleted, or one of its pictures was.</p>
        <Button onPress={around.onClose}>Back</Button>
      </Empty>
    );
  return (
    <WithPictures key={`${one.ComparisonNum} ${one.Version}`} one={one}>
      {(pictures) => <Work {...around} one={one} pictures={pictures} />}
    </WithPictures>
  );
}

type Pictures = Record<"Before" | "After", string>;

/** Both pictures whole. Without one of them nothing can be lined up, so the page says which. */
function WithPictures({ one, children }: { one: Comparison; children: (pictures: Pictures) => ReactNode }) {
  const files = useLoaded(
    (signal) => Promise.all([one.Before, one.After].map((side) => loadSide(side.DocNum, { longest: LARGE }, signal))),
    `${one.Before.DocNum} ${one.After.DocNum}`,
  );
  if (files.is === "waiting") return <Loading />;
  const [before, after] = files.is === "here" ? files.value : [];
  if (!before || !after)
    return (
      <Failed title="The pictures can't be shown" request={undefined} onRetry={files.again}>
        <p>{files.is === "failed" ? wordsFor(files.error) : ""}</p>
      </Failed>
    );
  return (
    <Addressed before={before} after={after}>
      {children}
    </Addressed>
  );
}
function Addressed({
  before,
  after,
  children,
}: {
  before: Blob;
  after: Blob;
  children: (pictures: Pictures) => ReactNode;
}) {
  const [Before, After] = [useAddress(before), useAddress(after)];
  return Before && After ? children({ Before, After }) : <Loading />;
}

const shapes = [
  { value: "free", text: "Free" },
  { value: "1.3333", text: "4:3" },
  { value: "1.5", text: "3:2" },
  { value: "1", text: "1:1" },
  { value: "1.7778", text: "16:9" },
  { value: "0.75", text: "3:4" },
] as const;

const looks = [
  { value: "half", text: "Half and half" },
  { value: "over", text: "On top of each other" },
  { value: "patient", text: "As the patient sees it" },
] as const;

function Work({ patNum, shares, people, onClose, one, pictures }: Around & { one: Comparison; pictures: Pictures }) {
  const rights = useRights();
  const tell = useTell();
  const { save, isSaving } = useSaveShares(patNum);
  const [work, act] = useReducer(step, one, (from) => begin(draftOf(from)));
  const { now: draft } = work;
  const [look, setLook] = useState<Look | "patient">("half");
  const [target, setTarget] = useState<Target>("Before");
  const [mix, setMix] = useState(50);
  const [fixed, setFixed] = useState<(typeof shapes)[number]["value"]>("free");
  const [hasLines, setLines] = useState(false);
  const [isMarking, setMarking] = useState(false);
  const [isLiningUp, setLiningUp] = useState(false);
  /** Of the last lining up by the server. */
  const [closer, setCloser] = useState(one.Closer);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [tells, setTells] = useState(true);

  const isChanged = draft !== work.before[0] && work.before.length > 0;
  useUnsaved(isChanged);
  useKeys([
    { keys: "Ctrl+Z", does: "Undo", run: () => act("undo") },
    { keys: "Ctrl+Y", does: "Redo", run: () => act("redo") },
  ]);

  const live = liveOf(shares.Shares, one);
  const name = people.find((who) => who.PatNum === patNum)?.name ?? `patient #${patNum}`;
  const notice = noticeOf(shares.PortalReaders);
  const canTell = notice !== null && "by" in notice;
  const text = (does: (draft: Draft) => Draft, as: string) => act({ does, as });

  const send = async (items: readonly Item[], said: string, notify: boolean, isLast = true) => {
    setTrouble(null);
    const saved = await save(items, notify);
    if (!saved.ok) return setTrouble(wordsFor(saved.error));
    tell({ kind: "done", text: said });
    if (isLast) onClose();
  };
  const comparison = saveOf(one, draft);
  const share = () =>
    void send(
      [{ Do: "Share", Comparison: comparison, Caption: comparison.Caption ?? null }],
      live ? `Saved. ${name} sees it so now.` : `Shared with ${name}.`,
      canTell && tells,
    );

  /** What the server makes of the marks, or of the two pictures alone, comes as one step that can be undone. */
  const lineUp = async (marks?: { before: readonly Mark[]; after: readonly Mark[] }) => {
    setTrouble(null);
    setLiningUp(true);
    try {
      const ComparePoints = marks?.before.flatMap(({ x, y }, at) => {
        const other = marks.after[at] as Mark;
        return [x, y, other.x, other.y];
      });
      const made = await readComparison(patNum, {
        CompareDocNums: [draft.Before.DocNum, draft.After.DocNum],
        ...(ComparePoints && { ComparePoints }),
      });
      if (!made) return setTrouble("One of the two pictures is gone.");
      act({
        does: (was) => ({
          ...reset({ ...was, StartAt: made.StartAt }, made),
          LinedUpBy: marks ? "Points" : "Server",
        }),
      });
      setCloser(made.Closer);
      setFixed("free");
      setMarking(false);
      if (!made.IsSure) setTrouble(`Not sure that they lie right. ${made.Reason ? reasons[made.Reason] : ""}`.trim());
    } catch (error) {
      setTrouble(wordsFor(error));
    } finally {
      setLiningUp(false);
    }
  };

  const names = { Before: draft.Before.Label, After: draft.After.Label };
  const turned = turnOf(target === "After" ? draft.After : draft.Before);
  const width = (target === "After" ? draft.After : draft.Before).Width;
  const first = (target === "After" ? one.After : one.Before).Width;
  const percent = Math.round((first / width) * 100);
  const empty = (["Before", "After"] as const).filter((side) => draft[side].Unfilled > 0);

  if (isMarking)
    return (
      <div className={styles.card}>
        {trouble && <Bar kind="warning">{trouble}</Bar>}
        <Points
          {...{ names, pictures }}
          isBusy={isLiningUp}
          onDone={(before, after) => void lineUp({ before, after })}
          onCancel={() => setMarking(false)}
        />
      </div>
    );

  return (
    <div className={styles.page}>
      <div className={styles.card}>
        <div className={styles.tools}>
          <Segments label="How the two are shown" value={look} segments={looks} onChange={setLook} />
          {look !== "patient" && (
            <Button kind="subtle" pressed={hasLines} onPress={() => setLines(!hasLines)}>
              Lines
            </Button>
          )}
          <Button
            kind="subtle"
            why={work.before.length === 0 ? "Nothing to undo." : undefined}
            onPress={() => act("undo")}
          >
            Undo
          </Button>
          <Button
            kind="subtle"
            why={work.after.length === 0 ? "Nothing to redo." : undefined}
            onPress={() => act("redo")}
          >
            Redo
          </Button>
          <Button kind="subtle" onPress={() => act({ does: (was) => reset(was, one) })}>
            Reset
          </Button>
          {closer && (
            <Button
              kind="subtle"
              onPress={() => {
                setFixed("free");
                act({ does: (was) => framed(was, one, closer) });
              }}
            >
              Closer
            </Button>
          )}
        </div>
        {look === "patient" ? (
          <div className={styles.dark}>
            <div className={styles.narrow}>
              <Compare
                comparison={{ ...one, ...draft }}
                onStart={(StartAt) => text((was) => ({ ...was, StartAt }), "start")}
              />
            </div>
          </div>
        ) : (
          <>
            <Stage
              {...{ draft, act, target, look, mix, hasLines, pictures }}
              shape={fixed === "free" ? null : Number(fixed)}
            />
            <div className={styles.under}>
              {look === "half" ? (
                <Slider
                  name={`Between ${names.Before} and ${names.After}`}
                  low={0}
                  high={100}
                  step={1}
                  value={draft.StartAt}
                  text={`${draft.StartAt} %`}
                  isFixed={false}
                  onValue={(StartAt) => text((was) => ({ ...was, StartAt }), "start")}
                />
              ) : (
                <Slider
                  name={`${names.After} over ${names.Before}`}
                  low={0}
                  high={100}
                  step={1}
                  value={mix}
                  text={`${mix} %`}
                  isFixed={false}
                  onValue={setMix}
                />
              )}
            </div>
          </>
        )}
        {empty.length > 0 && (
          <Bar kind="warning" isFlat>
            {empty.map((side) => names[side]).join(" and ")} {empty.length > 1 ? "don't" : "doesn't"} fill the frame.
            Zoom in, move it, or make the frame smaller.
          </Bar>
        )}
        {one.Reason && draft.LinedUpBy === "Server" && (
          <Bar kind="warning" isFlat actions={<Button onPress={() => setMarking(true)}>Match points</Button>}>
            Not sure that they lie right. {reasons[one.Reason]}
          </Bar>
        )}
      </div>

      <section className={styles.card} aria-label="Before and after">
        <div className={styles.side}>
          {trouble && (
            <Bar kind="danger" onClose={() => setTrouble(null)}>
              {trouble}
            </Bar>
          )}
          <p>
            {live ? (
              <>
                <strong>Shared with {name}.</strong> <Looks all={[live]} />
              </>
            ) : (
              whoSees(shares.PortalReaders, people, patNum)
            )}
          </p>
          <Button kind="primary" {...mayShare(rights, shares)} busy={isSaving} onPress={share}>
            {live ? `Save, and show it to ${name} so` : `Share with ${name}`}
          </Button>
          {canTell && !live && (
            <CheckField label={`Tell the patient ${notice.by}`} checked={tells} onChange={setTells} />
          )}
          <div className={styles.buttons}>
            {live && (
              <Button
                {...mayStop(rights)}
                busy={isSaving}
                onPress={() =>
                  void send(
                    [{ Do: "Stop", ShareNum: live.ShareNum }],
                    "No longer shared. The patient doesn't see it any more.",
                    false,
                    false,
                  )
                }
              >
                Stop sharing
              </Button>
            )}
            <Button
              {...mayMake(rights)}
              busy={isSaving}
              onPress={() => void send([{ Do: "SaveComparison", Comparison: comparison }], "Saved.", false)}
            >
              {live ? "Save only" : "Save without sharing"}
            </Button>
            <Button kind="subtle" onPress={onClose}>
              Back
            </Button>
          </div>

          {look !== "patient" && (
            <>
              <span className={styles.small}>Move, zoom, turn, flip</span>
              <Segments
                label="What is moved"
                value={target}
                segments={[
                  { value: "Before", text: names.Before },
                  { value: "After", text: names.After },
                  { value: "both", text: "Both" },
                ]}
                onChange={setTarget}
              />
              <Slider
                name="Zoom"
                low={25}
                high={400}
                step={1}
                value={percent}
                text={`${percent} %`}
                isFixed={false}
                onValue={(next) => text((was) => zoom(was, target, next / percent), "zoom")}
              />
              <Slider
                name="Turn"
                low={-45}
                high={45}
                step={0.1}
                value={Number(turned.toFixed(1))}
                text={`${turned.toFixed(1)}°`}
                isFixed={false}
                onValue={(next) => text((was) => turn(was, target, next - turned), "turn")}
              />
              <div className={styles.buttons}>
                {(
                  [
                    ["Left", "left", -1, 0],
                    ["Right", "right", 1, 0],
                    ["Up", "up", 0, -1],
                    ["Down", "down", 0, 1],
                  ] as const
                ).map(([word, icon, u, v]) => (
                  <Button
                    key={word}
                    icon={icon}
                    iconOnly
                    onPress={() => text((was) => move(was, target, u * 0.005, v * 0.005), "buttons")}
                  >
                    {`Move ${word.toLowerCase()}`}
                  </Button>
                ))}
                <Button onPress={() => act({ does: (was) => flip(was, target) })}>Flip</Button>
                <Button onPress={() => act({ does: swap })}>Swap</Button>
              </div>
              <span className={styles.small}>Shape of the frame</span>
              <Segments
                label="Shape of the frame"
                most={6}
                value={fixed}
                segments={shapes}
                onChange={(next) => {
                  setFixed(next);
                  if (next !== "free") act({ does: (was) => shape(was, Number(next)) });
                }}
              />
              <div className={styles.buttons}>
                <Button onPress={() => setMarking(true)}>Match points</Button>
                <Button busy={isLiningUp} onPress={() => void lineUp()}>
                  Line up again
                </Button>
              </div>
            </>
          )}

          <TextField
            label="Title"
            value={draft.Title}
            maxLength={100}
            onChange={(Title) => text((was) => ({ ...was, Title }), "title")}
          />
          <div className={styles.labels}>
            {(["Before", "After"] as const).map((side) => (
              <TextField
                key={side}
                label={side === "Before" ? "Left" : "Right"}
                value={draft[side].Label}
                maxLength={30}
                onChange={(Label) => text((was) => ({ ...was, [side]: { ...was[side], Label } }), `label ${side}`)}
              />
            ))}
          </div>
          <CheckField
            label="Show the dates"
            checked={draft.ShowsDates}
            onChange={(ShowsDates) => act({ does: (was) => ({ ...was, ShowsDates }) })}
          />
          <NoteField
            label="Words for the patient"
            rows={2}
            value={draft.Caption}
            onChange={(Caption) => text((was) => ({ ...was, Caption: Caption.slice(0, 500) }), "words")}
          />
          <p className={styles.small}>
            Colors as the camera took them, nothing touched up. The two images themselves stay as they are.
          </p>
        </div>
      </section>
    </div>
  );
}
