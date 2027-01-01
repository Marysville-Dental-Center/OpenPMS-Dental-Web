// SPDX-License-Identifier: AGPL-3.0-or-later
// CareCredit's own pages, for every page that leads to one: a purchase, a refund, an application, an offer. The API talks to CareCredit and gives the
// address of the page, which holds a session: it is opened at once in a tab of its own, and is kept and written nowhere. What came of it the API asks
// when somebody says that they are done, or leaves (CareCreditL.ShowPage, PullbackOnClose); its job asks again later, so nothing is lost
// when nobody does.
import { useEffect, useRef, useState } from "react";
import type { Operations, Schemas } from "../api/types";
import { Bar } from "../ui/Bar";
import { Button } from "../ui/Button";
import { showMoney, toCents } from "../ui/money";
import { Panel } from "../ui/Panel";
import { useApi } from "./data";
import { isPrefOn, type Lists, prefOf } from "./lists";
import { useTell } from "./notice";
import { useSidePanel } from "./panel";
import { hasFeature } from "./picking/server";
import { troubleOf } from "./problems";
import { isCancelled, useSaveAsking } from "./questions";
import { useSave } from "./saving";

export type CareCreditAsking = Operations["openCareCreditPage"]["Body"];
type Answer = Schemas["SystemCareCreditResponse"];

/** The address that the API gave, if it is a page on the web elsewhere. That it is CareCredit's the API has looked at. */
export function safePage(address: string | undefined): string | null {
  try {
    const url = new URL(address ?? "");
    const isElsewhere =
      url.protocol === "https:" && url.host !== window.location.host && !url.username && !url.password;
    return isElsewhere ? url.href : null;
  } catch {
    return null;
  }
}

/** What CareCredit answered, for a person. */
export function careCreditText({ ProcessingStatus, TransType, Amount = 0, ErrorDescription, PayNum }: Answer): {
  kind: "done" | "info" | "warning";
  text: string;
} {
  const amount = `$${showMoney(toCents(Amount))}`;
  if (ProcessingStatus === "Completed") {
    const onAccount = PayNum ? " The payment is on the account." : "";
    if (TransType === "Refund") return { kind: "done", text: `CareCredit has given back ${amount}.${onAccount}` };
    if (TransType === "Purchase")
      return {
        kind: "done",
        text: `CareCredit has the purchase of ${amount}.${onAccount || " The payment is put on the account by itself: do not enter it by hand."}`,
      };
    return { kind: "done", text: "It is done at CareCredit." };
  }
  const known: Readonly<Record<string, string>> = {
    PreApproved: "The patient is pre-approved.",
    AccountFound: "The patient has a CareCredit account.",
    Declined: "Unable to pre-approve. Refer the patient to the credit application.",
    AccountNotFoundQS: "No account was found. Refer the patient to the credit application.",
    CallForAuth: "CareCredit wants a call for the authorization.",
    DupQS: "This offer was made already. Refer the patient to the home page of QuickScreen.",
    Cancelled: "It was cancelled.",
    Expired: "The page has expired. Nothing was done.",
  };
  const text = known[ProcessingStatus];
  if (text) return { kind: "info", text };
  if (["Created", "Pending"].includes(ProcessingStatus))
    return {
      kind: "info",
      text:
        TransType === "Purchase"
          ? "CareCredit has not finished this purchase. If the patient finishes it later, the payment is put on the account by itself: do not enter it by hand."
          : "CareCredit has not finished it. What comes of it shows in Card Transactions.",
    };
  return { kind: "warning", text: `CareCredit didn't do it. ${ErrorDescription ?? ""}`.trim() };
}

const unfinished = (TransType: "Purchase" | "Refund") =>
  careCreditText({ ProcessingStatus: "Pending", TransType } as Answer);

const closeTab = (tab: Window | null) => tab?.close();
/** The page there can't reach back to this one. */
function leadTo(tab: Window | null, page: string): void {
  if (!tab) return;
  tab.opener = null;
  tab.location.replace(page);
}

const words = (error: unknown): string => {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
};

export interface Offer {
  text: string;
  /** With where it is, whose, and the clinic it is a whole request. */
  asking: (portion: number) => Pick<CareCreditAsking, "LandingPage" | "EstimatedFeeAmount" | "PurchaseAmount">;
}
/**
 * What an appointment of a patient with this state offers (ControlAppt:637). `portion`: what the patient is expected to pay for it. Null: nothing. Nor
 * where staff may not send applications for patients (`mayNotApply`).
 */
export function offerOf(status: string | undefined): Offer | null {
  const state = (status ?? "").toLowerCase();
  if (state === "pre-approved")
    return {
      text: "CareCredit Accept/Decline Offer",
      asking: (portion) => ({ LandingPage: "QS", EstimatedFeeAmount: portion }),
    };
  const isToApply = ["unable to pre-approve - ", "account not found - "].some(
    (begin) => state === `${begin}refer patient to credit application`,
  );
  return isToApply
    ? {
        text: "CareCredit Application Needed",
        asking: (portion) => ({ LandingPage: "AP", PurchaseAmount: portion, EstimatedFeeAmount: portion }),
      }
    : null;
}

/**
 * What the patient's field for CareCredit says: the one that the practice has chosen in CareCredit's setup (PatFieldDefs.GetPatFieldCareCredit), and
 * not any other of its kind. `undefined` without a chosen one, or when that is of another kind by now.
 */
export function careCreditStatus(
  fields: readonly { FieldName?: string; FieldValue?: string }[],
  { Programs, ProgramProperties, PatFieldDefs }: Lists<"Programs" | "ProgramProperties" | "PatFieldDefs">,
): string | undefined {
  const link = Programs.find(({ ProgName }) => ProgName === "CareCredit")?.ProgramNum;
  const chosen = ProgramProperties.find(
    (one) => one.ProgramNum === link && one.PropertyDesc === "CareCreditPatField",
  )?.PropertyValue;
  const def = PatFieldDefs.find((one) => String(one.PatFieldDefNum) === chosen && one.FieldType === "CareCreditStatus");
  return def && fields.find(({ FieldName }) => FieldName === def.FieldName)?.FieldValue;
}

/**
 * In California staff may not send an application for a patient (CareCredit.IsStaffApplicationRestricted). The state is that of the clinic, else of
 * the practice.
 */
export function mayNotApply(ClinicNum: number | null, { Clinics, Prefs }: Lists<"Clinics" | "Prefs">): boolean {
  const clinic = isPrefOn(Prefs, "EasyNoClinics") ? undefined : Clinics.find((one) => one.ClinicNum === ClinicNum);
  const state = clinic?.State?.trim() || prefOf(Prefs, "PracticeST").trim();
  return ["ca", "california"].includes(state.toLowerCase());
}

/** With what came of it; null when that isn't known. */
type OnDone = (answer: Answer | null) => void;

type Answers = Readonly<Record<string, string>>;
interface StartOptions {
  title: string;
  onDone?: OnDone;
  /** Where an answer has a place of its own, and not only among `Answers`. */
  withAnswers?: (asking: CareCreditAsking, answers: Answers) => CareCreditAsking;
}
const plain = (asking: CareCreditAsking, answers: Answers): CareCreditAsking => ({
  ...asking,
  Answers: { ...asking.Answers, ...(answers as Record<string, "Yes" | "No">) },
});

/** `start` belongs to somebody's click: the browser opens no window otherwise. */
export function useCareCredit(): {
  /** The answer says whether its page was opened. */
  start: (asking: CareCreditAsking, options: StartOptions) => Promise<boolean>;
  /** Of a recorded purchase: CareCredit gets its amount, its patient and its number from the API. */
  refund: (
    purchase: { CareCreditWebResponseNum: number; ClinicNum: number },
    from: "TransactionList" | "Payment",
    onDone?: OnDone,
  ) => Promise<boolean>;
  isOpening: boolean;
} {
  const { open } = useSidePanel();
  const tell = useTell();
  const { save, isSaving } = useSave("openCareCreditPage", { record: "the request at CareCredit" });
  const saveAsking = useSaveAsking();
  const parts = useApi("getCapabilities", {}).data?.data.Parts ?? [];
  const start = async (asking: CareCreditAsking, { title, onDone, withAnswers = plain }: StartOptions) => {
    let tab: Window | null = null;
    const { saved } = await saveAsking<"openCareCreditPage", string>(async (answers) => {
      // Before the answer comes, or the browser takes it for a window that nobody asked for.
      tab = window.open("", "_blank");
      const sent = await save({ Body: Object.keys(answers).length > 0 ? withAnswers(asking, answers) : asking });
      // A question stands on this page, and not behind an empty one.
      if (!sent.ok) tab?.close();
      return sent;
    });
    if (!saved.ok && isCancelled(saved.error)) return false;
    const page = saved.ok ? safePage(saved.data.PageUrl) : null;
    if (!saved.ok || !page) {
      if (saved.ok) closeTab(tab);
      tell({
        kind: "danger",
        text: saved.ok ? "The address of CareCredit's page isn't one that can be opened." : words(saved.error),
      });
      return false;
    }
    leadTo(tab, page);
    const given = {
      CareCreditWebResponseNum: saved.data.CareCreditWebResponseNum,
      title,
      page: tab ? null : page,
      money: moneyOf[asking.LandingPage] ?? null,
    };
    await open((close) => <Waiting {...given} {...(onDone && { onDone })} onClose={close} />, {
      name: `CareCredit ${saved.data.CareCreditWebResponseNum}`,
      comesBack: true,
      keepsPage: true,
    });
    return true;
  };
  return {
    start,
    refund: ({ CareCreditWebResponseNum, ClinicNum }, Source, onDone) =>
      start(
        {
          LandingPage: "RF",
          ClinicNum,
          RefundOfCareCreditWebResponseNum: CareCreditWebResponseNum,
          ...(hasFeature(parts, "/carecredit/pages", "CareCreditPageSource") && { Source }),
        },
        { title: "CareCredit, refund", ...(onDone && { onDone }) },
      ),
    isOpening: isSaving,
  };
}

/** Who leaves one of these has to hear what became of it, or does it a second time (FormPayment, RunCareCreditRouted). */
const moneyOf: Readonly<Record<string, "Purchase" | "Refund">> = { PR: "Purchase", RF: "Refund" };

/** While CareCredit's page is open elsewhere. */
function Waiting({
  CareCreditWebResponseNum,
  title,
  page,
  money,
  onDone,
  onClose,
}: {
  CareCreditWebResponseNum: number;
  title: string;
  /** Where the browser opened no window: then a link does it. */
  page: string | null;
  money: "Purchase" | "Refund" | null;
  onDone?: OnDone;
  onClose: () => void;
}) {
  const tell = useTell();
  const { save, isSaving } = useSave("pullbackCareCreditResponse", { hasOwnRule: true });
  const [wrong, setWrong] = useState<string | null>(null);
  const isAsked = useRef(false);
  const ask = () => {
    isAsked.current = true;
    return save({ Path: { CareCreditWebResponseNum }, Body: { ApplyResults: true } });
  };
  const isGone = useRef(false);
  const isEnded = useRef(false);
  const end = (answer: Answer | null) => {
    if (isEnded.current) return;
    isEnded.current = true;
    onDone?.(answer);
  };
  /** Also when the page with its form is gone. What isn't on the account, or not yet, stands until somebody has read it. */
  const say = (answer: Answer | null) => {
    if (!answer && !money) return;
    const isThere = answer?.ProcessingStatus === "Completed" && (money !== "Purchase" || Boolean(answer.PayNum));
    const said = answer ? careCreditText(answer) : unfinished(money ?? "Refund");
    tell(money && !isThere ? { ...said, stays: true } : said);
  };
  const isShown = useRef(false);
  const leave = useRef(() => {});
  leave.current = () => {
    isGone.current = true;
    end(null);
    // Already asked for: whoever asked says it when the answer comes.
    if (isAsked.current) return;
    // The API's job asks again. Who only looked something up needs no word.
    void ask().then((saved) => money && say(saved.ok ? saved.data : null));
  };
  /** The X of a purchase or a refund asks first, so that the form below ends with the answer. Pressed again it doesn't wait for it. */
  const close = async () => {
    if (!money || isAsked.current) return onClose();
    const saved = await ask();
    say(saved.ok ? saved.data : null);
    end(saved.ok ? saved.data : null);
    onClose();
  };
  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
      // In the development of React each effect ends once and begins again at once. Somebody who leaves as the panel opens has left all the same.
      queueMicrotask(() => {
        if (!isShown.current) leave.current();
      });
    };
  }, []);
  const finish = async () => {
    setWrong(null);
    const saved = await ask();
    if (!saved.ok) {
      if (isGone.current) return say(null);
      isAsked.current = false;
      return setWrong(words(saved.error));
    }
    say(saved.data);
    end(saved.data);
    onClose();
  };
  return (
    <Panel
      title={title}
      onClose={() => void close()}
      message={wrong && <Bar kind="danger">{wrong}</Bar>}
      buttons={
        <Button kind="primary" busy={isSaving} onPress={() => void finish()}>
          Get the result
        </Button>
      }
    >
      {page ? (
        <p>
          The browser opened no window.{" "}
          <a href={page} target="_blank" rel="noopener noreferrer">
            Open CareCredit's page
          </a>
        </p>
      ) : (
        <p>CareCredit's page is open in a tab of its own.</p>
      )}
      <p>When you are done there, get the result. Without it, it comes by itself after a while.</p>
    </Panel>
  );
}
