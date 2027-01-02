// SPDX-License-Identifier: AGPL-3.0-or-later
// The certificates of an address for Direct, the encrypted email between practices, and the authorities that the practice trusts
// (FormEmailCertRegister.cs, EmailCertificateWindow.cs). The key store is the server's; a file is checked there before anything is kept.
import { type ChangeEvent, useId, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useInPractice } from "../../../app/clock";
import { useApi } from "../../../app/data";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Bar } from "../../../ui/Bar";
import { Button } from "../../../ui/Button";
import { Facts } from "../../../ui/Card";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { Fields, TextField } from "../../../ui/Field";
import { Mark } from "../../../ui/Mark";
import { faultText } from "../asking";
import styles from "../Setup.module.css";
import { base64Of } from "./bytes";

type Certificate = Schemas["EmailCertificate"];
type Import = Schemas["EmailCertificateImport"];

const purposes = { Signing: "Signing", Encryption: "Encryption", Both: "Signing and encryption" } as const;
const bindings = { Address: "This address", Domain: "The whole domain" } as const;
const skipped = {
  NoPrivateKey: "it has no private key",
  NotBound: "it isn't of this address",
  NotValidToday: "it isn't valid today",
  NotUsable: "it can neither sign nor encrypt",
  NotAuthority: "it isn't an authority's",
} as const;
const skippedText = ({ Skipped }: Import) =>
  Skipped.map(({ Thumbprint, Reason }) => `${Thumbprint}: ${skipped[Reason]}.`).join(" ");

/** The practice's day of a moment. It is handed in, as a question is drawn outside of what knows the practice's zone. */
type DayText = (moment: string) => string;
function useDayText(): DayText {
  const inPractice = useInPractice();
  return (moment) => shortDate(inPractice(moment).day);
}

/** All that tells one certificate from another. The thumbprint is what one compares with what its issuer says. */
function Described({ one, day }: { one: Certificate; day: DayText }) {
  const { Issuer, NotBefore, NotAfter, Binding, Purpose, Thumbprint } = one;
  const facts = [
    { name: "Issued by", value: Issuer === one.Subject ? "Itself" : Issuer },
    { name: "For", value: Binding && bindings[Binding] },
    { name: "Used for", value: Purpose && purposes[Purpose] },
    { name: "Valid", value: `${NotBefore ? `${day(NotBefore)} ` : ""}until ${day(NotAfter)}` },
    { name: "Thumbprint", value: Thumbprint },
  ].filter(({ value }) => value);
  return (
    <li>
      <strong>{one.Subject}</strong> {one.IsValidToday === false && <Mark kind="danger">Not valid today</Mark>}
      <Facts facts={facts} />
    </li>
  );
}

function Several({ title, all, day }: { title: string; all: readonly Certificate[]; day: DayText }) {
  if (all.length === 0) return null;
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
      <ul className={styles.certificates}>
        {all.map((one) => (
          <Described key={one.Thumbprint} one={one} day={day} />
        ))}
      </ul>
    </section>
  );
}

/** What the server found in the file, before one says yes. */
function Checked({ found, day, about }: { found: Import; day: DayText; about?: string }) {
  return (
    <>
      {about && <p>{about}</p>}
      <Several title="Imported" all={found.Kept} day={day} />
      <Several title="Replaced by it" all={found.Replaced} day={day} />
      {found.Skipped.length > 0 && <p>Not imported: {skippedText(found)}</p>}
    </>
  );
}

export function Certificates({ EmailAddressNum, address }: { EmailAddressNum: number; address: string }) {
  const [isOpen, setOpen] = useState(false);
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Certificate for Direct</summary>
      {isOpen && <Inner EmailAddressNum={EmailAddressNum} address={address} />}
    </details>
  );
}

function Inner({ EmailAddressNum, address }: { EmailAddressNum: number; address: string }) {
  const id = useId();
  const day = useDayText();
  const { may } = useRights();
  const Path = { EmailAddressNum };
  const own = useApi("listEmailAddressCertificates", { Path });
  const anchors = useApi("listEmailTrustAnchors", {});
  const held = own.data?.data.Items ?? [];
  const trust = useApi(
    "checkEmailTrust",
    { Body: { Addresses: [address] } },
    { isOn: may("EmailSend") && held.length > 0 && address.includes("@") },
  );
  const isTrusted = trust.data?.data.Items[0]?.Trusted;
  const importing = useSave("importEmailAddressCertificate");
  const anchoring = useSave("importEmailTrustAnchor");
  const ask = useAsk();
  const [password, setPassword] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [said, setSaid] = useState<{ kind: "danger" | "done"; text: string } | null>(null);
  const say = (wrong: unknown) => setSaid({ kind: "danger", text: faultText(wrong) });
  const nothing = (found: Import) =>
    setSaid({ kind: "danger", text: `Nothing of this file can be imported. ${skippedText(found)}`.trim() });
  const again = () => {
    void own.refetch();
    void anchors.refetch();
    if (trust.data) void trust.refetch();
  };

  const take = async () => {
    if (!file) return;
    setSaid(null);
    const Body = { Pkcs12: await base64Of(file), Password: password };
    const dry = await importing.save({ Path, Body: { ...Body, DryRun: true } });
    if (!dry.ok) return say(dry.error);
    if (dry.data.Kept.length === 0) return nothing(dry.data);
    const text = <Checked found={dry.data} day={day} />;
    if (!(await ask({ title: "Import this certificate?", text, yes: "Import", isCareful: true }))) return;
    const ReplaceThumbprints = dry.data.Replaced.map(({ Thumbprint }) => Thumbprint);
    const sent = await importing.save({ Path, Body: { ...Body, ReplaceThumbprints } });
    if (!sent.ok) return say(sent.error);
    setPassword("");
    setFile(null);
    setSaid({ kind: "done", text: "The certificate is in the practice's key store." });
    again();
  };
  const anchor = async (event: ChangeEvent<HTMLInputElement>) => {
    const [chosen] = event.target.files ?? [];
    event.target.value = "";
    if (!chosen) return;
    setSaid(null);
    const Certificate = await base64Of(chosen);
    const dry = await anchoring.save({ Body: { Certificate, DryRun: true } });
    if (!dry.ok) return say(dry.error);
    if (dry.data.Kept.length === 0) return nothing(dry.data);
    const about = "Direct messages from every address whose certificate it issued are then trusted.";
    const text = <Checked found={dry.data} day={day} about={about} />;
    if (!(await ask({ title: "Trust this authority?", text, yes: "Trust it", isCareful: true }))) return;
    const sent = await anchoring.save({ Body: { Certificate, DryRun: false } });
    if (!sent.ok) return say(sent.error);
    setSaid({ kind: "done", text: "The trust anchor was imported." });
    again();
  };
  return (
    <div className={styles.certificates}>
      {own.error !== null && <p role="alert">{faultText(own.error)}</p>}
      <Several title="Certificates of this address" all={held} day={day} />
      {own.data && held.length === 0 && <p className={styles.quiet}>There is none for this address or its domain.</p>}
      {isTrusted !== undefined && (
        <p>{isTrusted ? "A trust anchor of the practice trusts it." : "No trust anchor of the practice trusts it."}</p>
      )}
      {said && <Bar kind={said.kind}>{said.text}</Bar>}
      <p>
        <label htmlFor={`${id}file`}>Certificate with private key (.pfx, .p12)</label>
        <input
          id={`${id}file`}
          type="file"
          accept=".pfx,.p12"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
        />
      </p>
      {file && (
        <Fields>
          <TextField label="Password of the file" type="password" value={password} onChange={setPassword} />
          <Button busy={importing.isSaving} onPress={() => void take()}>
            Check and import
          </Button>
        </Fields>
      )}
      {anchors.error !== null && <p role="alert">{faultText(anchors.error)}</p>}
      <Several title="Trust anchors of the practice" all={anchors.data?.data.Items ?? []} day={day} />
      {anchors.data?.data.Items.length === 0 && <p className={styles.quiet}>The practice has no trust anchor yet.</p>}
      <p>
        <label htmlFor={`${id}anchor`}>Trust anchor (.cer, .crt, .der, .pem)</label>
        <input id={`${id}anchor`} type="file" accept=".cer,.crt,.der,.pem" onChange={(event) => void anchor(event)} />
      </p>
    </div>
  );
}
