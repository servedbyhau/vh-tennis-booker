import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRemoveAccount, useRemoveCustomer } from "../../api/mutations";
import type { Customer, CustomerAccount } from "../../api/types";
import { cn } from "../../cn";
import { Icon, type IconName } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import styles from "./CustomerDetail.module.css";
import { AccountForm, CustomerForm } from "./CustomerForms";
import { accountFound } from "./customerSearch";
import { initialsOf } from "./initials";
import { LoginRefused } from "./LoginRefused";
import { RemoveQuestion } from "./RemoveQuestion";

/**
 * What is open: the customer's form, an account's (a new one without `id`), or the question
 * before a removal, which the form asks and goes back to when the user keeps it.
 */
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

interface RemoveProps {
  /** Back to the form, the removal not asked for. */
  onKeep: () => void;
  /** Once removed. */
  onRemoved: () => void;
}

function RemoveCustomer({ customer, onKeep, onRemoved }: RemoveProps & { customer: Customer }) {
  const { t } = useTranslation();
  const remove = useRemoveCustomer();
  return (
    <RemoveQuestion
      title={t("pages.customers.removeAsk", { name: customer.name })}
      accounts={customer.accounts}
      pending={remove.isPending}
      error={remove.error}
      onRemove={() => remove.mutate(customer.id, { onSuccess: onRemoved })}
      onClose={onKeep}
    />
  );
}

function RemoveAccount({ account, onKeep, onRemoved }: RemoveProps & { account: CustomerAccount }) {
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
      onRemove={() => remove.mutate(account.id, { onSuccess: onRemoved })}
      onClose={onKeep}
    />
  );
}

/** How long the check shows after the phone number is copied. */
const COPIED_MS = 2000;

/** Copy `phone` to paste it elsewhere; return how it went until that fades. */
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

/** A copy button that turns into a check once copied, or a warning sign if it failed. */
function CopyPhone({ phone }: { phone: string }) {
  const { t } = useTranslation();
  const { said, copy } = useCopy(phone);
  const words =
    said === "copied"
      ? t("pages.customers.copied")
      : said === "failed"
        ? t("pages.customers.copyFailed")
        : t("pages.customers.copyPhone");
  return (
    <>
      <IconButton
        icon={said === "copied" ? "check" : said === "failed" ? "warn" : "copy"}
        label={words}
        className={cn(said === "copied" && styles.copied, said === "failed" && styles.failed)}
        onPress={copy}
      />
      <span role="status" className="visually-hidden">
        {said === null ? "" : words}
      </span>
    </>
  );
}

/** The account's mark: its name's initials, or a key while it has no name. */
function AccountMark({ label }: { label: string }) {
  const initials = initialsOf(label);
  return (
    <span className={cn(styles.mark, initials.length > 2 && styles.long)} aria-hidden="true">
      {initials === "" ? <Icon name="key" /> : initials}
    </span>
  );
}

interface AccountRowProps {
  customerId: string;
  account: CustomerAccount;
  /** Whether the search found this account by its name or phone number. */
  found: boolean;
  open: Open | null;
  onOpen: (open: Open | null) => void;
}

/**
 * An account: its mark, phone and name, a red pill while its saved password is refused, its
 * copy and its form; the form under it, which holds the removal.
 */
function AccountRow({ customerId, account, found, open, onOpen }: AccountRowProps) {
  const { t } = useTranslation();
  const edited = open?.form === "account" && open.id === account.id;
  const removed = open?.form === "removeAccount" && open.id === account.id;
  const editing = { form: "account", id: account.id } as const;
  return (
    <li className={styles.account}>
      <div className={cn(styles.row, found && styles.found)}>
        <AccountMark label={account.label} />
        <span className={styles.login}>
          <span className={styles.phone}>{account.phone ?? t("pages.customers.noLogin")}</span>
          {account.label !== "" && <span className={styles.label}>{account.label}</span>}
        </span>
        <LoginRefused account={account} />
        <span className={styles.buttons}>
          {account.phone !== null && <CopyPhone phone={account.phone} />}
          <IconButton
            icon="edit"
            label={t("pages.customers.edit")}
            aria-expanded={edited || removed}
            onPress={() => onOpen(edited ? null : editing)}
          />
        </span>
      </div>
      {(edited || removed) && (
        <AccountForm
          customerId={customerId}
          account={account}
          onClose={() => onOpen(null)}
          onRemove={() => onOpen({ form: "removeAccount", id: account.id })}
        />
      )}
      {removed && (
        <RemoveAccount
          account={account}
          onKeep={() => onOpen(editing)}
          onRemoved={() => onOpen(null)}
        />
      )}
    </li>
  );
}

interface CustomerDetailProps {
  customer: Customer;
  /** The search, whose accounts found are marked. */
  query: string;
}

/**
 * A customer: who they are, then the Vinhomes accounts they gave, those the search found by
 * their name or number marked. One form is open at a time; each form holds its removal.
 */
export function CustomerDetail({ customer, query }: CustomerDetailProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const adding = open?.form === "account" && open.id === null;
  const removing = open?.form === "removeCustomer";
  return (
    <section aria-label={customer.name} className={styles.body}>
      {open?.form === "customer" || removing ? (
        <CustomerForm
          customer={customer}
          onClose={close}
          onRemove={() => setOpen({ form: "removeCustomer" })}
        />
      ) : (
        <div className={styles.head}>
          <span className={styles.avatar} aria-hidden="true">
            <Icon name="person" />
          </span>
          <div className={styles.who}>
            <h2 className={styles.name}>{customer.name}</h2>
            <Facts customer={customer} />
          </div>
          <IconButton
            icon="edit"
            label={t("pages.customers.editCustomer")}
            onPress={() => setOpen({ form: "customer" })}
          />
        </div>
      )}
      {removing && (
        <RemoveCustomer
          customer={customer}
          onKeep={() => setOpen({ form: "customer" })}
          onRemoved={close}
        />
      )}
      <div className={cn(styles.head, styles.accountsHead)}>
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
