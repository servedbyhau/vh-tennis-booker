import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "../../api/errors";
import {
  useAddAccount,
  useAddCustomer,
  useChangeAccount,
  useChangeCustomer,
} from "../../api/mutations";
import { useAccountLogin } from "../../api/queries";
import type { AccountLogin, Customer, CustomerAccount } from "../../api/types";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { QueryView } from "../../components/QueryView";
import styles from "./CustomerForms.module.css";

/** A phone number as the Vinhomes app takes it: 10 digits from 0. */
const PHONE_PATTERN = "0[0-9]{9}";
const MAX_NAME = 60;
const MAX_NOTE = 500;
const MAX_PASSWORD = 128;

interface FieldProps {
  label: string;
  children: ReactNode;
}

function Field({ label, children }: FieldProps) {
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      {children}
    </label>
  );
}

interface FormProps {
  title: string;
  pending: boolean;
  error: unknown;
  onSave: () => void;
  onClose: () => void;
  /** Ask before removing what the form changes; none for something new. */
  onRemove?: () => void;
  /** What the remove button says, such as "Xóa tài khoản". */
  removeLabel?: string;
  children: ReactNode;
}

/**
 * The frame of both forms: the fields, Save and Cancel, then Remove at the far end, away from
 * Save, and why a save failed.
 */
function EditForm(props: FormProps) {
  const { title, pending, error, onSave, onClose, onRemove, removeLabel, children } = props;
  const { t } = useTranslation();
  const form = useRef<HTMLFormElement>(null);
  // It may open below the window's edge.
  useEffect(() => {
    form.current?.querySelector("input")?.focus({ preventScroll: true });
    form.current?.scrollIntoView?.({ block: "nearest" });
  }, []);
  function submit(event: FormEvent) {
    event.preventDefault();
    onSave();
  }
  return (
    <form ref={form} className={styles.form} aria-label={title} onSubmit={submit}>
      <div className={styles.fields}>{children}</div>
      <div className={styles.actions}>
        <Button type="submit" variant="primary" isDisabled={pending}>
          <Icon name="check" />
          {t("pages.customers.save")}
        </Button>
        <Button onPress={onClose}>
          <Icon name="close" />
          {t("pages.customers.cancel")}
        </Button>
        {onRemove !== undefined && (
          <Button variant="danger" className={styles.remove} onPress={onRemove}>
            <Icon name="remove" />
            {removeLabel}
          </Button>
        )}
      </div>
      {error !== null && (
        <p role="alert" className={styles.error}>
          {errorMessage(t, error)}
        </p>
      )}
    </form>
  );
}

interface CustomerFormProps {
  customer: Customer | null;
  onClose: () => void;
  /** Gets a new customer once saved, in place of `onClose`. */
  onSaved?: (customer: Customer) => void;
  /** Ask before removing the customer; none for a new one. */
  onRemove?: () => void;
}

/** Who a customer is. */
export function CustomerForm({ customer, onClose, onSaved, onRemove }: CustomerFormProps) {
  const { t } = useTranslation();
  const add = useAddCustomer();
  const change = useChangeCustomer();
  const [name, setName] = useState(customer?.name ?? "");
  const [representative, setRepresentative] = useState(customer?.representative ?? "");
  const [contact, setContact] = useState(customer?.contact ?? "");
  const [note, setNote] = useState(customer?.note ?? "");
  const save = customer === null ? add : change;

  function onSave() {
    const fields = { name, representative, contact, note };
    if (customer === null) {
      add.mutate(fields, { onSuccess: onSaved ?? onClose });
    } else {
      change.mutate({ id: customer.id, fields }, { onSuccess: onClose });
    }
  }

  return (
    <EditForm
      title={t(customer === null ? "pages.customers.add" : "pages.customers.editCustomer")}
      pending={save.isPending}
      error={save.error}
      onSave={onSave}
      onClose={onClose}
      onRemove={customer === null ? undefined : onRemove}
      removeLabel={t("pages.customers.removeCustomer")}
    >
      <Field label={t("pages.customers.name")}>
        <input
          required
          pattern=".*\S.*"
          maxLength={MAX_NAME}
          autoComplete="off"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field>
      <Field label={t("pages.customers.representative")}>
        <input
          maxLength={MAX_NAME}
          autoComplete="off"
          value={representative}
          onChange={(event) => setRepresentative(event.target.value)}
        />
      </Field>
      <Field label={t("pages.customers.contact")}>
        <input
          maxLength={MAX_NAME}
          autoComplete="off"
          value={contact}
          onChange={(event) => setContact(event.target.value)}
        />
      </Field>
      <Field label={t("pages.customers.note")}>
        <input
          maxLength={MAX_NOTE}
          autoComplete="off"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </Field>
    </EditForm>
  );
}

interface AccountFormProps {
  customerId: string;
  account: CustomerAccount | null;
  onClose: () => void;
  /** Ask before removing the account; none for a new one. */
  onRemove?: () => void;
}

interface AccountFieldsProps extends AccountFormProps {
  /** The login saved, `null` for a new account. */
  login: AccountLogin | null;
}

function AccountFields(props: AccountFieldsProps) {
  const { customerId, account, login, onClose, onRemove } = props;
  const { t } = useTranslation();
  const add = useAddAccount();
  const change = useChangeAccount();
  const [label, setLabel] = useState(account?.label ?? "");
  const [phone, setPhone] = useState(login?.phone ?? "");
  const [password, setPassword] = useState(login?.password ?? "");
  const save = account === null ? add : change;

  function onSave() {
    if (account === null) {
      add.mutate({ customerId, account: { phone, password, label } }, { onSuccess: onClose });
    } else {
      // A login that stays is not sent: a label alone may change while a run goes on.
      const fields = {
        label,
        phone: phone === login?.phone ? null : phone,
        password: password === login?.password ? null : password,
      };
      change.mutate({ id: account.id, fields }, { onSuccess: onClose });
    }
  }

  return (
    <EditForm
      title={t(account === null ? "pages.customers.addAccount" : "pages.customers.edit")}
      pending={save.isPending}
      error={save.error}
      onSave={onSave}
      onClose={onClose}
      onRemove={account === null ? undefined : onRemove}
      removeLabel={t("pages.customers.removeAccount")}
    >
      <Field label={t("pages.customers.label")}>
        <input
          maxLength={MAX_NAME}
          autoComplete="off"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
        />
      </Field>
      <Field label={t("pages.customers.phone")}>
        <input
          type="tel"
          inputMode="numeric"
          autoComplete="off"
          required
          pattern={PHONE_PATTERN}
          maxLength={10}
          value={phone}
          onChange={(event) => setPhone(event.target.value.trim())}
        />
      </Field>
      <Field label={t("pages.customers.password")}>
        <input
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          required
          maxLength={MAX_PASSWORD}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
    </EditForm>
  );
}

/** The form of an account there is, filled with its saved login. */
function SavedAccountForm(props: AccountFormProps & { account: CustomerAccount }) {
  const login = useAccountLogin(props.account.id);
  return (
    <QueryView query={login}>{(saved) => <AccountFields {...props} login={saved} />}</QueryView>
  );
}

/**
 * An account's name and login, in plain sight, as the user asked: they are on their own PC and
 * check what a customer gave them.
 */
export function AccountForm({ account, ...props }: AccountFormProps) {
  return account === null ? (
    <AccountFields {...props} account={null} login={null} />
  ) : (
    <SavedAccountForm {...props} account={account} />
  );
}
