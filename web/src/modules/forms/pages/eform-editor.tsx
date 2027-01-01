// SPDX-License-Identifier: AGPL-3.0-or-later
import type { PageProps } from "../../../app/built";
import { NoPage } from "../../../app/NotBuilt";
import { EFormEditor } from "../eform/editor/EFormEditor";

export default function EFormEditorPage({ number }: PageProps) {
  // Another layout is another work, with steps of its own.
  return number ? <EFormEditor key={number} number={number} /> : <NoPage />;
}
