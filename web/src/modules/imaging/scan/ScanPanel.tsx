// SPDX-License-Identifier: AGPL-3.0-or-later
// Scan: paper from a scanner in the network into a patient's images (docs/pages/scan.md). One button in place of the four of ControlImages.cs
// (ToolBarScanDoc, ToolBarScanMulti, ToolBarScanXRay, ToolBarScanPhoto), and the pages are seen before they are filed.
import { type ReactNode, useState, useSyncExternalStore } from "react";
import { openScanIn } from "../../../api/scans";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { troubleOf } from "../../../app/problems";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, Fields, TextField } from "../../../ui/Field";
import { Panel } from "../../../ui/Panel";
import { PickField } from "../../../ui/PickField";
import type { Definition } from "../categories";
import { useIsShown } from "../useBeside";
import { useWho } from "../who";
import { PageOfScan } from "./PageOfScan";
import { type Kind, pagesWords, toFile, whyNot } from "./pages";
import styles from "./Scan.module.css";
import { Scanner } from "./Scanner";
import { isRunning, type Now, type Scanning, unfiled } from "./useScan";

const kinds = (["Document", "Radiograph", "Photo"] as const).map((value) => ({ value, text: value }));

export function ScanPanel({
  patNum,
  work,
  category: first,
  categories,
}: {
  patNum: number;
  work: Scanning;
  /** The one that was chosen when somebody pressed Scan. */
  category: Definition | undefined;
  categories: readonly Definition[];
}) {
  const { close } = useSidePanel();
  const ask = useAsk();
  const who = useWho(patNum);
  useIsShown(work);
  const now = useSyncExternalStore(work.subscribe, work.shown);
  const { scan, pages, doing, error, sent, isGone } = now;
  const [category, setCategory] = useState<number | null>(first?.DefNum ?? null);
  const [kind, setKind] = useState<Kind>("Document");
  const [description, setDescription] = useState("");

  const isAtWork = isRunning(now);
  const count = unfiled(now);
  const kept = toFile(pages);
  /** While they are filed nothing changes any more, and after a lost answer only the same can go again. */
  const isFixed = doing === "filing" || sent !== null || isGone;
  const dropping = {
    title: sent ? "Leave without an answer?" : `Throw away ${pagesWords(count)}?`,
    text: sent
      ? "Nobody knows whether these pages were filed. Look in the list before you scan them again."
      : "They aren't filed yet. Afterwards only the paper is left.",
    yes: sent ? "Leave" : "Throw away",
    no: sent ? "Stay" : "Keep them",
    isDanger: true,
  };
  const working = {
    title: "Leave while it is at work?",
    text: doing === "filing" ? "The pages are still being filed." : "The scanner is still at work.",
    yes: "Leave",
    no: "Stay",
  };
  useUnsaved(count > 0 || isAtWork, { question: doing === "filing" || count === 0 ? working : dropping });
  const found = openScanIn(error);
  const why =
    whyNot(kind, kept.length) ??
    (category === null ? "Choose a category first." : undefined) ??
    (isAtWork ? "The scanner is still at work." : undefined);
  const file = () => {
    if (category !== null)
      void work.file(sent ?? { DocCategory: category, ImgType: kind, Description: description.trim() });
  };

  return (
    <Panel
      title="Scan"
      about={`For ${who}.`}
      onClose={close}
      message={messageOf(now, work, found)}
      buttons={
        count > 0 && (
          <>
            <Button kind="primary" busy={doing === "filing"} why={why} onPress={file}>
              {`File ${pagesWords(kept.length)}${sent ? " again" : ""}`}
            </Button>
            {!sent && (
              <Button
                kind="danger"
                busy={doing !== null}
                onPress={async () => {
                  if (count === 0 || (await ask(dropping))) work.drop();
                }}
              >
                Throw away
              </Button>
            )}
          </>
        )
      }
    >
      <Fields>
        <PickField
          label="Category"
          value={category}
          readOnly={isFixed}
          choices={categories.map(({ DefNum, ItemName }) => ({ value: DefNum, text: ItemName }))}
          onChange={setCategory}
        />
        <ChoiceField label="Type" value={kind} choices={kinds} readOnly={isFixed} onChange={setKind} />
        <TextField
          label="Description"
          isWide
          value={description}
          maxLength={255}
          readOnly={isFixed}
          onChange={setDescription}
        />
      </Fields>
      {!isFixed && !found && <Scanner work={work} hasPages={count > 0} />}
      {/* Always there, so that what comes into it is read out. */}
      <p className={styles.count} role="status">
        {(count > 0 || isAtWork) && `${pagesWords(count)}${isAtWork ? ", scanning" : ""}`}
      </p>
      {count > 0 && scan && (
        <>
          <p>Does the number fit the paper? A scanner doesn't say when it has drawn in two sheets at once.</p>
          <ul className={styles.pages}>
            {pages.map((page, at) => (
              <PageOfScan
                key={page.number}
                scan={scan.ScanId}
                page={page}
                place={page.isOut ? null : kept.findIndex((one) => one.Number === page.number) + 1}
                last={{ isFirst: at === 0, isLast: at === pages.length - 1 }}
                isFixed={isFixed}
                onTurn={() => work.turn(page.number)}
                onMove={(by) => work.move(page.number, by)}
                onLeaveOut={() => work.leaveOut(page.number)}
              />
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

/** What one has to know now: the most important alone. */
function messageOf(
  { scan, pages, error, sent, isGone, isFound, isSoonGone, isAway }: Now,
  work: Scanning,
  found: string | undefined,
): ReactNode {
  if (found)
    return (
      <Bar kind="warning" actions={<Button onPress={() => void work.takeFound()}>Show them here</Button>}>
        <strong>There are pages that aren't filed yet.</strong> They were scanned before, perhaps for another patient or
        in another window of this browser.
      </Bar>
    );
  if (isGone)
    return (
      <Bar kind="danger">
        <strong>The pages aren't here any more.</strong>{" "}
        {sent
          ? "Nobody knows whether they were filed. Look in the list before you scan them again."
          : "They are kept for 15 minutes after somebody was last at them. Close this and scan them again."}
      </Bar>
    );
  if (sent)
    return (
      <Bar kind="danger">
        <strong>Nobody knows whether the pages were filed.</strong> File them again: it makes only one document of them.
      </Bar>
    );
  if (error) {
    const { title, text } = troubleOf(error);
    return (
      <Bar kind="danger">
        <strong>{title}</strong> {text}
      </Bar>
    );
  }
  if (isAway)
    return (
      <Bar kind="warning">
        <strong>The web server doesn't answer.</strong> The scanner may still be at work. This page asks again by
        itself, and the pages come when it answers.
      </Bar>
    );
  if (isSoonGone)
    return (
      <Bar kind="warning" actions={<Button onPress={work.touch}>Keep them</Button>}>
        These pages aren't filed yet. In a few minutes they are gone.
      </Bar>
    );
  if (scan?.Is === "Stopped" && scan.Reason !== "Cancelled")
    return (
      <Bar kind="warning">
        <strong>{scan.Title}</strong>
        {pages.length > 0 && " The pages that came are here. Scan more goes on behind them."}
      </Bar>
    );
  if (isFound && pages.length > 0)
    return (
      <Bar kind="warning">
        These pages were scanned before. Look whose they are before you file them for this patient.
      </Bar>
    );
  return null;
}
