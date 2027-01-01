// SPDX-License-Identifier: AGPL-3.0-or-later
// Who the contact is: name, birth date, address, how they heard of us. What one typed stays when something else of the contact changes.
import { useState } from "react";
import { otherText, useBegun } from "../../app/begun";
import { useUnsaved } from "../../app/panel";
import { useSave } from "../../app/saving";
import { Bar } from "../../ui/Bar";
import { Button } from "../../ui/Button";
import { Card } from "../../ui/Card";
import { DateField } from "../../ui/DateField";
import { shortDate, useToday } from "../../ui/dates";
import { ChoiceField, TextField } from "../../ui/Field";
import { ifRead } from "../../ui/wrong";
import styles from "./Contact.module.css";
import { type Details, detailsOf, type Field, faultsIn, genders, labels, updateOf } from "./details";
import { wordsFor } from "./parts";
import { useSettings } from "./use";
import { useReread } from "./use-contact";
import type { Contact } from "./words";

type TextName = Exclude<Field, "Birthdate" | "Gender" | "ReferralSource">;

export function DetailsCard({
  contact,
  etag,
  onMerge,
}: {
  contact: Contact;
  etag: string | null;
  onMerge: () => void;
}) {
  const [typed, setTyped] = useState<Partial<Details>>({});
  const [hasTried, setTried] = useState(false);
  const [said, setSaid] = useState<{ kind: "done" | "danger"; text: string }>();
  const { save, isSaving } = useSave("updateCommContact");
  const reread = useReread();
  const today = useToday();
  const settings = useSettings();
  const details = { ...detailsOf(contact), ...typed };
  const { from, first, refused } = useBegun(Object.keys(typed).length > 0, { of: detailsOf(contact), etag });
  const update = updateOf({ ...from.of, ...typed }, from.of);
  /** What a colleague has entered where one types. */
  const theirs = (field: Field) => {
    const now = detailsOf(contact)[field];
    return field in typed && first.of[field] !== now
      ? otherText(field === "Birthdate" ? shortDate(now) : now)
      : undefined;
  };
  const isChanged = Object.keys(update).length > 0;
  useUnsaved(isChanged && !isSaving);
  const faults = hasTried ? faultsIn(details, today) : {};
  const change = (next: Partial<Details>) => {
    setTyped({ ...typed, ...next });
    setSaid(undefined);
  };
  const done = async () => {
    setTried(true);
    if (Object.keys(faultsIn(details, today)).length > 0) return;
    if (!isChanged) {
      setSaid({ kind: "done", text: "Nothing was changed." });
      return;
    }
    const saved = await save({ Path: { ContactNum: contact.ContactNum }, Body: update }, { etag: from.etag });
    if (!saved.ok) {
      refused(saved.error);
      void reread();
      setSaid({ kind: "danger", text: wordsFor(saved.error) });
      return;
    }
    await reread();
    setTyped({});
    setTried(false);
    setSaid({ kind: "done", text: "Saved" });
  };
  const text = (field: TextName) => (
    <TextField
      label={labels[field]}
      value={details[field]}
      maxLength={field === "Email" ? 255 : 100}
      onChange={(value) => change({ [field]: value })}
      fault={faults[field]}
      hint={theirs(field)}
    />
  );
  const sources = settings?.LeadSources;
  const source = details.ReferralSource.trim();
  const isListed = sources?.some((one) => one.toLowerCase() === source.toLowerCase());
  return (
    <Card title="Details">
      <div className={styles.details}>
        {text("FName")}
        {text("LName")}
        {text("Preferred")}
        {text("Email")}
        <DateField
          label={labels.Birthdate}
          value={details.Birthdate}
          onChange={ifRead((Birthdate) => change({ Birthdate }))}
          fault={faults.Birthdate}
          hint={theirs("Birthdate")}
        />
        <ChoiceField
          label={labels.Gender}
          value={details.Gender}
          hint={theirs("Gender")}
          choices={[{ value: "", text: "" }, ...genders.map((value) => ({ value, text: value }))]}
          onChange={(Gender) => change({ Gender: Gender as Details["Gender"] })}
        />
        <div className={styles.wide}>{text("Address")}</div>
        <div className={styles.wide}>{text("Address2")}</div>
        {text("City")}
        <div className={styles.pair}>
          {text("State")}
          {text("Zip")}
        </div>
        <div className={styles.wide}>
          {sources ? (
            <ChoiceField
              label={labels.ReferralSource}
              hint={theirs("ReferralSource")}
              value={
                isListed === false && source
                  ? source
                  : (sources.find((one) => one.toLowerCase() === source.toLowerCase()) ?? "")
              }
              choices={[
                { value: "", text: "" },
                ...sources.map((value) => ({ value, text: value })),
                ...(source && !isListed ? [{ value: source, text: `${source} (not on the practice's list)` }] : []),
              ]}
              onChange={(ReferralSource) => change({ ReferralSource })}
            />
          ) : (
            <TextField
              label={labels.ReferralSource}
              hint={theirs("ReferralSource")}
              value={details.ReferralSource}
              maxLength={100}
              onChange={(ReferralSource) => change({ ReferralSource })}
              fault={faults.ReferralSource}
            />
          )}
        </div>
      </div>
      {said && <Bar kind={said.kind}>{said.text}</Bar>}
      <div className={styles.buttons}>
        <Button busy={isSaving} onPress={() => void done()}>
          Save details
        </Button>
        <Button onPress={onMerge}>Merge...</Button>
      </div>
    </Card>
  );
}
