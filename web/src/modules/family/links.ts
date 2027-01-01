// SPDX-License-Identifier: AGPL-3.0-or-later
// What a text leads to: web addresses, patients and tasks by number, and paths of files.
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import { usePatient } from "../../app/patient";
import type { MenuEntries, MenuEntry } from "../../ui/Menu";

export type Found =
  | { kind: "web"; text: string }
  | { kind: "path"; text: string }
  | { kind: "patient"; number: number }
  | { kind: "task"; number: number };

const web = /(?<![@\w.])(?:https?:\/\/)?(?:[a-zA-Z0-9-]+\.)+[a-zA-Z]{2,4}(?:[/:]\S*)?\b(?![\\@])/g;
const path = /(?:\\\\[\w.$-]+|\b[a-zA-Z]:)(?:[\\/](?![\\/])[^\\/:*?"<>|,;\r\n]+)+/g;
/** Ends of names that look like a web address and are a file's. */
const files =
  /\.(?:docx?|xlsx?|pdf|txt|csv|rtf|jpe?g|png|gif|bmp|tiff?|dcm|zip|exe|dll|xml|html?|msg|eml|wav|mp3|mp4)$/i;

export function linksIn(text: string): readonly Found[] {
  const paths = [...text.matchAll(path)].map(([found]) => found.trim());
  const rest = text.replaceAll(path, " ");
  const numbers = (word: string) =>
    [...text.matchAll(new RegExp(`${word}:(\\d+)`, "gi"))].map(([, digits]) => Number(digits));
  const addresses = [...rest.matchAll(web)]
    .map(([found]) => found.replace(/[.)]+$/, ""))
    .filter((found) => /^(?:https?:|www\.)/i.test(found) || !files.test(found));
  return [
    ...[...new Set(paths)].map((one) => ({ kind: "path" as const, text: one })),
    ...[...new Set(numbers("patnum"))].map((number) => ({ kind: "patient" as const, number })),
    ...[...new Set(numbers("tasknum"))].map((number) => ({ kind: "task" as const, number })),
    ...[...new Set(addresses)].map((one) => ({ kind: "web" as const, text: one })),
  ];
}

const short = (text: string) => (text.length > 24 ? `${text.slice(0, 24)}...` : text);

/** Entries for the menu of a list: what the texts of the chosen rows lead to. */
export function useLinks(): (texts: readonly string[]) => MenuEntries {
  const { select } = usePatient();
  const router = useRouter();
  return useCallback(
    (texts) =>
      linksIn(texts.join("\n")).map((found): MenuEntry => {
        if (found.kind === "patient")
          return { text: `PatNum - ${found.number}`, onSelect: () => void select(found.number) };
        if (found.kind === "task")
          return { text: `TaskNum - ${found.number}`, onSelect: () => router.history.push(`/tasks/${found.number}`) };
        // A browser opens no folders, so the path is there to be pasted.
        if (found.kind === "path")
          return {
            text: `Copy path - ${found.text}`,
            onSelect: () => void navigator.clipboard?.writeText(found.text),
          };
        const address = /^https?:/i.test(found.text) ? found.text : `http://${found.text}`;
        return {
          text: `Web - ${short(found.text)}`,
          icon: "open",
          onSelect: () => window.open(address, "_blank", "noopener,noreferrer"),
        };
      }),
    [select, router],
  );
}
