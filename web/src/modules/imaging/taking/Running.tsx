// SPDX-License-Identifier: AGPL-3.0-or-later
// A series under way. Everything that is shown about the sensor is the helper's word; what somebody presses is an order, and the next word says
// what became of it.
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SeriesOf } from "../../../api/helper";
import type { Schemas } from "../../../api/types";
import { useApi } from "../../../app/data";
import { useTell } from "../../../app/notice";
import type { PatientRow } from "../../../app/patient";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { PageHead } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { Mark } from "../../../ui/Mark";
import { Empty, Loading, Unread } from "../../../ui/States";
import { wantAdjust } from "../adjustFirst";
import type { Lists } from "../categories";
import { lieChange, lieOf, rotate } from "../changes/lie";
import { imageIn } from "../changes/mounts";
import { toEdit, toRetake } from "../changes/rights";
import { numberingOf, teethWords } from "../teeth";
import { AlwaysRotate, type MadeOf } from "./AlwaysRotate";
import { Extras, extraIn, extrasOf } from "./Extras";
import { HandedOver } from "./HandedOver";
import { Large, useSingle } from "./Large";
import { MountNow } from "./MountNow";
import { isForExtra, only, skip, takeLast, takeNext } from "./order";
import { Singles } from "./Singles";
import { StateCard } from "./StateCard";
import { type SlotNow, slotsNow, teethOf } from "./slots";
import { type Sound, sound } from "./sound";
import styles from "./Taking.module.css";
import { TeethBefore } from "./TeethBefore";
import { isEnded, isPart } from "./told";
import { useEmptyMount } from "./useEmptyMount";
import { useRetakes } from "./useRetakes";
import { useSeries } from "./useSeries";
import { useTeeth } from "./useTeeth";
import { Whose } from "./Whose";
import { incompleteWords, saidOf, type Way, whyNotNow } from "./words";

interface RunningProps {
  series: string;
  of: SeriesOf;
  /** Undefined: the mount was there before, or the page was opened anew. */
  madeOf: MadeOf | undefined;
  patient: PatientRow | undefined;
  lists: Lists;
  /** "Dr. Example · Sensor in Room 2" */
  about: readonly string[];
  /** Back to the start. */
  onOver: () => void;
}

const orders = new Set(["Opening", "Ready", "Receiving", "Storing", "AllTaken"]);

export function Running({ series, of, madeOf, patient, lists, about, onOver }: RunningProps) {
  const { PatNum, MountNum } = of;
  const memory = useQueryClient();
  const router = useRouter();
  const ask = useAsk();
  const tell = useTell();
  const { missing } = useRights();
  const inputs = useMemo(() => ({ Path: { MountNum: MountNum ?? 0 } }), [MountNum]);
  const answer = useApi("getMountView", inputs, { isOn: MountNum !== null, shown: { PatNums: [PatNum] } });
  const view = answer.data?.data.Mount.PatNum === PatNum ? answer.data.data : undefined;
  const { save: saveDocument, isSaving: isTurning } = useSave("updateDocument");

  /** A slot by its number, or an extra by the key of its image. */
  const [chosen, setChosen] = useState<number | string | null>(null);
  const onSound = useCallback((which: Sound) => {
    sound(which);
    // The newest one shows again, whatever somebody has looked at since.
    setChosen(null);
  }, []);
  const now = useSeries(series, onSound);
  const { told, press, isBusy, trouble } = now;
  const latest = useRef(told);
  latest.current = told;
  const slots = useMemo(() => (view ? slotsNow(view, told) : []), [view, told]);
  const state = told.isNow && told.now?.Is === "State" ? told.now : null;
  const isOver = isEnded(told.now);

  const isMountGone = useEmptyMount(PatNum, madeOf ? MountNum : null, told, view);

  // What was filed is in the mount, but not yet on the screen.
  const unread = told.images.some(
    (one) => one.State === "Filed" && view && !view.Documents.some(({ Document }) => Document.DocNum === one.DocNum),
  );
  const filed = told.images.filter(({ State }) => State === "Filed").length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: once for each image that was filed
  useEffect(() => {
    if (unread) void memory.invalidateQueries({ queryKey: ["getMountView", inputs], exact: true });
  }, [filed, unread]);

  const teeth = useTeeth(series, told);
  const inWords = (stored: string) => teethWords(stored, lists.toothNumbers);
  const isRunning = !isOver;
  useBlocker({
    disabled: !isRunning,
    enableBeforeUnload: isRunning,
    shouldBlockFn: async () =>
      !(await ask({
        title: "Leave while X-rays are taken?",
        text: "The series ends half a minute later, if no other page shows it. What was taken is kept and filed.",
        yes: "Leave",
        no: "Stay",
        isCareful: true,
      })),
  });

  const retakes = useRetakes({ view, inputs, slots, told, latest, press });
  const whyNot = whyNotNow(told);
  const whyNoOrder =
    whyNot ?? (state && !orders.has(state.State) ? "First decide what is to be done now, at the right." : undefined);

  const stateSlot = told.now?.Is === "State" ? told.now.Slot : null;
  const own = slots.find((one) => one.number === stateSlot?.MountItemNum);
  const extras = MountNum === null ? [] : extrasOf(told.images);
  const isDone = (number: number) => slots.find((one) => one.number === number)?.is !== "empty";
  const nextExtra =
    state && view && isForExtra(state, isDone) ? Math.max(0, ...extras.map(({ Extra }) => Extra ?? 0)) + 1 : null;
  const left = slots.filter(({ is }) => is === "empty").map(({ order }) => order);
  const said = saidOf(told, {
    slot: stateSlot?.Number ?? null,
    of: of.Slots.length,
    isFilled: own?.is === "filled",
    extra: nextExtra === null ? null : { number: nextExtra, left },
  });

  const isEmpty = (number: number) => slots.find((one) => one.number === number)?.is === "empty";
  const onWay = (does: Way) => {
    if (state?.State !== "Failed") return;
    const again = { does: "again", given: { How: does } } as const;
    // Somebody has brought the image into the slot meanwhile: then it isn't due again, and nobody is exposed twice for it.
    const isFilled = does === "GoOn" && state.Why !== "NotStored" && own?.is === "filled";
    void (isFilled ? press(only(state, isEmpty), again) : press(again));
  };
  const onSlot = async (slot: SlotNow) => {
    if (slot.is === "filled") return setChosen(slot.number);
    if (slot.isNext || (slot.after === 1 && !whyNoOrder)) return;
    const why =
      slot.is === "coming"
        ? `The image of slot ${slot.order} is on its way into the chart.`
        : slot.is === "waits"
          ? `An image for slot ${slot.order} waits under Unassigned Captures. Look at it first.`
          : isBusy
            ? "Wait a moment: the helper hasn't answered yet."
            : (whyNoOrder ?? missing("ImageCreate").needs);
    if (why || !state) return tell({ kind: "warning", text: why ? [why].flat().join(" ") : "Wait a moment." });
    if (slot.isHeld) {
      const isYes = await ask({
        title: `Expose slot ${slot.order} again?`,
        text: "The sensor's software may still hold an image for it. Look there first: another exposure may not be needed.",
        yes: "Take it again",
        isCareful: true,
      });
      if (!isYes) return;
    }
    const { now: last, isNow } = latest.current;
    if (isNow && last?.Is === "State") void press(takeNext(last, slot.number));
  };

  // Also once the series is over: until it lies there no more, or somebody leaves the page.
  const incomplete = told.images.filter(
    (one) => isPart(one) && (slots.find(({ number }) => number === one.Slot?.MountItemNum)?.isPart ?? true),
  );
  const isAllDone = state?.State === "AllTaken" || nextExtra !== null;
  const onRetake = async (slot: SlotNow) => {
    const there = view && image && imageIn(view, image.Document.DocNum ?? 0);
    if (!there) return;
    const may =
      !slot.isPart ||
      (await ask({
        title: `Retake slot ${slot.order}?`,
        text: "Its image is incomplete, and may do as it is. Has the dentist looked at it?",
        yes: "Retake",
        isCareful: true,
      }));
    if (may) void retakes.retake(slot, there);
  };

  // The image that shows large: what somebody has chosen, or the newest.
  const lastLine = told.images.at(-1);
  const single = useSingle(PatNum, MountNum === null && lastLine?.State === "Filed" ? lastLine.DocNum : null);
  const shownSlot = slots.find((one) => one.number === (chosen ?? lastLine?.Slot?.MountItemNum));
  const shownExtra = extras.find((one) => one.Image === (chosen ?? lastLine?.Image));
  const inMount = shownExtra && view ? extraIn(view, shownExtra) : shownSlot?.image;
  const image = MountNum === null ? single : (inMount ?? null);
  const shownLine =
    MountNum === null
      ? lastLine
      : (shownExtra ?? incomplete.find((one) => one.Slot?.MountItemNum === shownSlot?.number));
  const filedWords = shownExtra ? "Filed beside the mount." : "Filed.";
  const isFiledNow = image !== null;
  const aboutImage = isFiledNow
    ? shownLine && isPart(shownLine)
      ? `${filedWords} ${incompleteWords(shownLine).words}`
      : filedWords.slice(0, -1)
    : lastLine && (lastLine.State === "Waits" || shownSlot?.is === "waits")
      ? "It waits under Unassigned Captures: a person must look at it first"
      : lastLine && shownSlot?.is !== "empty"
        ? "Saved on this computer. Filing"
        : "The last image shows here.";

  const turn = async () => {
    if (!image) return;
    const made = rotate(lieOf(image.Document), "RotateRight", MountNum !== null);
    if ("why" in made) return tell({ kind: "warning", text: made.why });
    const body = lieChange(lieOf(image.Document), made.to, made.reason);
    if (!body) return;
    const DocNum = image.Document.DocNum ?? 0;
    const screens =
      MountNum === null
        ? [{ name: "getDocumentView" as const, inputs: { Path: { DocNum } } }]
        : [{ name: "getMountView" as const, inputs }];
    const saved = await saveDocument({ Path: { DocNum }, Body: body }, { etag: image.ETag, screens });
    if (!saved.ok) {
      const { title, text } = troubleOf(saved.error);
      tell({ kind: "warning", text: `${title}. ${text}` });
      void memory.invalidateQueries({ queryKey: [screens[0]?.name, screens[0]?.inputs], exact: true });
    }
  };

  const taken = slots.filter(({ is }) => is !== "empty").length;
  const next = slots.find(({ isNext }) => isNext);
  const queue = slots.filter(({ after }) => after !== null).sort((a, b) => (a.after ?? 0) - (b.after ?? 0));
  const skipped = slots.filter(({ is, isHeld }) => is === "empty" && !isHeld).map(({ number }) => number);
  const filledInQueue = queue.filter(({ is }) => is !== "empty");
  const nextTeeth = next ? inWords(teethOf(next)) : MountNum === null && !isOver && inWords(teeth.kept);
  const waiting = told.images.filter(({ State, Slot }) => {
    const at = slots.find((one) => one.number === Slot?.MountItemNum);
    return State === "Waits" && at?.is !== "filled";
  });
  const filing = told.images.filter(({ State }) => State === "Arrived").length;
  const isHandedOver = state?.State === "Failed" && state.Why === "HandedOver";
  const canSkip = state?.State === "Ready" || state?.State === "Opening";

  const actions = isOver ? (
    <>
      <Button kind="primary" onPress={onOver}>
        Back to the start
      </Button>
      {MountNum !== null && !isMountGone && (
        <Button
          onPress={() => {
            if (view?.Mount.AdjModeAfterSeries && told.images.length > 0) wantAdjust(MountNum);
            router.history.push(`/patients/${PatNum}/images?mount=${MountNum}`);
          }}
        >
          Open the mount
        </Button>
      )}
    </>
  ) : (
    <>
      {state && isAllDone && skipped.length > 0 && (
        <Button busy={isBusy} onPress={() => void press(takeLast(state, skipped))}>
          {skipped.length === 1 ? "Take the empty slot" : `Take the ${skipped.length} empty slots`}
        </Button>
      )}
      {state && orders.has(state.State) && filledInQueue.length > 0 && (
        <Button busy={isBusy} onPress={() => void press(only(state, isEmpty))}>
          {`Leave out ${slotWords(filledInQueue)}: taken already`}
        </Button>
      )}
    </>
  );

  return (
    <div className={styles.page}>
      <PageHead title="X-ray Capture" about={[view?.Mount.Description, ...about].filter(Boolean).join(" · ")} />
      <div className={styles.both}>
        <div className={styles.main}>
          {isHandedOver && (
            <HandedOver
              waiting={told.images.filter(({ State }) => State === "Waits").map(({ Image }) => Image)}
              slot={own ? { number: own.order, isFilled: own.is === "filled" } : null}
              category={of.DocCategory}
              name={patient ? `${patient.FName} ${patient.LName}` : "this patient"}
            />
          )}
          {MountNum === null ? (
            <div className={styles.oneByOne}>
              {!isOver && <TeethBefore teeth={teeth} numbering={numberingOf(lists.toothNumbers)} inWords={inWords} />}
              <Singles patNum={PatNum} images={told.images} teethWords={inWords} />
            </div>
          ) : isMountGone ? (
            <Empty title="No X-ray was taken">
              <p>So the mount that was made for it was removed again.</p>
            </Empty>
          ) : view ? (
            <MountNow
              view={view}
              slots={slots}
              chosen={image ? (shownSlot?.number ?? null) : null}
              onPress={(slot) => void onSlot(slot)}
              retakes={retakes.slots}
              teethWords={inWords}
            >
              <Extras
                view={view}
                extras={extras}
                chosen={image ? (shownExtra?.Image ?? null) : null}
                onPress={setChosen}
                next={nextExtra}
              />
            </MountNow>
          ) : (
            <div className={styles.stage}>
              {answer.isError ? (
                <Unread onRetry={() => void answer.refetch()}>The mount couldn't be read. The series goes on.</Unread>
              ) : (
                <Loading>Loading the mount</Loading>
              )}
            </div>
          )}
          <div className={styles.foot}>
            <Whose patient={patient} patNum={PatNum} />
            <p className={styles.count} role="status">
              {MountNum === null ? `${told.images.length} taken` : `${taken} of ${slots.length} taken`}
              {extras.length > 0 && `, ${extras.length === 1 ? "1 extra" : `${extras.length} extras`} beside the mount`}
              {filing > 0 && `, ${filing} on the way into the chart`}
            </p>
            <div className={styles.buttons}>
              {MountNum !== null && (
                <Button
                  busy={isBusy}
                  why={whyNot ?? (canSkip && nextExtra === null ? undefined : "No slot is waited for now.")}
                  onPress={() => state && void press(skip(state))}
                >
                  Skip
                </Button>
              )}
              <Button
                busy={isBusy}
                why={whyNot}
                {...(isAllDone && skipped.length === 0 && { kind: "primary" as const })}
                onPress={() => void press({ does: "stop" })}
              >
                End
              </Button>
            </div>
          </div>
        </div>
        <div className={styles.side}>
          <StateCard said={said} trouble={trouble} isBusy={isBusy} onWay={onWay} patNum={PatNum} actions={actions}>
            {incomplete.map((one) => {
              const { first, words } = incompleteWords(one);
              return (
                <Bar key={one.Image} kind="danger">
                  <strong>{first}</strong> {words}
                </Bar>
              );
            })}
            {next?.is === "filled" && state?.State === "Ready" && (
              <p>
                <strong>{`Slot ${next.order} has an image already.`}</strong> Press Skip, unless it is to be taken a
                second time.
              </p>
            )}
            {nextTeeth && <p>{nextTeeth}</p>}
            {(next || queue.length > 0 || retakes.open.length > 0) && (
              <div className={styles.marks}>
                {next && <Mark kind="accent">{`Next image: ${next.order}`}</Mark>}
                {queue[0] && (
                  <Mark>{`Then: ${queue
                    .map(({ order }) => order)
                    .slice(0, 3)
                    .join(", ")}${queue.length > 3 ? " ..." : ""}`}</Mark>
                )}
              </div>
            )}
            {retakes.open.map(({ slot, isOrdered }) => (
              <div key={slot.number} className={styles.retake}>
                <Mark kind="attention">
                  {isOrdered ? `Retake: ${slot.order}` : `Retake ${slot.order}: not ordered`}
                </Mark>
                <Button
                  kind="link"
                  busy={isBusy || retakes.isSaving}
                  {...(slot.isNext && { why: "It is being taken now. Skip it first." })}
                  onPress={() => void retakes.takeBack(slot)}
                >
                  {`Put the image of slot ${slot.order} back`}
                </Button>
              </div>
            ))}
            {retakes.open.length > 0 && <p className={styles.quiet}>A retake is a second exposure.</p>}
            {told.images.map(
              (one, at) =>
                one.State === "Waits" &&
                one.ToothNumbers && (
                  <p key={one.Image} className={styles.quiet}>
                    {`Image ${at + 1} waits for a person. It is filed with its teeth if that is done before you sign out. ${inWords(one.ToothNumbers)}.`}
                  </p>
                ),
            )}
            {!isHandedOver &&
              waiting.map(({ Image, Slot, Extra }) => (
                <p key={Image}>
                  {Slot
                    ? `An image for slot ${Slot.Number} waits under Unassigned Captures.`
                    : `${Extra ? `Extra ${Extra}` : "An image"} waits under Unassigned Captures.`}
                </p>
              ))}
            {state?.IsTestDue && (
              <p className={styles.quiet}>
                The sensor's software has changed since the last test image. Test it when there is time.
              </p>
            )}
            {of.Why8Bits && <p className={styles.quiet}>{`Images are taken with 8 bits: ${of.Why8Bits}`}</p>}
          </StateCard>
          <Large
            name={shownExtra ? `Extra ${shownExtra.Extra}` : shownSlot ? `Slot ${shownSlot.order}` : "Last image"}
            about={aboutImage}
            image={image}
          >
            {image && (
              <div className={styles.buttons}>
                <Button busy={isTurning} {...toEdit(missing, image.Document)} onPress={() => void turn()}>
                  Rotate
                </Button>
                {shownSlot && view && (
                  <Button
                    busy={isBusy || retakes.isSaving}
                    {...(whyNoOrder
                      ? { why: whyNoOrder }
                      : toRetake(missing, view.Mount, image.Document as Schemas["Document"]))}
                    onPress={() => void onRetake(shownSlot)}
                  >
                    Retake
                  </Button>
                )}
                {shownSlot && madeOf && MountNum !== null && isRunning && (
                  <AlwaysRotate series={series} slot={shownSlot} madeOf={madeOf} mountNum={MountNum} />
                )}
              </div>
            )}
          </Large>
        </div>
      </div>
    </div>
  );
}

const slotWords = (slots: readonly SlotNow[]) =>
  `slot${slots.length === 1 ? "" : "s"} ${new Intl.ListFormat("en-US").format(slots.map(({ order }) => String(order)))}`;
