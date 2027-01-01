// SPDX-License-Identifier: AGPL-3.0-or-later
// A plan on the practice's own layout, as the web server draws it: to look at, to print, and in Sign TP in the place of what is signed.
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "../../api/client";
import { useWholePaper } from "../../app/files";
import { useTell } from "../../app/notice";
import { useOpenPanel } from "../../app/panels";
import { type PaperProps, PaperView } from "../../app/paper";
import { troubleOf } from "../../app/problems";
import { type Rights, useRights } from "../../app/rights";
import { Bar } from "../../ui/Bar";
import { MenuButton } from "../../ui/Menu";
import { Panel } from "../../ui/Panel";
import { Failed, Loading } from "../../ui/States";
import { type Box, type Boxes, boxNames, isBoxOn, notKept, type paperBody, toggled, type Usual } from "./paper";
import styles from "./TreatmentPlan.module.css";
import { type ToothPicture, usePlanPicture } from "./toothPicture";

type Body = ReturnType<typeof paperBody>;

const paperWith = (body: Body, picture: ToothPicture) => ({
  Sheet:
    picture.is === "drawn"
      ? { ...body, ToothChartPicture: picture.png }
      : { ...body, TreatPlanShow: { ...body.TreatPlanShow, ShowToothChart: false } },
});

/**
 * For the shared viewer. Somebody may have signed the plan just now: then the server draws it no more, and its kept copy shows. `sheet`: in its place
 * where the API can't fill this paper after all.
 */
export const planPaper = (
  body: Body,
  picture: ToothPicture,
  { missing }: Pick<Rights, "missing">,
  sheet: () => ReactNode = () => undefined,
  onPrint?: (file: Blob) => void,
): PaperProps => ({
  paper: paperWith(body, picture),
  ...(onPrint && { onPrint }),
  title: "Treatment plan",
  log: [{ Kind: "TreatPlan", TreatPlanNum: body.TreatPlanNum }],
  ...(picture.is === "failed" && { note: `This paper is without its tooth chart. ${picture.why}` }),
  print: missing("TPModule"),
  refused: (error) => {
    if (!(error instanceof ApiError)) return undefined;
    if (error.code === "not_filled_here") return sheet();
    // With a filed copy the viewer shows that by itself.
    return error.code === "treat_plan_signed" ? <Bar kind="info">{`This plan is signed. ${notKept}`}</Bar> : undefined;
  },
});

/** First the tooth chart is drawn, which goes along with the request for the paper. */
export function PlanPaper({
  body,
  sheet,
  onPrint,
}: {
  body: Body;
  sheet?: ReactNode;
  /** Somebody has pressed Print: with what was printed. */
  onPrint?: (file: Blob) => void;
}) {
  const picture = usePlanPicture(body);
  const { missing } = useRights();
  const last = useRef(sheet);
  last.current = sheet;
  const printed = useRef(onPrint);
  printed.current = onPrint;
  const text = JSON.stringify(body);
  // The same as long as nothing of it has changed: with its picture it is large, and beside it somebody draws a signature.
  const paper = useMemo(
    () =>
      picture && (
        <PaperView
          {...planPaper(
            JSON.parse(text),
            picture,
            { missing },
            () => last.current,
            (file) => printed.current?.(file),
          )}
        />
      ),
    [text, picture, missing],
  );
  return paper ?? <Loading>Drawing the paper</Loading>;
}

type Filed = (file: Blob) => Promise<void>;

/** `onFile`: a copy goes to the patient's images with what is printed. */
export function PlanPaperPanel({
  bodyWith,
  first,
  usual,
  onBoxes,
  onFile,
  onClose,
}: {
  bodyWith: (boxes: Boxes) => Body;
  /** As somebody has left the boxes, until they sign out. */
  first: Boxes;
  usual: Usual;
  onBoxes: (boxes: Boxes) => void;
  onFile: Filed;
  onClose: () => void;
}) {
  const [boxes, setBoxes] = useState(first);
  const body = bodyWith(boxes);
  const names = (Object.keys(boxNames) as Box[]).filter((box) => !usual.hidden.has(box));
  return (
    <Panel title="Treatment plan" isWide onClose={onClose}>
      <div className={styles.buttons}>
        <MenuButton
          entries={names.map((box) => ({
            text: boxNames[box],
            isChecked: isBoxOn(boxes, usual, box),
            staysOpen: true,
            onSelect: () => {
              const next = toggled(boxes, usual, box);
              setBoxes(next);
              onBoxes(next);
            },
          }))}
        >
          Show
        </MenuButton>
      </div>
      <PlanPaper body={body} onPrint={(file) => void onFile(file)} />
    </Panel>
  );
}

/** As the Windows app has them in a message with a plan. */
export const ofEmail = { Subject: "Treatment Plan", MsgType: "TreatmentPlan" } as const;
export const attachedAs = "TreatmentPlan.pdf";

/** Email TP: first the paper is drawn, and then the message opens with it. A copy goes to the patient's images when it was sent. */
export function EmailPlanPanel({ body, onFile, onClose }: { body: Body; onFile: Filed; onClose: () => void }) {
  const picture = usePlanPicture(body);
  const openPanel = useOpenPanel();
  const tell = useTell();
  const readWholePaper = useWholePaper();
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const text = JSON.stringify(body);
  const file = useRef(onFile);
  file.current = onFile;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another attempt draws it again
  useEffect(() => {
    if (!picture) return;
    const stop = new AbortController();
    const given: Body = JSON.parse(text);
    const run = async () => {
      const made = await readWholePaper(paperWith(given, picture), { signal: stop.signal });
      if (stop.signal.aborted) return;
      const of = `treatment plan ${given.TreatPlanNum} ${crypto.randomUUID()}`;
      const paper = { kind: "Made" as const, of, file: made, onSent: () => void file.current(made) };
      const inputs = { PatNum: given.PatNum, Attach: [{ name: attachedAs, paper }], ...ofEmail };
      const isOpen = await openPanel("email-compose", inputs, { keepsPage: true });
      if (isOpen && picture.is === "failed")
        tell({ kind: "warning", text: `The attached plan is without its tooth chart. ${picture.why}` });
    };
    run().catch((fault: unknown) => {
      if (!stop.signal.aborted) setError(fault);
    });
    return () => stop.abort();
  }, [picture, text, attempt, openPanel, tell, readWholePaper]);
  const trouble = error ? troubleOf(error) : null;
  return (
    <Panel title="Email TP" isWide onClose={onClose}>
      {trouble ? (
        <Failed
          title={trouble.title}
          request={trouble.request}
          onRetry={() => {
            setError(null);
            setAttempt(attempt + 1);
          }}
        >
          <p>{trouble.text}</p>
        </Failed>
      ) : (
        <Loading>Drawing the paper</Loading>
      )}
    </Panel>
  );
}
