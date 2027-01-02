// SPDX-License-Identifier: AGPL-3.0-or-later
// Import Report File: for a practice whose claims go out through a clearinghouse of its own. One file after the other, and what came of each.
import { useQueryClient } from "@tanstack/react-query";
import { type DragEvent, useRef, useState } from "react";
import { useApi } from "../../../app/data";
import { Link } from "../../../app/Link";
import { useLists } from "../../../app/lists";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { hasFeature } from "../../../app/picking/server";
import { screensNow, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField } from "../../../ui/Field";
import { Panel, Section } from "../../../ui/Panel";
import styles from "../Billing.module.css";
import { statusText } from "../eras/list";
import type { Words } from "../lists";
import { momentOf, momentText } from "../moments";
import { wordsFor } from "../parts";
import {
  type Imported,
  isTooLarge,
  missingOf,
  mostBytes,
  outcomeOf,
  type Report,
  readReport,
  type ToImport,
  tooLarge,
} from "./report";

interface Chosen extends Report {
  name: string;
  text: string;
  /** When the file was made, as far as this computer knows. */
  made: string;
}
interface Done {
  id: number;
  /** With a number when one of this name came in before. */
  name: string;
  file: string;
  kind: string;
  answer: Imported;
}

export function ReportFile({ words }: { words: Words }) {
  const { close } = useSidePanel();
  const memory = useQueryClient();
  const { lists } = useLists("Clearinghouses");
  const [picked, setPicked] = useState<number | null>(null);
  const [file, setFile] = useState<Chosen | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [done, setDone] = useState<readonly Done[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const { save, isSaving } = useSave("importLegacyReport", { record: "the report" });
  useUnsaved(isSaving, {
    question: {
      title: "Leave while the report is being read in?",
      text: "Leaving doesn't stop it, and what comes of it isn't shown any more.",
      yes: "Leave",
      no: "Stay",
    },
  });
  const ask = useAsk();
  const parts = useApi("getCapabilities", {}).data?.data.Parts;
  /** The server refuses a file that isn't whole, says what is missing, and takes it all the same for who wants to see it. */
  const knowsWhole = parts !== undefined && hasFeature(parts, "/claims", "IncompleteReports");

  // The server fetches the reports of its own connection.
  const choices = (lists?.Clearinghouses ?? [])
    .filter(({ ClinicNum, CommBridge }) => !ClinicNum && CommBridge !== "OpenPmsApi")
    .map(({ ClearinghouseNum, Description }) => ({ value: ClearinghouseNum, text: Description }));
  const usual = Number(words.pref("ClearinghouseDefaultDent"));
  const from = picked ?? choices.find(({ value }) => value === usual)?.value ?? null;

  const choose = async (given: File | undefined) => {
    if (!given || isSaving) return;
    setWrong(null);
    setFile(null);
    const say = (fault: string) => setWrong(`${given.name}: ${fault}`);
    if (given.size > mostBytes) return say(tooLarge);
    // As the Windows app reads it, to the letter: the server knows a file again by its text.
    const text = await given.text().catch(() => null);
    if (text === null) return say("It can't be read. It may have been moved, or opened by another program.");
    const report = readReport(text);
    if ("fault" in report) return say(report.fault);
    setFile({ ...report, name: given.name, text, made: new Date(given.lastModified).toISOString() });
  };
  const bringIn = async () => {
    if (!file || from === null) return;
    const Body: ToImport = { ClearinghouseNum: from, MessageText: file.text, DateTimeReport: file.made };
    if (isTooLarge(Body)) return setWrong(`${file.name}: ${tooLarge}`);
    setWrong(null);
    const send = (body: ToImport) =>
      save({ Body: body }, { screens: screensNow(memory, ["getClaimHistory", "getEraList", "getClaimsToSend"]) });
    let saved = await send(Body);
    const missing = !saved.ok && knowsWhole ? missingOf(saved.error) : undefined;
    if (missing) {
      const isWanted = await ask({
        title: "Show it all the same?",
        text: `${missing} It will be marked as incomplete, and nothing of it is posted by itself. When the whole file comes, import that one too, and delete this one.`,
        yes: "Show It",
      });
      if (!isWanted) return setWrong(`${file.name}: ${missing}`);
      // Another save, with a key of its own.
      saved = await send({ ...Body, TakeIncomplete: true });
    }
    if (!saved.ok) return setWrong(`${file.name}: ${wordsFor(saved.error)}`);
    setDone((before) => {
      const same = before.filter((one) => one.file === file.name).length;
      const name = same > 0 ? `${file.name} (${same + 1})` : file.name;
      return [{ id: before.length, file: file.name, name, kind: file.kind, answer: saved.data }, ...before];
    });
    setFile(null);
  };
  const why = !file ? "Choose a file." : from === null ? "Choose the clearinghouse that it came from." : undefined;
  const drop = (event: DragEvent) => {
    event.preventDefault();
    void choose(event.dataTransfer.files[0]);
  };
  return (
    <Panel
      title="Import Report File"
      about="From a clearinghouse of your own"
      onClose={close}
      message={
        wrong && (
          <Bar kind="danger" onClose={() => setWrong(null)}>
            {wrong}
          </Bar>
        )
      }
      buttons={
        <Button kind="primary" busy={isSaving} why={why} onPress={() => void bringIn()}>
          Import
        </Button>
      }
    >
      <div className={styles.stack}>
        <ChoiceField
          label="Clearinghouse"
          value={from}
          choices={choices}
          none={choices.length > 0 ? "Choose one" : "None is set up"}
          onChange={setPicked}
        />
        <section className={styles.drop} aria-label="File" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
          {file ? (
            <Facts
              facts={[
                { name: "File", value: file.name },
                { name: "What it is", value: file.kind },
                { name: "Made", value: momentText(momentOf(file.made)) },
              ]}
            />
          ) : (
            <p>Choose a report that the clearinghouse gave you, or drop it here</p>
          )}
          {file?.isCut && !knowsWhole && (
            <Bar kind="warning">
              Its last line is missing (IEA), so part of it may be too. Get it from the clearinghouse once more.
            </Bar>
          )}
          {file?.isText && (
            <p className={styles.quiet}>It is filed as it is, and once more each time that it is imported.</p>
          )}
          {file?.isEra && (
            <p className={styles.quiet}>
              Where the practice posts ERAs fully automatically, its payments are posted at once.
            </p>
          )}
          <Button onPress={() => input.current?.click()} why={isSaving ? "A file is being imported." : undefined}>
            {file ? "Choose Another File" : "Choose File"}
          </Button>
          <input
            ref={input}
            type="file"
            hidden
            aria-label="Report file"
            onChange={(event) => {
              void choose(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </section>
        {done.map((one) => (
          <Outcome key={one.id} {...one} />
        ))}
      </div>
    </Panel>
  );
}

function Outcome({ name, kind, answer }: Done) {
  const [first, ...more] = outcomeOf(answer);
  return (
    <Section title={name}>
      <Bar kind={answer.AlreadyImported ? "warning" : "done"}>{first}</Bar>
      <p className={styles.quiet}>{kind}</p>
      {more.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <ul>
        {answer.Eras.filter(({ Status }) => Status !== undefined).map(({ EtransNum, Status, Left }, at) => (
          <li key={EtransNum}>
            <Link to={`/insurance/eras?era=${EtransNum}`}>
              {`Open ERA${answer.Eras.length > 1 ? ` ${at + 1}` : ""}`}
            </Link>
            {`, ${statusText(Status)}`}
            {Left.map(({ ClpSegmentIndex, Reason }) => (
              <p key={ClpSegmentIndex} className={styles.words}>
                {Reason}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </Section>
  );
}
