// SPDX-License-Identifier: AGPL-3.0-or-later
// Who is calling, on every page (FormSoftphoneIncoming, FormSoftphone: the caller's band). The desk phone answers; nothing here does, and nothing
// takes the keyboard from what somebody is doing. What rings stands there whole; once it is answered, one line of it is left until it is over.
import { useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useApi } from "../../../app/data";
import { wordsFor } from "../../../app/form";
import { usePatient } from "../../../app/patient";
import { openingOf } from "../../../app/places";
import { troubleOf } from "../../../app/problems";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { TextField } from "../../../ui/Field";
import styles from "../Caller.module.css";
import { type Call, type Caller, callerOf, shownCalls } from "../caller";
import { useAddNumber, useOpenContact } from "../parts";
import { ofCalls } from "../use";
import { oneLine, phoneText } from "../words";

export default function CallerNotice() {
  const { isKnown, may } = useRights();
  const answer = useApi("listCommLiveCalls", {}, { isOn: isKnown && may("CommContacts"), old: ofCalls });
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());
  /** Whose number is being typed: that call stays when it is over. */
  const [kept, setKept] = useState<Call | null>(null);
  const live = answer.data?.data;
  const [since, setSince] = useState<string>();
  if (since === undefined && live) setSince(live.ServerDateTime);
  const all = live?.IsEnabled === false || live?.IsStale ? [] : (live?.Items ?? []);
  const calls = shownCalls(all, hidden, kept, since);
  return (
    // It is there before anybody calls, so that those who hear the page are told.
    <section className={styles.calls} aria-label="Phone calls" aria-live="polite">
      {calls.map((call) => (
        <One
          key={call.CallNum}
          call={call}
          isOver={call.isOver}
          onKeep={(is) => setKept(is ? call : null)}
          onHide={() => {
            setHidden(new Set([...hidden, call.CallNum]));
            if (kept?.CallNum === call.CallNum) setKept(null);
          }}
        />
      ))}
    </section>
  );
}

function One({
  call,
  isOver,
  onKeep,
  onHide,
}: {
  call: Call;
  isOver: boolean;
  onKeep: (is: boolean) => void;
  onHide: () => void;
}) {
  const title = useId();
  const isRinging = call.State === "Ringing" && !isOver;
  /** Undefined: nobody has chosen, so it is whole as long as it rings. */
  const [isOpen, setOpen] = useState<boolean>();
  const isWhole = isOpen ?? isRinging;
  const phone = call.Phone ?? null;
  const match = useApi("findCommPhoneNumber", { Body: { Phone: phone ?? "" } }, { isOn: phone !== null });
  const caller = match.data && callerOf(match.data.data);
  const name = caller?.patients[0]?.name ?? caller?.contact?.name ?? oneLine(call.ContactName, 100);
  const number = phone === null ? "No caller ID" : phoneText(phone);
  const state = isOver ? "The call is over" : isRinging ? "Is calling" : "On a call";
  return (
    <article data-foot="" className={`${styles.call} ${isRinging ? styles.ringing : ""}`} aria-labelledby={title}>
      <div className={styles.head}>
        <h2 id={title}>
          <span className={styles.quiet}>{state}</span>
          <span>{name || number}</span>
        </h2>
        {!isRinging && (
          <Button kind="subtle" onPress={() => setOpen(!isWhole)}>
            {isWhole ? "Less" : "More"}
          </Button>
        )}
        <Button kind="subtle" icon="close" iconOnly onPress={onHide}>
          {`Hide the call of ${name || number}`}
        </Button>
      </div>
      {isWhole && (
        <>
          {name && <p className={styles.number}>{number}</p>}
          {call.CallerName && <p className={styles.quiet}>{`Caller ID: ${oneLine(call.CallerName, 100)}`}</p>}
          {phone === null ? (
            <Hidden CallNum={call.CallNum} onKeep={onKeep} onDone={onHide} />
          ) : caller ? (
            <Who caller={caller} phone={phone} />
          ) : match.error ? (
            <p>{`Who is calling can't be looked up: ${troubleOf(match.error).title}`}</p>
          ) : (
            <p className={styles.quiet}>Looking up who is calling...</p>
          )}
        </>
      )}
    </article>
  );
}

function Who({ caller: { say, patients, businesses, contact, isNew }, phone }: { caller: Caller; phone: string }) {
  const { select } = usePatient();
  const { history } = useRouter();
  const openContact = useOpenContact();
  const { addAndOpen, isSaving } = useAddNumber();
  const openChart = async (PatNum: number) => {
    await select(PatNum);
    history.push(openingOf(PatNum));
  };
  return (
    <>
      {say && <p>{say}</p>}
      {(patients.length > 0 || businesses.length > 0) && (
        <ul className={styles.list}>
          {patients.map((one) => (
            <li key={`${one.PatNum} ${one.about}`}>
              <span>
                <strong>{one.name}</strong>
                <span className={styles.quiet}>{one.about}</span>
              </span>
              <Button onPress={() => void openChart(one.PatNum)}>
                Open chart
                {patients.length > 1 && <span className="only-read">{` of ${one.name}`}</span>}
              </Button>
            </li>
          ))}
          {businesses.map((one) => (
            <li key={one}>{one}</li>
          ))}
        </ul>
      )}
      {contact && (
        <div className={styles.contact}>
          <span>
            {patients.length === 0 && <strong>{contact.name}</strong>}
            <span className={contact.isSpam ? styles.spam : styles.quiet}>
              {contact.isSpam ? "Marked spam" : `In the CRM: ${contact.about}`}
            </span>
          </span>
          <Button onPress={() => openContact(contact.ContactNum)}>Open contact</Button>
        </div>
      )}
      {isNew && (
        <Button busy={isSaving} onPress={() => void addAndOpen({ Phone: phone })}>
          Add and open
        </Button>
      )}
    </>
  );
}

/** The number was hidden: whoever asked for it moves the call to the person. */
function Hidden({ CallNum, onKeep, onDone }: { CallNum: number; onKeep: (is: boolean) => void; onDone: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [fault, setFault] = useState<string | null>(null);
  const { save, isSaving } = useSave("assignCommCallNumber");
  const openContact = useOpenContact();
  const move = async () => {
    const Phone = (text ?? "").trim();
    if (!Phone) return setFault("Enter the phone number.");
    const saved = await save({ Path: { CallNum }, Body: { Phone } });
    if (!saved.ok) return setFault(wordsFor(saved.error));
    onDone();
    if (saved.data.ContactNum) openContact(saved.data.ContactNum);
  };
  if (text === null)
    return (
      <>
        <p>The caller's number is hidden.</p>
        <Button
          onPress={() => {
            setText("");
            onKeep(true);
          }}
        >
          Got their number?
        </Button>
      </>
    );
  return (
    <>
      <TextField
        label="Their number"
        value={text}
        fault={fault}
        onChange={(next) => {
          setText(next);
          setFault(null);
        }}
      />
      <div className={styles.buttons}>
        <Button kind="primary" busy={isSaving} onPress={() => void move()}>
          Move this call to that number
        </Button>
        <Button
          onPress={() => {
            setText(null);
            setFault(null);
            onKeep(false);
          }}
        >
          Cancel
        </Button>
      </div>
    </>
  );
}
