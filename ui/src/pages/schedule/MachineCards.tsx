import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import { errorMessage } from "../../api/errors";
import { useOpenMachine, useSwitchInstance } from "../../api/mutations";
import { useMumuInstances } from "../../api/queries";
import { blockersOf, stateOf, useBlockers, type Blocker } from "../../blockers";
import { IconButton } from "../../components/IconButton";
import { StatusBadge } from "../../components/StatusBadge";
import { Switch } from "../../components/Switch";
import { TONE_CLASSES, type StatusTone } from "../../components/tone";
import type { Machine } from "../../machines";
import { paths } from "../../paths";
import { AccountPicker } from "../home/AccountPicker";

/** The classes of a machine's card; the one shown is edged in blue. */
const styles = {
  cards: "flex flex-col gap-3",
  /* The machine on top (its button, then its MuMu button and switch), its account under. */
  card: "flex flex-col rounded-card border border-transparent bg-paper shadow-card hover:border-line",
  shown: "border-stamp ring-1 ring-stamp hover:border-stamp",
  top: "flex items-center gap-2 pr-3",
  /* Its name over its state, as wide as the room the controls leave. */
  select:
    "flex min-w-0 flex-auto cursor-pointer flex-col items-start gap-1 rounded-tl-card border-0 bg-transparent py-3 pr-2 pl-4 text-left text-ink",
  controls: "flex flex-none items-center gap-2",
  name: "text-md font-semibold",
  note: "m-0 px-4 pb-3 text-sm text-muted",
  problem: "m-0 px-4 pb-3 text-sm text-danger-text",
  /* What stops it, each where it is fixed when that is not here. */
  why: "m-0 flex list-none flex-col gap-1 px-4 pb-3 text-sm",
} as const;
import { cn } from "../../cn";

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
 * books), its switch; under them what stops it, then, for a machine that books, the account it
 * books with, a press on which chooses another.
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
  const news = own.filter(({ told }) => told === undefined);
  const why = machine.enabled && news.length > 0;
  const whyId = `machine-${machine.place}-why`;
  const problem = use.isError
    ? errorMessage(t, use.error)
    : open.isError
      ? errorMessage(t, open.error)
      : null;
  return (
    <div className={cn(styles.card, shown && styles.shown)}>
      <div className={styles.top}>
        <button
          type="button"
          aria-pressed={shown}
          aria-describedby={why ? whyId : undefined}
          className={styles.select}
          onClick={onPress}
        >
          <span className={cn(styles.name, !machine.enabled && "text-muted")}>
            {name}
            <span className="sr-only">,</span>
          </span>{" "}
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
      {why && (
        <ul id={whyId} className={styles.why}>
          {news.map((blocker) => (
            <li key={blocker.id} className={TONE_CLASSES[blocker.tone].text}>
              {blocker.to.startsWith(paths.schedule) ? (
                blocker.text
              ) : (
                <Link to={blocker.to} className="text-inherit">
                  {blocker.text}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      {problem !== null && (
        <p role="alert" className={styles.problem}>
          {problem}
        </p>
      )}
      {machine.enabled && mumuIndex !== null && <AccountPicker mumuIndex={mumuIndex} />}
    </div>
  );
}
