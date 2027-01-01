// SPDX-License-Identifier: AGPL-3.0-or-later
// Whether one reads formatted messages by their text alone. It holds from message to message for as long as one is signed in, and is stored
// nowhere.
import { currentSession } from "../../../../api/client";

let chosen: string | null = null;

export const readsText = (): boolean => chosen !== null && chosen === (currentSession()?.SessionId ?? null);
export const chooseText = (isText: boolean): void => {
  chosen = isText ? (currentSession()?.SessionId ?? null) : null;
};
