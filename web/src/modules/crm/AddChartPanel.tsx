// SPDX-License-Identifier: AGPL-3.0-or-later
// A chart for a contact: the one that is there already, or a new one without typing again.
import { useState } from "react";
import { ApiError } from "../../api/client";
import type { Schemas } from "../../api/types";
import { useApi } from "../../app/data";
import { useTell } from "../../app/notice";
import { useSidePanel } from "../../app/panel";
import { SelectPatient } from "../../app/SelectPatient";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Facts } from "../../ui/Card";
import { useAsk } from "../../ui/Dialog";
import { shortDate } from "../../ui/dates";
import { Panel, Section } from "../../ui/Panel";
import { Loading } from "../../ui/States";
import styles from "./Contact.module.css";
import { Trouble, wordsFor } from "./parts";
import { type Contact, oneLine, phoneText } from "./words";

type Candidate = Schemas["CommPatientCandidate"];
const matched = { Phone: "number", Name: "name", Email: "email" } as const;

/** What a new chart will carry. */
export function carriedOf(contact: Contact): readonly { name: string; value: string }[] {
  const clean = (text: string | null | undefined) => oneLine(text, 200);
  const place = [contact.State, contact.Zip].map(clean).filter(Boolean).join(" ");
  return [
    { name: "Name", value: [contact.FName, contact.LName].map(clean).filter(Boolean).join(" ") },
    { name: "Goes by", value: clean(contact.Preferred) },
    { name: "Date of birth", value: contact.Birthdate ? shortDate(contact.Birthdate) : "" },
    { name: "Gender", value: contact.Gender ?? "" },
    {
      name: "Address",
      value: [contact.Address, contact.Address2, contact.City].map(clean).concat(place).filter(Boolean).join(", "),
    },
    { name: "Number", value: contact.Phone ? phoneText(contact.Phone) : "" },
    { name: "Email", value: clean(contact.Email) },
  ].filter(({ value }) => value);
}

export function AddChartPanel({
  contact,
  etag,
  onDone,
  onClose,
}: {
  contact: Contact;
  etag: string | null;
  onDone: (PatNum: number) => Promise<void>;
  onClose: () => void;
}) {
  const { ContactNum } = contact;
  const matches = useApi(
    "listCommContactPatientMatches",
    { Path: { ContactNum } },
    { old: { types: ["comm.contact.*", "patient.*"] } },
  );
  const found = matches.data?.data.Items;
  const [trouble, setTrouble] = useState<string>();
  const link = useSave("linkCommContactPatient");
  const create = useSave("createCommContactPatient");
  const { open } = useSidePanel();
  const ask = useAsk();
  const tell = useTell();
  const isNameless = !contact.FName?.trim() || !contact.LName?.trim();
  const hasSameEmail = Boolean(contact.Email?.trim()) && found?.some((one) => one.MatchedOn.includes("Email"));
  const isSaving = link.isSaving || create.isSaving;

  const linkTo = async (PatNum: number) => {
    const saved = await link.save({ Path: { ContactNum }, Body: { PatNum, SetGuarantor: true } }, { etag });
    if (saved.ok) await onDone(PatNum);
    else {
      setTrouble(wordsFor(saved.error));
      tell({ kind: "danger", text: wordsFor(saved.error) });
    }
  };
  const other = () =>
    void open(<SelectPatient onSelect={(PatNum) => void linkTo(PatNum)} />, {
      name: "link a patient",
      comesBack: true,
    });
  const make = async () => {
    const shown = (found ?? []).map(({ PatNum }) => PatNum);
    if (
      shown.length > 0 &&
      !(await ask({
        title: "Create a new chart anyway?",
        text: "Charts that may be them are listed.",
        yes: "Create a new chart",
      }))
    )
      return;
    const saved = await create.save({ Path: { ContactNum }, Body: { ShownPatNums: shown } });
    if (!saved.ok) {
      setTrouble(wordsFor(saved.error));
      if (saved.error instanceof ApiError && saved.error.code === "duplicates_changed") void matches.refetch();
      return;
    }
    if (saved.data.EmailLeftOut)
      tell({
        kind: "done",
        text: "The chart was made. The email was left off the new chart because another patient's chart has it.",
      });
    await onDone(saved.data.PatNum);
  };
  const hasMatches = Boolean(found?.length);
  return (
    <Panel
      title="Add to Open PMS"
      onClose={onClose}
      buttons={
        <>
          <Button
            kind={hasMatches ? "plain" : "primary"}
            busy={isSaving}
            why={
              isNameless
                ? "Enter the first and last name under Details first."
                : found
                  ? undefined
                  : "The charts are still being looked through."
            }
            onPress={() => void make()}
          >
            Create a new chart
          </Button>
          <Button onPress={other}>Other patient...</Button>
          <Button onPress={onClose}>Cancel</Button>
        </>
      }
    >
      {trouble && <Bar kind="danger">{trouble}</Bar>}
      <Section title="Already a patient?">
        {matches.error && !found ? (
          <Trouble error={matches.error} onRetry={() => void matches.refetch()} />
        ) : !found ? (
          <Loading>Looking for their chart</Loading>
        ) : found.length === 0 ? (
          <p>No chart has this number, name or email.</p>
        ) : (
          <ul className={styles.lines} aria-label="Charts that may be them">
            {found.map((one, at) => (
              <li key={one.PatNum} className={styles.found}>
                <ChartWords chart={one} />
                <Button kind={at === 0 ? "primary" : "plain"} busy={isSaving} onPress={() => void linkTo(one.PatNum)}>
                  Link to this chart
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section title="A new chart will have">
        <Facts facts={carriedOf(contact)} />
        {isNameless ? (
          <p className={styles.problem}>A new chart needs a first and a last name. Enter them under Details.</p>
        ) : (
          hasSameEmail && <p>The email is left off a new chart, because another patient's chart has it.</p>
        )}
      </Section>
    </Panel>
  );
}

function ChartWords({ chart: { Name, Birthdate, PatStatus, MatchedOn } }: { chart: Candidate }) {
  return (
    <div className={styles.what}>
      <strong>{oneLine(Name, 200)}</strong>
      <span className={styles.quiet}>
        {[
          Birthdate ? `Born ${shortDate(Birthdate)}` : "",
          PatStatus ?? "",
          `Same ${MatchedOn.map((one) => matched[one]).join(", ")}`,
        ]
          .filter(Boolean)
          .join(" \u00b7 ")}
      </span>
    </div>
  );
}
