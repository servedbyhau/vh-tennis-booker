import { useTranslation } from "react-i18next";
import type { Running } from "../api/types";
import styles from "./RunningStatus.module.css";

const TRIGGERS = [
  "scheduled",
  "dry_run",
  "manual",
  "setup",
  "cancel",
  "quota",
  "new_machine",
  "install_app",
] as const;

/**
 * The ink pill in the header while a run holds the emulator: what runs. Screen readers hear it
 * once, when it appears.
 */
export function RunningStatus({ running, startAt }: { running: Running; startAt: string }) {
  const { t } = useTranslation();
  const trigger = TRIGGERS.find((known) => known === running.trigger) ?? "other";
  return (
    <p role="status" className={styles.running}>
      <span aria-hidden="true" className={styles.light} />
      {t(`pages.overview.live.banner.${trigger}`, { start: startAt })}
    </p>
  );
}
