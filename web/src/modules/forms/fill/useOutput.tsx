// SPDX-License-Identifier: AGPL-3.0-or-later
// A stored sheet on paper, as a PDF, and with an e-mail. After butPrint, butPDF and butEmail of FormSheetFillEdit of the Windows app.
import { useEffect, useRef } from "react";
import { ApiError, ask } from "../../../api/client";
import { useTell } from "../../../app/notice";
import { useSidePanel } from "../../../app/panel";
import { useOpenPanel } from "../../../app/panels";
import { type PaperProps, PaperView } from "../../../app/paper";
import { nameOf } from "../../../app/patient";
import { useSave } from "../../../app/saving";
import { Panel } from "../../../ui/Panel";
import type { Opened } from "./draft";

export type Output = "print" | "pdf" | "email";

/** What it is, without the words that people type: the browser shows a title where others can read it. */
export function kindOf({ SheetType }: Opened["sheet"]): string {
  if (!SheetType || SheetType === "None") return "Sheet";
  return SheetType.replace(/(?<=[a-z])[A-Z]/g, (letter) => ` ${letter.toLowerCase()}`);
}

/** The name that the attachment has for whoever gets it. */
export const fileNameOf = (Description: string): string =>
  `${Description.replace(/[^\p{L}\p{N}_'@()&]/gu, "") || "Sheet"}.pdf`;

const isReferral = ({ SheetType }: Opened["sheet"]): boolean =>
  SheetType === "ReferralSlip" || SheetType === "ReferralLetter";

/** To whom it goes, where that isn't the patient. `why`: nobody is known, and the patient's address never stands there instead. */
export async function addressOf({
  sheet,
  fields,
  laboratoryEmail,
}: Pick<Opened, "sheet" | "fields" | "laboratoryEmail">): Promise<{ To?: string; why?: string }> {
  if (sheet.SheetType === "LabSlip")
    return laboratoryEmail ? { To: laboratoryEmail } : { To: "", why: "No e-mail address of the laboratory is known." };
  if (!isReferral(sheet)) return {};
  const given = fields.find((one) => one.FieldType === "Parameter" && one.FieldName === "ReferralNum");
  const ReferralNum = Number(given?.FieldValue);
  if (!(ReferralNum > 0)) return { To: "", why: "The sheet doesn't say to whom the patient is referred." };
  try {
    const { data } = await ask("getReferral", { Path: { ReferralNum } });
    const To = data.EMail?.trim();
    return To ? { To } : { To: "", why: "The referral has no e-mail address." };
  } catch (error) {
    const isGone = error instanceof ApiError && error.status === 404;
    return { To: "", why: isGone ? "The referral isn't there any more." : "The referral couldn't be read." };
  }
}

/** To the doctor it says whom it is about. */
async function subjectOf({ sheet, head }: Opened): Promise<string> {
  if (!isReferral(sheet) || !head.PatNum) return head.Description;
  const Body = { PatNums: [head.PatNum], IncludeInactive: true, IncludeArchived: true, AllClinics: true };
  const row = await ask("searchPatients", { Body }).then(
    ({ data }) => data.Items[0],
    () => undefined,
  );
  return row ? `RE: ${nameOf(row)}` : "RE: ";
}

/** Shows or sends a sheet as it is stored. */
export function useOutput(): (what: Output, opened: Opened) => Promise<void> {
  const side = useSidePanel();
  const openPanel = useOpenPanel();
  const tell = useTell();
  const log = useSave("logSheetOutput");
  const isShown = useRef(false);

  const email = async (opened: Opened, SheetNum: number) => {
    const { PatNum, Description } = opened.head;
    if (!PatNum) return;
    const [{ To, why }, Subject] = await Promise.all([addressOf(opened), subjectOf(opened)]);
    const Attach = [{ name: fileNameOf(Description), paper: { kind: "Sheet" as const, SheetNum } }];
    const inputs = { PatNum, Attach, Subject, MsgType: "Sheet" as const, ...(To !== undefined && { To }) };
    const isOpen = await openPanel("email-compose", inputs, { keepsPage: true });
    if (isOpen && why) tell({ kind: "warning", text: `${why} Enter the address.` });
  };
  const created = async (SheetNum: number) => {
    const { ok } = await log.save({ Body: { Kind: "PdfCreated", SheetNum } }, { act: crypto.randomUUID() });
    if (!ok) tell({ kind: "warning", text: "The audit trail doesn't say that this PDF was created." });
  };

  return async (what, opened) => {
    const { SheetNum, sheet } = opened;
    if (SheetNum === null) return;
    if (what === "email") return email(opened, SheetNum);
    const title = kindOf(sheet);
    // The one from before shows what was stored then.
    if (isShown.current) side.close();
    await side.open(
      <SheetOnPaper
        paper={{ StoredSheet: SheetNum }}
        title={title}
        log={[{ Kind: "Sheet", SheetNum }]}
        save={what === "pdf" ? { name: `${title}.pdf`, onSave: () => void created(SheetNum) } : undefined}
        onShown={(is) => {
          isShown.current = is;
        }}
      />,
      { name: `sheet on paper ${crypto.randomUUID()}`, comesBack: true, keepsPage: true },
    );
  };
}

function SheetOnPaper({ onShown, ...paper }: PaperProps & { onShown: (is: boolean) => void }) {
  const { close } = useSidePanel();
  const shown = useRef(onShown);
  useEffect(() => {
    shown.current(true);
    return () => shown.current(false);
  }, []);
  return (
    <Panel title={paper.title} isWide onClose={close}>
      <PaperView {...paper} />
    </Panel>
  );
}
