import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useRemoveAccount, useRemoveCustomer } from "../../api/mutations";
import type { Customer, CustomerAccount } from "../../api/types";
import { Icon, type IconName } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { paths } from "../../paths";
import { sportsOf } from "../../quota";
import { LoginRefused, MonthTickets, QuotaMarks, ReadProblem } from "./AccountQuota";
import styles from "./CustomerDetail.module.css";
import { AccountForm, CustomerForm } from "./CustomerForms";
import { accountFound } from "./customerSearch";
import { useQuotaRun } from "./quotaRefresh";
import { RemoveQuestion } from "./RemoveQuestion";

/** What is open: the customer's form, an account's (a new one without `id`), or a removal. */
type Open =
  | { form: "customer" }
  | { form: "account"; id: string | null }
  | { form: "removeCustomer" }
  | { form: "removeAccount"; id: string };

/** Who the customer is, a line each behind its icon; what is not known is left out. */
function Facts({ customer }: { customer: Customer }) {
  const { t } = useTranslation();
  const facts: { icon: IconName; label: string; value: string }[] = [
    { icon: "person", label: t("pages.customers.representative"), value: customer.representative },
    { icon: "phone", label: t("pages.customers.contact"), value: customer.contact },
    { icon: "note", label: t("pages.customers.note"), value: customer.note },
  ];
  const known = facts.filter(({ value }) => value !== "");
  if (known.length === 0) {
    return <p className={styles.none}>{t("pages.customers.noFacts")}</p>;
  }
  return (
    <dl className={styles.facts}>
      {known.map(({ icon, label, value }) => (
        <div key={icon} className={styles.fact} title={label}>
          <dt>
            <Icon name={icon} />
            <span className="visually-hidden">{label}</span>
          </dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function RemoveCustomer({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { t } = useTranslation();
  const remove = useRemoveCustomer();
  return (
    <RemoveQuestion
      title={t("pages.customers.removeAsk", { name: customer.name })}
      accounts={customer.accounts}
      pending={remove.isPending}
      error={remove.error}
      onRemove={() => remove.mutate(customer.id)}
      onClose={onClose}
    />
  );
}

function RemoveAccount({ account, onClose }: { account: CustomerAccount; onClose: () => void }) {
  const { t } = useTranslation();
  const remove = useRemoveAccount();
  const name = [account.phone, account.label].filter(Boolean).join(" · ");
  return (
    <RemoveQuestion
      title={t("pages.customers.removeAsk", { name })}
      accounts={[account]}
      named
      pending={remove.isPending}
      error={remove.error}
      onRemove={() => remove.mutate(account.id, { onSuccess: onClose })}
      onClose={onClose}
    />
  );
}

/** How long "copied" shows after the phone number is copied. */
const COPIED_MS = 2000;

/** Copy `phone` to paste it elsewhere; return what to say of it until it fades. */
function useCopy(phone: string | null) {
  const [said, setSaid] = useState<"copied" | "failed" | null>(null);
  useEffect(() => {
    if (said === null) {
      return;
    }
    const timer = setTimeout(() => setSaid(null), COPIED_MS);
    return () => clearTimeout(timer);
  }, [said]);
  const copy = () => {
    if (phone !== null) {
      void navigator.clipboard.writeText(phone).then(
        () => setSaid("copied"),
        () => setSaid("failed"),
      );
    }
  };
  return { said, copy };
}

interface AccountRowProps {
  customerId: string;
  account: CustomerAccount;
  /** The month whose quota and tickets show. */
  month: string;
  /** The sports the customer's accounts read in the month. */
  sports: readonly string[];
  /** Whether the search found this account by its name or phone number. */
  found: boolean;
  open: Open | null;
  onOpen: (open: Open | null) => void;
}

/**
 * An account: its phone and label, what it has left of the month, a read of its quota again on
 * machine 1, its tickets of the month, its copy, form and removal; its tickets, form or the
 * question before its removal under it.
 */
function AccountRow(props: AccountRowProps) {
  const { customerId, account, month, sports, found, open, onOpen } = props;
  const { t } = useTranslation();
  const close = () => onOpen(null);
  const edited = open?.form === "account" && open.id === account.id;
  const removed = open?.form === "removeAccount" && open.id === account.id;
  const [ticketsOpen, setTicketsOpen] = useState(false);
  const { said, copy } = useCopy(account.phone);
  const run = useQuotaRun();
  const item = run.itemOf(account.id);
  const reading = item === undefined ? run.error : run.textOf(item);
  return (
    <li className={styles.account}>
      <div className={`${styles.row} ${found ? styles.found : ""}`}>
        <span className={styles.mark}>
          <Icon name="key" />
        </span>
        <span className={styles.login}>
          <span className={styles.phone}>{account.phone ?? t("pages.customers.noLogin")}</span>
          {account.label !== "" && <span className={styles.label}>{account.label}</span>}
        </span>
        {said !== null && (
          <span role="status" className={styles.label}>
            {t(said === "copied" ? "pages.customers.copied" : "pages.customers.copyFailed")}
          </span>
        )}
        <span className={styles.quota}>
          <LoginRefused account={account} />
          <ReadProblem account={account} />
          <QuotaMarks account={account} month={month} sports={sports} />
        </span>
        <IconButton
          icon="ticket"
          label={t("pages.quota.monthTickets")}
          aria-expanded={ticketsOpen}
          onPress={() => setTicketsOpen(!ticketsOpen)}
        />
        {account.phone !== null && (
          <IconButton
            icon="refresh"
            label={t("pages.quota.readOn", {
              machine: t("pages.ticket.instanceName", { number: 1 }),
            })}
            isDisabled={run.running}
            onPress={() => run.read([account.id])}
          />
        )}
        {account.phone !== null && (
          <IconButton icon="copy" label={t("pages.customers.copyPhone")} onPress={copy} />
        )}
        <IconButton
          icon="edit"
          label={t("pages.customers.edit")}
          aria-expanded={edited}
          onPress={() => onOpen(edited ? null : { form: "account", id: account.id })}
        />
        <IconButton
          icon="remove"
          variant="danger"
          label={t("pages.customers.remove")}
          aria-expanded={removed}
          onPress={() => onOpen(removed ? null : { form: "removeAccount", id: account.id })}
        />
      </div>
      {reading !== null && (
        <p role="status" className={styles.reading}>
          {reading}
        </p>
      )}
      {ticketsOpen && <MonthTickets account={account} month={month} />}
      {edited && <AccountForm customerId={customerId} account={account} onClose={close} />}
      {removed && <RemoveAccount account={account} onClose={close} />}
    </li>
  );
}

interface CustomerDetailProps {
  customer: Customer;
  /** The search, whose accounts found are marked. */
  query: string;
  /** The month whose quota and tickets show. */
  month: string;
}

/**
 * A customer: who they are and a link to their tickets, then the Vinhomes accounts they gave,
 * each with what it has left in the month, those the search found by their name or number
 * marked. One form is open at a time.
 */
export function CustomerDetail({ customer, query, month }: CustomerDetailProps) {
  const { t } = useTranslation();
  const sports = sportsOf(customer.accounts, month);
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const adding = open?.form === "account" && open.id === null;
  const removing = open?.form === "removeCustomer";
  return (
    <section aria-label={customer.name} className={styles.body}>
      {open?.form === "customer" ? (
        <CustomerForm customer={customer} onClose={close} />
      ) : (
        <>
          <div className={styles.head}>
            <h2 className={styles.name}>{customer.name}</h2>
            <Link
              to={{
                pathname: paths.tickets,
                search: `?${new URLSearchParams({ customer: customer.name }).toString()}`,
              }}
              className={styles.tickets}
            >
              {t("pages.quota.tickets")}
            </Link>
            <IconButton
              icon="edit"
              label={t("pages.customers.editCustomer")}
              onPress={() => setOpen({ form: "customer" })}
            />
            <IconButton
              icon="remove"
              variant="danger"
              label={t("pages.customers.removeCustomer")}
              aria-expanded={removing}
              onPress={() => setOpen(removing ? null : { form: "removeCustomer" })}
            />
          </div>
          {removing && <RemoveCustomer customer={customer} onClose={close} />}
          <Facts customer={customer} />
        </>
      )}
      <div className={`${styles.head} ${styles.accountsHead}`}>
        <h3 className={styles.section}>{t("pages.customers.accounts")}</h3>
        <IconButton
          icon="add"
          label={t("pages.customers.addAccount")}
          aria-expanded={adding}
          onPress={() => setOpen(adding ? null : { form: "account", id: null })}
        />
      </div>
      {adding && <AccountForm customerId={customer.id} account={null} onClose={close} />}
      {customer.accounts.length > 0 ? (
        <ul aria-label={t("pages.customers.accounts")} className={styles.accounts}>
          {customer.accounts.map((account) => (
            <AccountRow
              key={account.id}
              customerId={customer.id}
              account={account}
              month={month}
              sports={sports}
              found={accountFound(account, query)}
              open={open}
              onOpen={setOpen}
            />
          ))}
        </ul>
      ) : (
        !adding && <p className={styles.none}>{t("pages.customers.noAccounts")}</p>
      )}
    </section>
  );
}
