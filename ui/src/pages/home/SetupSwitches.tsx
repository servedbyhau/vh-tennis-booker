import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { errorMessage } from "../../api/errors";
import {
  useOpenMachine,
  useSwitchDiscord,
  useSaveNotifications,
  useSwitchInstance,
  useSwitchKeepOn,
  useSwitchSchedule,
  useSwitchTimeSync,
  useSwitchZalo,
} from "../../api/mutations";
import {
  useDiscord,
  useKeepOn,
  useMumuInstances,
  useNotifications,
  useTimeSync,
  useZalo,
} from "../../api/queries";
import type { ScheduleState } from "../../api/types";
import { IconButton } from "../../components/IconButton";
import { Switch } from "../../components/Switch";
import { DEFAULT_LANGUAGE, LANGUAGES } from "../../i18n";
import type { Machine } from "../../machines";
import { paths } from "../../paths";
import { SetupRow } from "./SetupRow";

interface DailyProps {
  schedule: ScheduleState;
  /** A run goes on: the daily task stays as it is until it ends. */
  running: boolean;
}

/** The booking of every morning, by its switch; one still off is set off. No dry run needed. */
export function DailyRow({ schedule, running }: DailyProps) {
  const { t } = useTranslation();
  const toggle = useSwitchSchedule();
  const title = t("pages.setup.daily.title");
  return (
    <SetupRow
      icon="alarm"
      title={title}
      problem={toggle.isError ? errorMessage(t, toggle.error) : null}
      remind={!schedule.enabled}
    >
      <Switch
        aria-label={title}
        isSelected={schedule.enabled}
        isDisabled={running || toggle.isPending}
        onChange={(enabled) => toggle.mutate(enabled)}
      />
    </SetupRow>
  );
}

/** The Windows notification after every run, saved at once; it shows once the setting is read. */
export function NotifyRow() {
  const { t, i18n } = useTranslation();
  const notifications = useNotifications();
  const save = useSaveNotifications();
  // The notification speaks the UI's language; the switch saves it along.
  const language = LANGUAGES.find((known) => known === i18n.resolvedLanguage) ?? DEFAULT_LANGUAGE;
  if (notifications.data === undefined) {
    return null;
  }
  const title = t("pages.setup.notify");
  return (
    <SetupRow icon="bell" title={title} problem={save.isError ? errorMessage(t, save.error) : null}>
      <Switch
        aria-label={title}
        isSelected={notifications.data.enabled}
        isDisabled={save.isPending}
        onChange={(enabled) => save.mutate({ enabled, language })}
      />
    </SetupRow>
  );
}

/**
 * The run's outcome and tickets sent to Zalo, by its switch alone; the bot is linked on the
 * Setup page, and the switch waits for it. It shows once the backend is read.
 */
export function ZaloNotifyRow() {
  const { t } = useTranslation();
  const zalo = useZalo();
  const toggle = useSwitchZalo();
  if (zalo.data === undefined) {
    return null;
  }
  const title = t("pages.setup.zalo");
  return (
    <SetupRow
      icon="send"
      title={title}
      problem={toggle.isError ? errorMessage(t, toggle.error) : null}
    >
      <Switch
        aria-label={title}
        isSelected={zalo.data.linked && zalo.data.enabled}
        isDisabled={!zalo.data.linked || toggle.isPending}
        onChange={(on) => toggle.mutate(on)}
      />
    </SetupRow>
  );
}

/**
 * The run's outcome and tickets posted to Discord, by its switch alone; the webhook is linked on
 * the Setup page, and the switch waits for it. It shows once the backend is read.
 */
export function DiscordNotifyRow() {
  const { t } = useTranslation();
  const discord = useDiscord();
  const toggle = useSwitchDiscord();
  if (discord.data === undefined) {
    return null;
  }
  const title = t("pages.setup.discord");
  return (
    <SetupRow
      icon="send"
      title={title}
      problem={toggle.isError ? errorMessage(t, toggle.error) : null}
    >
      <Switch
        aria-label={title}
        isSelected={discord.data.linked && discord.data.enabled}
        isDisabled={!discord.data.linked || toggle.isPending}
        onChange={(on) => toggle.mutate(on)}
      />
    </SetupRow>
  );
}

/**
 * The PC kept on while plugged in (no sleep, no hibernation, nothing on closing the lid), read
 * from Windows; off gives back the values it had. It shows once Windows is read, not when
 * Windows could not be.
 */
export function KeepOnRow() {
  const { t } = useTranslation();
  const keepOn = useKeepOn();
  const toggle = useSwitchKeepOn();
  const state = keepOn.data;
  if (state === undefined) {
    return null;
  }
  const title = t("pages.setup.keepOn.title");
  const hint = state.on
    ? t(state.modern_standby ? "pages.setup.keepOn.standby" : "pages.setup.keepOn.on")
    : t("pages.setup.keepOn.off");
  return (
    <SetupRow
      icon="power"
      title={title}
      hint={hint}
      problem={toggle.isError ? errorMessage(t, toggle.error) : null}
    >
      <Switch
        aria-label={title}
        isSelected={state.on}
        isDisabled={toggle.isPending}
        onChange={(on) => toggle.mutate(on)}
      />
    </SetupRow>
  );
}

/**
 * The Windows clock set to standard time before each wake, so MuMu starts with it (Android
 * takes the Windows clock only when it starts). Switching asks Windows for administrator rights;
 * the switch waits for the answer. It shows once read.
 */
export function TimeSyncRow() {
  const { t } = useTranslation();
  const sync = useTimeSync();
  const toggle = useSwitchTimeSync();
  const state = sync.data;
  if (state === undefined) {
    return null;
  }
  const title = t("pages.setup.timeSync.title");
  let hint = t("pages.setup.timeSync.off");
  if (toggle.isPending) {
    hint = t("pages.setup.timeSync.asking");
  } else if (state.on) {
    hint = t("pages.setup.timeSync.on", { times: state.times.join(", ") });
  }
  return (
    <SetupRow
      icon="clock"
      title={title}
      hint={hint}
      problem={toggle.isError ? errorMessage(t, toggle.error) : null}
    >
      <Switch
        aria-label={title}
        isSelected={state.on}
        isDisabled={toggle.isPending}
        onChange={(on) => toggle.mutate(on)}
      />
    </SetupRow>
  );
}

/**
 * The machine shown by its name and, beside any but the first (which always books), its switch:
 * on, the runs book with it too (it gets its `[[instances]]` table, taking the first machine's
 * choices until changed); off, they leave its MuMu alone and its choices are hidden. A machine
 * whose MuMu instance is not on the PC yet says so, and switching it on leads to the Setup
 * page's machines, where it is made. One whose instance is there has a button that opens it,
 * to see its screen.
 */
export function MachineRow({ machine, running }: { machine: Machine; running: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const instances = useMumuInstances().data ?? [];
  const use = useSwitchInstance();
  const open = useOpenMachine();
  const { mumuIndex } = machine;
  // A machine whose instance MuMu does not list yet; none while MuMu is not read.
  const missing = mumuIndex !== null && instances.length > 0 && !instances.includes(mumuIndex);
  return (
    <SetupRow
      icon="machine"
      title={t("pages.ticket.instanceName", { number: machine.place + 1 })}
      hint={missing ? t("pages.setup.machine.missing") : undefined}
      problem={
        use.isError ? errorMessage(t, use.error) : open.isError ? errorMessage(t, open.error) : null
      }
    >
      {mumuIndex !== null && !missing && (
        <IconButton
          icon="start"
          label={t("pages.setup.open", { index: mumuIndex })}
          isDisabled={running || open.isPending}
          onPress={() => open.mutate(mumuIndex)}
        />
      )}
      {machine.place > 0 && (
        <Switch
          aria-label={t("pages.setup.useLabel", { number: machine.place + 1, index: mumuIndex })}
          isSelected={machine.enabled}
          isDisabled={mumuIndex === null || running || use.isPending}
          onChange={(enabled) => {
            if (enabled && missing) {
              void navigate(`${paths.setup}?step=mumu`);
            } else if (mumuIndex !== null) {
              use.mutate({ mumuIndex, enabled });
            }
          }}
        />
      )}
    </SetupRow>
  );
}
