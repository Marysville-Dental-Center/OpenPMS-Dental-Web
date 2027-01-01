// SPDX-License-Identifier: AGPL-3.0-or-later
// The picture of a checklist step: what to look for. A click shows it in its full size.
import { useEffect, useState } from "react";
import { useApi } from "../../../app/data";
import { troubleOf } from "../../../app/problems";
import { Loading, Unread } from "../../../ui/States";
import styles from "./Maintenance.module.css";

export function StepPicture({ MaintStepNum, label }: { MaintStepNum: number; label: string }) {
  const answer = useApi("getMaintStepPicture", { Path: { MaintStepNum } }, { old: { types: ["maintitem.*"] } });
  return <Picture file={answer.data?.data} label={label} error={answer.error} onRetry={() => void answer.refetch()} />;
}

/** One that is chosen and not stored yet, or one that was read. */
export function Picture({
  file,
  label,
  error = null,
  onRetry = () => {},
}: {
  file: Blob | undefined;
  label: string;
  error?: unknown;
  onRetry?: () => void;
}) {
  const [address, setAddress] = useState<string | null>(null);
  const [isLarge, setLarge] = useState(false);
  const [isBroken, setBroken] = useState(false);
  useEffect(() => {
    if (!file) return;
    const made = URL.createObjectURL(file);
    setAddress(made);
    setBroken(false);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  if (error && !file) return <Unread onRetry={onRetry}>{troubleOf(error).text || "Picture not found"}</Unread>;
  if (isBroken) return <p className={styles.quiet}>The file does not open as a picture.</p>;
  if (!address) return <Loading />;
  return (
    <button
      type="button"
      className={isLarge ? styles.large : styles.picture}
      aria-label={`${label}, ${isLarge ? "show smaller" : "show in full size"}`}
      onClick={() => setLarge(!isLarge)}
    >
      <img src={address} alt="" onError={() => setBroken(true)} />
    </button>
  );
}
