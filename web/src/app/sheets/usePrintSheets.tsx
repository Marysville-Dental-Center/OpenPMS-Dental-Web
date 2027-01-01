// SPDX-License-Identifier: AGPL-3.0-or-later
// Puts filled sheets on paper: fetches their pictures, draws each on a page of its own, and opens the browser's print window.
import { type ReactNode, useCallback, useState } from "react";
import { ask as read } from "../../api/client";
import { useAsk } from "../../ui/Dialog";
import { useTell } from "../notice";
import { type Filled, layoutOf, undrawn } from "./drawing";
import { type LaidOut, laidOut, unknownFonts } from "./measure";
import { fontWords } from "./room";
import { SheetPaper } from "./SheetPaper";
import { isName, labelCity } from "./whole";

/** Why it can't be printed, for a person. */
export class NotPrinted extends Error {}

const most = 15;
/** Each once; of several sheets with how many of them have it. */
function named(all: readonly (readonly string[])[]): string {
  const counts = new Map<string, number>();
  for (const name of all.flat()) counts.set(name, (counts.get(name) ?? 0) + 1);
  const names = [...counts].map(([name, count]) =>
    all.length === 1 ? name : `${name} (${count} ${count === 1 ? "sheet" : "sheets"})`,
  );
  const more = names.length - most;
  return more > 0 ? `${names.slice(0, most).join(", ")} and ${more} more` : names.join(", ");
}

/** Of several labels one has to know which. */
const whoseLabel = ({ Fields }: Filled): string =>
  Fields.find(({ FieldType, FieldName }) => FieldType === "OutputText" && /name/i.test(FieldName ?? ""))?.FieldValue ||
  "somebody without a name";

/** With who the patient is: that name can give way, and what isn't known to be this name doesn't. */
async function withPerson(sheet: Filled): Promise<Filled> {
  const PatNum = sheet.Sheet.PatNum ?? 0;
  if (PatNum <= 0 || !sheet.Fields.some(isName)) return { ...sheet, person: {} };
  const { FName = "", MiddleI = "", LName = "" } = (await read("getPatient", { Path: { PatNum } })).data;
  return { ...sheet, person: { FName, MiddleI, LName } };
}

/** Throws why there is no paper, if something would be missing on it that it can't do without. */
function refuse(sheets: readonly Filled[], laid: readonly LaidOut<unknown>[]): void {
  if (laid.some(({ isApart }) => isApart))
    throw new NotPrinted(
      "The signature of a prescription would stand on another paper than its drug. Print several one by one, or have the sheet laid out with more room in Setup, Sheets.",
    );
  const cityless = sheets.filter((_, at) => laid[at]?.refused.includes(labelCity));
  if (cityless.length > 0)
    throw new NotPrinted(
      `The city line doesn't fit on ${cityless.length === 1 ? "the label" : "the labels"} of ${named(cityless.map((one) => [whoseLabel(one)]))}. Shorten the address, or use a larger label.`,
    );
  const refused = named(laid.map((one) => one.refused));
  if (refused)
    throw new NotPrinted(
      `Nothing is printed, because a part would be missing. This text doesn't fit into its field: ${refused}. Shorten the text, or have the field made larger in Setup, Sheets.`,
    );
}

interface Job {
  sheets: readonly Filled[];
  pictures: ReadonlyMap<string, string>;
  done: () => void;
}

/** `put` is done when the print window is closed. Whether paper came out, only a person knows. `paper` stands somewhere in the page. */
export function usePrintSheets(ClinicNum: number | null = null): {
  put: (sheets: readonly Filled[]) => Promise<void>;
  paper: ReactNode;
} {
  const [job, setJob] = useState<Job | null>(null);
  const confirm = useAsk();
  const tell = useTell();
  const put = useCallback(
    async (sheets: readonly Filled[]) => {
      const fields = sheets.flatMap((one) => one.Fields);
      const [first] = undrawn(fields);
      if (first)
        throw new NotPrinted(
          `This layout has a ${first}, which the web app can't print yet. Use the Windows app for it.`,
        );
      // As the web server's papers: what is prescribed is whole or there is no paper, and nothing else ends without a word.
      const layouts = sheets.map(layoutOf);
      const fonts = [...new Set(layouts.flatMap(({ fields }) => unknownFonts(fields)))];
      if (fonts.length > 0) tell({ kind: "info", text: fontWords(fonts) });
      const laid = layouts.map((one) => laidOut(one));
      refuse(sheets, laid);
      // Once more with the patient's name where a text has no room: it tells a name in the layout's own words, and nobody is asked for what there is no paper for
      // either way, as a label without room even for the initial and the last name.
      const ready = await Promise.all(sheets.map((one, at) => (laid[at]?.cut.length ? withPerson(one) : one)));
      const again = ready.map((one, at) => (one === sheets[at] ? laid[at] : undefined) ?? laidOut(layoutOf(one)));
      refuse(ready, again);
      const cut = named(again.map((one) => one.cut));
      const text = `A part of this text will be missing on paper, because it doesn't fit into its field: ${cut}. It fits when the text is shorter, or when the field is made larger or its font smaller in Setup, Sheets.`;
      if (cut && !(await confirm({ title: "Print anyway?", text, yes: "Print", no: "Cancel" })))
        throw new NotPrinted("It was cancelled.");
      const pictures = new Map<string, string>();
      const names = new Set(fields.filter((one) => one.FieldType === "Image").map((one) => one.FieldName ?? ""));
      try {
        for (const Name of names) {
          const Query = { Folder: "SheetImages", Name, ...(ClinicNum && { ClinicNum }) } as const;
          try {
            pictures.set(Name, URL.createObjectURL((await read("getPracticeFile", { Query })).data));
          } catch {
            // As in the Windows app: a picture that is gone leaves its place empty.
          }
        }
        await new Promise<void>((done) => setJob({ sheets: ready, pictures, done }));
      } finally {
        setJob(null);
        for (const address of pictures.values()) URL.revokeObjectURL(address);
      }
    },
    [ClinicNum, confirm, tell],
  );
  return {
    put,
    paper: job && (
      <SheetPaper
        sheets={job.sheets}
        pictures={job.pictures}
        onReady={() => {
          window.addEventListener("afterprint", job.done, { once: true });
          window.print();
        }}
      />
    ),
  };
}
