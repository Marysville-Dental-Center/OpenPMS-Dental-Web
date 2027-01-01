// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageProps } from "../../../app/built";
import { NoPage } from "../../../app/NotBuilt";
import { SheetEditor } from "../sheets/editor/SheetEditor";

export default function SheetEditorPage({ number }: PageProps) {
  // Another layout is another work, with steps of its own.
  return number ? <SheetEditor key={number} number={number} /> : <NoPage />;
}
