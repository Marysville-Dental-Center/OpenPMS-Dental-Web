// SPDX-License-Identifier: AGPL-3.0-or-later
// The sensor's software was asked for an image once more and has handed some over. It knows no patients, so each waits until whoever takes the
// series has looked at it: into the slot, or it stays with the unassigned ones. From ImagingCapture/Session/CaptureSessionController.Redelivery.cs
// of the Windows app.
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { type Capture, readCaptures } from "../../../api/captures";
import { NotRead } from "../../../app/NotRead";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { LIST, useDecisions } from "../captures/deciding";
import { usePicture, usePictures } from "../captures/pictures";
import { notSeen, Stage } from "../captures/Shown";
import { useWay } from "../captures/useWay";
import { isPart, partWords } from "../captures/words";
import styles from "./Taking.module.css";

/** Nobody presses by habit what shows up under the pointer: so long it rests, as in the Windows app. */
const REST = 2_000;

interface HandedOverProps {
  /** The images of this series that wait for a person. */
  waiting: readonly string[];
  /** The slot that they were asked for. Null: single images. */
  slot: { number: number; isFilled: boolean } | null;
  category: number | null;
  name: string;
}

export function HandedOver({ waiting, ...target }: HandedOverProps) {
  const [left, setLeft] = useState<readonly string[]>([]);
  const { data, error, refetch } = useQuery({
    queryKey: LIST,
    queryFn: ({ signal }) => readCaptures({ signal, background: true }),
    staleTime: 0,
    gcTime: 0,
  });
  const count = waiting.length;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another one has come, or one was filed
  useEffect(() => void refetch(), [count, refetch]);
  const all = (data?.Captures ?? []).filter(
    ({ Image, Came }) => Came === "Again" && waiting.includes(Image) && !left.includes(Image),
  );
  const first = all[0];
  if (!first) return error ? <NotRead error={error} onRetry={() => void refetch()} /> : null;
  return (
    <One
      key={first.Image}
      capture={first}
      more={all.length - 1}
      {...target}
      onLeave={() => setLeft((before) => [...before, first.Image])}
    />
  );
}

interface OneProps extends Omit<HandedOverProps, "waiting"> {
  capture: Capture;
  more: number;
  onLeave: () => void;
}

function One({ capture, more, slot, category, name, onLeave }: OneProps) {
  const { missing } = useRights();
  const pictures = usePictures();
  const picture = usePicture(pictures, capture.Image);
  const { decisions } = useDecisions();
  const send = useWay(capture);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isRested, setRested] = useState(false);
  const isSeen = Boolean(picture?.address);
  useEffect(() => pictures.choose(capture.Image), [pictures, capture.Image]);
  useEffect(() => {
    if (!isSeen) return;
    const timer = setTimeout(() => setRested(true), REST);
    return () => clearTimeout(timer);
  }, [isSeen]);

  const isPartly = isPart(capture);
  const To = slot === null ? "Single" : slot.isFilled ? "Beside" : "Slot";
  const where = slot === null ? "in the chart" : slot.isFilled ? "beside the mount" : `in slot ${slot.number}`;
  const place = async () => {
    setTrouble(null);
    const given = {
      To,
      IsTheirs: true,
      ...(slot === null && category !== null && { DocCategory: category }),
      ...(isPartly && { AsItIs: true }),
    } as const;
    const became = await send({ way: "Assign", given }, name);
    setTrouble(became?.trouble ?? null);
  };
  const isRunning = [...decisions.values()].some(({ is }) => is === "Running");
  return (
    <section className={styles.handed} aria-label="An image that was handed over again">
      <Stage capture={capture} pictures={pictures} />
      <div className={styles.question}>
        <p>
          <strong>{`Place it ${where} only if it is ${name}'s image.`}</strong> The sensor's software doesn't know the
          patient, and nobody knows when it was taken.
        </p>
        {isPartly && <Bar kind="warning">{partWords(capture)}</Bar>}
        {trouble && <Bar kind="danger">{trouble}</Bar>}
        <div className={styles.buttons}>
          <Button
            busy={isRunning}
            {...missing("ImageCreate")}
            {...(!isSeen ? { why: notSeen } : !isRested ? { why: "Look at the image first." } : {})}
            onPress={() => void place()}
          >
            {`Place it ${where}${isPartly ? " as it is" : ""}`}
          </Button>
          <Button busy={isRunning} onPress={onLeave}>
            Leave it under Unassigned Captures
          </Button>
        </div>
        {more > 0 && <p className={styles.quiet}>{`${more} more ${more === 1 ? "was" : "were"} handed over.`}</p>}
      </div>
    </section>
  );
}
