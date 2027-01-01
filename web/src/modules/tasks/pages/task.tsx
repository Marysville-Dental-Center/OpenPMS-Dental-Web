// SPDX-License-Identifier: AGPL-3.0-or-later
// A task at an address of its own.
import type { PageProps } from "../../../app/built";
import { TaskPage } from "../TaskPage";

export default function Task({ number = 0 }: PageProps) {
  return <TaskPage key={number} TaskNum={number} />;
}
