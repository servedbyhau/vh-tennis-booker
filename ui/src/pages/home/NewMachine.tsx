import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRoom } from "../../api/queries";
import { Button } from "../../components/Button";
import type { Machine } from "../../machines";
import { useTaskLock } from "../../taskTime";
import { useNewMachine } from "./machineMaking";
import { SetupRow } from "./SetupRow";
import styles from "./SetupRow.module.css";

/**
 * A machine whose MuMu instance is not on the PC yet: a button that makes it, a copy of the first
 * machine's, after a question; then how it goes. A PC without the RAM or the disk for it says so
 * under the title, and the button waits, as making it would be refused.
 */
export function NewMachineRow({ machine, running }: { machine: Machine; running: boolean }) {
  const { t } = useTranslation();
  const [asked, setAsked] = useState(false);
  const made = useNewMachine();
  const room = useRoom(!made.running).data;
  const full = room?.room === false;
  // No machine is made in the time before the morning booking (lock.py check_task_time).
  const lock = useTaskLock();
  let idle = t("pages.setup.machine.missing");
  if (full) {
    idle = t(`pages.setup.machine.noRoom.${room.reason === "disk" ? "disk" : "ram"}`);
  } else if (lock !== null) {
    idle = lock;
  }
  const title = t("pages.ticket.instanceName", { number: machine.place + 1 });
  const hint = asked ? t("pages.setup.machine.ask") : (made.text ?? idle);
  return (
    <SetupRow
      icon="machine"
      title={title}
      hint={made.failed ? undefined : hint}
      problem={made.failed ? made.text : null}
    >
      {asked ? (
        <span className={styles.buttons}>
          <Button
            variant="primary"
            size="small"
            onPress={() => {
              setAsked(false);
              made.make();
            }}
          >
            {t("pages.setup.machine.yes")}
          </Button>
          <Button size="small" onPress={() => setAsked(false)}>
            {t("pages.setup.machine.no")}
          </Button>
        </span>
      ) : (
        <Button
          size="small"
          isDisabled={running || made.running || full || lock !== null}
          onPress={() => setAsked(true)}
        >
          {t("pages.setup.machine.create")}
        </Button>
      )}
    </SetupRow>
  );
}
