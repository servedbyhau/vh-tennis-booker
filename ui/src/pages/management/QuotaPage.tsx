import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCustomers, useSettings } from "../../api/queries";
import type { Customer } from "../../api/types";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { EmptyState } from "../../components/EmptyState";
import { FilterSelect } from "../../components/FilterSelect";
import { Icon } from "../../components/Icon";
import { MonthPicker } from "../../components/MonthPicker";
import { PageHeader } from "../../components/PageHeader";
import { QueryView } from "../../components/QueryView";
import { useLatestMonth, useMonth } from "../../months";
import { sportName } from "../../quota";
import { useTaskLock } from "../../taskTime";
import own from "./Batch.module.css";
import { QuotaCard } from "./QuotaCard";
import styles from "./QuotaPage.module.css";
import {
  ACCOUNT_FILTERS,
  type AccountFilter,
  type Entry,
  entriesOf,
  shows,
  sportsOf,
} from "./quotaBoard";
import { useQuotaProgress, useQuotaRun } from "./quotaRefresh";
import { SelectMany } from "./SelectMany";

/** The filter's choice for every customer. */
const ALL = "all";

/** The accounts chosen, in the order they were chosen, and how to choose some or let them go. */
function useChoice() {
  const [chosen, setChosen] = useState<readonly string[]>([]);
  return {
    has: (id: string) => chosen.includes(id),
    set: (ids: readonly string[], on: boolean) =>
      setChosen(
        on
          ? [...chosen, ...ids.filter((id) => !chosen.includes(id))]
          : chosen.filter((id) => !ids.includes(id)),
      ),
    /** The accounts of `ids` chosen, in the order they were chosen. */
    among: (ids: readonly string[]) => chosen.filter((id) => ids.includes(id)),
    clear: () => setChosen([]),
  };
}

/** The accounts of `list` that can be read. */
function readableIds(list: readonly Entry[]): string[] {
  return list.filter((entry) => entry.readable).map((entry) => entry.account.id);
}

/**
 * The accounts of the month chosen, a card each under its customer, as the Tickets page lists
 * its tickets: the month on the left of one bar and on its right the filters (whose, which
 * sport, what is left) and "Chọn nhiều". That makes each card a box to tick; a bar at the foot
 * then counts those chosen and reads them again in one go on machine 1, after a question (the
 * app logs the accounts out elsewhere). The same bar shows how a read goes, a stop that waits for
 * the account being read, and a read again of those that failed. Escape lets the choice go.
 */
function QuotaBoard({ customers }: { customers: readonly Customer[] }) {
  const { t } = useTranslation();
  const run = useQuotaRun();
  // No read starts in the time before the morning booking (lock.py check_task_time).
  const lock = useTaskLock();
  const settings = useSettings().data;
  const [month, setMonth] = useMonth();
  const latest = useLatestMonth();
  const [customerId, setCustomerId] = useState<string>(ALL);
  const [sport, setSport] = useState<string | null>(null);
  const [filter, setFilter] = useState<AccountFilter>("all");
  const [selecting, setSelecting] = useState(false);
  const [asking, setAsking] = useState(false);
  const choice = useChoice();
  // No account is chosen while a read goes on.
  const choosing = selecting && !run.running;

  useEffect(() => {
    // Not while the question takes the keys; the accounts chosen go when choosing starts again.
    if (!choosing || asking) {
      return undefined;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSelecting(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [choosing, asking]);

  const owners = customers.filter((customer) => customer.accounts.length > 0);
  const bookings = settings === undefined ? [] : [settings, ...settings.instances];
  const sports = sportsOf(
    customers,
    month,
    bookings.map((booking) => booking.subdivision),
  );
  // The sport chosen, else the one machine 1 books.
  const booked = settings?.sport;
  const shownSport =
    sport !== null && sports.includes(sport)
      ? sport
      : booked !== undefined && sports.includes(booked)
        ? booked
        : sports[0];
  const chosenCustomer = owners.some((customer) => customer.id === customerId) ? customerId : ALL;
  const entries = entriesOf(customers, month, shownSport);
  const shown = entries.filter(
    (entry) =>
      (chosenCustomer === ALL || entry.customer.id === chosenCustomer) && shows(entry, filter),
  );
  const groups = owners
    .map((customer) => ({
      customer,
      entries: shown.filter((entry) => entry.customer.id === customer.id),
    }))
    .filter((group) => group.entries.length > 0);
  const choosable = readableIds(shown);
  const toRead = choosing ? choice.among(choosable) : [];
  const customersChosen = new Set(
    shown.filter((entry) => toRead.includes(entry.account.id)).map((entry) => entry.customer.id),
  ).size;
  const over = run.items.filter((item) => item.state === "done" || item.state === "failed");
  const failed = run.items.filter((item) => item.state === "failed").map((item) => item.key);
  const status = run.running
    ? t("pages.quota.batch.progress", { done: over.length, count: run.items.length })
    : run.items.length > 0 && toRead.length === 0
      ? t("pages.quota.batch.ended", {
          done: run.items.length - failed.length,
          failed: failed.length,
        })
      : null;

  function endChoosing() {
    choice.clear();
    setSelecting(false);
  }

  if (entries.length === 0) {
    return <EmptyState title={t("pages.quota.empty")} />;
  }

  return (
    <section aria-label={t("pages.quota.board")} className={styles.paper}>
      <div className={styles.bar}>
        <MonthPicker month={month} onMonth={setMonth} latest={latest} />
        <span className={styles.filters}>
          {owners.length > 1 && (
            <FilterSelect
              label={t("pages.quota.customer")}
              items={[
                { id: ALL, label: t("pages.quota.allCustomers") },
                ...owners.map((customer) => ({ id: customer.id, label: customer.name })),
              ]}
              selected={chosenCustomer}
              onChange={setCustomerId}
            />
          )}
          {shownSport !== undefined && (
            <FilterSelect
              label={t("pages.quota.sport")}
              items={sports.map((key) => ({ id: key, label: sportName(t, key, key) }))}
              selected={shownSport}
              onChange={setSport}
            />
          )}
          <FilterSelect
            label={t("pages.quota.accounts.label")}
            items={ACCOUNT_FILTERS.map((key) => ({
              id: key,
              label: t(`pages.quota.accounts.${key}`),
            }))}
            selected={filter}
            onChange={setFilter}
          />
          {readableIds(entries).length > 0 && (
            <SelectMany
              isSelected={choosing}
              isDisabled={run.running || lock !== null}
              onChange={(on) => {
                choice.clear();
                setSelecting(on);
              }}
            />
          )}
        </span>
      </div>
      <div className={styles.scroll}>
        {choosing && choosable.length > 0 && (
          <div className={styles.listHead}>
            <Button
              size="small"
              variant="quiet"
              isDisabled={toRead.length === choosable.length}
              onPress={() => choice.set(choosable, true)}
            >
              {t("common.selectAll")}
            </Button>
          </div>
        )}
        {run.error !== null && (
          <p role="alert" className={own.failed}>
            {run.error}
          </p>
        )}
        {lock !== null && !run.running && <p className={own.locked}>{lock}</p>}
        {groups.length === 0 ? (
          <p className={styles.none}>{t("pages.quota.noneShown")}</p>
        ) : (
          <div className={styles.groups}>
            {groups.map(({ customer, entries: list }) => (
              <section key={customer.id} aria-label={customer.name} className={styles.group}>
                <h2 className={styles.customer}>{customer.name}</h2>
                <ul className={styles.cards}>
                  {list.map((entry) => {
                    const item = run.itemOf(entry.account.id);
                    return (
                      <QuotaCard
                        key={entry.account.id}
                        entry={entry}
                        choosing={choosing}
                        chosen={choice.has(entry.account.id) && entry.readable}
                        onChoose={(on) => choice.set([entry.account.id], on)}
                        item={item}
                        itemText={item === undefined ? "" : run.textOf(item)}
                      />
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
      {(status !== null || toRead.length > 0) && (
        <div role="group" aria-label={t("pages.quota.batch.actions")} className={styles.foot}>
          {status !== null && <span role="status">{status}</span>}
          {run.running ? (
            <Button size="small" onPress={run.stop} isDisabled={run.stopping}>
              {run.stopping ? t("pages.quota.batch.stopping") : t("pages.quota.batch.stop")}
            </Button>
          ) : toRead.length > 0 ? (
            <>
              <span className={styles.count}>
                {t("pages.quota.batch.count", { count: toRead.length, customers: customersChosen })}
              </span>
              <Button size="small" isDisabled={lock !== null} onPress={() => setAsking(true)}>
                <Icon name="refresh" />
                {t("pages.quota.batch.start")}
              </Button>
              <span className={styles.clear}>
                <Button size="small" variant="quiet" onPress={endChoosing}>
                  {t("common.clearSelection")}
                </Button>
              </span>
            </>
          ) : (
            failed.length > 0 && (
              <Button size="small" isDisabled={lock !== null} onPress={() => run.read(failed)}>
                {t("pages.quota.batch.again", { count: failed.length })}
              </Button>
            )
          )}
        </div>
      )}
      {asking && (
        <Dialog
          role="alertdialog"
          title={t("pages.quota.batch.ask", { count: toRead.length })}
          onClose={() => setAsking(false)}
          footer={
            <>
              <Button autoFocus onPress={() => setAsking(false)}>
                {t("pages.quota.batch.keep")}
              </Button>
              <Button
                variant="primary"
                isDisabled={lock !== null}
                onPress={() => {
                  setAsking(false);
                  run.read(toRead);
                  endChoosing();
                }}
              >
                {t("pages.quota.batch.read")}
              </Button>
            </>
          }
        >
          <p className="m-0">{t("pages.quota.batch.how")}</p>
          <p className="mt-2 mb-0 text-muted">
            {t("pages.quota.batch.minutes", { count: toRead.length })}
          </p>
        </Dialog>
      )}
    </section>
  );
}

/**
 * The Quota page, a month at a time (the month of the tickets): every customer's accounts with
 * what each has left, read again in one go on machine 1, one account or several.
 */
export function QuotaPage() {
  const { t } = useTranslation();
  const customers = useCustomers();
  useQuotaProgress();
  return (
    // The page fills the main area; the accounts scroll inside their panel.
    <div className="flex min-h-0 flex-auto flex-col gap-4">
      <PageHeader title={t("pages.quota.title")} />
      <QueryView query={customers}>{(list) => <QuotaBoard customers={list} />}</QueryView>
    </div>
  );
}
