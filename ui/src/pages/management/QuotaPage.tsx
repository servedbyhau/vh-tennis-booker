import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCustomers } from "../../api/queries";
import type { Customer } from "../../api/types";
import { Button } from "../../components/Button";
import { Checkbox } from "../../components/Checkbox";
import { Dialog } from "../../components/Dialog";
import { EmptyState } from "../../components/EmptyState";
import { FilterSelect } from "../../components/FilterSelect";
import { MonthPicker } from "../../components/MonthPicker";
import { PageHeader } from "../../components/PageHeader";
import { QueryView } from "../../components/QueryView";
import { useLatestMonth, useMonth } from "../../months";
import { sportName } from "../../quota";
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

/** The filter's choice for every customer. */
const ALL = "all";

/** The accounts chosen, in the order they were ticked, and how to tick some or untick them. */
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
    /** The accounts of `ids` chosen, in the order they were ticked. */
    among: (ids: readonly string[]) => chosen.filter((id) => ids.includes(id)),
  };
}

interface GroupBoxProps {
  label: string;
  /** The accounts it ticks: those that can be read. */
  ids: readonly string[];
  choice: ReturnType<typeof useChoice>;
  isDisabled: boolean;
}

/** A box ticking several accounts at once: ticked when all are, a dash when some are. */
function GroupBox({ label, ids, choice, isDisabled }: GroupBoxProps) {
  const picked = choice.among(ids).length;
  const all = ids.length > 0 && picked === ids.length;
  return (
    <Checkbox
      aria-label={label}
      isSelected={all}
      isIndeterminate={!all && picked > 0}
      isDisabled={isDisabled || ids.length === 0}
      onChange={() => choice.set(ids, !all)}
    />
  );
}

/**
 * The accounts of the month chosen, a card each under its customer, to tick and read again in
 * one go on machine 1: filters by customer, sport and what is left, a box ticking every account
 * shown or a customer's, a question before reading (the app logs the accounts out elsewhere), how
 * each goes, a stop that waits for the account being read, and a read again of those that failed.
 */
function QuotaBoard({ customers }: { customers: readonly Customer[] }) {
  const { t } = useTranslation();
  const run = useQuotaRun();
  const [month, setMonth] = useMonth();
  const latest = useLatestMonth();
  const [customerId, setCustomerId] = useState<string>(ALL);
  const [sport, setSport] = useState<string | null>(null);
  const [filter, setFilter] = useState<AccountFilter>("all");
  const [asking, setAsking] = useState(false);
  const choice = useChoice();

  const owners = customers.filter((customer) => customer.accounts.length > 0);
  const sports = sportsOf(customers, month);
  // A sport chosen before is kept while the month read it; else the first one read.
  const shownSport = sport !== null && sports.includes(sport) ? sport : sports[0];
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
  const idsOf = (list: readonly Entry[]) =>
    list.filter((entry) => entry.readable).map((entry) => entry.account.id);
  const toRead = choice.among(idsOf(shown));
  const over = run.items.filter((item) => item.state === "done" || item.state === "failed");
  const failed = run.items.filter((item) => item.state === "failed").map((item) => item.key);

  if (entries.length === 0) {
    return <EmptyState title={t("pages.quota.empty")} />;
  }

  return (
    <section aria-label={t("pages.quota.board")} className={styles.board}>
      <div className={styles.bar}>
        <GroupBox
          label={t("pages.quota.selectAll")}
          ids={idsOf(shown)}
          choice={choice}
          isDisabled={run.running}
        />
        <MonthPicker month={month} onMonth={setMonth} latest={latest} />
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
        {sports.length > 1 && shownSport !== undefined && (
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
        <span className={styles.actions}>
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
                {run.items.length > 0 &&
                  t("pages.quota.batch.ended", {
                    done: run.items.length - failed.length,
                    failed: failed.length,
                  })}
              </span>
              {failed.length > 0 && (
                <Button onPress={() => run.read(failed)}>
                  {t("pages.quota.batch.again", { count: failed.length })}
                </Button>
              )}
              <Button
                variant="primary"
                isDisabled={toRead.length === 0}
                onPress={() => setAsking(true)}
              >
                {t("pages.quota.batch.start", { count: toRead.length })}
              </Button>
            </>
          )}
        </span>
      </div>
      {run.error !== null && (
        <p role="alert" className={own.failed}>
          {run.error}
        </p>
      )}
      {groups.length === 0 ? (
        <p className={styles.none}>{t("pages.quota.noneShown")}</p>
      ) : (
        <div className={styles.groups}>
          {groups.map(({ customer, entries: list }) => (
            <section key={customer.id} aria-label={customer.name} className={styles.group}>
              <div className={styles.groupHead}>
                <GroupBox
                  label={t("pages.quota.selectCustomer", { name: customer.name })}
                  ids={idsOf(list)}
                  choice={choice}
                  isDisabled={run.running}
                />
                <span className={styles.customer}>{customer.name}</span>
              </div>
              <ul className={styles.cards}>
                {list.map((entry) => {
                  const item = run.itemOf(entry.account.id);
                  return (
                    <QuotaCard
                      key={entry.account.id}
                      entry={entry}
                      chosen={choice.has(entry.account.id) && entry.readable}
                      choosable={entry.readable && !run.running}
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
                onPress={() => {
                  setAsking(false);
                  run.read(toRead);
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
    <div className="flex flex-col gap-4">
      <PageHeader title={t("pages.quota.title")} />
      <QueryView query={customers}>{(list) => <QuotaBoard customers={list} />}</QueryView>
    </div>
  );
}
