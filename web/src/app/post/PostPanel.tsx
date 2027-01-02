// SPDX-License-Identifier: AGPL-3.0-or-later
// Labels or postcards before they are printed, for any list: for whom, on how many sheets, and who has no address. Afterwards somebody says whether they came
// out well, as the browser doesn't know it; only then is anything written down.
import { useState } from "react";
import type { Operations } from "../../api/types";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { ChoiceField } from "../../ui/Field";
import { Panel, Section } from "../../ui/Panel";
import { useTell } from "../notice";
import { useSidePanel, useUnsaved } from "../panel";
import { troubleOf } from "../problems";
import { useSave } from "../saving";
import type { Filled } from "../sheets/drawing";
import { NotPrinted, usePrintSheets } from "../sheets/usePrintSheets";
import styles from "./PostPanel.module.css";
import { addressLines, type LeftOut, onSheet, type Piece } from "./post";

export type PostKind = "labels" | "postcards";

interface After {
  /** "Did all the postcards finish printing correctly?" and what Yes does. */
  question: string;
  yes: string;
  /** What is written down. A text: what went wrong, and the question stays. */
  run: () => Promise<string | null>;
}

const count = (number: number, one: string) => `${number.toLocaleString("en-US")} ${one}${number === 1 ? "" : "s"}`;
const places = Array.from({ length: onSheet }, (_, at) => ({
  value: at,
  text: `${at + 1}: row ${Math.floor(at / 3) + 1}, ${["left", "middle", "right"][at % 3]}`,
}));

export function PostPanel({
  kind,
  pieces,
  left,
  sheetsFor,
  log,
  after,
  onClose,
}: {
  kind: PostKind;
  pieces: readonly Piece[];
  left: readonly LeftOut[];
  /** `free`: so many labels of the first sheet are used already. */
  sheetsFor: (free: number) => readonly Filled[];
  log: Operations["logPrinting"]["Body"]["Kind"];
  after?: After | undefined;
  onClose: () => void;
}) {
  const [free, setFree] = useState(0);
  const [isBusy, setBusy] = useState(false);
  const [isAsked, setAsked] = useState(false);
  const [trouble, setTrouble] = useState("");
  const { put, paper } = usePrintSheets();
  const { save } = useSave("logPrinting");
  const tell = useTell();
  const { mayLeave } = useSidePanel();
  // What is printed and not written down yet would be sent a second time.
  useUnsaved(isAsked, {
    question: {
      title: "Leave without an answer?",
      text: "These are printed and not written down yet. They would be sent a second time.",
      yes: "Leave",
      no: "Stay",
    },
  });
  const isLabels = kind === "labels";
  const sheets = sheetsFor(free);
  const [first] = pieces;

  const print = async () => {
    setBusy(true);
    setTrouble("");
    try {
      const noted = await save({ Body: { Kind: log, Action: "Previewed" } });
      if (!noted.ok) throw noted.error;
      await put(sheets);
      if (after) setAsked(true);
    } catch (error) {
      const { title, text } = troubleOf(error);
      setTrouble(`Not printed. ${error instanceof NotPrinted ? error.message : `${title}. ${text}`}`);
    }
    setBusy(false);
  };
  const write = async () => {
    if (!after) return;
    setBusy(true);
    const wrong = await after.run();
    setBusy(false);
    setTrouble(wrong ?? "");
    if (wrong !== null) return;
    setAsked(false);
    tell({ kind: "done", text: `${count(pieces.length, isLabels ? "label" : "postcard")}: written down` });
    onClose();
  };
  return (
    <Panel
      title={isLabels ? "Labels" : "Postcards"}
      onClose={onClose}
      hasCancel={!isAsked}
      message={
        (trouble || isAsked) && (
          <>
            {trouble && <Bar kind="danger">{trouble}</Bar>}
            {isAsked && after && (
              <Bar
                kind="warning"
                actions={
                  <>
                    <Button kind="primary" busy={isBusy} onPress={() => void write()}>
                      {after.yes}
                    </Button>
                    <Button onPress={() => setAsked(false)}>No</Button>
                  </>
                }
              >
                {after.question}
              </Bar>
            )}
          </>
        )
      }
      buttons={
        <>
          <Button
            kind={isAsked ? "plain" : "primary"}
            icon="print"
            busy={isBusy && !isAsked}
            {...(pieces.length === 0 && { why: "Nobody of these has an address." })}
            onPress={() => void print()}
          >
            {isAsked ? "Print again" : "Print"}
          </Button>
          {isAsked && <Button onPress={() => void mayLeave().then((isFree) => isFree && onClose())}>Close</Button>}
        </>
      }
    >
      {paper}
      <p>
        {isLabels
          ? `${count(pieces.length, "label")} on ${count(sheets.length, "sheet")}.`
          : `${count(pieces.length, "postcard")} on ${count(sheets.length, "sheet")}.`}{" "}
        <span className={styles.about}>In the print window choose no margins and 100 percent.</span>
      </p>
      {isLabels && (
        <ChoiceField
          label="The first label that is still on the sheet"
          value={free}
          choices={places}
          onChange={setFree}
        />
      )}
      {!isLabels && first && (
        <Section title={`As ${first.name} gets it`}>
          <p className={styles.preview}>{first.body}</p>
        </Section>
      )}
      {left.length > 0 && (
        <Section title={`Not printed: ${left.length}`}>
          <ul className={styles.list}>
            {left.map(({ key, name, why }) => (
              <li key={key}>
                <span>{name}</span>
                <span className={styles.about}>{why}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title={`For ${pieces.length}`}>
        <ul className={styles.list}>
          {pieces.map(({ key, name, address }) => (
            <li key={key}>
              <span>{name}</span>
              <span className={styles.about}>{addressLines(address).join(", ")}</span>
            </li>
          ))}
        </ul>
      </Section>
    </Panel>
  );
}
