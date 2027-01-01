// SPDX-License-Identifier: AGPL-3.0-or-later
// For a form of another module that needs an image as a file of its own, as a claim does for its payer:
//
//     <Inside id="image-file" PatNum={912} chosenFor={{ For: "Claim", ClaimNum: 71 }} onFile={(file, row) => ...} onCancel={() => ...} />
//
// A picture comes as it shows in Imaging, turned and cropped, with its brightness and with what is drawn on it, as a JPEG; a PDF as it is stored.
import { useState } from "react";
import { ask } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import { useTell } from "../../../app/notice";
import { troubleOf } from "../../../app/problems";
import { Loading } from "../../../ui/States";
import { fileKindOf } from "../answers";
import type { ShownLayers } from "../changes/layers";
import { drawnOnItself } from "../drawing/shownHere";
import { useUsualLayers } from "../drawing/useLayers";
import { ImagePicker, type ImagePickerProps } from "../ImagePicker";
import { asShown } from "../out/asShown";

type Row = Schemas["ImagesModuleRow"];
export interface ImageFileProps extends Pick<ImagePickerProps, "PatNum" | "chosenFor" | "onCancel"> {
  /** With its row, for its kind and day. */
  onFile: (file: File, row: Row) => void;
}
declare module "../../../app/Inside" {
  interface InsideInputs {
    "image-file": ImageFileProps;
  }
}

const whyNot = (row: Row): string | undefined => {
  if (row.MountNum !== undefined) return "Choose the images of the mount, each by itself.";
  return ["picture", "pdf"].includes(fileKindOf(row)) ? undefined : "Only pictures and PDFs can be taken.";
};

async function fileOf(
  row: Row,
  { PatNum, chosenFor }: Pick<ImageFileProps, "PatNum" | "chosenFor">,
  layers: ShownLayers,
): Promise<File> {
  const Path = { DocNum: row.DocNum ?? 0 };
  const reason = { ...chosenFor, PatNum };
  const name = row.FileName || `image${row.DocNum}`;
  if (fileKindOf(row) === "pdf") {
    const { data } = await ask("getDocumentFile", { Path, Query: reason });
    return new File([data], name, { type: "application/pdf" });
  }
  const { data } = await ask("getDocumentView", { Path, Query: reason });
  const how = { asking: { reason }, drawn: () => drawnOnItself(data, layers) };
  const { sheet } = await asShown({ is: "image", document: data.Document }, PatNum, how);
  return new File([await sheet.toFile("image/jpeg")], `${name.replace(/\.[^.]*$/, "")}.jpg`, { type: "image/jpeg" });
}

export default function ImageFile({ onFile, ...given }: ImageFileProps) {
  const tell = useTell();
  const layers = useUsualLayers();
  const [isMaking, setMaking] = useState(false);
  if (isMaking) return <Loading>Making the file</Loading>;
  return (
    <ImagePicker
      {...given}
      whyNot={whyNot}
      onPick={(_, row) => {
        setMaking(true);
        fileOf(row, given, layers)
          .then((file) => onFile(file, row))
          .catch((error: unknown) => {
            const { title, text } = troubleOf(error);
            tell({ kind: "danger", text: [title, text].filter(Boolean).join(". ") });
          })
          .finally(() => setMaking(false));
      }}
    />
  );
}
