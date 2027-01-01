// SPDX-License-Identifier: AGPL-3.0-or-later
// Tasks for the made-up web server (dev/world.mjs).
import { byNumber } from "../../../../dev/world.mjs";
import { lists, makeTasks } from "./tasks.mjs";

export { lists };
export const rights = ["TaskEdit", "TaskDelete", "TaskNoteEdit", "TaskListCreate"];
export const looks = ["/tasks", "/tasks/502"];

export function begin({ today, patients }) {
  const tasks = makeTasks({ today, patients });
  return byNumber(tasks.routes, (route, { session, given, request }, number, key) => ({
    body: route(session.user.UserNum, given, number, request.headers["if-match"]),
    etag: tasks.etagOf(key, number),
  }));
}
