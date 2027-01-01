// SPDX-License-Identifier: AGPL-3.0-or-later
// Save to Images: the tooth chart as it shows, as a photo of the patient in the category that the practice has for tooth charts. First the file is
// given, then it is recorded.
import { useRef, useState } from "react";
import type { Operations } from "../../api/types";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { isInDoubt, useSave } from "../../app/saving";
import { type Day, shortDate } from "../../ui/dates";
import type { ChartContent } from "../../ui/tooth-chart";
import { NoPicture, pictureOf } from "../../ui/tooth-chart/picture";
import type { Lists } from "./lists";

/** "T" among the uses of an image category: for tooth charts. The first counts, and none that is hidden. */
export const pictureCategory = (lists: Pick<Lists, "defsOf">): number | undefined =>
  lists.defsOf("ImageCats").find((one) => !one.IsHidden && one.ItemValue.includes("T"))?.DefNum;

const Origin = "ToothChart" as const;
type Stored = Operations["uploadDocumentFile"]["Answer"];

/** Its name says nothing of whose it is: the API gives the file one of its own. */
async function formOf(PatNum: number, picture: Blob, FileKey: string): Promise<FormData> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", await picture.arrayBuffer()));
  const Sha256 = Array.from(bytes, (one) => one.toString(16).padStart(2, "0")).join("");
  const form = new FormData();
  const about = { PatNum, Extension: ".png", FileKey, Sha256, Origin };
  form.append("Document", new Blob([JSON.stringify(about)], { type: "application/json" }));
  form.append("File", picture, "tooth-chart.png");
  return form;
}

/** What was sent and isn't known to be done: the same chart once more is the same file, and not a second one. */
interface Sent {
  what: string;
  FileKey: string;
  form: FormData;
  record: Operations["createDocument"]["Body"] | null;
}

export function useToothPicture(PatNum: number, lists: Lists, today: Day) {
  const upload = useSave("uploadDocumentFile", { hasOwnRule: true, isAside: true });
  const recording = useSave("createDocument", { hasOwnRule: true, isAside: true });
  const discarding = useSave("discardDocumentFile", { hasOwnRule: true, isAside: true });
  const tell = useTell();
  const sent = useRef<Sent | null>(null);
  const [isDrawing, setDrawing] = useState(false);
  const DocCategory = pictureCategory(lists);

  const recordOf = (stored: Stored, day: Day) => ({
    PatNum: stored.PatNum,
    DocCategory: DocCategory ?? null,
    FileName: stored.FileName,
    Sha256: stored.Sha256,
    ImgType: "Photo" as const,
    // With it the patient's name, birth date and the day are printed above it, as above an X-ray.
    PrintHeading: true,
    // The slider can show an earlier day, and nobody would see that later.
    ...(day !== today && { Description: `Tooth chart as of ${shortDate(day)}` }),
    Origin,
  });

  const save = async (content: ChartContent, day: Day): Promise<boolean> => {
    setDrawing(true);
    try {
      const what = JSON.stringify([content, day, DocCategory]);
      if (sent.current?.what !== what) {
        const FileKey = crypto.randomUUID();
        sent.current = { what, FileKey, form: await formOf(PatNum, await pictureOf(content), FileKey), record: null };
      }
      const now = sent.current;
      if (!now.record) {
        const stored = await upload.save({ Body: now.form });
        if (!stored.ok) throw stored.error;
        now.record = recordOf(stored.data, day);
      }
      const saved = await recording.save({ Body: now.record });
      if (!saved.ok) {
        if (!isInDoubt(saved.error) && !isLater(saved.error)) {
          // A file that nobody records is filed by the API after a day, as one that was found.
          void discarding.save({ Body: { FileKey: now.FileKey } });
          sent.current = null;
        }
        throw saved.error;
      }
      sent.current = null;
      tell({ kind: "done", text: "The tooth chart is saved to Images." });
      return true;
    } catch (error) {
      const { title, text } = error instanceof NoPicture ? { title: error.message, text: "" } : troubleOf(error);
      const head = isInDoubt(error) ? "Save to Images" : "Save to Images: nothing was saved";
      tell({ kind: "danger", text: `${head}. ${title}. ${text}`.replaceAll("..", ".").trim() });
      return false;
    } finally {
      setDrawing(false);
    }
  };
  return {
    save,
    isSaving: isDrawing || upload.isSaving || recording.isSaving,
    why: DocCategory ? undefined : "No image category is set for tooth charts in Definitions.",
  };
}

/** The server was away or the sign-in had ended: the same again can still go through. */
const isLater = (error: unknown): boolean => {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === "number" && (status === 401 || status === 503);
};
