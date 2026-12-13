import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { Customer, CustomerAccount, TaskItem } from "../../api/types";
import { Button } from "../../components/Button";
import { Chip } from "../../components/Chip";
import { useMachines } from "../../machines";
import { leftOf, sportName } from "../../quota";
import { machineName } from "../home/ticketText";
import styles from "./Board.module.css";
import { useQuotaRun } from "./quotaRefresh";
import own from "./QuotaTab.module.css";

/** One account to choose from, with whose it is and whether its month is full. */
interface Entry {
  customer: Customer;
  account: CustomerAccount;
  /** Every sport read in the month has no booking left. */
  full: boolean;
}

/** Return every customer's accounts, in the customers' order. */
function entriesOf(customers: readonly Customer[], month: string): Entry[] {
  return customers.flatMap((customer) =>
    customer.accounts.map((account) => {
      const readings = account.quota.filter((reading) => reading.month === month);
      const full = readings.length > 0 && readings.every((reading) => leftOf(reading) === 0);
      return { customer, account, full };
    }),
  );
}

/** Return whether `chosen` holds `ids` and nothing else. */
function same(chosen: ReadonlySet<string>, ids: readonly string[]): boolean {
  return chosen.size === ids.length && ids.every((id) => chosen.has(id));
}

const STATE_CLASS: Record<TaskItem["state"], string | undefined> = {
  waiting: own.waiting,
  running: own.running,
  done: own.done,
  failed: own.failed,
};

interface QuotaBatchProps {
  customers: readonly Customer[];
  month: string;
  onClose: () => void;
}

/**
 * The quota of several accounts read again in one go on machine 1: every customer's accounts
 * to tick, with quick choices (all, those not full, those on no machine), then how each goes,
 * a stop that waits for the account being read, and a read again of those that failed.
 */
export function QuotaBatch({ customers, month, onClose }: QuotaBatchProps) {
  const { t } = useTranslation();
  const machines = useMachines();
  const run = useQuotaRun();
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const entries = entriesOf(customers, month);
  const readable = entries.filter((entry) => entry.account.phone !== null);
  const picks = (
    [
      ["all", readable],
      ["notFull", readable.filter((entry) => !entry.full)],
      ["noMachine", readable.filter((entry) => entry.account.device === null)],
    ] as const
  ).map(([key, found]) => ({ key, ids: found.map((entry) => entry.account.id) }));
  const over = run.items.filter((item) => item.state === "done" || item.state === "failed");
  const failed = run.items.filter((item) => item.state === "failed").map((item) => item.key);

  function toggle(id: string) {
    const next = new Set(chosen);
    if (!next.delete(id)) {
      next.add(id);
    }
    setChosen(next);
  }

  return (
    <section aria-label={t("pages.quota.batch.title")} className={own.body}>
      <div className={styles.cardHead}>
        <h2 className={`${styles.sectionTitle} ${styles.value}`}>{t("pages.quota.batch.title")}</h2>
        {!run.running && (
          <span className={own.end}>
            <Button size="small" onPress={onClose}>
              {t("pages.quota.batch.close")}
            </Button>
          </span>
        )}
      </div>
      <p className={styles.muted}>{t("pages.quota.batch.how")}</p>
      <span role="group" aria-label={t("pages.quota.batch.pick")} className={styles.chips}>
        {picks.map((pick) => (
          <Chip
            key={pick.key}
            pressed={pick.ids.length > 0 && same(chosen, pick.ids)}
            onClick={() => setChosen(new Set(pick.ids))}
          >
            {t(`pages.quota.batch.picks.${pick.key}`, { count: pick.ids.length })}
          </Chip>
        ))}
        <Chip pressed={false} onClick={() => setChosen(new Set())}>
          {t("pages.quota.batch.picks.none")}
        </Chip>
      </span>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>
              <span className="visually-hidden">{t("pages.quota.batch.choose")}</span>
            </th>
            <th>{t("pages.quota.account")}</th>
            <th>{t("pages.quota.batch.machine")}</th>
            <th>{t("pages.quota.month", { month: `${month.slice(5)}/${month.slice(0, 4)}` })}</th>
            <th>{t("pages.quota.batch.state")}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map(({ customer, account }) => {
            const item = run.itemOf(account.id);
            const name = `${customer.name} · ${account.label || (account.phone ?? "")}`;
            const readings = account.quota.filter((reading) => reading.month === month);
            return (
              <tr key={account.id}>
                <td>
                  <input
                    type="checkbox"
                    className={own.check}
                    aria-label={name}
                    checked={chosen.has(account.id)}
                    disabled={account.phone === null || run.running}
                    onChange={() => toggle(account.id)}
                  />
                </td>
                <td>
                  {name}
                  <br />
                  <span className={`${styles.muted} ${styles.mono}`}>
                    {account.phone ?? t("pages.quota.batch.noLogin")}
                  </span>
                </td>
                <td>{account.device === null ? "–" : machineName(t, machines, account.device)}</td>
                <td>
                  {readings.length === 0
                    ? t("pages.quota.batch.unread")
                    : readings
                        .map(
                          (reading) =>
                            `${sportName(t, reading.sport, reading.utility)} ${reading.used}/${reading.month_limit}`,
                        )
                        .join(" · ")}
                </td>
                <td>
                  {item !== undefined && (
                    <span className={STATE_CLASS[item.state]}>{run.textOf(item)}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className={own.foot}>
        {run.running ? (
          <>
            <span role="status">
              {t("pages.quota.batch.progress", { done: over.length, count: run.items.length })}
            </span>
            <Button onPress={run.stop} isDisabled={run.stopping}>
              {run.stopping ? t("pages.quota.batch.stopping") : t("pages.quota.batch.stop")}
            </Button>
          </>
        ) : (
          <>
            <span role="status">
              {run.items.length > 0
                ? t("pages.quota.batch.ended", {
                    done: run.items.length - failed.length,
                    failed: failed.length,
                  })
                : t("pages.quota.batch.chosen", { count: chosen.size })}
            </span>
            {failed.length > 0 && (
              <Button onPress={() => run.read(failed)}>
                {t("pages.quota.batch.again", { count: failed.length })}
              </Button>
            )}
            <Button
              variant="primary"
              isDisabled={chosen.size === 0}
              onPress={() => run.read([...chosen])}
            >
              {t("pages.quota.batch.start", { count: chosen.size })}
            </Button>
          </>
        )}
      </div>
      {run.error !== null && (
        <p role="alert" className={own.failed}>
          {run.error}
        </p>
      )}
    </section>
  );
}
