import type { TFunction } from "i18next";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { errorMessage } from "../../api/errors";
import { useAttachAccount, useDetachAccount } from "../../api/mutations";
import { useCustomers, useSettings } from "../../api/queries";
import type { Customer, CustomerAccount, QuotaReading } from "../../api/types";
import { Button } from "../../components/Button";
import { Dialog } from "../../components/Dialog";
import { cn } from "../../cn";
import { Icon, type IconName } from "../../components/Icon";
import { QueryView } from "../../components/QueryView";
import { accountOn, type Machine, useMachines } from "../../machines";
import { paths } from "../../paths";
import {
  leftOf,
  MARK_ICONS,
  markOf,
  markWhy,
  monthText,
  type QuotaMark,
  readingOf,
  sportName,
  useBookingMonth,
} from "../../quota";
import { type Formatter, useFormat } from "../../useFormat";
import { customerFound } from "../management/customerSearch";
import styles from "./AccountPicker.module.css";
import { machineName } from "./ticketText";

/** What the machine books, whose quota counts: its sport and how many slots it books. */
interface Need {
  sport: string;
  slots: number;
  /** The month the next booking is for. */
  month: string;
}

/**
 * Return the read of `account`'s quota for what the machine books (`readingOf`: none used of a
 * sport the month's reads left out), if the month was read.
 */
function readingFor(account: CustomerAccount, need: Need): QuotaReading | undefined {
  return readingOf(account.quota, need.month, need.sport);
}

/** Read what MuMu instance `mumuIndex` books, once the settings and the next day are known. */
function useNeed(mumuIndex: number): Need | undefined {
  const settings = useSettings().data;
  const machines = useMachines();
  const month = useBookingMonth();
  const entry = machines.find((machine) => machine.mumuIndex === mumuIndex)?.entry;
  const booking =
    settings === undefined || entry === null || entry === undefined
      ? undefined
      : [settings, ...settings.instances][entry];
  return booking === undefined || month === undefined
    ? undefined
    : { sport: booking.sport, slots: booking.slots.length, month };
}

/** What an account's quota tells of what the machine books. */
interface QuotaState {
  reading: QuotaReading | undefined;
  mark: QuotaMark | null;
  /** What it means and when it was read, for the tooltip and screen readers. */
  words: string;
}

/**
 * Return what `account` has left of the sport's quota in the month, as the runs, cancels and
 * reads last read it, and the words for it: not read yet, why it is marked, or how many are left.
 */
function quotaState(t: TFunction, f: Formatter, account: CustomerAccount, need: Need): QuotaState {
  const reading = readingFor(account, need);
  const sport = sportName(t, need.sport, need.sport);
  if (reading === undefined) {
    const words = t("pages.setup.account.unread", { sport, month: monthText(need.month) });
    return { reading, mark: null, words };
  }
  const read = `${sport}: ${t("quota.read", {
    used: reading.used,
    limit: reading.month_limit,
    month: monthText(reading.month),
    time: f.time(reading.read_at),
    day: f.date(reading.read_at, "short"),
  })}`;
  const why =
    markWhy(t, reading) ??
    t("pages.setup.account.leftTip", { count: leftOf(reading), month: monthText(reading.month) });
  return { reading, mark: markOf(reading), words: `${why} · ${read}` };
}

/**
 * What the account in use has left, on the machine's card: the count out of the limit, an amber
 * warning beside it at one left, or a red lock alone when none is; nothing while the month is not
 * read. What it means and when it was read are in the tooltip and the words a screen reader says.
 */
function Left({ state }: { state: QuotaState }) {
  const { t } = useTranslation();
  const { reading, mark, words } = state;
  const said = <span className="visually-hidden"> ({words})</span>;
  if (reading === undefined) {
    return said;
  }
  return (
    <span className={cn(styles.left, styles[mark ?? "enough"])} title={words}>
      {mark !== null && <Icon name={MARK_ICONS[mark]} />}
      {mark !== "full" &&
        t("pages.setup.account.leftOf", { left: leftOf(reading), limit: reading.month_limit })}
      {said}
    </span>
  );
}

/**
 * An account's mark in the list: a red lock when none is left, an amber warning at one left,
 * else nothing; its words are the line's tooltip, and a screen reader says them.
 */
function Mark({ state }: { state: QuotaState }) {
  const said = <span className="visually-hidden"> ({state.words})</span>;
  if (state.mark === null) {
    return said;
  }
  return (
    <span className={cn(styles.left, styles[state.mark])}>
      <Icon name={MARK_ICONS[state.mark]} />
      {said}
    </span>
  );
}

interface ChoiceProps {
  icon: IconName;
  title: string;
  /** A phone number, written as one. */
  mono?: boolean;
  hint?: string;
  /** What is left of its quota, at the end of the tooltip. */
  note?: string;
  /** Where it is now, on another machine. */
  place?: ReactNode;
  /** Its quota's mark, at the end of the line. */
  end?: ReactNode;
  chosen: boolean;
  disabled: boolean;
  onPick: () => void;
}

/** One line to choose: an account or none, a tick in place of the icon once chosen. */
function Choice(props: ChoiceProps) {
  const { icon, title, mono, hint, note, place, end, chosen, disabled, onPick } = props;
  return (
    <button
      type="button"
      aria-pressed={chosen}
      title={[title, hint, note].filter(Boolean).join(" · ")}
      disabled={disabled}
      className={styles.choice}
      onClick={onPick}
    >
      <span className={styles.avatar}>
        <Icon name={chosen ? "check" : icon} />
      </span>
      <span className={styles.text}>
        <span className={mono ? `${styles.name} ${styles.phone}` : styles.name}>{title}</span>
        {hint !== undefined && hint !== "" && <span className={styles.hint}>{hint}</span>}
      </span>
      {place}
      {end}
    </button>
  );
}

/** The machine another account is on: a machine and its number, the words in the tooltip. */
function OnMachine({ machines, device }: { machines: readonly Machine[]; device: number }) {
  const { t } = useTranslation();
  const machine = machines.find((item) => item.mumuIndex === device);
  const words = t("pages.setup.account.onMachine", {
    machine: machineName(t, machines, device),
  });
  return (
    <span className={styles.place} title={words}>
      <Icon name="machine" />
      <span aria-hidden="true">{machine === undefined ? device : machine.place + 1}</span>
      <span className="visually-hidden">{words}</span>
    </span>
  );
}

interface PickerProps {
  customers: readonly Customer[];
  mumuIndex: number;
}

/**
 * The account a machine books with, as a line of its card: the account in use and what it has
 * left of the sport the machine books. A press opens the choice over the page.
 */
function Picker({ customers, mumuIndex }: PickerProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const need = useNeed(mumuIndex);
  const [open, setOpen] = useState(false);
  const attached = accountOn(customers, mumuIndex);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className={styles.current}
        onClick={() => setOpen(true)}
      >
        <span className={styles.text}>
          <span className="visually-hidden">{t("pages.setup.account.title")}: </span>
          {attached === null ? (
            <>
              <span className={styles.name}>{t("pages.setup.account.emptyName")}</span>
            </>
          ) : (
            <>
              <span className={styles.name} title={attached.customer.name}>
                {attached.account.label || attached.customer.name}
              </span>
              <span className={`${styles.hint} ${styles.phone}`}>
                {attached.account.phone ?? ""}
              </span>
            </>
          )}
        </span>
        {attached !== null && need !== undefined && (
          <Left state={quotaState(t, f, attached.account, need)} />
        )}
        <span className={styles.chevron}>
          <Icon name="go" />
        </span>
      </button>
      {open && (
        <AccountDialog
          customers={customers}
          mumuIndex={mumuIndex}
          need={need}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

interface AccountDialogProps extends PickerProps {
  need: Need | undefined;
  onClose: () => void;
}

/**
 * The choice of a machine's account, over the page: its title names the machine, the customers
 * on the left (with a search), the chosen customer's accounts on the right, each with what it
 * has left of the machine's sport. One press on an account books with it and closes; one on
 * another machine's account asks first.
 */
function AccountDialog({ customers, mumuIndex, need, onClose }: AccountDialogProps) {
  const { t } = useTranslation();
  const f = useFormat();
  const machines = useMachines();
  const attach = useAttachAccount();
  const detach = useDetachAccount();
  const attached = accountOn(customers, mumuIndex);
  // A customer without accounts has none to choose.
  const choices = customers.filter((customer) => customer.accounts.length > 0);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string | undefined>(attached?.customer.id);
  /** The account of another machine asked about, before it moves here. */
  const [asked, setAsked] = useState<CustomerAccount | null>(null);
  const found = choices.filter((customer) => customerFound(customer, query));
  const shown = found.find((customer) => customer.id === picked) ?? found[0];
  const pending = attach.isPending || detach.isPending;
  const error = attach.error ?? detach.error;
  const here = machineName(t, machines, mumuIndex);

  function choose(customer: Customer) {
    setAsked(null);
    setPicked(customer.id);
  }

  function pickNone() {
    attach.reset();
    if (attached === null) {
      onClose();
    } else {
      detach.mutate(mumuIndex, { onSuccess: onClose });
    }
  }

  function move(account: CustomerAccount) {
    detach.reset();
    attach.mutate({ mumuIndex, accountId: account.id }, { onSuccess: onClose });
  }

  function pick(account: CustomerAccount) {
    if (account.device === mumuIndex) {
      onClose();
    } else if (account.device === null) {
      move(account);
    } else {
      // The machine it is on would be left without: asked first.
      setAsked(account);
    }
  }

  return (
    <Dialog
      title={t("pages.setup.account.dialogTitle", { machine: here })}
      meta={
        need === undefined
          ? undefined
          : t("pages.setup.account.quotaMeta", {
              sport: sportName(t, need.sport, need.sport),
              month: monthText(need.month),
            })
      }
      size="wide"
      onClose={onClose}
      footer={
        <>
          <Link to={paths.customers} className={styles.manage}>
            {t("pages.setup.account.manage")}
            <Icon name="go" />
          </Link>
          <Button variant="quiet" isDisabled={pending || attached === null} onPress={pickNone}>
            {t("pages.setup.account.noneButton")}
          </Button>
        </>
      }
    >
      {error !== null && (
        <p role="alert" className={styles.error}>
          {errorMessage(t, error)}
        </p>
      )}
      {choices.length === 0 ? (
        <p className={styles.noMatch}>{t("pages.setup.account.noCustomers")}</p>
      ) : (
        <div className={styles.columns}>
          <div className={styles.customers}>
            <label className={styles.search}>
              <Icon name="search" />
              <input
                type="search"
                autoFocus
                aria-label={t("pages.setup.account.search")}
                placeholder={t("pages.setup.account.search")}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            {found.length === 0 && <p className={styles.noMatch}>{t("pages.customers.noMatch")}</p>}
            <ul aria-label={t("pages.setup.account.customers")} className={styles.customerList}>
              {found.map((customer) => (
                <li key={customer.id}>
                  <button
                    type="button"
                    aria-pressed={customer.id === shown?.id}
                    className={styles.customerButton}
                    onClick={() => choose(customer)}
                  >
                    <span className={styles.customerName}>{customer.name}</span>
                    <span className={styles.count}>
                      {customer.id === attached?.customer.id
                        ? t("pages.setup.account.inUse")
                        : t("pages.setup.account.count", { count: customer.accounts.length })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {shown !== undefined && (
            <section aria-labelledby="accounts-title" className={styles.accounts}>
              <h3 id="accounts-title" className={styles.accountsTitle}>
                {t("pages.setup.account.accountsOf", { name: shown.name })}
              </h3>
              {shown.accounts.map((account) => {
                // An account without a saved login has nothing read to show.
                const state =
                  need === undefined || account.phone === null
                    ? undefined
                    : quotaState(t, f, account, need);
                // A month used up, for now or for good, is no choice (the backend refuses it).
                const locked = state?.mark === "full";
                return (
                  <div
                    key={account.id}
                    className={
                      asked?.id === account.id ? `${styles.item} ${styles.asked}` : styles.item
                    }
                  >
                    <Choice
                      icon="key"
                      title={account.phone ?? t("pages.customers.noLogin")}
                      mono={account.phone !== null}
                      hint={account.label}
                      note={state?.words}
                      place={
                        account.device === null || account.device === mumuIndex ? undefined : (
                          <OnMachine machines={machines} device={account.device} />
                        )
                      }
                      end={state === undefined ? undefined : <Mark state={state} />}
                      chosen={account.device === mumuIndex}
                      disabled={
                        pending ||
                        account.phone === null ||
                        (locked && account.device !== mumuIndex)
                      }
                      onPick={() => pick(account)}
                    />
                    {asked?.id === account.id && account.device !== null && (
                      <div className={styles.move}>
                        <p>
                          {t("pages.setup.account.move", {
                            from: machineName(t, machines, account.device),
                            to: here,
                          })}
                        </p>
                        <div className={styles.moveButtons}>
                          <Button
                            variant="primary"
                            isDisabled={pending}
                            size="small"
                            onPress={() => move(account)}
                          >
                            {t("pages.setup.account.moveYes")}
                          </Button>
                          <Button size="small" onPress={() => setAsked(null)}>
                            {t("pages.setup.account.moveNo")}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </section>
          )}
        </div>
      )}
    </Dialog>
  );
}

/**
 * The customer's account a machine books with: each run checks that the machine's Vinhomes app
 * is logged in with it, and changes it if not.
 */
export function AccountPicker({ mumuIndex }: { mumuIndex: number }) {
  const customers = useCustomers();
  return (
    <QueryView query={customers}>
      {(list) => <Picker customers={list} mumuIndex={mumuIndex} />}
    </QueryView>
  );
}
