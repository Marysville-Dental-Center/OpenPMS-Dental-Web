// SPDX-License-Identifier: AGPL-3.0-or-later
// One view after the other: the earlier picture lies faintly over the live one, and the photo is taken by itself when both lie on each other, or by
// the button. Then one look, and it goes on. The photos go into the chart meanwhile.
import { useRouter } from "@tanstack/react-router";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { serverNow } from "../../../app/clock";
import { Link } from "../../../app/Link";
import { useUnsaved } from "../../../app/panel";
import type { PatientRow } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { shortDate } from "../../../ui/dates";
import { ChoiceField } from "../../../ui/Field";
import { Icon } from "../../../ui/Icon";
import { type KeyBinding, useKeys } from "../../../ui/keys";
import { Failed, Loading } from "../../../ui/States";
import { shownMountText } from "../drawing/masks";
import { useHidden } from "../drawing/useHidden";
import { Slider } from "../Slider";
import { Whose } from "../taking/Whose";
import styles from "./Camera.module.css";
import { compare } from "./comparing";
import { type Camera, redrawn } from "./device";
import type { Entry } from "./filing";
import { mirrored, type Photo } from "./jpeg";
import { type Hint, hintOf, Patience } from "./near";
import { Outline } from "./Outline";
import { Faint, Live, Sheet, Still } from "./Stage";
import { smallOf } from "./small";
import { useCamera } from "./useCamera";
import { useEarlier } from "./useEarlier";
import { useFiling } from "./useFiling";
import { lieOf, type Plan, type Shot } from "./views";

/** So long a photo shows before it goes on by itself, and so long nothing is taken by itself after "Again", in milliseconds. */
const LOOK = 4_000;
const REST = 2_000;
/** Of the earlier picture over the live one, in percent. */
const STRENGTH = 35;

const hints: Record<Hint, string> = {
  bring: "Bring the teeth onto the faint picture",
  closer: "A little closer",
  away: "A little further away",
  move: "Nearly: move a little",
  turn: "Nearly: turn a little",
  hold: "Hold still...",
};
const noKeys: readonly KeyBinding[] = [];
const photos = (count: number) => `${count} ${count === 1 ? "photo" : "photos"}`;

export function Series({
  patNum,
  patient,
  plans,
  first,
}: {
  patNum: number;
  patient: PatientRow | undefined;
  plans: readonly [Plan, ...Plan[]];
  /** Which of them it begins with. */
  first: Plan;
}) {
  const router = useRouter();
  const imaging = `/patients/${patNum}/images`;
  const [plan, setPlan] = useState(first);
  const [at, setAt] = useState(0);
  const [still, setStill] = useState<{ photo: Photo; when: string; about: string } | null>(null);
  /** The views that were taken, by their place in the plan. */
  const [taken, setTaken] = useState<ReadonlySet<number>>(new Set());
  const [from, setFrom] = useState(0);
  const { may } = useRights();
  const { filing, entries } = useFiling(patNum);
  const shot = plan.shots[at];
  const { now, all, choose, tryAgain } = useCamera(shot !== undefined);

  const open = entries.filter(({ state }) => state !== "filed").length + (still ? 1 : 0);
  useUnsaved(open > 0, {
    text: `${open === 1 ? "1 photo isn't" : `${open} photos aren't`} in the chart yet and will be lost.`,
  });

  const goTo = (next: number) => {
    setStill(null);
    setFrom(0);
    setAt(next);
  };
  const accept = () => {
    if (!still || !shot) return;
    filing.add(shot, still.photo, { at: still.when, about: still.about });
    setTaken(new Set(taken).add(at));
    goTo(at + 1);
  };
  const again = () => {
    setStill(null);
    setFrom(performance.now() + REST);
  };
  const begin = (next: Plan) => {
    filing.newSet();
    setPlan(next);
    setTaken(new Set());
    setStill(null);
    setFrom(0);
    setAt(0);
  };

  /** What was just taken and looked at is kept. Who has taken nothing is back in Imaging at once. */
  const close = () => {
    if (still) accept();
    else if (entries.length === 0) router.history.push(imaging);
    setAt(plan.shots.length);
  };
  const refused = (
    <Refused entries={entries} onAgain={(id) => filing.again(id)} onAway={(id) => filing.throwAway(id)} />
  );
  if (!shot)
    return (
      <div className={styles.end}>
        {refused}
        <Done entries={entries} imaging={imaging} onMore={() => begin(plan)} />
      </div>
    );
  return (
    <WholeWindow onClose={close}>
      <div className={styles.about}>
        <Whose patient={patient} patNum={patNum} />
        <div className={styles.choices}>
          {plans.length > 1 && (
            <ChoiceField
              label="What to take"
              value={plan.key}
              choices={plans.map(({ key, name }) => ({ value: key, text: name }))}
              readOnly={still !== null}
              onChange={(key) => {
                const next = plans.find((one) => one.key === key);
                if (next) begin(next);
              }}
            />
          )}
          {all.length > 1 && (
            <ChoiceField
              label="Camera"
              value={now.is === "on" ? now.camera.deviceId : ""}
              choices={all.map(({ id, name }) => ({ value: id, text: name }))}
              readOnly={still !== null}
              onChange={choose}
            />
          )}
        </div>
        <Button onPress={close}>Close</Button>
      </div>
      {refused}
      {still ? (
        <Look key={still.when} shot={shot} photo={still.photo} onAgain={again} onNext={accept} />
      ) : now.is === "on" ? (
        <Taking
          key={`${plan.key} ${at}`}
          {...{ patNum, shot, from }}
          camera={now.camera}
          onTaken={setStill}
          onSkip={() => goTo(at + 1)}
        />
      ) : now.is === "trouble" ? (
        <div className={styles.trouble}>
          <Failed title={now.trouble.title} onRetry={tryAgain}>
            <p>{now.trouble.text}</p>
          </Failed>
        </div>
      ) : (
        <div className={styles.trouble}>
          <Loading>The camera starts. Allow it if the browser asks</Loading>
        </div>
      )}
      <ol className={styles.strip} aria-label="Views">
        {plan.shots.map((one, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two views may have the same name, and their order never changes
          <li key={`${index} ${one.label}`}>
            <button
              type="button"
              aria-current={index === at ? "step" : undefined}
              disabled={still !== null}
              onClick={() => goTo(index)}
            >
              {taken.has(index) && <Icon name="check" />}
              <ViewName shot={one} />
              {taken.has(index) && <span className="only-read">, taken</span>}
            </button>
          </li>
        ))}
      </ol>
      {taken.has(at) && !still ? (
        <p className={styles.way} role="status">
          <ViewName shot={shot} /> {againWords(shot, may("ImageEdit"))}
        </p>
      ) : (
        <Way entries={entries} />
      )}
    </WholeWindow>
  );
}

/** What the practice calls the view. A text of a mount can have the patient's birth date or number in it: who may not see them sees their mask. */
function ViewName({ shot }: { shot: Pick<Shot, "label"> }) {
  return shownMountText(shot.label, useHidden());
}

/** Said as soon as somebody comes back to a view that was taken. */
const againWords = (shot: Shot, mayReplace: boolean): string =>
  shot.slot && mayReplace
    ? "is taken. A new photo takes its place; the one before stays in the mount, beside the slots."
    : `is taken. A new photo ${shot.slot ? "goes into the mount, beside the slots" : "comes beside the one before"}; both stay in the chart.`;

/** The picture needs all the room that a tablet has, and nothing else is to be pressed by mistake meanwhile. */
function WholeWindow({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDialogElement>(null);
  useKeys(noKeys, "closed");
  useLayoutEffect(() => {
    const element = box.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={box}
      className={styles.window}
      aria-label="Take pictures"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {children}
    </dialog>
  );
}

/** The live picture, until there is a photo. */
function Taking({
  patNum,
  shot,
  from,
  camera,
  onTaken,
  onSkip,
}: {
  patNum: number;
  shot: Shot;
  from: number;
  camera: Camera;
  onTaken: (still: { photo: Photo; when: string; about: string }) => void;
  onSkip: () => void;
}) {
  const film = useRef<HTMLVideoElement | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [size, setSize] = useState<readonly [number, number] | null>(null);
  const [isHidden, setHidden] = useState(false);
  const [strength, setStrength] = useState(STRENGTH);
  const [hint, setHint] = useState<Hint | null>(null);
  const [isBusy, setBusy] = useState(false);
  const [hasFailed, setFailed] = useState(false);
  const earlier = useEarlier(shot.earlier?.docNum ?? null, patNum);
  const picture = earlier.is === "there" ? earlier.picture : null;
  const showing = { turn: shot.turn, isFlipped: shot.isMirror };
  const shape = size ? (shot.turn % 180 === 0 ? size[0] / size[1] : size[1] / size[0]) : 4 / 3;
  useFocus(button);

  const isUnderWay = useRef(false);
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const take = async () => {
    if (isUnderWay.current || !film.current?.videoWidth) return;
    isUnderWay.current = true;
    setBusy(true);
    setFailed(false);
    // The moment of the press counts, also where the photo goes into the chart much later.
    const when = new Date(serverNow() ?? Date.now()).toISOString();
    try {
      let photo = await camera.take(film.current);
      if (shot.isAlwaysFlipped && !mirrored(photo.lie).isFlipped) photo = await redrawn(photo);
      const about = `Photo taken in the web app with ${camera.name || "a camera"}, ${photo.width} x ${photo.height}.`;
      if (isHere.current) onTaken({ photo, when, about });
    } catch {
      if (isHere.current) setFailed(true);
    } finally {
      isUnderWay.current = false;
      if (isHere.current) setBusy(false);
    }
  };
  const latest = useRef(take);
  latest.current = take;

  const turn = shot.earlier?.turn ?? 0;
  useEffect(() => {
    if (!picture || !size) return;
    const own = smallOf(picture, shape, { turn, isFlipped: false });
    if (!own) return;
    const patience = new Patience(from);
    const live = () =>
      film.current && !isUnderWay.current
        ? smallOf(film.current, shape, { turn: shot.turn, isFlipped: shot.isMirror })
        : null;
    return compare(own, live, (found, moved) => {
      setHint(hintOf(found));
      if (patience.look(found, moved, performance.now())) void latest.current();
    });
  }, [picture, size, shape, turn, from, shot.turn, shot.isMirror]);

  const words = hasFailed
    ? "No photo came. Press Take now once more."
    : isBusy
      ? "Hold still..."
      : hint
        ? hints[hint]
        : earlier.is === "coming"
          ? "Getting the earlier picture"
          : earlier.is === "failed"
            ? "The earlier picture can't be shown. Press Take now when it looks right."
            : earlier.is === "there"
              ? hints.bring
              : shot.guide
                ? "Bring the teeth onto the outline, then press Take now"
                : "Press Take now when it looks right";

  return (
    <>
      <div className={styles.stage}>
        <Sheet shape={shape} isGood={hint === "hold" || isBusy}>
          <Live
            stream={camera.stream}
            {...{ showing, film }}
            onSize={(width, height) => setSize(width > 0 && height > 0 ? [width, height] : null)}
          />
          {picture && !isHidden && <Faint {...{ picture, turn, strength }} />}
          {!shot.earlier && shot.guide && !isHidden && <Outline guide={shot.guide} />}
        </Sheet>
        <p className={styles.hint} role="status">
          <strong>
            <ViewName shot={shot} />
          </strong>{" "}
          {words}
        </p>
      </div>
      <div className={styles.actions}>
        {picture && (
          <>
            <Button onPress={() => setHidden(!isHidden)}>
              {isHidden ? "Show the earlier picture" : "Hide the earlier picture"}
            </Button>
            {!isHidden && (
              <div className={styles.strength}>
                <Slider
                  name={shot.earlier?.day ? `Earlier picture, ${shortDate(shot.earlier.day)}` : "Earlier picture"}
                  low={10}
                  high={80}
                  step={5}
                  value={strength}
                  text={`${strength}%`}
                  isFixed={false}
                  onValue={setStrength}
                />
              </div>
            )}
          </>
        )}
        <span className={styles.gap} />
        <Button onPress={onSkip}>Skip</Button>
        <Button ref={button} kind="primary" busy={isBusy} onPress={() => void take()}>
          Take now
        </Button>
      </div>
    </>
  );
}

/** One look. Who does nothing goes on to the next. */
function Look({ shot, photo, onAgain, onNext }: { shot: Shot; photo: Photo; onAgain: () => void; onNext: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  useFocus(button);
  const latest = useRef(onNext);
  latest.current = onNext;
  useEffect(() => {
    const timer = setTimeout(() => latest.current(), LOOK);
    return () => clearTimeout(timer);
  }, []);
  // The browser turns a photo itself by its notes, and these are taken out: so it lies here as it is filed.
  const shape = shot.turn % 180 === 0 ? photo.width / photo.height : photo.height / photo.width;
  return (
    <>
      <div className={styles.stage}>
        <Sheet shape={shape}>
          <Still file={photo.file} showing={lieOf(shot, photo)} />
        </Sheet>
        <p className={styles.hint} role="status">
          <strong>
            <ViewName shot={shot} />
          </strong>{" "}
          Taken. It goes on by itself
        </p>
      </div>
      <div className={styles.actions}>
        <span className={styles.size}>
          {photo.width} × {photo.height}
        </span>
        <span className={styles.gap} />
        <Button onPress={onAgain}>Again</Button>
        <Button ref={button} kind="primary" onPress={onNext}>
          Next
        </Button>
      </div>
    </>
  );
}

/** The keyboard is at the one thing to press, unless somebody is at something else. */
function useFocus(button: { current: HTMLButtonElement | null }): void {
  useEffect(() => {
    const now = document.activeElement;
    if (!now || now === document.body || now.tagName === "MAIN" || now.tagName === "DIALOG")
      button.current?.focus({ preventScroll: true });
  }, [button]);
}

const countOf = (entries: readonly Entry[], ...states: Entry["state"][]) =>
  entries.filter(({ state }) => states.includes(state)).length;

/** What is under way. Nobody has to do anything for it. */
function Way({ entries }: { entries: readonly Entry[] }) {
  const [filed, coming] = [countOf(entries, "filed"), countOf(entries, "waits", "sending")];
  const stuck = entries.find(({ state, trouble }) => state === "waits" && trouble);
  return (
    <p className={styles.way} role="status">
      {[filed > 0 && `${photos(filed)} filed`, coming > 0 && `${photos(coming)} on the way`]
        .filter(Boolean)
        .join(" · ")}
      {stuck && ` · No answer from the server. ${stuck.trouble} Stay on this page.`}
    </p>
  );
}

function Refused({
  entries,
  onAgain,
  onAway,
}: {
  entries: readonly Entry[];
  onAgain: (id: string) => void;
  onAway: (id: string) => void;
}) {
  return entries
    .filter(({ state }) => state === "refused")
    .map(({ id, shot, trouble }) => (
      <Bar key={id} kind="danger">
        "<ViewName shot={shot} />" wasn't filed. {trouble}{" "}
        <Button kind="link" onPress={() => onAgain(id)}>
          Try again
        </Button>{" "}
        <Button kind="link" onPress={() => onAway(id)}>
          Throw this photo away
        </Button>
      </Bar>
    ));
}

function Done({ entries, imaging, onMore }: { entries: readonly Entry[]; imaging: string; onMore: () => void }) {
  const [filed, left] = [countOf(entries, "filed"), entries.length - countOf(entries, "filed")];
  const refused = countOf(entries, "refused");
  return (
    <div className={styles.done}>
      <h2>{left > 0 ? "Nearly done" : "Done"}</h2>
      <p role="status">
        {left > refused
          ? `${photos(left - refused)} on the way into the chart. Stay on this page until they are there.`
          : refused > 0
            ? "Above stands what wasn't filed."
            : filed > 0
              ? `${photos(filed)} ${filed === 1 ? "is" : "are"} filed. Nothing else to do.`
              : "No photo was taken."}
      </p>
      {left > refused && <Way entries={entries} />}
      {entries
        .filter(({ isBeside, state }) => isBeside && state === "filed")
        .map(({ id, shot }) => (
          <p key={id}>
            "<ViewName shot={shot} />" is beside the slots of the mount, as another photo is in its slot.
          </p>
        ))}
      <p>
        <Link to={imaging}>Show them in Imaging</Link>
      </p>
      <Button onPress={onMore}>Take more pictures</Button>
    </div>
  );
}
