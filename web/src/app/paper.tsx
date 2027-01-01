// SPDX-License-Identifier: AGPL-3.0-or-later
// A paper that the web server draws: to look at and to print, beside the page (docs/design.md, 10). The PDF is in the memory of the page only, and
// is gone with the panel.
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, ask, type CutText, cutOn, missingOn, otherFontsOn, type Paper } from "../api/client";
import type { Operations, Schemas } from "../api/types";
import { Bar } from "../ui/Bar";
import { type Blocked, Button } from "../ui/Button";
import { Panel } from "../ui/Panel";
import { PdfViewer } from "../ui/PdfViewer";
import { Failed, Loading } from "../ui/States";
import { useApi } from "./data";
import { cutIn, isFiled, usePaper } from "./files";
import { useTell } from "./notice";
import { useSidePanel } from "./panel";
import styles from "./paper.module.css";
import { troubleOf } from "./problems";
import { fontWords } from "./sheets/room";

/** What was printed, by numbers: `{ Kind: "Statement", StatementNum }`. */
export type PrintEntry = Omit<Operations["logPrinting"]["Body"], "Action">;

export interface Asking {
  /** "Did the claim print? Then it counts as sent." */
  question: string;
  yes: string;
  /** What is wrong, or null when it is done. */
  onYes: () => Promise<string | null>;
}

export interface PaperProps {
  /** What was sent, filed or signed is shown as it was then. Where it can only be drawn from what stands there now, `note` says so. */
  paper: Paper;
  /** What it is: "3 claims", "Deposit slip". Never somebody's name: the browser shows it where others can read it. */
  title: string;
  /**
   * What the audit trail gets: "previewed" once when the paper is shown, as the browser's viewer can print by itself, and "printed" each time
   * that somebody presses Print.
   */
  log: readonly PrintEntry[];
  /** The web server has entered "previewed" itself, before it gave the paper out. Then only each press of Print is entered from here. */
  isPreviewEntered?: boolean | undefined;
  /** What stands there in place of the usual words when the server refuses, where the page can do something about it. */
  refused?: ((error: unknown) => ReactNode | undefined) | undefined;
  /** From Edit Claim: the claim has lines of its own, when its form is shown and when it is printed. */
  claimForm?: number | undefined;
  /** What one should know about this paper: that it has no tooth chart. */
  note?: string | undefined;
  /** After each press of Print: the page asks whether the paper came out, where something depends on it. */
  onPrint?: ((file: Blob) => void) | undefined;
  /** After Print: whether it came out, where something counts as sent then. Only the person knows it. In the panel alone. */
  asks?: Asking | undefined;
  /** `missing("…")`, where printing needs a permission of its own. */
  print?: Blocked | undefined;
  /** Only where the Windows app saves it as a file too. The name is nobody's. */
  save?: (Blocked & { name: string; onSave?: () => void }) | undefined;
}

/** `const openPaper = useOpenPaper()`, then `openPaper({ paper: { Claims: [71] }, title: "Claim", log: [{ Kind: "Claim", ClaimNum: 71 }] })`. */
export function useOpenPaper(): (opening: PaperProps) => void {
  const { open } = useSidePanel();
  return useCallback(
    (opening) =>
      // What one was doing stays: a form on the page, and the panel from which it was opened.
      void open(<PaperPanel {...opening} />, {
        name: `paper ${JSON.stringify(opening.paper)}`,
        comesBack: true,
        keepsPage: true,
      }),
    [open],
  );
}

function PaperPanel(props: PaperProps) {
  const { title, asks, onPrint } = props;
  const { close } = useSidePanel();
  const [isAsked, setAsked] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const answer = async () => {
    if (!asks) return;
    setSaving(true);
    setWrong(null);
    try {
      const fault = await asks.onYes();
      if (fault) setWrong(fault);
      else close();
    } finally {
      setSaving(false);
    }
  };
  const no = () => {
    setAsked(false);
    setWrong(null);
  };
  return (
    <Panel
      title={title}
      isWide
      onClose={close}
      // Unanswered, what was printed could go out a second time.
      isUnsaved={isAsked}
      message={
        wrong && (
          <Bar kind="danger">
            <span className={styles.words}>{wrong}</span>
          </Bar>
        )
      }
    >
      <div className={styles.paper}>
        {asks && isAsked && (
          <Bar
            kind="info"
            actions={
              <>
                <Button kind="primary" busy={isSaving} onPress={() => void answer()}>
                  {asks.yes}
                </Button>
                <Button onPress={no}>No</Button>
              </>
            }
          >
            {asks.question}
          </Bar>
        )}
        <PaperView
          {...props}
          onPrint={(file) => {
            if (asks) setAsked(true);
            onPrint?.(file);
          }}
        />
      </div>
    </Panel>
  );
}

/** The paper itself, where a page or a panel of one's own has more around it. */
export function PaperView({
  paper: wanted,
  title,
  log,
  isPreviewEntered = false,
  refused,
  claimForm,
  note,
  onPrint,
  print,
  save,
}: PaperProps) {
  const [isBare, setBare] = useState(false);
  /** The texts of which somebody has agreed that they are cut. */
  const [cut, setCut] = useState<readonly string[]>([]);
  const isCut = cut.length > 0;
  const paper = useMemo(
    () => ({ ...wanted, ...(isBare && { Pictures: false }), ...(isCut && { Cut: true }) }) as Paper,
    [wanted, isBare, isCut],
  );
  const { file, error, isReading, retry } = usePaper(paper);
  const { enter, left, isEntering } = useTrail();
  const place = useRef<HTMLDivElement>(null);

  const isNoted = useRef(false);
  useEffect(() => {
    if (!file || isPreviewEntered || isNoted.current) return;
    isNoted.current = true;
    void enter(linesOf("Previewed", log, claimForm));
  }, [file, log, claimForm, isPreviewEntered, enter]);

  // Once the pages are there, Enter prints them, unless somebody has gone elsewhere meanwhile.
  useEffect(() => {
    const here = place.current;
    if (!here || !file) return;
    let isFirst = true;
    const onLoad = () => {
      const now = document.activeElement;
      const isWaiting = now === document.body || now?.matches("[data-panel] h2");
      if (isFirst && isWaiting) buttonIn(here, "Print")?.focus();
      isFirst = false;
    };
    // It doesn't rise from the frame, but it can be heard on its way down.
    here.addEventListener("load", onLoad, true);
    return () => here.removeEventListener("load", onLoad, true);
  }, [file]);

  if (isReading) return <Loading>Drawing the paper</Loading>;
  if (!file) {
    const own = refused?.(error);
    if (own) return own;
    const { title: what, text, request } = troubleOf(error);
    const claim = error instanceof ApiError ? error.problem.ClaimNum : undefined;
    const isOfPicture = error instanceof ApiError && error.code === "paper_picture";
    return (
      <Failed title={what} request={request} onRetry={retry}>
        <p>{[typeof claim === "number" && `Claim ${claim}.`, text].filter(Boolean).join(" ")}</p>
        {cutIn(error).length > 0 && (
          <>
            <p>
              It fits when the text is shorter, or when the field is made larger or its font smaller in Setup, Sheets.
            </p>
            <Button onPress={() => setCut(cutIn(error))}>Show it anyway</Button>
          </>
        )}
        {isOfPicture && canBeBare(paper) && <WithoutPictures paper={paper} onChoose={() => setBare(true)} />}
      </Failed>
    );
  }
  const printed = () => {
    void enter(linesOf("Printed", log, claimForm));
    onPrint?.(file);
  };
  return (
    <div ref={place} className={styles.paper}>
      {note && !isFiled(file) && <Bar kind="info">{note}</Bar>}
      {isBare && <Bar kind="warning">This paper is without its pictures.</Bar>}
      {isCut && !isFiled(file) && (
        <Bar kind="warning">{`A part of this text is missing on this paper: ${cut.join(", ")}.`}</Bar>
      )}
      {isFiled(file) && <Bar kind="info">This is the PDF that was filed.</Bar>}
      {missingOn(file) > 0 && <Bar kind="warning">{missingWords(missingOn(file))}</Bar>}
      {otherFontsOn(file).length > 0 && <Bar kind="info">{fontWords(otherFontsOn(file))}</Bar>}
      {cutOn(file).map((cut, _, all) => (
        <Bar key={cut.ClaimNum} kind="warning">
          {cutWords(cut, all.length > 1 || ("Claims" in paper && paper.Claims.length > 1))}
        </Bar>
      ))}
      {left.length > 0 && (
        <Bar
          kind="warning"
          actions={
            <Button busy={isEntering} onPress={() => void enter([])}>
              Enter it
            </Button>
          }
        >
          {notEntered}
        </Bar>
      )}
      <PdfViewer title={`${title} on paper`} file={file} print={{ ...print, onPrint: printed }} save={save} />
    </div>
  );
}

/** A signature isn't a picture that can be left out: a sheet with one that can't be drawn has no paper here without its pictures either. */
function WithoutPictures({ paper, onChoose }: { paper: Paper; onChoose: () => void }) {
  const SheetNum = "StoredSheet" in paper ? paper.StoredSheet : 0;
  const { data, isLoading } = useApi("getSheetWhole", { Path: { SheetNum } }, { isOn: SheetNum > 0 });
  if (isLoading) return null;
  if (data?.data.Signatures.some(isUndrawn))
    return (
      <p>
        It can't be made without its pictures either, as it is signed and the signature can't be drawn here. The Windows
        app prints it.
      </p>
    );
  return <Button onPress={onChoose}>Show it without its pictures</Button>;
}

/** One that no longer fits the sheet is an empty box on the paper. Of a valid one, the server gives its lines or its words, if it can. */
const isUndrawn = (one: Schemas["SheetSignatureState"] & { Strokes?: unknown; Text?: unknown }): boolean =>
  one.IsSigned && one.Valid !== false && !one.Strokes && !one.Text;

const missingWords = (count: number): string =>
  count === 1
    ? "A picture of this sheet isn't in the practice's files any more, so it isn't on this paper."
    : `${count} pictures of this sheet aren't in the practice's files any more, so they aren't on this paper.`;

/** "Remarks is longer than its box on this form: the end isn't printed." The names are those of the form's fields: `P1Description`. */
export function cutWords({ ClaimNum, Fields }: CutText, namesClaim: boolean): string {
  const names = Fields.map((name) => name.replace(/([a-z\d])([A-Z])/g, "$1 $2"));
  const several = names.length > 1;
  const list = several ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
  const words = several
    ? "are longer than their boxes on this form: their ends aren't"
    : "is longer than its box on this form: the end isn't";
  return `${namesClaim ? `Claim ${ClaimNum}: ` : ""}${list} ${words} printed.`;
}

/** Whether it can be made without them, and isn't yet. */
const canBeBare = (paper: Paper): boolean =>
  ("Claims" in paper || "ClaimForm" in paper || "Deposit" in paper || "Check" in paper || "StoredSheet" in paper) &&
  paper.Pictures !== false;

const buttonIn = (place: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...place.querySelectorAll("button")].find((one) => one.textContent?.trim() === text);

const notEntered = "The audit trail doesn't have this paper yet.";

type Line =
  | { of: "print"; Action: Operations["logPrinting"]["Body"]["Action"]; entry: PrintEntry }
  | ({ of: "form"; ClaimNum: number } & Pick<Operations["logClaimFormOutput"]["Body"], "Kind">);

const linesOf = (
  Action: "Printed" | "Previewed",
  log: readonly PrintEntry[],
  claimForm: number | undefined,
): Line[] => [
  ...log.map((entry): Line => ({ of: "print", Action, entry })),
  ...(claimForm === undefined
    ? []
    : [
        {
          of: "form",
          ClaimNum: claimForm,
          Kind: Action === "Printed" ? "PrintedFromPreview" : "Previewed",
        } satisfies Line,
      ]),
];

const write = (line: Line, idempotencyKey: string) =>
  line.of === "print"
    ? ask("logPrinting", { Body: { ...line.entry, Action: line.Action } }, { idempotencyKey })
    : ask("logClaimFormOutput", { Path: { ClaimNum: line.ClaimNum }, Body: { Kind: line.Kind } }, { idempotencyKey });

/** So many lines go out at once: of a hundred claims each has its own. */
const atOnce = 5;

/**
 * Lines for the audit trail. Each press of Print has keys of its own, and a line that is sent again has the same one, so that it stands there once.
 * `left`: those that the server didn't take. `enter([])` sends them again.
 */
function useTrail() {
  const tell = useTell();
  const isHere = useRef(true);
  useEffect(() => {
    isHere.current = true;
    return () => {
      isHere.current = false;
    };
  }, []);
  const waiting = useRef<readonly { line: Line; key: string }[]>([]);
  const [left, setLeft] = useState(waiting.current);
  const [running, setRunning] = useState(0);
  const enter = useCallback(
    async (lines: readonly Line[]) => {
      const all = [...waiting.current, ...lines.map((line) => ({ line, key: crypto.randomUUID() }))];
      waiting.current = [];
      setRunning((count) => count + 1);
      const failed: typeof all = [];
      for (let at = 0; at < all.length; at += atOnce)
        await Promise.all(
          all.slice(at, at + atOnce).map((one) => write(one.line, one.key).catch(() => failed.push(one))),
        );
      waiting.current = [...waiting.current, ...failed];
      if (isHere.current) {
        setRunning((count) => count - 1);
        setLeft(waiting.current);
      } else if (failed.length > 0)
        tell({
          kind: "danger",
          text: "The audit trail doesn't have the last paper that was shown or printed. Tell whoever looks after Open PMS.",
        });
    },
    [tell],
  );
  return { enter, left, isEntering: running > 0 };
}
