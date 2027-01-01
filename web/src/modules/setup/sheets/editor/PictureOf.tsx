// SPDX-License-Identifier: AGPL-3.0-or-later
// Which of the practice's pictures a layout has at a place, how large, and a new one from this computer (FormSheetFieldImage.cs). A picture is never
// replaced and never deleted here: sheets that were filled show it.
import { useRef, useState } from "react";
import { ApiError } from "../../../../api/client";
import { useApi } from "../../../../app/data";
import { useTell } from "../../../../app/notice";
import { isInDoubt, useSave } from "../../../../app/saving";
import { Button } from "../../../../ui/Button";
import { CheckField, ChoiceField } from "../../../../ui/Field";
import { faultText } from "../../asking";
import type { FieldDef } from "./draft";
import styles from "./Editor.module.css";
import { fittedToPage } from "./placed";
import type { DeskWork } from "./useDesk";
import type { usePicture } from "./usePicture";

/** What both a browser and the web server's paper can show. */
const kinds = [".png", ".jpg", ".jpeg", ".gif", ".bmp"];

async function asUpload(file: File): Promise<FormData> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
  const Sha256 = [...digest].map((one) => one.toString(16).padStart(2, "0")).join("");
  const body = new FormData();
  const about = { Folder: "SheetImages", Name: file.name, Sha256 };
  body.append("About", new Blob([JSON.stringify(about)], { type: "application/json" }));
  body.append("File", file);
  return body;
}

export function PictureOf({
  work,
  field,
  picture: { shown, isMissing },
  page,
  keepsShape,
  readOnly,
  onShape,
}: {
  work: DeskWork;
  field: FieldDef;
  picture: ReturnType<typeof usePicture>;
  page: { width: number; height: number };
  /** Its height follows its width, and the other way round. */
  keepsShape: boolean;
  readOnly: boolean;
  onShape: (keeps: boolean) => void;
}) {
  const name = field.FieldName ?? "";
  const files = useApi(
    "listPracticeFiles",
    { Query: { Folder: "SheetImages" } },
    { old: { types: ["practicefile.*"] } },
  );
  const names = (files.data?.data.Items ?? []).map(({ Name }) => Name);
  const wide = field.Width ?? 0;
  const { save, isSaving } = useSave("uploadPracticeFile");
  const tell = useTell();
  const input = useRef<HTMLInputElement>(null);
  const [isReading, setReading] = useState(false);

  const add = async (file: File) => {
    const refuse = (why: string) => tell({ kind: "danger", text: `${file.name} isn't added. ${why}` });
    if (!kinds.some((end) => file.name.toLowerCase().endsWith(end)))
      return refuse(`A picture's name ends with ${kinds.slice(0, -1).join(", ")} or ${kinds.at(-1)}.`);
    const size = await createImageBitmap(file).catch(() => null);
    if (!size) return refuse("It can't be read as a picture.");
    const saved = await save({ Body: await asUpload(file) });
    if (!saved.ok)
      return refuse(
        saved.error instanceof ApiError && saved.error.code === "name_in_use"
          ? "Another picture has this name already. Rename the file first: sheets that were filled show the one that is there."
          : isInDoubt(saved.error)
            ? "No answer came. Add it once more: the same picture isn't stored twice."
            : faultText(saved.error),
      );
    void files.refetch();
    work.set({ FieldName: saved.data.Name, ...fittedToPage(size, page) });
    tell({ kind: "done", text: `${saved.data.Name} is added to the practice's pictures.` });
  };
  const noPicture = readOnly ? { needs: "Setup" } : !shown && { why: "The picture isn't here." };
  return (
    <div className={`${styles.wide} ${styles.ticks}`}>
      <ChoiceField
        label="Picture"
        none="Choose one"
        hint={files.error ? "The practice's pictures can't be read now." : ""}
        value={name}
        choices={[...(name && !names.includes(name) ? [name] : []), ...names].map((value) => ({
          value,
          text: value === name && isMissing ? `${value} (can't be shown)` : value,
        }))}
        readOnly={readOnly}
        onChange={(FieldName) => work.set({ FieldName })}
      />
      <div className={styles.insert}>
        <Button
          icon="add"
          busy={isReading || isSaving}
          {...(readOnly && { needs: "Setup" })}
          onPress={() => input.current?.click()}
        >
          New picture
        </Button>
        <Button
          {...noPicture}
          onPress={() => shown && work.set({ Height: Math.max(1, Math.round((wide * shown.height) / shown.width)) })}
        >
          Its own shape
        </Button>
        <Button {...noPicture} onPress={() => shown && work.set(fittedToPage(shown, page))}>
          Its own size
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        accept={kinds.join(",")}
        hidden
        aria-label="File of a picture"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          setReading(true);
          void add(file)
            .catch(() => tell({ kind: "danger", text: `${file.name} can't be read.` }))
            .finally(() => setReading(false));
        }}
      />
      <CheckField label="Width and height keep its shape" checked={keepsShape} readOnly={readOnly} onChange={onShape} />
    </div>
  );
}
