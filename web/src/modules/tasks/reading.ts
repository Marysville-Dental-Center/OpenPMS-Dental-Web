// SPDX-License-Identifier: AGPL-3.0-or-later
// Reads that a save needs at once, and what an error says about a task that isn't there any more.
import { ApiError } from "../../api/client";

export { ask } from "../../api/client";

export const codeOf = (error: unknown): string => (error instanceof ApiError ? error.code : "");

export const isGone = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 404 || error.code === "task_deleted");
