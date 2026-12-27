import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCustomers } from "../../api/queries";
import type { Customer, CustomerAccount, QuotaReading, TaskItem } from "../../api/types";
import { Button } from "../../components/Button";
import { Checkbox } from "../../components/Checkbox";
import { EmptyState } from "../../components/EmptyState";
import { MonthPicker } from "../../components/MonthPicker";
import { PageHeader } from "../../components/PageHeader";
import { QueryView } from "../../components/QueryView";
import { useMachines } from "../../machines";
import { useLatestMonth, useMonth } from "../../months";
import { leftOf, sportName } from "../../quota";
import { useFormat } from "../../useFormat";
import { machineName } from "../home/ticketText";
import { LoginRefused } from "./AccountQuota";
import styles from "./Board.module.css";
import own from "./Batch.module.css";
import { useQuotaProgress, useQuotaRun } from "./quotaRefresh";

/** One account to choose from, with whose it is and its readings of the month. */
interface Entry {
  customer: Customer;
  account: CustomerAccount;
  readings: QuotaReading[];
  /** Every sport read in the month has no booking left. */
  full: boolean;
}

/** Return every customer's accounts, in the customers' order. */
function entriesOf(customers: readonly Customer[], month: string): Entry[] {
  return customers.flatMap((customer) =>
    customer.accounts.map((account) => {
      const readings = account.quota.filter((reading) => reading.month === month);
      const full = readings.length > 0 && readings.every((reading) => leftOf(reading) === 0);
      return { customer, account, readings, full };
    }),
  );
}

/** Return when the month was last read for an account, or null if it never was. */
function lastRead(readings: readonly QuotaReading[]): string | null {
  return readings.reduce<string | null>(
    (latest, reading) => (latest === null || reading.read_at > latest ? reading.read_at : latest),
    null,
  );
}

const STATE_CLASS: Record<TaskItem["state"], string | undefined> = {
  waiting: own.waiting,
  running: own.running,
  done: own.done,
  failed: own.failed,
};

/**
 * Every customer's accounts in the month chosen, each with its machine, what it has left of
 * each sport and when it was read, to tick and read again in one go on machine 1: quick choices
 * (all, those not full, those on no machine), how each goes, a stop that waits for the account
 * being read, and a read again of those that failed.
 */
function QuotaBoard({ customers }: { customers: readonly Customer[] }) {
  const { t } = useTranslation();
  const f = useFormat();
  const machines = useMachines();
  const run = useQuotaRun();
  const [month, setMonth] = useMonth();
  const latest = useLatestMonth();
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
    <>
      <div>
        <MonthPicker month={month} onMonth={setMonth} latest={latest} />
      </div>
      {entries.length === 0 ? (
        <EmptyState title={t("pages.quota.empty")} />
      ) : (
        <section aria-label={t("pages.quota.batch.title")} className={styles.card}>
          <p className={styles.muted}>{t("pages.quota.batch.how")}</p>
          <span role="group" aria-label={t("pages.quota.batch.pick")} className={styles.chips}>
            {picks.map((pick) => (
              <Button
                key={pick.key}
                size="small"
                isDisabled={pick.ids.length === 0 || run.running}
                onPress={() => setChosen(new Set(pick.ids))}
              >
                {t(`pages.quota.batch.picks.${pick.key}`, { count: pick.ids.length })}
              </Button>
            ))}
            <Button
              size="small"
              variant="quiet"
              isDisabled={run.running}
              onPress={() => setChosen(new Set())}
            >
              {t("pages.quota.batch.picks.none")}
            </Button>
          </span>
          <table className={styles.table}>
            <thead>
              <tr>
                <th>
                  <span className="visually-hidden">{t("pages.quota.batch.choose")}</span>
                </th>
                <th>{t("pages.quota.account")}</th>
                <th>{t("pages.quota.batch.machine")}</th>
                <th>
                  {t("pages.quota.month", { month: `${month.slice(5)}/${month.slice(0, 4)}` })}
                </th>
                <th>{t("pages.quota.batch.readAt")}</th>
                <th>{t("pages.quota.batch.state")}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map(({ customer, account, readings }) => {
                const item = run.itemOf(account.id);
                const name = `${customer.name} · ${account.label || (account.phone ?? "")}`;
                const read = lastRead(readings);
                return (
                  <tr key={account.id}>
                    <td>
                      <Checkbox
                        aria-label={name}
                        isSelected={chosen.has(account.id)}
                        isDisabled={account.phone === null || run.running}
                        onChange={() => toggle(account.id)}
                      />
                    </td>
                    <td>
                      {name}
                      <br />
                      <span className={`${styles.muted} ${styles.mono}`}>
                        {account.phone ?? t("pages.quota.batch.noLogin")}
                      </span>
                      {(account.login_refused_at ?? null) !== null && (
                        <>
                          {" "}
                          <LoginRefused account={account} />
                        </>
                      )}
                    </td>
                    <td>
                      {account.device === null ? "–" : machineName(t, machines, account.device)}
                    </td>
                    <td>
                      {readings.length === 0
                        ? t("pages.quota.batch.unread")
                        : readings
                            .map((reading) =>
                              t("quota.left", {
                                sport: sportName(t, reading.sport, reading.utility),
                                left: leftOf(reading),
                                limit: reading.month_limit,
                              }),
                            )
                            .join(" · ")}
                    </td>
                    <td className={styles.muted}>
                      {read === null ? "–" : `${f.time(read)} ${f.date(read, "short")}`}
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
      )}
    </>
  );
}

/**
 * The Quota page, a month at a time (the month of the tickets and customers): every customer's
 * accounts with what each has left, read again in one go on machine 1. A customer's own page
 * shows the same counts by account, with its tickets and a read of that account alone.
 */
export function QuotaPage() {
  const { t } = useTranslation();
  const customers = useCustomers();
  useQuotaProgress();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("pages.quota.title")} />
      <QueryView query={customers}>{(list) => <QuotaBoard customers={list} />}</QueryView>
    </div>
  );
}
