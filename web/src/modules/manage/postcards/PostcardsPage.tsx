// SPDX-License-Identifier: AGPL-3.0-or-later
// Postcards: a mailing from its receivers to its order, and the orders of late (FormAdvertisingPostcardsSend; docs/pages/postcards.md).
import { useEffect, useRef, useState } from "react";
import { ApiError, ask as read } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { useAddress } from "../../../app/address";
import { serverNow } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useSidePanel, useUnsaved } from "../../../app/panel";
import { useRights } from "../../../app/rights";
import { isInDoubt, useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Card, PageHead } from "../../../ui/Card";
import { DateField } from "../../../ui/DateField";
import { useAsk } from "../../../ui/Dialog";
import { type Day, shortDate, useToday } from "../../../ui/dates";
import { CheckField, ChoiceField, Fields } from "../../../ui/Field";
import { dollars } from "../../../ui/money";
import { PickField } from "../../../ui/PickField";
import { Failed, Loading, Locked } from "../../../ui/States";
import { NewDesign } from "./NewDesign";
import { Orders } from "./Orders";
import styles from "./Postcards.module.css";
import {
  classesOf,
  type Design,
  designText,
  designWarning,
  type Estimate,
  isPriceGood,
  lineText,
  type MailClass,
  mailClasses,
  mostPatients,
  nameOf,
  outcomeText,
  type Patient,
  portal,
  postcardWords,
  recipientNotes,
  safeAddress,
} from "./postcards";
import { SelectPatients } from "./SelectPatients";

const none = { old: { types: [] } };
const noDesigns: readonly Design[] = [];

export function PostcardsPage() {
  const { missing, isKnown } = useRights();
  const blocked = missing("Advertising");
  const { lists } = useLists("Programs", "Clinics");
  const me = useApi("getAuthMe", {}).data?.data;
  const [{ clinic }, setAddress] = useAddress();
  if (isKnown && blocked.needs)
    return (
      <div className={styles.page}>
        <PageHead title="Postcards" />
        <Locked {...blocked} />
      </div>
    );
  if (!lists || !me) return <Loading />;
  if (!lists.Programs.some((one) => one.ProgName === "PostcardMania" && one.Enabled))
    return (
      <div className={styles.page}>
        <PageHead title="Postcards" />
        <p>Postcards are turned off. They can be turned on in Setup, Program Links, PostcardMania.</p>
      </div>
    );
  const own = lists.Clinics.filter(
    (one) => !one.IsHidden && (!me.Clinics.IsRestricted || me.Clinics.ClinicNums.includes(one.ClinicNum)),
  ).map((one) => ({ value: one.ClinicNum, text: one.Abbr }));
  const clinics = !me.Clinics.Enabled
    ? []
    : me.Clinics.IsRestricted
      ? own
      : [{ value: 0, text: "Practice (no clinic)" }, ...own];
  const wanted = Number(clinic);
  const ClinicNum = clinics.find(({ value }) => String(value) === clinic)?.value ?? clinics[0]?.value ?? 0;
  return (
    <Mailing
      key={ClinicNum}
      ClinicNum={ClinicNum}
      picker={
        clinics.length > 0 && (
          <PickField
            label="Clinic"
            value={Number.isNaN(wanted) ? ClinicNum : ClinicNum}
            choices={clinics}
            onChange={(next) => setAddress({ clinic: String(next ?? 0) })}
          />
        )
      }
    />
  );
}

/** The mailing that was priced, and whether its order went out without an answer. */
interface Priced {
  /** Of what: another mailing is another price. */
  of: string;
  estimate: Estimate;
  sent: Operations["orderPostcards"]["Body"] | null;
}

function Mailing({ ClinicNum, picker }: { ClinicNum: number; picker: React.ReactNode }) {
  const today = useToday();
  const ask = useAsk();
  const tell = useTell();
  const { open, close } = useSidePanel();
  const state = useApi("getPostcards", { Query: { ClinicNum } }, none);
  const isReady = state.data?.data.IsConfigured ?? false;
  const designs = useApi("listPostcardDesigns", { Query: { ClinicNum } }, { ...none, isOn: isReady, keepsLast: true });
  const all = designs.data?.data.Items ?? noDesigns;
  const [isSelecting, setSelecting] = useState(false);
  /** Who was chosen, and who of them was taken out for their address. */
  const [patients, setPatients] = useState<readonly Patient[]>([]);
  const [without, setWithout] = useState<ReadonlySet<number>>(new Set());
  const [isHousehold, setHousehold] = useState(false);
  const [designID, setDesignID] = useState<number | null>(null);
  const [wantedClass, setWantedClass] = useState<MailClass | null>(null);
  const [mailDate, setMailDate] = useState<Day | null>(today);
  const [dateFault, setDateFault] = useState<string | null>(null);
  const [counted, setCounted] = useState<Schemas["PostcardRecipients"] | null>(null);
  const [priced, setPriced] = useState<Priced | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Schemas["PostcardOrder"] | null>(null);
  const [doing, setDoing] = useState<string | null>(null);
  const { save: order } = useSave("orderPostcards", { hasOwnRule: true });
  const orders = useRef<{ refetch: () => Promise<void> }>(null);
  const turn = useRef(0);

  const design = all.find(({ DesignID }) => DesignID === designID) ?? all[0];
  const classes = classesOf(design);
  const fallback = state.data?.data.DefaultMailClass ?? "FirstClass";
  const mailClass = [wantedClass, fallback].find((one) => one && classes.includes(one)) ?? classes[0] ?? "FirstClass";
  const PatNums = patients.map(({ PatNum }) => PatNum).filter((num) => !without.has(num));
  const receivers = { ClinicNum, PatNums, IsOneCardPerHousehold: isHousehold };
  const mailing = { ...receivers, DesignID: design?.DesignID ?? 0, MailClass: mailClass, MailDate: mailDate ?? "" };
  const of = JSON.stringify(mailing);
  const now = priced?.of === of ? priced : null;
  const isAgreed = state.data?.data.IsAgreementOnFile ?? false;
  useUnsaved(patients.length > 0 && outcome === null);

  // The server counts them by the addresses that are stored now.
  const who = JSON.stringify(receivers);
  // biome-ignore lint/correctness/useExhaustiveDependencies: counted anew for other receivers only
  useEffect(() => {
    turn.current += 1;
    const mine = turn.current;
    setCounted(null);
    if (PatNums.length === 0) return;
    read("checkPostcardRecipients", { Body: receivers }).then(
      ({ data }) => turn.current === mine && setCounted(data),
      (error: unknown) => turn.current === mine && setTrouble(postcardWords(error)),
    );
  }, [who]);

  /** One thing at a time, with the word for it. */
  const during = async <T,>(words: string, run: () => Promise<T>): Promise<T | null> => {
    setTrouble(null);
    setDoing(words);
    try {
      return await run();
    } catch (error) {
      setTrouble(postcardWords(error));
      return null;
    } finally {
      setDoing(null);
    }
  };

  const fault = (): string | null => {
    if (!design) return "Pick a design.";
    if (PatNums.length === 0 || counted?.Recipients === 0)
      return "Select at least one patient with a complete US mailing address.";
    if (PatNums.length > mostPatients) return "One mailing takes 50,000 patients at most. Choose fewer.";
    if (dateFault || !mailDate) return "Enter a valid mail date.";
    return mailDate < today ? "The mail date can't be in the past." : null;
  };
  const estimateIt = async (): Promise<Priced | null> => {
    const wrong = fault();
    if (wrong) {
      setTrouble(wrong);
      return null;
    }
    const answer = await during("Getting an estimate", () => read("estimatePostcards", { Body: mailing }));
    if (!answer) return null;
    const next = { of, estimate: answer.data, sent: null };
    setPriced(next);
    return next;
  };
  const checkAddresses = async () => {
    const check = await during("Checking addresses", async () => {
      const { data } = await read("checkPostcardRecipients", { Body: { ...receivers, IsAskingVendor: true } });
      let running = data.Check;
      while (running?.State === "Running") {
        setDoing(`Checking addresses: ${running.Checked} of ${running.Addresses}`);
        await new Promise((go) => setTimeout(go, 3000));
        running = (await read("getPostcardCheck", { Query: { CheckID: running.CheckID } })).data;
      }
      return running ?? null;
    });
    if (!check) return;
    if (check.State === "Failed") {
      setTrouble("The vendor's check of the addresses failed. Try again.");
      return;
    }
    const bad = new Set(check.InvalidPatNums);
    const names = patients.filter(({ PatNum }) => bad.has(PatNum)).map(nameOf);
    const counts = `Valid addresses: ${check.ValidAddresses}. Invalid addresses: ${check.InvalidAddresses}.`;
    if (names.length === 0) {
      tell({ kind: "info", text: counts });
      return;
    }
    const isSure = await ask({
      title: "Remove the invalid addresses from this mailing?",
      text: `${counts} ${names.slice(0, 20).join("; ")}${names.length > 20 ? "; ..." : ""}`,
      yes: "Remove them",
      no: "Keep them",
    });
    if (isSure) setWithout(new Set([...without, ...bad]));
  };

  const send = async (mine: Priced, Body: Operations["orderPostcards"]["Body"]): Promise<void> => {
    setTrouble(null);
    setDoing("Placing the order");
    const saved = await order({ Body });
    setDoing(null);
    await orders.current?.refetch();
    if (saved.ok) {
      setOutcome(saved.data);
      // An estimate buys once: the same mailing again is another purchase, and has its own price.
      setPriced(null);
      return;
    }
    const { error } = saved;
    if (isInDoubt(error)) {
      setPriced({ ...mine, sent: Body });
      setTrouble(
        "It is not known whether the order reached the vendor. Press Place order again: it is never ordered twice.",
      );
      return;
    }
    if (error instanceof ApiError && error.code === "confirm_required") {
      const isSure = await ask({
        title: "Place this order too?",
        text: "Another postcard order of this clinic may have been placed: the postcard service gave no clear answer to it. It is under Recent Orders. This may be the same mailing.",
        yes: "Place this order too",
        no: "Don't order",
        isCareful: true,
      });
      if (isSure) await send(mine, { ...Body, Confirm: ["order_in_doubt"] });
      return;
    }
    setPriced(null);
    setTrouble(postcardWords(error));
  };
  const place = async () => {
    setOutcome(null);
    if (now?.sent) {
      await send(now, now.sent);
      return;
    }
    if (priced?.sent) {
      const isSure = await ask({
        title: "Go on with another mailing?",
        text: "It is not known whether the last order reached the vendor. Check Recent Orders before mailing it again.",
        yes: "Go on with this mailing",
        no: "Go back",
        isCareful: true,
      });
      if (!isSure) return;
    }
    const wrong = fault();
    if (wrong) {
      setTrouble(wrong);
      return;
    }
    const mine = now && isPriceGood(now.estimate, serverNow() ?? Date.now()) ? now : await estimateIt();
    if (!mine || !design) return;
    const { Recipients, EstimatedTotal, EstimateID, Environment } = mine.estimate;
    const isTest = Environment === "Sandbox";
    const isSure = await ask({
      title: "Place the order?",
      text: (
        <>
          <p>This places a paid order with the vendor.</p>
          <p>{`Recipients: ${Recipients.Recipients}`}</p>
          <p>{`Design: ${designText(design)}`}</p>
          <p>{`Mail class: ${mailClasses[mailClass]}, mail date: ${shortDate(mailDate)}`}</p>
          <p>{`Estimated total: ${dollars(EstimatedTotal)}`}</p>
          <p>{`Environment: ${isTest ? "Sandbox (nothing is printed or mailed)" : "Production"}`}</p>
        </>
      ),
      yes: "Place the order",
      no: "Go back",
      isCareful: true,
    });
    if (isSure) await send(mine, { EstimateID });
  };

  const editor = async (Body: Omit<Operations["openPostcardDesign"]["Body"], "ClinicNum">) => {
    // Before the answer comes, or the browser takes it for a window that nobody asked for.
    const tab = window.open("", "_blank");
    const answer = await during("Opening the design editor", () =>
      read("openPostcardDesign", { Body: { ClinicNum, ...Body } }),
    );
    const address = safeAddress(answer?.data.Url);
    if (!answer || !address || !tab) {
      tab?.close();
      if (answer)
        setTrouble(
          address
            ? "The browser didn't open the editor. Allow this page to open windows, and try again."
            : "The editor address the postcard service returned is not allowed.",
        );
      return;
    }
    tab.opener = null;
    tab.location.href = address;
    setDesignID(answer.data.DesignID);
    await designs.refetch();
  };

  if (isSelecting)
    return (
      <SelectPatients
        before={patients}
        onBack={() => setSelecting(false)}
        onDone={(chosen) => {
          setPatients(chosen);
          setWithout(new Set());
          setOutcome(null);
          setSelecting(false);
        }}
      />
    );
  if (!state.data)
    return state.error ? (
      <Failed title="Postcards couldn't be read" onRetry={() => void state.refetch()}>
        <p>{postcardWords(state.error)}</p>
      </Failed>
    ) : (
      <Loading />
    );
  const { ReturnAddress, Environment } = state.data.data;
  const busy = doing !== null;
  const noAccount = isReady ? {} : { why: "There is no account with the postcard service." };
  const notNow = !isReady
    ? noAccount
    : !isAgreed
      ? { why: "No agreement with the vendor is recorded." }
      : PatNums.length === 0
        ? { why: "Select patients first." }
        : {};
  const warning = design && designWarning(design);
  const proof = safeAddress(design?.ProofFront);
  return (
    <div className={styles.page}>
      <PageHead
        title="Postcards"
        actions={
          <Button onPress={() => window.open(portal, "_blank", "noopener,noreferrer")}>Open vendor portal</Button>
        }
      />
      {!isReady ? (
        <Bar kind="warning">No API key and secret are set up for this clinic or the default. Use Setup.</Bar>
      ) : (
        Environment === "Sandbox" && <Bar kind="info">Sandbox: nothing will be printed or mailed.</Bar>
      )}
      {!isAgreed && (
        <Bar kind="warning">
          Patient names and addresses can't be sent until Setup records that a signed business associate agreement with
          the vendor is on file.
        </Bar>
      )}
      {trouble && (
        <Bar kind="danger" onClose={() => setTrouble(null)}>
          {trouble}
        </Bar>
      )}
      {outcome && (
        <Bar
          kind={outcome.State === "Placed" ? "done" : outcome.State === "Refused" ? "danger" : "warning"}
          onClose={() => setOutcome(null)}
        >
          {outcomeText(outcome)}
        </Bar>
      )}
      <div className={styles.halves}>
        <Card title="Mailing" icon="mail">
          <div className={styles.stack}>
            {picker}
            <div className={styles.row}>
              <span>Recipients</span>
              <strong className={styles.count}>{PatNums.length === 0 ? 0 : (counted?.Recipients ?? "...")}</strong>
              <Button onPress={() => setSelecting(true)}>Select Patients</Button>
            </div>
            <CheckField
              label="One card per household, addressed to the guarantor"
              checked={isHousehold}
              onChange={setHousehold}
            />
            {counted && recipientNotes(counted) && <p className={styles.quiet}>{recipientNotes(counted)}</p>}
            <PickField
              label="Design"
              value={design?.DesignID ?? null}
              none={designs.error ? "The designs couldn't be read" : "No design yet"}
              choices={all.map((one) => ({ value: one.DesignID, text: designText(one) }))}
              onChange={setDesignID}
            />
            {designs.error && <p className={styles.warning}>{postcardWords(designs.error)}</p>}
            {warning && <p className={styles.warning}>{warning}</p>}
            <div className={styles.row}>
              <Button
                busy={busy}
                {...(!design
                  ? { why: "Pick a design." }
                  : design.IsUpload && { why: "Uploaded designs can't be edited here." })}
                onPress={() => design && void editor({ DesignID: design.DesignID })}
              >
                Edit design
              </Button>
              <Button
                busy={busy}
                {...noAccount}
                onPress={() =>
                  void open(
                    <NewDesign
                      onMake={(made) => {
                        close();
                        void editor(made);
                      }}
                      onClose={close}
                    />,
                    { name: "new postcard design", keepsPage: true },
                  )
                }
              >
                New design
              </Button>
              <Button {...noAccount} onPress={() => void designs.refetch()}>
                Refresh the designs
              </Button>
            </div>
            <Fields>
              <ChoiceField
                label="Mail class"
                value={mailClass}
                choices={classes.map((value) => ({ value, text: mailClasses[value] }))}
                onChange={setWantedClass}
              />
              <DateField
                label="Mail date"
                value={mailDate}
                fault={dateFault}
                onChange={(next, wrong) => {
                  setMailDate(next);
                  setDateFault(wrong);
                }}
              />
            </Fields>
            <div>
              <span className={styles.quiet}>Return address</span>
              <p className={styles.address}>
                {ReturnAddress ?? "None. Enter the practice or clinic address so cards carry a return address."}
              </p>
            </div>
          </div>
        </Card>
        <div className={styles.stack}>
          <Card title="Proof (front)">
            {proof ? (
              <Button icon="open" onPress={() => window.open(proof, "_blank", "noopener,noreferrer")}>
                Look at the proof
              </Button>
            ) : (
              <p className={styles.quiet}>The vendor has no picture of this design.</p>
            )}
          </Card>
          <Card title="Estimated total">
            <div className={styles.stack}>
              {now ? (
                <>
                  <strong className={styles.count}>{dollars(now.estimate.EstimatedTotal)}</strong>
                  {now.estimate.LineItems.slice(0, 3).map((one) => (
                    <p key={one.Name} className={styles.quiet}>
                      {lineText(one, dollars)}
                    </p>
                  ))}
                </>
              ) : (
                <p className={styles.quiet}>Not estimated yet. An estimate buys nothing.</p>
              )}
              <div className={styles.row}>
                <Button busy={busy} {...notNow} onPress={() => void checkAddresses()}>
                  Check addresses
                </Button>
                <Button
                  busy={busy}
                  {...notNow}
                  {...(now?.sent && { why: "Its order went out. Press Place order again." })}
                  onPress={() => void estimateIt()}
                >
                  Estimate
                </Button>
                <Button kind="primary" busy={busy} {...notNow} onPress={() => void place()}>
                  {now?.sent ? "Place order again" : "Place order..."}
                </Button>
              </div>
              <p role="status" className={styles.quiet}>
                {doing ? `${doing}...` : ""}
              </p>
            </div>
          </Card>
        </div>
      </div>
      <Orders
        ref={orders}
        ClinicNum={ClinicNum}
        state={state.data.data}
        reread={async () => void (await state.refetch())}
        onOutcome={setOutcome}
        onTrouble={setTrouble}
      />
    </div>
  );
}
