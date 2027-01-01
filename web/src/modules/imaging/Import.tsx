// SPDX-License-Identifier: AGPL-3.0-or-later
// The panel in which files go among a patient's images: each has a line of its own (docs/pages/image-import.md).
import { useSyncExternalStore } from "react";
import { useSidePanel } from "../../app/panel";
import { troubleOf } from "../../app/problems";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { useAsk } from "../../ui/Dialog";
import { shortDate } from "../../ui/dates";
import { Status } from "../../ui/Mark";
import { Panel } from "../../ui/Panel";
import { PickField } from "../../ui/PickField";
import { Failed, Loading } from "../../ui/States";
import { NO_ANSWER } from "./bring";
import type { Definition } from "./categories";
import styles from "./Import.module.css";
import { sizeWords } from "./Item";
import type { Checked } from "./incoming";
import { useIsShown } from "./useBeside";
import { type Batch, type FileState, filesWords, good, isOnWay, isToRetry } from "./useImport";
import { useWho } from "./who";

export function ImportPanel({
  patNum,
  batch,
  categories,
  onInfo,
}: {
  patNum: number;
  batch: Batch;
  /** Where else they can go, as long as none is on its way. */
  categories: readonly Definition[];
  /** Opens the details of one that is there, over this panel. */
  onInfo: (docNum: number) => void;
}) {
  const { close } = useSidePanel();
  const ask = useAsk();
  const who = useWho(patNum);
  useIsShown(batch);
  const now = useSyncExternalStore(batch.subscribe, batch.shown);
  if (now.is !== "read") {
    const trouble = now.is === "unread" ? troubleOf(now.error) : null;
    return (
      <Panel title="Import" about={`For ${who}.`} onClose={close}>
        {trouble ? (
          <Failed title={trouble.title} request={trouble.request} onRetry={batch.read}>
            <p>Nothing was imported. {trouble.text}</p>
          </Failed>
        ) : (
          <Loading />
        )}
      </Panel>
    );
  }

  const { files, states, category, store, why } = now;
  const { mount } = batch;
  const toGo = good(files);
  const isBegun = states.some(({ is }) => is !== "here");
  const isToChoose = !isBegun && !batch.isAtOnce && toGo.length > 0;
  const again = states.flatMap((one, at) => (isToRetry(one) ? [at] : []));
  const count = (is: FileState["is"]) => states.filter((one) => one.is === is).length;

  const leave = async () => {
    const left = states.filter((one) => isOnWay(one) || isToRetry(one)).length;
    const text = [
      `${filesWords(left)} ${left === 1 ? "isn't" : "aren't"} there yet.`,
      count("going") > 0 && "The one that is on its way still comes to its end.",
      count("there") > 0 && "What is there stays.",
      "Nothing else is sent, and nothing is kept here.",
    ];
    const question = {
      title: "Stop importing?",
      text: text.filter(Boolean).join(" "),
      yes: "Stop importing",
      no: "Stay",
    };
    if (left === 0 || (await ask(question))) close();
  };
  const takeBack = async (at: number) => {
    const name = files[at]?.file.name;
    const text = `It is deleted from the images of ${who}, and its file with it. The one on this computer stays.`;
    if (await ask({ title: `Take "${name}" back?`, text, yes: "Take back", no: "Keep it", isDanger: true }))
      await batch.takeBack(at);
  };

  const where = mount
    ? `Into "${mount.name}", one in each free slot.`
    : category
      ? `Into "${category.ItemName}".`
      : "Into no category.";
  const progress = [
    `${count("there")} of ${toGo.length} ${toGo.length === 1 ? "is" : "are"} there`,
    count("failed") > 0 && `${count("failed")} failed`,
    count("taken") > 0 && `${count("taken")} taken back`,
  ];
  return (
    <Panel
      title="Import"
      about={`For ${who}. ${where}`}
      onClose={() => void leave()}
      message={
        why ? (
          <Bar kind="danger">{why}</Bar>
        ) : (
          store.isAway &&
          !isBegun && <Bar kind="warning">The server didn't reach the practice's files when it last looked.</Bar>
        )
      }
      buttons={
        isToChoose ? (
          <>
            <Button kind="primary" why={why} onPress={() => batch.send(toGo)}>
              {`Import ${filesWords(toGo.length)}`}
            </Button>
            <Button onPress={close}>Cancel</Button>
          </>
        ) : (
          again.length > 1 && (
            <Button onPress={() => batch.send(again)}>{`Try the ${again.length} that failed again`}</Button>
          )
        )
      }
    >
      {isToChoose && (
        <PickField
          label="Category"
          value={category?.DefNum ?? null}
          choices={categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))}
          onChange={(number) => {
            const to = categories.find(({ DefNum }) => DefNum === number);
            if (to) batch.setCategory(to);
          }}
        />
      )}
      {/* Always there, so that what comes into it is read out. */}
      <p className={styles.count} role="status">
        {isBegun && progress.filter(Boolean).join(", ")}
      </p>
      <ul className={styles.files}>
        {files.map((one, at) => (
          <FileLine
            // biome-ignore lint/suspicious/noArrayIndexKey: the lines stay as they are, and two may have the same name
            key={at}
            one={one}
            state={states[at] ?? { is: "here" }}
            slot={why ? undefined : batch.slotOf(at)}
            onAgain={() => batch.send([at])}
            onInfo={onInfo}
            onTakeBack={() => void takeBack(at)}
          />
        ))}
      </ul>
    </Panel>
  );
}

const words: Record<FileState["is"], readonly [string, "plain" | "accent" | "good" | "danger"] | null> = {
  here: null,
  waiting: ["Waiting", "plain"],
  going: ["On its way", "accent"],
  there: ["There", "good"],
  failed: ["Failed", "danger"],
  taken: ["Taken back", "plain"],
};

function FileLine({
  one: { file, kind, date, fault },
  state,
  slot,
  onAgain,
  onInfo,
  onTakeBack,
}: {
  one: Checked;
  state: FileState;
  slot: number | undefined;
  onAgain: () => void;
  onInfo: (docNum: number) => void;
  onTakeBack: () => void;
}) {
  const doubt = state.is === "failed" ? state.doubt : undefined;
  const trouble = state.is === "failed" && !doubt ? troubleOf(state.error) : null;
  const status = fault
    ? (["Can't go", "danger"] as const)
    : doubt
      ? (["Not known", "danger"] as const)
      : words[state.is];
  const why =
    fault ??
    (doubt === "unknown"
      ? "Nobody knows whether it is there. Look in the list before you import it again."
      : doubt
        ? NO_ANSWER
        : trouble
          ? [trouble.title, trouble.text].filter(Boolean).join(". ")
          : state.is === "there"
            ? state.wrong
            : undefined);
  const about = [
    kind,
    sizeWords(file.size),
    shortDate(date.slice(0, 10)),
    slot !== undefined && `slot ${slot}`,
    state.is === "there" && `number ${state.docNum}`,
  ];
  return (
    <li>
      <span className={styles.name}>{file.name}</span>
      {status && <Status kind={status[1]}>{status[0]}</Status>}
      <p className={styles.about}>{about.filter(Boolean).join(" · ")}</p>
      {why && <p className={styles.why}>{why}</p>}
      {isToRetry(state) && (
        <span className={styles.acts}>
          <Button aria={{ "aria-label": `Try again: ${file.name}` }} onPress={onAgain}>
            Try again
          </Button>
        </span>
      )}
      {state.is === "there" && (
        <span className={styles.acts}>
          <Button aria={{ "aria-label": `Info: ${file.name}` }} onPress={() => onInfo(state.docNum)}>
            Info
          </Button>
          <Button
            kind="subtle"
            busy={state.isTaking ?? false}
            aria={{ "aria-label": `Take back: ${file.name}` }}
            onPress={onTakeBack}
          >
            Take back
          </Button>
        </span>
      )}
    </li>
  );
}
