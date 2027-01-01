// SPDX-License-Identifier: AGPL-3.0-or-later
// Write Narrative at a claim: the text for the payer, from the claim's procedures, their notes, the findings on their teeth and the perio readings.
// After DocumentWindows.WriteNarrative of the Windows app. It changes nothing of the claim: the claim's page takes the text over into Claim Note, or as
// a file, and it is kept with Save there.
import { useEffect, useMemo, useRef, useState } from "react";
import { useApi } from "../../../app/data";
import type { PanelInputs } from "../../../app/panels";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { useChoose } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { type FromChart, OfChart, type Out, WrittenDocument } from "./Document";
import { claimSources, namesOf, needsPerio } from "./sources";
import { NotDone } from "./words";

const title = "Claim Narrative";
type Props = PanelInputs["claim-narrative"] & { onClose: () => void };

export const ClaimNarrative = (props: Props) => (
  <OfChart PatNum={props.PatNum} title={title} onClose={props.onClose}>
    {(given) => <OfClaim {...props} {...given} />}
  </OfChart>
);

const isNarrative = ({ DisplayedFileName = "" }: { DisplayedFileName?: string }) =>
  /^narrative/i.test(DisplayedFileName);

function OfClaim({
  PatNum,
  ClaimNum,
  carrier,
  note: { plain, most },
  onNote,
  onFile,
  whyNoFile,
  onClose,
  chart,
  rows,
  lists,
  isWhole,
}: Props & FromChart) {
  const choose = useChoose();
  // As it stands now, also after a save of the claim's page.
  const claim = useApi("getClaimEdit", { Path: { ClaimNum }, Query: { Parts: ["PaymentEntry"] } });
  const data = claim.data?.data;
  const procedures = data?.Procedures;
  const isPerio = needsPerio((procedures ?? []).map((one) => lists.code(one.CodeNum)?.ProcCode));
  const perio = useApi("getPerioChart", { Path: { PatNum } }, { isOn: isPerio });
  const exams = perio.data?.data.Exams;
  const sources = useMemo(
    () =>
      procedures
        ? claimSources(
            rows,
            procedures.map((one) => one.ProcNum ?? 0),
            exams ?? [],
            lists,
          )
        : [],
    [rows, procedures, exams, lists],
  );
  const Claim = data?.Claim;
  const names = useMemo(() => namesOf(chart, Claim?.ProvTreat ?? 0, lists, false), [chart, Claim, lists]);

  const note = Claim?.ClaimNote?.trim() ?? "";
  const files = (data?.Attachments ?? []).filter(isNarrative).length;
  /** It was handed to the claim's page, and this is how the claim was then. */
  const [handed, setHanded] = useState<{ note: string; files: number } | null>(null);
  const isThere = handed !== null && data !== undefined && (note !== handed.note || files > handed.files);

  const toNote = async ({ text, mayUse }: Out) => {
    if (!(await mayUse())) return;
    const own = plain(text);
    const both = `${note} ${own}`;
    const over = both.length - most;
    const how = note
      ? await choose({
          title: "The claim's note has words already",
          text: over > 0 ? `With them it would be ${over} characters too long.` : "Keep them?",
          choices: [
            ...(over > 0 ? [] : [{ value: "after", label: "Add After Them" }]),
            { value: "instead", label: "Replace Them" },
          ],
        })
      : "instead";
    if (how === null) return;
    setHanded({ note, files });
    onNote(how === "after" ? both : own);
  };
  const toFile = async ({ text, mayUse }: Out) => {
    if (!(await mayUse())) return;
    setHanded({ note, files });
    onFile(text);
  };

  const copy = async ({ text, mayUse, during }: Out) => {
    if (await mayUse())
      await during(async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          throw new NotDone("The text could not be copied. Select it, and copy it with the keyboard.");
        }
        return "Copied. Paste it into Narrative where this claim's attachments are sent.";
      });
  };

  const person = chart.Family.Members.find((one) => one.PatNum === PatNum);
  return (
    <WrittenDocument
      {...{ PatNum, sources, names, lists, onClose }}
      isWhole={isWhole && data !== undefined && (!isPerio || exams !== undefined || perio.error !== null)}
      type="ClaimNarrative"
      place={{ Window: "FormClaimEdit", Field: "ClaimNote", Keys: { ClaimNum } }}
      title={title}
      about={[
        [person?.FName, person?.LName].filter(Boolean).join(" "),
        Claim?.ClaimType === "PreAuth"
          ? "Preauthorization"
          : `Claim of ${shortDate(Claim?.DateService ?? null)}${carrier && ` to ${carrier}`}`,
      ]
        .filter(Boolean)
        .join(" · ")}
      name="Narrative"
      length={(text) => {
        const { length } = plain(text);
        return {
          isOver: length > most,
          text: `${length} of ${most} characters${length > most ? ": too long for the claim's note. Shorten it, or attach it." : ""}`,
        };
      }}
      outs={(out) => (
        <>
          <Button
            kind="primary"
            busy={out.isBusy}
            why={out.why ?? (plain(out.text).length > most ? "It is too long for the claim's note." : undefined)}
            onPress={() => void toNote(out)}
          >
            Put in Claim Note
          </Button>
          <Button busy={out.isBusy} why={out.why ?? whyNoFile} onPress={() => void toFile(out)}>
            Attach as File
          </Button>
          {whyNoFile && (
            <Button busy={out.isBusy} why={out.why} onPress={() => void copy(out)}>
              Copy Text
            </Button>
          )}
        </>
      )}
      more={(out) => isThere && <Taken used={out.used} />}
    />
  );
}

/** The claim was saved with it. */
function Taken({ used }: { used: () => void }) {
  const tell = useRef(used);
  tell.current = used;
  useEffect(() => tell.current(), []);
  return <Bar kind="done">The claim has the narrative now.</Bar>;
}
