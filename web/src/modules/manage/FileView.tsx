// SPDX-License-Identifier: AGPL-3.0-or-later
// A file that somebody has attached, where it stands: a picture or a PDF is shown, anything else can only be kept. It is told by how it
// begins, not by what somebody has called it, and nothing in it runs.
import { useEffect, useState } from "react";
import { Button } from "../../ui/Button";
import { PdfViewer } from "../../ui/PdfViewer";
import { Loading } from "../../ui/States";

type Kind = "pdf" | "image/png" | "image/jpeg" | "image/gif" | "image/bmp" | "other";
const begins: readonly (readonly [Kind, readonly number[]])[] = [
  ["pdf", [0x25, 0x50, 0x44, 0x46, 0x2d]],
  ["image/png", [0x89, 0x50, 0x4e, 0x47]],
  ["image/jpeg", [0xff, 0xd8, 0xff]],
  ["image/gif", [0x47, 0x49, 0x46, 0x38]],
  ["image/bmp", [0x42, 0x4d]],
];
export function kindOf(bytes: Uint8Array): Kind {
  return begins.find(([, first]) => first.every((one, at) => bytes[at] === one))?.[0] ?? "other";
}

export function keepFile(file: Blob, name: string): void {
  const address = URL.createObjectURL(new Blob([file], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = address;
  link.download = name.replace(/[\\/:*?"<>|]/g, "-");
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

export function FileView({ file, name }: { file: Blob; name: string }) {
  const [shown, setShown] = useState<{ kind: Kind; address: string | null } | null>(null);
  useEffect(() => {
    let isHere = true;
    let address: string | null = null;
    void file
      .slice(0, 8)
      .arrayBuffer()
      .then((bytes) => {
        if (!isHere) return;
        const kind = kindOf(new Uint8Array(bytes));
        if (kind !== "pdf" && kind !== "other") address = URL.createObjectURL(new Blob([file], { type: kind }));
        setShown({ kind, address });
      });
    return () => {
      isHere = false;
      if (address) URL.revokeObjectURL(address);
    };
  }, [file]);
  if (!shown) return <Loading />;
  if (shown.kind === "pdf") return <PdfViewer title={name} file={file} print={{}} save={{ name }} />;
  return (
    <div>
      {shown.address ? (
        <img src={shown.address} alt={name} style={{ maxWidth: "100%" }} />
      ) : (
        <p>{`${name} can't be shown here.`}</p>
      )}
      <Button onPress={() => keepFile(file, name)}>Save a copy</Button>
    </div>
  );
}
