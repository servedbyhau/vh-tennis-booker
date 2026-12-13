import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { errorMessage } from "../../api/errors";
import { useOpenMachine, useSwitchInstance } from "../../api/mutations";
import { useMumuInstances } from "../../api/queries";
import { blockersOf, stateOf, useBlockers, type Blocker } from "../../blockers";
import { IconButton } from "../../components/IconButton";
import { StatusBadge } from "../../components/StatusBadge";
import { Switch } from "../../components/Switch";
import type { StatusTone } from "../../components/tone";
import type { Machine } from "../../machines";
import { paths } from "../../paths";
import { AccountPicker } from "../home/AccountPicker";
import styles from "./MachineCards.module.css";

interface MachineCardsProps {
  machines: readonly Machine[];
  /** The machine shown (0: the first). */
  machine: number;
  /** A run goes on: the switches and the MuMu buttons wait. */
  running: boolean;
  onMachine: (place: number) => void;
}

/**
 * Every machine as a card: its name and state in words, a press on which shows its ticket
 * beside them, with a button that opens its MuMu and, on any but the first (which always
 * books), its switch; under them, for a machine that books, the account it books with, a press
 * on which chooses another. One with something to fix says what in its button's name too.
 */
export function MachineCards({ machines, machine, running, onMachine }: MachineCardsProps) {
  const { t } = useTranslation();
  const { blockers } = useBlockers();
  const shown = Math.min(machine, machines.length - 1);
  return (
    <div role="group" aria-label={t("pages.ticket.instance")} className={styles.cards}>
      {machines.map((item) => (
        <MachineCard
          key={item.key}
          machine={item}
          own={blockersOf(blockers, item.place)}
          shown={item.place === shown}
          running={running}
          onPress={() => onMachine(item.place)}
        />
      ))}
    </div>
  );
}

interface MachineCardProps {
  machine: Machine;
  /** What stops this machine's next run. */
  own: Blocker[];
  shown: boolean;
  running: boolean;
  onPress: () => void;
}

/**
 * One machine's card. Switched on, the runs book with it too (it gets its `[[instances]]`
 * table, taking the first machine's choices until changed); off, they leave its MuMu alone. A
 * machine whose MuMu instance is not on the PC yet says so, and switching it on leads to the
 * Setup page's machines, where it is made. One whose instance is there has a button that opens
 * it, to see its screen.
 */
function MachineCard({ machine, own, shown, running, onPress }: MachineCardProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const instances = useMumuInstances().data ?? [];
  const use = useSwitchInstance();
  const open = useOpenMachine();
  const { mumuIndex } = machine;
  // A machine whose instance MuMu does not list yet; none while MuMu is not read.
  const missing = mumuIndex !== null && instances.length > 0 && !instances.includes(mumuIndex);
  const name = t("pages.ticket.instanceName", { number: machine.place + 1 });
  const ready = stateOf(own);
  const tone: StatusTone = machine.enabled ? ready.tone : "neutral";
  const state = t(machine.enabled ? ready.key : "pages.machines.off");
  const label = [name, state, ...own.map(({ text }) => text)].join(", ");
  const problem = use.isError
    ? errorMessage(t, use.error)
    : open.isError
      ? errorMessage(t, open.error)
      : null;
  const classes = [styles.card, !machine.enabled && styles.off, shown && styles.shown];
  return (
    <div className={classes.filter(Boolean).join(" ")}>
      <div className={styles.top}>
        <button
          type="button"
          aria-pressed={shown}
          aria-label={label}
          className={styles.select}
          onClick={onPress}
        >
          <span className={styles.name}>{name}</span>
          <StatusBadge tone={tone}>{state}</StatusBadge>
        </button>
        <span className={styles.controls}>
          {mumuIndex !== null && !missing && (
            <IconButton
              icon="start"
              label={t("pages.setup.open", { index: mumuIndex })}
              isDisabled={running || open.isPending}
              onPress={() => open.mutate(mumuIndex)}
            />
          )}
          {machine.place > 0 && (
            <Switch
              aria-label={t("pages.setup.useLabel", {
                number: machine.place + 1,
                index: mumuIndex,
              })}
              isSelected={machine.enabled}
              isDisabled={mumuIndex === null || running || use.isPending}
              onChange={(enabled) => {
                if (enabled && missing) {
                  void navigate(`${paths.setup}?step=mumu`);
                } else if (mumuIndex !== null) {
                  use.mutate({ mumuIndex, enabled });
                }
              }}
            />
          )}
        </span>
      </div>
      {missing && <p className={styles.note}>{t("pages.setup.machine.missing")}</p>}
      {problem !== null && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      {machine.enabled && mumuIndex !== null && <AccountPicker mumuIndex={mumuIndex} />}
    </div>
  );
}
