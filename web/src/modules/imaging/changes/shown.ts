// SPDX-License-Identifier: AGPL-3.0-or-later
// What the page has read of the image or mount it shows, and the place where a save puts what it changed, until it is read anew.
import type { QueryClient } from "@tanstack/react-query";
import type { Answer } from "../../../api/client";
import type { Schemas } from "../../../api/types";
import type { Screen } from "../../../app/saving";

type Shown = Schemas["DocumentShown"];
type Drawing = Schemas["ImageDrawingShown"];

/** The one that is open, and its patient, whose list shows it too. */
export type Opened = { patNum: number } & ({ docNum: number } | { mountNum: number });

export const viewOf = (opened: Opened): Screen =>
  "docNum" in opened
    ? { name: "getDocumentView", inputs: { Path: { DocNum: opened.docNum } } }
    : { name: "getMountView", inputs: { Path: { MountNum: opened.mountNum } } };

/** The patient's list, as the pages read it. */
export const listOf = (patNum: number): Screen => ({
  name: "getImagesModule",
  inputs: { Path: { PatNum: patNum }, Query: { Parts: ["List"] } },
});

type View = Schemas["DocumentView"] | Schemas["MountView"];
const isMount = (view: View): view is Schemas["MountView"] => "Documents" in view;

export class Memory {
  readonly #memory: QueryClient;
  readonly #key: unknown[];
  constructor(memory: QueryClient, opened: Opened) {
    const { name, inputs } = viewOf(opened);
    this.#memory = memory;
    this.#key = [name, inputs];
  }

  #view(): View | undefined {
    return this.#memory.getQueryData<Answer<View>>(this.#key)?.data;
  }
  #change(change: (view: View) => View): void {
    // Without its version: what is in memory now no server has sent, so the next read must bring all of it.
    this.#memory.setQueryData<Answer<View>>(this.#key, (old) => old && { ...old, etag: null, data: change(old.data) });
  }

  mount(): Schemas["MountView"] | undefined {
    const view = this.#view();
    return view && isMount(view) ? view : undefined;
  }
  image(docNum: number): Shown | undefined {
    const view = this.#view();
    if (!view) return undefined;
    return (isMount(view) ? view.Documents : [view]).find(({ Document }) => Document.DocNum === docNum);
  }
  drawings(): readonly Drawing[] {
    return this.#view()?.Drawings ?? [];
  }

  putImage(docNum: number, change: (image: Shown) => Partial<Shown>): void {
    const put = <One extends Shown>(one: One): One =>
      one.Document.DocNum === docNum ? { ...one, ...change(one) } : one;
    this.#change((view) => (isMount(view) ? { ...view, Documents: view.Documents.map(put) } : put(view)));
  }
  putDrawings(change: (drawings: readonly Drawing[]) => Drawing[]): void {
    this.#change((view) => ({ ...view, Drawings: change(view.Drawings) }));
  }

  /** Waits for it, as the next save needs the version that it has now. */
  async readAgain(): Promise<void> {
    await this.#memory.invalidateQueries({ queryKey: this.#key, exact: true, refetchType: "all" });
  }
}
