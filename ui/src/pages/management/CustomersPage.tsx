import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router";
import { useCustomers } from "../../api/queries";
import type { Customer } from "../../api/types";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { MonthPicker } from "../../components/MonthPicker";
import { PageHeader } from "../../components/PageHeader";
import { QueryView } from "../../components/QueryView";
import { useLatestMonth, useMonth } from "../../months";
import styles from "./CustomersPage.module.css";
import { CustomerDetail } from "./CustomerDetail";
import { CustomerFile } from "./CustomerFile";
import { CustomerForm } from "./CustomerForms";
import { CustomerList } from "./CustomerList";
import { customerFound } from "./customerSearch";
import { QuotaBatch } from "./QuotaBatch";
import { useQuotaProgress, useQuotaRun } from "./quotaRefresh";

interface ColumnsProps {
  customers: readonly Customer[];
  /** The customer in the address, shown first while there is none. */
  chosen: string | null;
  onChoose: (id: string) => void;
}

function Columns({ customers, chosen, onChoose }: ColumnsProps) {
  const { t } = useTranslation();
  const [month, setMonth] = useMonth();
  const latest = useLatestMonth();
  /** What the right column shows in place of the customer: a form, the file or the batch read. */
  const [panel, setPanel] = useState<"add" | "file" | "batch" | null>(null);
  const run = useQuotaRun();
  const [query, setQuery] = useState("");
  const found = customers.filter((customer) => customerFound(customer, query));
  const shown = found.find((customer) => customer.id === chosen) ?? found[0];
  // A read of several accounts shows by itself while it runs, as after the page is opened again.
  const batch = panel === "batch" || (run.running && run.items.length > 1);

  function choose(id: string) {
    setPanel(null);
    onChoose(id);
  }

  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        <MonthPicker month={month} onMonth={setMonth} latest={latest} />
        <Button size="small" isDisabled={customers.length === 0} onPress={() => setPanel("batch")}>
          {t("pages.quota.batch.open")}
        </Button>
      </div>
      <div className={styles.columns}>
        <CustomerList
          customers={found}
          shown={panel === null && !batch ? (shown?.id ?? null) : null}
          onChoose={choose}
          onAdd={() => setPanel("add")}
          onFile={() => setPanel("file")}
          query={query}
          onQuery={setQuery}
        />
        <div className={styles.detail}>
          {batch ? (
            <QuotaBatch customers={customers} month={month} onClose={() => setPanel(null)} />
          ) : panel === "file" ? (
            <CustomerFile onClose={() => setPanel(null)} />
          ) : panel === "add" ? (
            <div className={styles.form}>
              <h2 className={styles.title}>{t("pages.customers.add")}</h2>
              <CustomerForm
                customer={null}
                onClose={() => setPanel(null)}
                onSaved={(customer) => choose(customer.id)}
              />
            </div>
          ) : shown === undefined ? (
            <div className={styles.form}>
              <EmptyState
                title={t(
                  customers.length === 0 ? "pages.customers.empty" : "pages.customers.noMatch",
                )}
              />
            </div>
          ) : (
            // Another customer starts with no form open.
            <CustomerDetail key={shown.id} customer={shown} query={query} month={month} />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The Customers page, a month at a time: the month and a read of several accounts' quota on
 * top, the list on the left, and on the right the one chosen: who they are and the Vinhomes
 * accounts they gave, each with what it has left of the month and its tickets. The address
 * keeps the choice; the month stays while another page shows.
 */
export function CustomersPage() {
  const { t } = useTranslation();
  const customers = useCustomers();
  const [params, setParams] = useSearchParams();
  useQuotaProgress();
  return (
    // The page fills the main area; the list and the customer scroll on their own.
    <div className="flex min-h-0 flex-auto flex-col gap-4">
      <PageHeader title={t("pages.customers.title")} />
      <QueryView query={customers}>
        {(list) => (
          <Columns
            customers={list}
            chosen={params.get("customer")}
            onChoose={(id) => setParams({ customer: id }, { replace: true })}
          />
        )}
      </QueryView>
    </div>
  );
}
