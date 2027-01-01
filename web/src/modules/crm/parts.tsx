// SPDX-License-Identifier: AGPL-3.0-or-later
// What the parts of the CRM share.
import { useRouter } from "@tanstack/react-router";
import { useCallback } from "react";
import type { Schemas } from "../../api/types";
import { useTell } from "../../app/notice";
import { troubleOf } from "../../app/problems";
import { useSave } from "../../app/saving";
import { Failed } from "../../ui/States";
import styles from "./Crm.module.css";

export function Trouble({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { title, text, request } = troubleOf(error);
  return (
    <Failed title={title} request={request} onRetry={onRetry}>
      <p>{text}</p>
    </Failed>
  );
}

/** A cell of two lines: the name, and the number below it. */
export const two = (first: string, second?: string) => (
  <span className={styles.two}>
    <span>{first}</span>
    {second && <span>{second}</span>}
  </span>
);

/** What went wrong, in one line. */
export function wordsFor(error: unknown): string {
  const { title, text } = troubleOf(error);
  return [title, text].filter(Boolean).join(". ");
}

/** A contact is a page of its own, by its number. `isForText`: where one answers a text. */
export const contactAddress = (ContactNum: number, isForText = false): string =>
  `/crm?contact=${ContactNum}${isForText ? "&for=text" : ""}`;

export function useOpenContact(): (ContactNum: number, isForText?: boolean) => void {
  const router = useRouter();
  return useCallback((ContactNum, isForText) => router.history.push(contactAddress(ContactNum, isForText)), [router]);
}

/** Makes a contact of a number and opens it. A number that has one already opens that one. */
export function useAddNumber() {
  const { save, isSaving } = useSave("createCommContact");
  const open = useOpenContact();
  const tell = useTell();
  const add = async (Body: Schemas["CommContactCreate"]) => {
    const saved = await save({ Body });
    if (saved.ok) open(saved.data.ContactNum);
    return saved;
  };
  const addAndOpen = async (Body: Schemas["CommContactCreate"]) => {
    const saved = await add(Body);
    if (!saved.ok) tell({ kind: "danger", text: wordsFor(saved.error) });
  };
  return { add, addAndOpen, isSaving };
}
