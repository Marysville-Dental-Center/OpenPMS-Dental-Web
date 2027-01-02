// SPDX-License-Identifier: AGPL-3.0-or-later
// A panel of one module, opened from another. Modules don't import each other, so they name the place and say which record.
import { CatchBoundary } from "@tanstack/react-router";
import { type ComponentType, Suspense, useCallback } from "react";
import type { Schemas } from "../api/types";
import { Panel } from "../ui/Panel";
import { Loading } from "../ui/States";
import { panelParts } from "./built";
import { Where } from "./NotBuilt";
import { type Opening, useSidePanel } from "./panel";
import { placeOf } from "./places";
import { Wrong } from "./Wrong";

/**
 * Something that goes along with an e-mail, and the name that its reader sees: an image of the patient, or a paper that the web server makes.
 * The paper of a treatment plan isn't made there yet: the panel says so and sends without (docs/pages/email-compose.md).
 */
export type EmailAttach =
  | { name: string; DocNum: number }
  /** A file that the page has made, and has given to the API already (`uploadEmailAttach`). */
  | { name: string; ActualFileName: string }
  | {
      name: string;
      paper: /** Made already, by who opens the panel: `of` tells it from others, and `onSent` comes when the message with it went out. */
        | { kind: "Made"; of: string; file: Blob; onSent?: () => void }
        | { kind: "Statement"; StatementNum: number }
        | { kind: "DepositSlip"; DepositNum: number }
        /** As it is stored: filled, signed, or the PDF that was filed of it. */
        | { kind: "Sheet"; SheetNum: number };
    };

/**
 * What each panel needs to know: the number of a record, or for whom a new one is. A module adds its own beside its panel:
 *
 *     declare module "../../../app/panels" { interface PanelInputs { "referral": { ReferralNum: number } } }
 */
export interface PanelInputs {
  /** Everything of one patient, beginning at a `section`; somebody new in the family of another; or somebody new, with what is known already. */
  "patient-edit":
    | { PatNum: number; section?: "Relationships" }
    | { JoinPatNum: number }
    | { isNew: true; LName?: string; FName?: string; Birthdate?: string; ClinicNum?: number };
  /** `opensAt`: where the keyboard begins, when somebody came to give it a time. */
  appointment:
    | { AptNum: number; opensAt?: "Scheduling" }
    /**
     * A new one. `at`: a time of the book; without it, it goes on the pinboard. `isNote`: a patient note in place of an appointment. `Note` and
     * `ProvNum` stand in its fields at first, and are stored with its Save like what is typed. `onMade`: it was saved.
     */
    | {
        PatNum: number;
        IsPlanned?: boolean;
        ProcNums?: readonly number[];
        at?: { day: string; minutes: number; operatory: number };
        isNote?: boolean;
        Note?: string;
        ProvNum?: number;
        onMade?: () => void;
      };
  /** Beside the book: a time for one that is on the pinboard. */
  "appointment-search": { AptNum: number };
  procedure: { ProcNum: number };
  /** A new one. One that is there is the page /claims/{ClaimNum}. */
  claim: { PatNum: number; ClaimType: "P" | "S" | "PreAuth" | "Other" | "Med"; ProcNums: readonly number[] };
  payment: { PayNum: number } | { PatNum: number };
  /**
   * With what is known of a new one: that for a broken appointment has its type. With a completed procedure it belongs to that one, and has its
   * provider, clinic and date.
   */
  adjustment:
    | { AdjNum: number }
    | {
        PatNum: number;
        ProcNum?: number;
        AdjType?: number | undefined;
        ProvNum?: number | undefined;
        ClinicNum?: number | undefined;
      };
  commlog: { CommlogNum: number } | { PatNum: number };
  "text-message": { PatNum: number };
  /** With what shall be attached to a new one. `Subject` and `MsgType` are what the Windows app gives it there: "Treatment Plan". */
  "email-compose":
    | { EmailMessageNum: number }
    | {
        /** Null: it is about nobody, as a deposit slip for the accountant. */
        PatNum: number | null;
        Attach?: readonly EmailAttach[];
        Subject?: string;
        /** To somebody else than the patient, as a laboratory. Empty: nobody yet, and one types the address. */
        To?: string;
        /** It goes out from the clinic's address also when one has an address of one's own: the patient's clinic, else the one worked in. */
        From?: "Clinic";
        MsgType?: Schemas["EmailMessageSource"];
        /** What stands in it already, above the autograph. */
        Text?: string;
        /** It went out. Who opened the panel is done with what stood in it. */
        onSent?: () => void;
      };
  /** A patient's letters and labels, or the properties of one chart letter. */
  letters: { PatNum: number; tab?: "letter" | "merge" | "chart" | "labels" } | { DocNum: number };
  /** With `Text` a new one is begun with it, for the patient alone. It is stored only when somebody saves it. */
  popups: { PatNum: number; Text?: string };
  /**
   * A new consent form: one of the practice's, or with null the one that every practice has. It asks for what the form wants and isn't given, and goes
   * to the page that fills it. `TreatmentPlanProcNums`: those that the form's text lists, in place of all planned ones.
   */
  "patient-forms": {
    PatNum: number;
    SheetDefNum: number | null;
    ProcNums?: readonly number[];
    TreatmentPlanProcNums?: readonly number[];
  };
  statement: { StatementNum: number } | { PatNum: number };
  /** On its page: a plan of the patient is added or looked at. */
  "patient-insurance": { PatNum: number };
  /**
   * Without a patient it is a task for somebody in the practice. With an appointment of the patient it is about that; where the practice
   * wants one open task for an appointment at most, the one that is open opens instead.
   */
  task:
    | { TaskNum: number }
    /** `onMade`: it was saved. */
    | { PatNum: number | null; AptNum?: number; Descript?: string; onMade?: () => void };
  "lab-case": { LabCaseNum: number } | { PatNum: number; AptNum?: number; ProcNums?: readonly number[] };
  /** Of whoever is signed in. */
  "time-clock": Record<string, never>;
  "treatment-plan": { TreatPlanNum: number } | { PatNum: number };
  /** Materials Used of these procedures. */
  supplies: { ProcNums: readonly number[] };
  /** Attachments for the Claim: what the payers want for these procedures, before there is a claim. */
  "procedure-attachments": { ProcNums: readonly number[] };
  /**
   * Visit Summary: what was done at a visit, what comes next and the aftercare, for the patient to take home. `day`: of the visit; without it the last
   * one on which something was completed. With the appointment, where it is opened from one.
   */
  "visit-summary": { PatNum: number; AptNum?: number; day?: string };
  /** Write Letter: to the one that the patient was referred to. */
  "referral-letter": { PatNum: number; RefAttachNum: number };
  /**
   * Write Narrative: what the payer is told of this claim. It changes nothing of the claim: the page that opens it takes the text over, over this panel
   * (`comesBack`), and once the claim was saved with it nobody is asked about it any more.
   */
  "claim-narrative": {
    PatNum: number;
    ClaimNum: number;
    carrier: string;
    /** How a text is as a claim's note, and how many letters of it reach the payer. */
    note: { plain: (text: string) => string; most: number };
    /** The whole new note. */
    onNote: (note: string) => void;
    onFile: (text: string) => void;
    whyNoFile?: string | undefined;
  };
}

/** For the component of a panel: `export default function Commlog({ inputs, onClose }: PanelProps<"commlog">)`. */
export interface PanelProps<Id extends keyof PanelInputs> {
  inputs: PanelInputs[Id];
  onClose: () => void;
}

function Foreign({ id, inputs }: { id: string; inputs: object }) {
  const { close } = useSidePanel();
  const name = placeOf(id)?.title ?? id;
  const Part = panelParts.get(id) as ComponentType<{ inputs: object; onClose: () => void }> | undefined;
  if (!Part)
    return (
      <Panel title={name} onClose={close}>
        <Where id={id} isPart />
      </Panel>
    );
  return (
    <CatchBoundary
      getResetKey={() => id}
      errorComponent={(fault) => (
        <Panel title={name} onClose={close}>
          <Wrong {...fault} />
        </Panel>
      )}
    >
      <Suspense
        fallback={
          <Panel title={name} onClose={close}>
            <Loading />
          </Panel>
        }
      >
        <Part inputs={inputs} onClose={close} />
      </Suspense>
    </CatchBoundary>
  );
}

/**
 * Opens the panel of a place: `openPanel("procedure", { ProcNum: 4471 })`. If that record is open already, it stays as it is. Until a place
 * is built, the panel says where to find it in the Windows app.
 */
export function useOpenPanel(): <Id extends keyof PanelInputs>(
  id: Id,
  inputs: PanelInputs[Id],
  opening?: Omit<Opening, "name">,
) => Promise<boolean> {
  const { open } = useSidePanel();
  return useCallback(
    (id, inputs, opening) =>
      open(<Foreign id={id} inputs={inputs} />, { ...opening, name: `${id} ${JSON.stringify(inputs)}` }),
    [open],
  );
}
