// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageProps } from "../../../app/built";
import { TimeCardPage } from "../card/TimeCardPage";

export default function TimeCard({ number }: PageProps) {
  return <TimeCardPage key={number} EmployeeNum={number ?? 0} />;
}
