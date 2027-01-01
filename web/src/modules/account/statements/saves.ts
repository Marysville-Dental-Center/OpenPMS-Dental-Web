// SPDX-License-Identifier: AGPL-3.0-or-later
// The saves of statements: made, drawn, changed, sent by e-mail, deleted. None is sent again by itself.
import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { ask } from "../../../api/client";
import type { Operations, Schemas } from "../../../api/types";
import { screensNow, useSave } from "../../../app/saving";
import { screensOf } from "../claims/saves";
import type { Making } from "./make";
import { deleteBody, takeBackBody, type Update } from "./options";

export type Boxes = NonNullable<Operations["createStatementDocument"]["Body"]>;

export function useStatementSaves() {
  const memory = useQueryClient();
  const { save: create } = useSave("createStatement", { record: "the statement" });
  const { save: invoice } = useSave("createStatementInvoice", { record: "the invoice" });
  const { save: limited } = useSave("createLimitedStatement", { record: "the statement" });
  const { save: update } = useSave("updateStatement");
  const { save: draw } = useSave("createStatementDocument");
  const { save: clear } = useSave("deleteStatementDocument");
  const { save: remove } = useSave("deleteStatements");
  const { save: send } = useSave("sendEmailMessage");
  const { save: log } = useSave("logPrinting");
  return useMemo(() => {
    const options = () => ({ screens: screensOf(memory, "getAccountModule") });
    const gone = () => ({ ...options(), deletes: screensNow(memory, ["getStatementEdit"]) });
    /** The window of the statement is read again: its version is another one now. */
    const reread = () => void memory.invalidateQueries({ queryKey: ["getStatementEdit"] });
    return {
      reread,
      create: ({ kind, body }: Making) => {
        if (kind === "invoice") return invoice({ Body: body }, options());
        return kind === "limited" ? limited({ Body: body }, options()) : create({ Body: body }, options());
      },
      update: async (StatementNum: number, Body: Update, etag: string) => {
        const saved = await update({ Path: { StatementNum }, Body }, { etag, ...options() });
        if (saved.ok) reread();
        return saved;
      },
      /** Its PDF, filed among the patient's images. */
      draw: async (StatementNum: number, Body: Boxes = {}) => {
        const drawn = await draw({ Path: { StatementNum }, Body }, options());
        if (drawn.ok) reread();
        return drawn;
      },
      /** The archived copy goes, so that the statement can be changed. Gives the version that the statement has then. */
      clear: async (StatementNum: number) => {
        const cleared = await clear({ Path: { StatementNum } }, options());
        if (!cleared.ok) return cleared;
        const { data } = await ask("getStatementEdit", { Path: { StatementNum } });
        return { ok: true as const, etag: data.Statement.ETag };
      },
      /** It went out: nothing else of it is changed, whatever version it has by now. */
      markSent: async (StatementNum: number) => {
        try {
          const { data } = await ask("getStatementEdit", { Path: { StatementNum } });
          const Body = { IsSent: true };
          const saved = await update({ Path: { StatementNum }, Body }, { etag: data.Statement.ETag, ...options() });
          if (saved.ok) reread();
          return saved;
        } catch (error) {
          return { ok: false as const, error };
        }
      },
      versionOf: async (StatementNum: number): Promise<string> =>
        (await ask("getStatementEdit", { Path: { StatementNum } })).data.Statement.ETag,
      documentOf: async (StatementNum: number): Promise<number | null> => {
        try {
          return (await ask("getStatementEdit", { Path: { StatementNum } })).data.Statement.DocNum ?? null;
        } catch {
          return null;
        }
      },
      takeBack: (StatementNum: number) => remove({ Body: takeBackBody(StatementNum) }, gone()),
      remove: (StatementNum: number) => remove({ Body: deleteBody(StatementNum) }, gone()),
      send: (Body: Schemas["EmailMessageSend"]) => send({ Body }),
      logPrinted: (StatementNum: number) => log({ Body: { Kind: "Statement", StatementNum, Action: "Previewed" } }),
    };
  }, [memory, create, invoice, limited, update, draw, clear, remove, send, log]);
}
