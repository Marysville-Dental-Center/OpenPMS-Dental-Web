// SPDX-License-Identifier: AGPL-3.0-or-later
// The part of Electronic Billing that each clinic can have for itself. It is saved by itself: the sign-in goes into the API's key store and is
// never shown again.
import { useState } from "react";
import { ask as askApi } from "../../../api/client";
import { useApi } from "../../../app/data";
import { useLists } from "../../../app/lists";
import { useTell } from "../../../app/notice";
import { useUnsaved } from "../../../app/panel";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { Card } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { ChoiceField, Fields, TextField } from "../../../ui/Field";
import { Loading } from "../../../ui/States";
import { faultText, versionFor } from "../asking";
import styles from "../preferences/Preferences.module.css";
import { addresses, type Draft, draftOf, type Ebill, rowOf } from "./ebill";

interface Props {
  hasClinics: boolean;
  usesSignIn: boolean;
  isLocked: boolean;
}

export function BillingAccounts(props: Props) {
  const { lists } = useLists("Clinics");
  const me = useApi("getAuthMe", {}).data?.data;
  const answer = useApi("listEbills", { Query: { Limit: 1000 } }, { old: { types: ["ebill.*"] } });
  const [chosen, setChosen] = useState<number | null>(null);
  const title = props.hasClinics ? "Account and addresses, by clinic" : "Account and addresses";
  if (answer.error)
    return (
      <Card title={title} level={3}>
        <p role="alert">{faultText(answer.error)}</p>
      </Card>
    );
  if (!answer.data || !lists || !me) return <Loading />;
  const ebills = answer.data.data.Items as readonly Ebill[];
  const practice = ebills.find(({ ClinicNum }) => !ClinicNum);
  if (!practice)
    return (
      <Card title={title} level={3}>
        <p role="alert">
          The default ebill entry is missing. Run EbillMissingDefaultEntry in the Database Maintenance Tool before
          continuing.
        </p>
      </Card>
    );
  const { IsRestricted, ClinicNums } = me.Clinics;
  const clinics = lists.Clinics.filter(
    ({ ClinicNum, IsHidden }) => !IsHidden && (!IsRestricted || ClinicNums.includes(ClinicNum)),
  );
  const clinic = props.hasClinics ? (chosen ?? (IsRestricted ? (clinics[0]?.ClinicNum ?? 0) : 0)) : 0;
  return (
    <Card
      title={title}
      level={3}
      actions={
        props.hasClinics && (
          <ChoiceField
            label="Clinic"
            labelHidden
            value={clinic}
            choices={[
              ...(IsRestricted ? [] : [{ value: 0, text: "Default" }]),
              ...clinics.map(({ ClinicNum, Abbr }) => ({ value: ClinicNum, text: Abbr })),
            ]}
            onChange={setChosen}
          />
        )
      }
    >
      <Account
        key={clinic}
        {...props}
        clinic={clinic}
        practice={practice}
        own={ebills.find(({ ClinicNum }) => (ClinicNum ?? 0) === clinic)}
        onSaved={() => void answer.refetch()}
      />
    </Card>
  );
}

function Account({
  clinic,
  practice,
  own,
  hasClinics,
  usesSignIn,
  isLocked,
  onSaved,
}: Props & { clinic: number; practice: Ebill; own: Ebill | undefined; onSaved: () => void }) {
  const first = draftOf(own, practice, hasClinics);
  const [changed, setChanged] = useState<Partial<Draft>>({});
  const create = useSave("createEbill");
  const update = useSave("updateEbill");
  const signIn = useSave("setEbillCredentials");
  const [fault, setFault] = useState<string | null>(null);
  const ask = useAsk();
  const tell = useTell();
  const draft = { ...first, ...changed };
  const isChanged = (Object.keys(draft) as (keyof Draft)[]).some((name) => draft[name] !== first[name]);
  useUnsaved(isChanged);
  const set = (change: Partial<Draft>) => {
    setChanged({ ...changed, ...change });
    setFault(null);
  };
  const isKept = own?.HasCredentials ?? false;
  const choices = addresses.filter(({ value }) => hasClinics || value.startsWith("Practice"));

  const putSignIn = (EbillNum: number, UserName: string | null, Password: string | null) =>
    signIn.save({ Path: { EbillNum }, Body: { UserName, Password } });
  const save = async () => {
    const { UserName, Password } = draft;
    if (Boolean(UserName) !== Boolean(Password)) return setFault("A sign-in needs the user name and the password.");
    const row = rowOf(draft, clinic, practice);
    let key = own?.EbillNum ?? 0;
    if (own) {
      const isOther = (Object.keys(row) as (keyof typeof row)[]).some((name) => row[name] !== own[name]);
      if (isOther) {
        const Path = { EbillNum: key };
        const { etag, fault: old } = await versionFor<object>(() => askApi("getEbill", { Path }), own, row);
        if (old) return setFault(old);
        const saved = await update.save({ Path, Body: row }, { etag });
        if (!saved.ok) return setFault(faultText(saved.error));
      }
    } else {
      const saved = await create.save({ Body: { ClinicNum: clinic || null, ...row } });
      if (!saved.ok) return setFault(faultText(saved.error));
      key = saved.data.EbillNum ?? 0;
    }
    if (UserName) {
      const sent = await putSignIn(key, UserName, Password);
      if (!sent.ok) {
        onSaved();
        return setFault(`The sign-in isn't saved. ${faultText(sent.error)}`);
      }
    }
    setChanged({});
    onSaved();
    tell({ kind: "done", text: "The account is saved." });
  };
  const clear = async () => {
    if (!own) return;
    const text = clinic
      ? "The clinic uses the sign-in of the default then."
      : "Statements can't be sent electronically until there is another one.";
    if (!(await ask({ title: "Clear the sign-in?", text, yes: "Clear", isDanger: true }))) return;
    const sent = await putSignIn(own.EbillNum, null, null);
    onSaved();
    if (!sent.ok) setFault(faultText(sent.error));
  };
  const readOnly = isLocked || !usesSignIn;
  return (
    <>
      {!usesSignIn && <p className={styles.hint}>Only the Practice Address counts with this way of sending.</p>}
      <Fields>
        <TextField
          label="Account Number"
          value={draft.ClientAcctNumber}
          maxLength={255}
          readOnly={readOnly}
          onChange={(ClientAcctNumber) => set({ ClientAcctNumber })}
        />
        <div>
          <Button
            {...(readOnly || !isKept ? { why: isKept ? "Only with DentalXChange." : "There is no sign-in yet." } : {})}
            busy={signIn.isSaving}
            onPress={() => void clear()}
          >
            Clear the sign-in
          </Button>
        </div>
        <TextField
          label="User Name"
          value={draft.UserName}
          maxLength={255}
          readOnly={readOnly}
          hint={isKept ? "One is kept on the server, and never shown" : undefined}
          onChange={(UserName) => set({ UserName })}
        />
        <TextField
          label="Password"
          type="password"
          value={draft.Password}
          maxLength={255}
          readOnly={readOnly}
          onChange={(Password) => set({ Password })}
        />
        <ChoiceField
          label="Practice Address"
          value={draft.PracticeAddress}
          choices={choices}
          readOnly={isLocked}
          onChange={(PracticeAddress) => set({ PracticeAddress })}
        />
        <ChoiceField
          label="Remit Address"
          value={draft.RemitAddress}
          choices={choices}
          readOnly={readOnly}
          onChange={(RemitAddress) => set({ RemitAddress })}
        />
      </Fields>
      {fault && <p role="alert">{fault}</p>}
      {isChanged && (
        <div className={styles.actions}>
          <Button
            kind="primary"
            busy={create.isSaving || update.isSaving || signIn.isSaving}
            onPress={() => void save()}
          >
            Save the account
          </Button>
          <Button onPress={() => setChanged({})}>Discard the account</Button>
        </div>
      )}
    </>
  );
}
