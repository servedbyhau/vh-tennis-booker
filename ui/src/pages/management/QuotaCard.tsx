import type { ReactNode } from "react";
import { Checkbox } from "react-aria-components";
import { useTranslation } from "react-i18next";
import type { QuotaReading, TaskItem } from "../../api/types";
import { cn } from "../../cn";
import { Icon, type IconName } from "../../components/Icon";
import { leftOf, lockOf, MARK_ICONS, markOf, markWhy, monthText, sportName } from "../../quota";
import { useFormat } from "../../useFormat";
import own from "./Batch.module.css";
import { LoginRefused } from "./LoginRefused";
import styles from "./QuotaPage.module.css";
import type { Entry } from "./quotaBoard";

/** The most steps a card's bar draws, whatever the month's limit. */
const MAX_STEPS = 12;

interface LeftProps {
  reading: QuotaReading | undefined;
  /** The marks of what needs a look, on the right of the number. */
  children: ReactNode;
}

/**
 * What is left of the sport chosen: a big number, grey at none, then on the right the marks and
 * the quota's own: a red lock when the month is full (for now or for good), an amber warning at
 * one left. Why and when it was read show on hover.
 */
function Left({ reading, children }: LeftProps) {
  const { t } = useTranslation();
  const f = useFormat();
  if (reading === undefined) {
    const unread = t("pages.quota.unread");
    return (
      <span className={styles.figure}>
        <span className={cn(styles.big, styles.zero)} title={unread}>
          <span aria-hidden="true">–</span>
          <span className="visually-hidden">{unread}</span>
        </span>
        <span className={styles.marks}>{children}</span>
      </span>
    );
  }
  const left = leftOf(reading);
  const mark = markOf(reading);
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
  const why = markWhy(t, reading);
  const title = why === null ? read : `${why} · ${read}`;
  return (
    <span className={styles.figure}>
      <span className={cn(styles.big, left === 0 && styles.zero)} title={title}>
        <span aria-hidden="true">
          {left}
          <small>{`/${reading.month_limit}`}</small>
        </span>
        <span className="visually-hidden">
          {`${said}. ${why === null ? read : `${why}. ${read}`}`}
        </span>
      </span>
      <span className={styles.marks}>
        {children}
        {mark !== null && (
          // Its words are said with the number's.
          <span aria-hidden="true" className={cn(styles.state, styles[mark])} title={title}>
            <Icon name={MARK_ICONS[mark]} />
          </span>
        )}
      </span>
    </span>
  );
}

/** The bookings left as steps of the month's limit, filled in grey; none when it is full. */
function Steps({ reading }: { reading: QuotaReading | undefined }) {
  const limit = Math.min(reading?.month_limit ?? 8, MAX_STEPS);
  const left = reading === undefined || lockOf(reading) !== null ? 0 : leftOf(reading);
  return (
    <span className={styles.steps} aria-hidden="true">
      {Array.from({ length: limit }, (_, step) => (
        <span key={step} className={cn(step < left && styles.stepOn)} />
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
  /** Whether choosing goes on ("Chọn nhiều"): the card is then chosen by pressing it. */
  choosing: boolean;
  chosen: boolean;
  onChoose: (chosen: boolean) => void;
  /** How the read going on, or just over, goes for it, and those words. */
  item: TaskItem | undefined;
  itemText: string;
}

/**
 * An account on the Quota page: its name and phone number below, what it has left of the sport chosen as a big number
 * and grey steps, and marks for what needs a look (no saved password, a refused one, how a read
 * goes). While choosing, the whole card is a box to tick: a round tick shows on it when chosen
 * and on hover; one that cannot be read is faded. Details show on hover.
 */
export function QuotaCard({ entry, choosing, chosen, onChoose, item, itemText }: QuotaCardProps) {
  const { t } = useTranslation();
  const { customer, account, reading, readable } = entry;
  const name = account.label || (account.phone ?? "");
  const refused = (account.login_refused_at ?? null) !== null;
  const body = (
    <>
      <span className={styles.top}>
        <span className={styles.who}>
          <span className={styles.name}>{name}</span>
          {account.label && account.phone !== null && (
            <span className={styles.phone}>{account.phone}</span>
          )}
        </span>
        {choosing && (
          <span className={styles.tick} aria-hidden="true">
            <Icon name="check" />
          </span>
        )}
      </span>
      <Left reading={reading}>
        {item !== undefined && <RunMark item={item} text={itemText} />}
        {account.phone === null && (
          <span className={cn(styles.mark, styles.noLogin)} title={t("pages.quota.noLogin")}>
            <Icon name="key" />
            <span className="visually-hidden">{t("pages.quota.noLogin")}</span>
          </span>
        )}
        <LoginRefused account={account} compact />
      </Left>
      <Steps reading={reading} />
    </>
  );
  return (
    <li className={styles.item}>
      {choosing ? (
        <Checkbox
          aria-label={`${customer.name} · ${name}`}
          isSelected={chosen}
          isDisabled={!readable}
          onChange={onChoose}
          className={cn(styles.card, styles.choice, refused && styles.refused)}
        >
          {body}
        </Checkbox>
      ) : (
        <div className={cn(styles.card, refused && styles.refused)}>{body}</div>
      )}
    </li>
  );
}
