import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Language } from "../i18n";
import type { AccountChange, CustomerFields, NewAccount, ZaloState, DiscordState } from "./types";
import {
  addAccount,
  addCustomer,
  attachAccount,
  cancelTicket,
  cancelTickets,
  stopCancel,
  changeAccount,
  changeCustomer,
  detachAccount,
  getNotifications,
  hideTicket,
  markSent,
  openMachine,
  removeAccount,
  readQuota,
  stopQuota,
  startNewMachine,
  startAppInstall,
  removeCustomer,
  saveNotifications,
  saveSettings,
  startBooking,
  startDryRun,
  switchInstance,
  switchKeepOn,
  switchSchedule,
  switchTimeSync,
  importCustomers,
  linkZalo,
  switchZalo,
  testZalo,
  unlinkZalo,
  linkDiscord,
  switchDiscord,
  testDiscord,
  unlinkDiscord,
} from "./endpoints";
import { queryKeys } from "./queries";

/**
 * Start the cancel of a ticket in the app; how it goes is read from then on (`useCancelState`), and
 * the Overview shows the machine taken meanwhile.
 */
export function useCancelTicket() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: cancelTicket,
    onSuccess: async (state) => {
      cache.setQueryData(queryKeys.cancel, state);
      await cache.invalidateQueries({ queryKey: queryKeys.overview });
    },
  });
}

/** The key of the cancels of several tickets started, which the tickets page sees started here. */
export const CANCEL_TICKETS = ["cancelTickets"] as const;

/** Start the cancel of several tickets in one go; how each goes is read from then on. */
export function useCancelTickets() {
  const cache = useQueryClient();
  return useMutation({
    mutationKey: CANCEL_TICKETS,
    mutationFn: cancelTickets,
    onSuccess: async (state) => {
      cache.setQueryData(queryKeys.cancel, state);
      await cache.invalidateQueries({ queryKey: queryKeys.overview });
    },
  });
}

/** Ask the cancel going on to stop after its ticket; its state is read again. */
export function useStopCancel() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: stopCancel,
    onSuccess: () => cache.invalidateQueries({ queryKey: queryKeys.cancel }),
  });
}

/** Install the Vinhomes app from a file; how it goes is read from then on (`useAppInstallTask`). */
export function useStartAppInstall() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: startAppInstall,
    onSuccess: async (state) => {
      cache.setQueryData(queryKeys.appInstallTask, state);
      await cache.invalidateQueries({ queryKey: queryKeys.overview });
    },
  });
}

/** Make another machine's MuMu instance; how it goes is read from then on (`useNewMachineTask`). */
export function useStartNewMachine() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: startNewMachine,
    onSuccess: async (state) => {
      cache.setQueryData(queryKeys.newMachineTask, state);
      await cache.invalidateQueries({ queryKey: queryKeys.overview });
    },
  });
}

/** The key of the quota reads started, which any part of the page can see started here. */
export const READ_QUOTA = ["readQuota"] as const;

/** Read the quota of accounts again; the overview shows the task running. */
export function useReadQuota() {
  const cache = useQueryClient();
  return useMutation({
    mutationKey: READ_QUOTA,
    mutationFn: readQuota,
    onSuccess: async (state) => {
      cache.setQueryData(queryKeys.quotaTask, state);
      await cache.invalidateQueries({ queryKey: queryKeys.overview });
    },
  });
}

/** Ask the quota read going on to stop after its account; its state is read again. */
export function useStopQuota() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: stopQuota,
    onSuccess: () => cache.invalidateQueries({ queryKey: queryKeys.quotaTask }),
  });
}

/** Mark a ticket sent to its customer, or not; the tickets are read again. */
export function useMarkSent() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: markSent,
    onSuccess: () => cache.invalidateQueries({ queryKey: queryKeys.tickets }),
  });
}

/** Take a ticket off the list (a cancelled one); the list is read again. */
export function useHideTicket() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: hideTicket,
    onSuccess: () => cache.invalidateQueries({ queryKey: queryKeys.tickets }),
  });
}

/** Mark several tickets sent to their customers, or not; the tickets are read again once. */
export function useMarkManySent() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ codes, sent }: { codes: string[]; sent: boolean }) =>
      Promise.all(codes.map((code) => markSent({ code, sent }))),
    onSettled: () => cache.invalidateQueries({ queryKey: queryKeys.tickets }),
  });
}

/** Take several tickets off the list (cancelled ones); the list is read again once. */
export function useHideTickets() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (codes: string[]) => Promise.all(codes.map(hideTicket)),
    onSettled: () => cache.invalidateQueries({ queryKey: queryKeys.tickets }),
  });
}

/** Open a machine's MuMu: launched, or its window shown. */
export function useOpenMachine() {
  return useMutation({ mutationFn: openMachine });
}

/** Save the booking settings; the overview shows the next booking with them. */
export function useSaveSettings() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: saveSettings,
    onSuccess: async (settings) => {
      cache.setQueryData(queryKeys.settings, settings);
      await Promise.all([
        cache.invalidateQueries({ queryKey: queryKeys.overview }),
        cache.invalidateQueries({ queryKey: ["events"] }),
      ]);
    },
  });
}

/** Switch a machine on or off: its `[[instances]]` table is added or removed. */
export function useSwitchInstance() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ mumuIndex, enabled }: { mumuIndex: number; enabled: boolean }) =>
      switchInstance(mumuIndex, enabled),
    onSuccess: async (settings) => {
      cache.setQueryData(queryKeys.settings, settings);
      await cache.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

/** Keep the PC on while plugged in, or not; the activity log shows the change. */
export function useSwitchKeepOn() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: switchKeepOn,
    onSuccess: async (state) => {
      cache.setQueryData(queryKeys.keepOn, state);
      await cache.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

/** Set the clock before each wake, or stop, once Windows' question is answered. */
export function useSwitchTimeSync() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: switchTimeSync,
    onSuccess: async (state) => {
      cache.setQueryData(queryKeys.timeSync, state);
      await cache.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

/** Save the notification settings; the activity log shows the save. */
export function useSaveNotifications() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: saveNotifications,
    onSuccess: async (settings) => {
      cache.setQueryData(queryKeys.notifications, settings);
      await cache.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

/** Link the user's Zalo bot, or switch sending there on or off; the activity log shows it. */
function useZaloChange<Variables>(change: (variables: Variables) => Promise<ZaloState>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async (state) => {
      cache.setQueryData(queryKeys.zalo, state);
      await cache.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

/** Link the bot of a token to whoever wrote to it last. */
export function useLinkZalo() {
  return useZaloChange(linkZalo);
}

/** Switch sending to Zalo on or off. */
export function useSwitchZalo() {
  return useZaloChange(switchZalo);
}

/** Forget the bot; the state is read again, whatever came of it. */
export function useUnlinkZalo() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: unlinkZalo,
    onSettled: async () => {
      await cache.invalidateQueries({ queryKey: queryKeys.zalo });
      await cache.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

/** Send a sample message to the linked chat. */
export function useTestZalo() {
  return useMutation({ mutationFn: testZalo });
}

/** Link the user's Discord webhook, or switch sending there on or off; the activity log shows it. */
function useDiscordChange<Variables>(change: (variables: Variables) => Promise<DiscordState>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: async (state) => {
      cache.setQueryData(queryKeys.discord, state);
      await cache.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

/** Link the webhook at an address. */
export function useLinkDiscord() {
  return useDiscordChange(linkDiscord);
}

/** Switch sending to Discord on or off. */
export function useSwitchDiscord() {
  return useDiscordChange(switchDiscord);
}

/** Forget the webhook; the state is read again, whatever came of it. */
export function useUnlinkDiscord() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: unlinkDiscord,
    onSettled: async () => {
      await cache.invalidateQueries({ queryKey: queryKeys.discord });
      await cache.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

/** Post a sample message through the linked webhook. */
export function useTestDiscord() {
  return useMutation({ mutationFn: testDiscord });
}

/**
 * Give the notification the language the user just chose for the UI, saving only when it
 * differs. A failure leaves the UI in its new language and the notification in the old.
 */
export function useSaveNotificationLanguage() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: async (language: Language) => {
      const saved = await cache.fetchQuery({
        queryKey: queryKeys.notifications,
        queryFn: getNotifications,
      });
      return saved.language === language ? saved : saveNotifications({ ...saved, language });
    },
    onSuccess: async (settings) => {
      cache.setQueryData(queryKeys.notifications, settings);
      await cache.invalidateQueries({ queryKey: ["events"] });
    },
  });
}

/** A change of the customers or their accounts; the list is read again after it, failed or not. */
function useCustomerChange<Variables, Result>(
  mutationFn: (variables: Variables) => Promise<Result>,
) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => cache.invalidateQueries({ queryKey: queryKeys.customers }),
  });
}

/** Read a customers' file, or apply it; the customers are read again after it. */
export function useImportCustomers() {
  return useCustomerChange(importCustomers);
}

/** Add a customer without accounts. */
export function useAddCustomer() {
  return useCustomerChange((fields: CustomerFields) => addCustomer(fields));
}

/** Change a customer's name and note. */
export function useChangeCustomer() {
  return useCustomerChange(({ id, fields }: { id: string; fields: CustomerFields }) =>
    changeCustomer(id, fields),
  );
}

/** Remove a customer with their accounts. */
export function useRemoveCustomer() {
  return useCustomerChange((id: string) => removeCustomer(id));
}

/** Add an account to a customer. */
export function useAddAccount() {
  return useCustomerChange(({ customerId, account }: { customerId: string; account: NewAccount }) =>
    addAccount(customerId, account),
  );
}

/** Change an account's label and, unless `null`, its phone number and password. */
export function useChangeAccount() {
  return useCustomerChange(({ id, fields }: { id: string; fields: AccountChange }) =>
    changeAccount(id, fields),
  );
}

/** Remove an account. */
export function useRemoveAccount() {
  return useCustomerChange((id: string) => removeAccount(id));
}

/** Attach an account to a machine, in place of the one it had. */
export function useAttachAccount() {
  return useCustomerChange(({ mumuIndex, accountId }: { mumuIndex: number; accountId: string }) =>
    attachAccount(mumuIndex, accountId),
  );
}

/** Attach no account to a machine. */
export function useDetachAccount() {
  return useCustomerChange((mumuIndex: number) => detachAccount(mumuIndex));
}

/** Switch the daily schedule on or off; the overview shows its new state. */
export function useSwitchSchedule() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: switchSchedule,
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: queryKeys.overview }),
        cache.invalidateQueries({ queryKey: ["events"] }),
      ]);
    },
  });
}

/** Book for real now; the overview shows it running, the live feed brings its steps. */
export function useStartBooking() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: startBooking,
    onSuccess: () => cache.invalidateQueries({ queryKey: queryKeys.overview }),
  });
}

/** Start a dry run; the overview shows it running, the live feed brings its steps. */
export function useStartDryRun() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: startDryRun,
    onSuccess: () => cache.invalidateQueries({ queryKey: queryKeys.overview }),
  });
}
