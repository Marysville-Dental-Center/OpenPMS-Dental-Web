// SPDX-License-Identifier: AGPL-3.0-or-later
// A folder of this computer that somebody has chosen in the browser's own window. Only Chrome and Edge on a computer have this. What it needs of
// the browser stands here by hand, as TypeScript doesn't know all of it.

interface FileHandle {
  kind: "file";
  name: string;
  getFile: () => Promise<File>;
}
type Leave = { mode: "readwrite" };
/** `FileSystemDirectoryHandle`. */
export interface FolderHandle {
  kind: "directory";
  name: string;
  values: () => AsyncIterable<FileHandle | { kind: "directory"; name: string }>;
  removeEntry: (name: string) => Promise<void>;
  queryPermission: (leave: Leave) => Promise<PermissionState>;
  requestPermission: (leave: Leave) => Promise<PermissionState>;
}
interface Browser {
  showDirectoryPicker?: (how: Leave) => Promise<FolderHandle>;
  FileSystemObserver?: new (
    tell: () => void,
  ) => { observe: (folder: FolderHandle) => Promise<void>; disconnect: () => void };
}
const browser = () => globalThis as unknown as Browser;

export const canWatch = (): boolean => browser().showDirectoryPicker !== undefined;

/** Null when somebody closed the window again. The browser asks there whether the page may change files in it. */
export async function chooseFolder(): Promise<FolderHandle | null> {
  try {
    return (await browser().showDirectoryPicker?.({ mode: "readwrite" })) ?? null;
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return null;
    throw error;
  }
}

/** Without it no file could leave the folder. Asks only when the browser has forgotten the answer. */
export async function mayEmpty(folder: FolderHandle): Promise<boolean> {
  const leave = { mode: "readwrite" } as const;
  return (await folder.queryPermission(leave)) === "granted" || (await folder.requestPermission(leave)) === "granted";
}

/** Its files by their names. Folders in it aren't looked at. */
export async function filesIn(folder: FolderHandle): Promise<Map<string, () => Promise<File>>> {
  const files = new Map<string, () => Promise<File>>();
  for await (const one of folder.values()) if (one.kind === "file") files.set(one.name, () => one.getFile());
  return files;
}

/**
 * The browser tells of a change at once, also while another program covers the page; its own clock then runs once a minute. It tells of changes on
 * this computer. Of a folder on a server it may not, so whoever uses this looks by itself too. Gives back how to end it.
 */
export function onChange(folder: FolderHandle, tell: () => void): () => void {
  const { FileSystemObserver } = browser();
  if (!FileSystemObserver) return () => {};
  const observer = new FileSystemObserver(tell);
  observer.observe(folder).catch(() => {});
  return () => observer.disconnect();
}
