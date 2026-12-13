import { useTranslation } from "react-i18next";
import { useCustomers, useSettings } from "../../api/queries";
import { blockersOf, stateOf, useBlockers } from "../../blockers";
import { StatusBadge } from "../../components/StatusBadge";
import type { StatusTone } from "../../components/tone";
import { accountOn, type Machine } from "../../machines";
import { useFormat } from "../../useFormat";
import { bookingOf } from "../management/machineFacts";
import styles from "./MachineCards.module.css";

interface MachineCardsProps {
  machines: readonly Machine[];
  /** The machine shown (0: the first). */
  machine: number;
  onMachine: (place: number) => void;
}

/**
 * Every machine as a card: its name and state in words, the court and slots it books and the
 * account it books with. The one pressed is edited beside them. A machine switched off says
 * so and books nothing; one with something to fix says what in its button's name too.
 */
export function MachineCards({ machines, machine, onMachine }: MachineCardsProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const settings = useSettings().data;
  const customers = useCustomers().data ?? [];
  const { blockers } = useBlockers();
  const shown = Math.min(machine, machines.length - 1);
  return (
    <div role="group" aria-label={t("pages.ticket.instance")} className={styles.cards}>
      {machines.map((item) => {
        const name = t("pages.ticket.instanceName", { number: item.place + 1 });
        const own = blockersOf(blockers, item.place);
        const books = settings === undefined ? undefined : bookingOf(settings, item);
        const attached = item.mumuIndex === null ? null : accountOn(customers, item.mumuIndex);
        const ready = stateOf(own);
        const tone: StatusTone = item.enabled ? ready.tone : "neutral";
        const state = t(item.enabled ? ready.key : "pages.machines.off");
        const label = [name, state, ...own.map(({ text }) => text)].join(", ");
        return (
          <button
            key={item.key}
            type="button"
            aria-pressed={item.place === shown}
            aria-label={label}
            className={item.enabled ? styles.card : `${styles.card} ${styles.off}`}
            onClick={() => onMachine(item.place)}
          >
            <span className={styles.head}>
              <span className={styles.name}>{name}</span>
              <StatusBadge tone={tone}>{state}</StatusBadge>
            </span>
            {books !== undefined && (
              <span className={styles.line}>
                {f.court(books.court)}{" "}
                <span className={styles.slots}>
                  {books.slots.map((slot) => f.slot(slot)).join(", ")}
                </span>
              </span>
            )}
            {item.enabled && (
              <span className={styles.line}>
                {attached === null
                  ? t("pages.today.noAccount")
                  : attached.account.label || attached.customer.name}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
