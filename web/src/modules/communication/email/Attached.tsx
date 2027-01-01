// SPDX-License-Identifier: AGPL-3.0-or-later
// What came or went with a message. A PDF and a picture show here; anything else can only be kept as a file, as it may be anything.
import { useEffect, useState } from "react";
import type { Schemas } from "../../../api/types";
import { useFile } from "../../../app/files";
import { troubleOf } from "../../../app/problems";
import { Button } from "../../../ui/Button";
import { Section } from "../../../ui/Panel";
import { PdfViewer } from "../../../ui/PdfViewer";
import { Failed, Loading } from "../../../ui/States";
import styles from "./email.module.css";
import { useAddress } from "./ImageChooser";
import { kindOf } from "./images";

type Attach = Schemas["EmailAttach"];
/** The signature of a signed message: nothing for people. */
const isForPeople = ({ DisplayedFileName = "" }: Attach) => DisplayedFileName.toLowerCase() !== "smime.p7s";

export function Attached({ files }: { files: readonly Attach[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const shown = files.filter(isForPeople);
  const one = shown.find(({ EmailAttachNum }) => EmailAttachNum === open);
  if (shown.length === 0) return null;
  return (
    <Section title="Attachments">
      <ul className={styles.files}>
        {shown.map(({ EmailAttachNum = 0, DisplayedFileName }) => (
          <li key={EmailAttachNum}>
            <Button
              icon="attach"
              aria={{ "aria-expanded": EmailAttachNum === open }}
              onPress={() => setOpen(EmailAttachNum === open ? null : EmailAttachNum)}
            >
              {DisplayedFileName || "Attachment"}
            </Button>
          </li>
        ))}
      </ul>
      {one && <Opened key={one.EmailAttachNum} attach={one} />}
    </Section>
  );
}

function Opened({ attach: { EmailAttachNum = 0, DisplayedFileName = "" } }: { attach: Attach }) {
  const { file, error, retry } = useFile("getEmailAttachFile", { Path: { EmailAttachNum } });
  const [kind, setKind] = useState<Awaited<ReturnType<typeof kindOf>> | undefined>();
  const [picture, setPicture] = useState<Blob | null>(null);
  const address = useAddress(picture);
  const name = DisplayedFileName || "Attachment";
  useEffect(() => {
    if (!file) return;
    let isHere = true;
    void kindOf(file).then((is) => {
      if (!isHere) return;
      setKind(is);
      // As the picture that it is and as nothing else.
      if (is && is !== "pdf") setPicture(new Blob([file], { type: is }));
    });
    return () => {
      isHere = false;
    };
  }, [file]);
  if (error) {
    const { title, text, request } = troubleOf(error);
    return (
      <Failed title={title} request={request} onRetry={retry}>
        <p>{text}</p>
      </Failed>
    );
  }
  if (!file || kind === undefined) return <Loading>Reading the attachment</Loading>;
  const download = (
    <Button icon="letter" onPress={() => give(file, name)}>
      Download
    </Button>
  );
  if (kind === "pdf") return <PdfViewer title={name} file={file} actions={download} />;
  return (
    <div className={styles.part}>
      {kind === null && <p>This kind of file isn't shown here. Open it only if you know who sent it.</p>}
      {address && <img className={styles.picture} src={address} alt={name} />}
      <div className={styles.row}>{download}</div>
    </div>
  );
}

function give(file: Blob, name: string) {
  const address = URL.createObjectURL(new Blob([file], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  link.click();
  // The browser reads it a moment later.
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}
