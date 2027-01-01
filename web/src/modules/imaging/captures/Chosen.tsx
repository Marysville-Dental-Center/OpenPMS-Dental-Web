// SPDX-License-Identifier: AGPL-3.0-or-later
// The image that somebody has chosen, large, and the three ways out. Only Assign is done here with one click, as the picture, the name, the
// birth date, the time and the place stand beside it (docs/helper.md, "Images that couldn't be filed").
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { type CapturePlan, type CaptureWay, readCapturePlan } from "../../../api/captures";
import { useApi } from "../../../app/data";
import { defsOf } from "../../../app/lists";
import { useSidePanel } from "../../../app/panel";
import { nameOf } from "../../../app/patient";
import { useRights } from "../../../app/rights";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import type { Fact } from "../../../ui/Card";
import { CheckField, ChoiceField } from "../../../ui/Field";
import { Unread } from "../../../ui/States";
import styles from "./Captures.module.css";
import { Discard } from "./Discard";
import { LIST, useDecisions } from "./deciding";
import { usePicture } from "./pictures";
import { Reassign } from "./Reassign";
import { CaptureFacts, notSeen, Stage, useTaken, Whose } from "./Shown";
import type { ChosenProps } from "./useInPanel";
import { useWay } from "./useWay";
import { isPart, partWords, placeWords, refusalWords, wayWords } from "./words";

const planKey = (image: string) => [...LIST, image, "plan"];

export function Chosen(props: ChosenProps) {
  const { capture, patient, isNamed, lists, pictures, onOver } = props;
  const { Image } = capture;
  const memory = useQueryClient();
  const { missing, may } = useRights();
  const { open } = useSidePanel();
  const { decisions } = useDecisions();
  const send = useWay(capture);
  const picture = usePicture(pictures, Image);
  const { day } = useTaken()(capture);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [isWanted, setWanted] = useState(false);
  const [ownCategory, setCategory] = useState<number | null>(null);

  useEffect(() => pictures.choose(Image), [pictures, Image]);
  const canPlan = capture.IsPatientSure && may("ImageCreate");
  const planned = useQuery({
    queryKey: planKey(Image),
    queryFn: ({ signal }) => readCapturePlan(Image, { signal }),
    enabled: canPlan,
    staleTime: 0,
    gcTime: 0,
  });
  const plan = planned.data;
  const mount = useApi("getMountView", { Path: { MountNum: plan?.MountNum ?? 0 } }, { isOn: Boolean(plan?.MountNum) });

  const own = decisions.get(Image);
  const isRunning = [...decisions.values()].some(({ is }) => is === "Running");
  const lost = own?.is === "Lost" ? own.sent : null;
  const isSeen = Boolean(picture?.address);
  const name = patient ? nameOf(patient) : `patient #${capture.PatNum}`;
  const category = plan?.DocCategory ?? ownCategory;
  const needsCategory = plan !== undefined && plan.DocCategory === null;

  /** What keeps from any of the three. */
  const blocked = (way: CaptureWay["way"]): string | undefined => {
    if (!isSeen) return notSeen;
    if (!lost || (way === "Assign" && lost.way === way)) return undefined;
    const { name: word } = wayWords[lost.way];
    return `The answer to "${word}" was lost. First do that once more, just as it was.`;
  };
  const whyNoAssign = (): string | undefined => {
    if (!capture.IsPatientSure) return "Nobody knows whose image this is. Use Reassign.";
    if (!isNamed) return "The patient's name isn't read yet.";
    if (!plan) return "It isn't known yet where the image goes.";
    if (isPart(capture) && !isWanted) return "Say first that the image is wanted as it is.";
    return category === null ? "Choose a category first." : undefined;
  };

  const go = async (sent: CaptureWay) => {
    setTrouble(null);
    const became = await send(sent, name);
    if (!became) return;
    if (became.plan) memory.setQueryData<CapturePlan>(planKey(Image), became.plan);
    setTrouble(became.trouble ?? null);
    if (became.isOver) onOver();
  };
  const assign = () => {
    if (!plan) return;
    const given = {
      To: plan.To,
      ...(needsCategory && category !== null && { DocCategory: category }),
      ...(isWanted && { AsItIs: true }),
    };
    void go({ way: "Assign", given });
  };

  const place: Fact[] = plan
    ? [{ name: "Goes to", value: placeWords(plan, capture, mount.data?.data.Mount.Description || undefined) }]
    : [];
  return (
    <section className={styles.chosen} aria-label="Chosen image">
      <div className={styles.what}>
        <Stage capture={capture} pictures={pictures} />
        <div className={styles.about}>
          <Whose capture={capture} patient={patient} />
          {isPart(capture) && (
            <Bar kind="warning">
              <p>{partWords(capture)}</p>
              <CheckField label="It is wanted as it is" checked={isWanted} onChange={setWanted} />
            </Bar>
          )}
          {needsCategory && (
            <ChoiceField
              label="Category"
              required
              value={ownCategory}
              none="Choose"
              choices={defsOf(lists?.Defs ?? [], "ImageCats").map(({ DefNum, ItemName }) => ({
                value: DefNum,
                text: ItemName,
              }))}
              onChange={setCategory}
            />
          )}
          <CaptureFacts capture={capture} lists={lists} more={place} />
          {planned.error && (
            <Unread onRetry={() => void planned.refetch()}>
              {`Where it would go couldn't be read. ${refusalWords(planned.error)}`}
            </Unread>
          )}
          {trouble && !lost && <Bar kind="danger">{trouble}</Bar>}
          {lost && !isRunning && (
            <LostBar sent={lost} trouble={trouble} isSeen={isSeen} onAgain={() => void go(lost)} />
          )}
        </div>
      </div>
      <div className={styles.ways}>
        <Button
          kind="primary"
          busy={isRunning}
          {...missing("ImageCreate")}
          why={blocked("Assign") ?? whyNoAssign()}
          onPress={assign}
        >
          {capture.IsPatientSure ? `Assign to ${name}` : "Assign"}
        </Button>
        <Button
          busy={isRunning}
          {...missing("ImageEdit", { day })}
          {...(blocked("Reassign") && { why: blocked("Reassign") })}
          onPress={() => void open(<Reassign {...props} />, { name: `reassign ${Image}` })}
        >
          Reassign...
        </Button>
        <Button
          kind="danger"
          busy={isRunning}
          {...missing("ImageDelete", { day })}
          {...(blocked("Discard") && { why: blocked("Discard") })}
          onPress={() => void open(<Discard {...props} />, { name: `discard ${Image}` })}
        >
          Discard...
        </Button>
      </div>
    </section>
  );
}

/** It is still in the list, and nobody knows whether it is in a chart as well. */
function LostBar({
  sent,
  trouble,
  isSeen,
  onAgain,
}: {
  sent: CaptureWay;
  trouble: string | null;
  isSeen: boolean;
  onAgain: () => void;
}) {
  const { name, done } = wayWords[sent.way];
  const words = trouble ?? `No sure answer came to "${name}". The image may be ${done} already.`;
  return (
    <Bar
      kind="warning"
      actions={
        sent.way !== "Assign" && (
          <Button why={isSeen ? undefined : notSeen} onPress={onAgain}>
            {`${name} once more`}
          </Button>
        )
      }
    >
      {`${words} Do the same once more: it is done only once.`}
    </Bar>
  );
}
