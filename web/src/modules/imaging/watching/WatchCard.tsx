// SPDX-License-Identifier: AGPL-3.0-or-later
// Import Automatically, above the images: the folder, Start and Stop, and what became of the files (docs/pages/scan.md). After ControlImages.cs
// (panelImportAuto).
import { useEffect, useRef, useState } from "react";
import { prefOf, useLists } from "../../../app/lists";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { type Blocked, Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { remember, remembered } from "../remembered";
import { filesWords } from "../useImport";
import { chooseFolder, type FolderHandle, filesIn, mayEmpty } from "./folder";
import type { Into, Watching } from "./useWatch";
import styles from "./WatchCard.module.css";

export function WatchCard({
  watching: { now, start, stop },
  who,
  into,
  blocked,
  onClose,
}: {
  watching: Watching;
  who: string;
  /** Where files would go now. */
  into: () => Into | undefined;
  blocked: Blocked;
  onClose: () => void;
}) {
  const { lists } = useLists("Prefs");
  const usual = lists ? prefOf(lists.Prefs, "AutoImportFolder").trim() : "";
  const [folder, setFolder] = useState<FolderHandle | null>(() => remembered().folder);
  /** How many lie in it. */
  const [count, setCount] = useState<number | null>(null);
  const [trouble, setTrouble] = useState("");
  const [isStarting, setStarting] = useState(false);
  /** Where they go, since Start. */
  const [goal, setGoal] = useState<Into | null>(null);
  const isRunning = now !== null && now.ended === null;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current?.querySelector("button")?.focus(), []);
  // It gets higher as it begins, and other things may stand above it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: each time that it begins or ends
  useEffect(() => {
    box.current?.scrollIntoView?.({ block: "nearest" });
  }, [isRunning]);

  useEffect(() => {
    if (!folder || isRunning) return;
    let isLeft = false;
    filesIn(folder).then(
      ({ size }) => !isLeft && setCount(size),
      () => !isLeft && setCount(null),
    );
    return () => {
      isLeft = true;
    };
  }, [folder, isRunning]);

  const choose = async () => {
    setTrouble("");
    try {
      const chosen = await chooseFolder();
      if (!chosen) return;
      remember({ folder: chosen });
      setFolder(chosen);
    } catch {
      setTrouble("The browser doesn't give this folder to a page. Choose another one.");
    }
  };
  const begin = async () => {
    const to = into();
    if (!folder || !to) return;
    setTrouble("");
    setStarting(true);
    try {
      if (!(await mayEmpty(folder)))
        return setTrouble(
          "The browser wasn't allowed to change files in this folder, so no image could leave it. Press Start again and allow it.",
        );
      await start(folder, to);
      setGoal(to);
    } catch (error) {
      const { title, text } = troubleOf(error);
      const isGone = error instanceof DOMException;
      setTrouble(isGone ? "This folder can't be read. Is it still there? Choose it again." : `${title}. ${text}`);
    } finally {
      setStarting(false);
    }
  };
  const goalWords = goal && ("mountNum" in goal ? `into the empty slots of "${goal.name}"` : `into "${goal.name}"`);
  const why = !folder
    ? "Choose a folder first."
    : isStarting
      ? "It is starting."
      : into()
        ? undefined
        : "The practice has no image category that isn't hidden.";

  return (
    <div ref={box} className={styles.card}>
      <Card
        title="Import Automatically"
        actions={
          isRunning ? (
            <Button onPress={stop}>Stop</Button>
          ) : (
            <>
              <Button onPress={() => void choose()}>{folder ? "Another folder..." : "Choose folder..."}</Button>
              <Button kind="primary" {...blocked} {...(why && { why })} onPress={() => void begin()}>
                Start
              </Button>
              <Button kind="subtle" icon="close" iconOnly onPress={onClose}>
                Close Import Automatically
              </Button>
            </>
          )
        }
      >
        {trouble && <Bar kind="danger">{trouble}</Bar>}
        {isRunning ? (
          <>
            <p>
              <b>{`New files in "${folder?.name}" go to ${who}`}</b>, {goalWords}, and leave the folder once they are
              stored. It ends when another patient is chosen or Imaging is left.
              {now.before > 0 &&
                ` ${filesWords(now.before)} lay there before and ${now.before === 1 ? "stays" : "stay"}.`}
            </p>
            {now.trouble && <Bar kind="warning">{now.trouble}</Bar>}
          </>
        ) : (
          <>
            {now?.ended && <Bar kind="info">{now.ended}</Bar>}
            <p>
              {folder ? (
                <>
                  Folder: <b>{folder.name}</b>
                  {count !== null && `, with ${filesWords(count)} in it that ${count === 1 ? "stays" : "stay"}`}. What
                  comes after Start goes to {who}.
                </>
              ) : (
                `New files in a folder become images of ${who} by themselves, and then leave the folder.`
              )}
            </p>
            <p className={styles.quiet}>
              {usual && `The practice's folder: ${usual}. `}
              Take a folder that only the camera or the sensor writes into, one for each computer: not Downloads or the
              desktop, as each new file there would go to the patient.
            </p>
          </>
        )}
        {/* Always there, so that what comes into it is read out. */}
        <p role="status" className={styles.count}>
          {now &&
            (now.stored > 0 || now.waiting.length > 0) &&
            [
              now.stored > 0 && `${filesWords(now.stored)} imported`,
              now.last && `the last one: "${now.last.name}", ${now.last.place}`,
              now.waiting.length > 0 && `${filesWords(now.waiting.length)} on the way`,
            ]
              .filter(Boolean)
              .join(", ")}
        </p>
        {now && now.left.length > 0 && (
          <section aria-label="Still in the folder" className={styles.left}>
            <h3>Still in the folder</h3>
            <ul>
              {now.left.map(({ name, why }) => (
                <li key={name}>
                  <b>{name}</b> {why}
                </li>
              ))}
            </ul>
          </section>
        )}
      </Card>
    </div>
  );
}
