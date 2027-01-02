// SPDX-License-Identifier: AGPL-3.0-or-later
// The client certificate that the prescription monitoring service asks for (FormPdmpClientCertificate.cs). The server opens and keeps it.
import { useState } from "react";
import { useInPractice } from "../../../app/clock";
import { useRights } from "../../../app/rights";
import { useSave } from "../../../app/saving";
import { Button } from "../../../ui/Button";
import { useAsk } from "../../../ui/Dialog";
import { shortDate } from "../../../ui/dates";
import { TextField } from "../../../ui/Field";
import { faultText } from "../asking";
import type { Whole } from "./link";
import styles from "./Programs.module.css";

const problems = {
  not_set: "None is set.",
  on_computer: "It is in one computer's own store, where the server can't use it. Import it as a file.",
  unreadable: "The stored one can't be read. Import it again.",
  no_private_key: "It has no private key.",
  not_yet_valid: "It isn't valid yet.",
  expired: "It has expired.",
  not_for_client_sign_in: "It isn't for signing in.",
} as const;
const most = 1024 * 1024;

export function Certificates({
  whole,
  clinic,
  readOnly,
  onSaved,
}: {
  whole: Whole;
  clinic: number;
  readOnly: boolean;
  onSaved: () => void;
}) {
  const own = (at: number) => whole.ClientCertificates?.find(({ ClinicNum }) => ClinicNum === at);
  const now = own(clinic) ?? own(0);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [said, setSaid] = useState<{ isFault: boolean; text: string } | null>(null);
  const load = useSave("importPdmpCertificate");
  const link = useSave("saveProgramLink");
  const { missing } = useRights();
  const ask = useAsk();
  const inPractice = useInPractice();
  const allowed = readOnly ? { why: "You may look at it only." } : missing("ManageHighSecurityProgProperties");
  const store = async () => {
    if (!file) return setSaid({ isFault: true, text: "Choose the certificate file first." });
    if (file.size > most) return setSaid({ isFault: true, text: "That file is too large to be a certificate file." });
    const bytes = new Uint8Array(await file.arrayBuffer());
    let text = "";
    for (const byte of bytes) text += String.fromCharCode(byte);
    const saved = await load.save({ Body: { ClinicNum: clinic, Pkcs12: btoa(text), Password: password } });
    setPassword("");
    setSaid(
      saved.ok ? { isFault: false, text: "Certificate imported." } : { isFault: true, text: faultText(saved.error) },
    );
    if (!saved.ok) return;
    setFile(null);
    onSaved();
  };
  const remove = async () => {
    const text = "The integration can't be used until a certificate is set again.";
    if (!(await ask({ title: "Remove the client certificate?", text, yes: "Remove", isDanger: true }))) return;
    const names = (whole.Properties ?? [])
      .filter(({ PropertyDesc, ClinicNum }) => PropertyDesc.includes("Client Certificate") && ClinicNum === clinic)
      .map(({ PropertyDesc, IsMasked }) => ({ PropertyDesc, ClinicNum: clinic, Value: "", IsMasked }));
    const part = (isMasked: boolean) =>
      names.filter((one) => one.IsMasked === isMasked).map(({ IsMasked: _, ...one }) => one);
    const Body = { ProgramNum: whole.ProgramNum ?? 0, Properties: part(false), Secrets: part(true) };
    const saved = await link.save({ Body }, { etag: null });
    setSaid(saved.ok ? { isFault: false, text: "It is removed." } : { isFault: true, text: faultText(saved.error) });
    if (saved.ok) onSaved();
  };
  return (
    <section className={styles.stack} aria-label="Client certificate">
      <h3>Client certificate</h3>
      <p>
        {now?.Subject
          ? `${now.Subject}, from ${now.Issuer}${now.NotAfter ? `, valid until ${shortDate(inPractice(now.NotAfter).day)}` : ""}.`
          : ""}{" "}
        {now?.Problem ? problems[now.Problem] : now ? "The server can use it." : problems.not_set}
        {clinic > 0 && !own(clinic) && now ? " It is the practice's." : ""}
      </p>
      <label className={styles.file}>
        {file ? file.name : "Choose the file (.pfx, .p12)"}
        <input type="file" accept=".pfx,.p12" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
      </label>
      <TextField label="Password of the file" type="password" value={password} onChange={setPassword} />
      <div className={styles.line}>
        <Button busy={load.isSaving} {...allowed} onPress={() => void store()}>
          Import
        </Button>
        {own(clinic)?.Source === "Imported" && (
          <Button kind="danger" busy={link.isSaving} {...allowed} onPress={() => void remove()}>
            Remove
          </Button>
        )}
      </div>
      {said && <p role={said.isFault ? "alert" : "status"}>{said.text}</p>}
    </section>
  );
}
