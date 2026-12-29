import { useTranslation } from "react-i18next";
import type { QuotaReading, TaskItem } from "../../api/types";
import { cn } from "../../cn";
import { Checkbox } from "../../components/Checkbox";
import { Icon, type IconName } from "../../components/Icon";
import { useMachines } from "../../machines";
import { FEW_LEFT, leftOf, lockOf, monthText, sportName } from "../../quota";
import { useFormat } from "../../useFormat";
import { machineName } from "../home/ticketText";
import { AccountMark } from "./AccountMark";
import own from "./Batch.module.css";
import { LoginRefused } from "./LoginRefused";
import styles from "./QuotaPage.module.css";
import type { Entry } from "./quotaBoard";

/** The most steps a card's bar draws, whatever the month's limit. */
const MAX_STEPS = 12;

/** What the bookings left of the sport chosen look like: a big number, a lock when none. */
function Left({ reading }: { reading: QuotaReading | undefined }) {
  const { t } = useTranslation();
  const f = useFormat();
  if (reading === undefined) {
    const unread = t("pages.quota.unread");
    return (
      <span className={cn(styles.big, styles.unread)} title={unread}>
        <span aria-hidden="true">–</span>
        <span className="visually-hidden">{unread}</span>
      </span>
    );
  }
  const left = leftOf(reading);
  const lock = lockOf(reading);
  const read = t("quota.read", {
    used: reading.used,
    limit: reading.month_limit,
    month: monthText(reading.month),
    time: f.time(reading.read_at),
    day: f.date(reading.read_at, "short"),
  });
  const said = t("quota.left", {
    sport: sportName(t, reading.sport, reading.utility),
    left,
    limit: reading.month_limit,
  });
  const why =
    lock === null
      ? null
      : `${t(`pages.setup.account.${lock}`)}: ${t(`pages.setup.account.${lock}Why`, {
          used: reading.used,
          limit: reading.month_limit,
          month: monthText(reading.month),
        })}`;
  return (
    <span
      className={cn(
        styles.big,
        lock !== null && styles[lock],
        lock === null && left <= FEW_LEFT && styles.few,
      )}
      title={why === null ? read : `${why} · ${read}`}
    >
      {lock !== null && (
        <span className={styles.lock}>
          <Icon name={lock === "usedUp" ? "lock" : "left"} />
        </span>
      )}
      <span aria-hidden="true">
        {left}
        <small>{`/${reading.month_limit}`}</small>
      </span>
      <span className="visually-hidden">
        {`${said}. ${why === null ? read : `${why}. ${read}`}`}
      </span>
    </span>
  );
}

/** The bookings left as steps of the month's limit: green, amber at the last few, none locked. */
function Steps({ reading }: { reading: QuotaReading | undefined }) {
  const limit = Math.min(reading?.month_limit ?? 8, MAX_STEPS);
  const left = reading === undefined || lockOf(reading) !== null ? 0 : leftOf(reading);
  return (
    <span className={styles.steps} aria-hidden="true">
      {Array.from({ length: limit }, (_, step) => (
        <span
          key={step}
          className={cn(step < left && (left <= FEW_LEFT ? styles.stepFew : styles.stepOn))}
        />
      ))}
    </span>
  );
}

const RUN_MARKS: Record<TaskItem["state"], { icon: IconName; className: string | undefined }> = {
  waiting: { icon: "clock", className: own.waiting },
  running: { icon: "refresh", className: cn(own.running, styles.turning) },
  done: { icon: "check", className: own.done },
  failed: { icon: "failed", className: own.failed },
};

/** How the read going on, or just over, goes for the account: an icon, its words on hover. */
function RunMark({ item, text }: { item: TaskItem; text: string }) {
  const mark = RUN_MARKS[item.state];
  return (
    <span className={cn(styles.mark, mark.className)} title={text}>
      <Icon name={mark.icon} />
      <span className="visually-hidden">{text}</span>
    </span>
  );
}

interface QuotaCardProps {
  entry: Entry;
  chosen: boolean;
  /** Whether its box can be ticked: it can be read and no read is going on. */
  choosable: boolean;
  onChoose: (chosen: boolean) => void;
  /** How the read going on, or just over, goes for it, and those words. */
  item: TaskItem | undefined;
  itemText: string;
}

/**
 * An account on the Quota page: a box to choose it with its mark and name, what it has left of
 * the sport chosen as a big number and steps, and marks for what needs a look (no saved
 * password, a refused one, how a read goes) and the machine it is on. Details show on hover.
 */
export function QuotaCard({ entry, chosen, choosable, onChoose, item, itemText }: QuotaCardProps) {
  const { t } = useTranslation();
  const machines = useMachines();
  const { customer, account, reading } = entry;
  const name = account.label || (account.phone ?? "");
  const refused = (account.login_refused_at ?? null) !== null;
  const machine = account.device === null ? null : machineName(t, machines, account.device);
  const place = machines.find((each) => each.mumuIndex === account.device)?.place;
  return (
    <li className={cn(styles.card, chosen && styles.chosen, refused && styles.refused)}>
      <span className={styles.who}>
        <Checkbox
          aria-label={`${customer.name} · ${name}`}
          isSelected={chosen}
          isDisabled={!choosable}
          onChange={onChoose}
        />
        <AccountMark label={account.label} className={styles.initials} />
        <span className={styles.name}>{name}</span>
      </span>
      <span className={styles.figure}>
        <Left reading={reading} />
        <span className={styles.marks}>
          {item !== undefined && <RunMark item={item} text={itemText} />}
          {account.phone === null && (
            <span className={cn(styles.mark, styles.noLogin)} title={t("pages.quota.noLogin")}>
              <Icon name="key" />
              <span className="visually-hidden">{t("pages.quota.noLogin")}</span>
            </span>
          )}
          <LoginRefused account={account} compact />
          {machine !== null && (
            <span className={styles.machine} title={machine}>
              <Icon name="machine" />
              <span aria-hidden="true">{place === undefined ? machine : place + 1}</span>
              <span className="visually-hidden">{machine}</span>
            </span>
          )}
        </span>
      </span>
      <Steps reading={reading} />
    </li>
  );
}
