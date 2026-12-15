import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { useOverview } from "../../api/queries";
import { cn } from "../../cn";
import { Icon, type IconName } from "../../components/Icon";
import type { StatusTone } from "../../components/tone";
import { localToday, minutesUntil } from "../../format";
import { paths } from "../../paths";
import { useFormat } from "../../useFormat";
import { useNow } from "../../useNow";
import { countTone, useMorning, useNextRun } from "./model";

/** The fill of a segment of a tile's bar: the edge colour of its tone, 3:1 on white. */
const SEGMENT: Record<StatusTone, string> = {
  success: "bg-success-border",
  warning: "bg-warning-border",
  danger: "bg-danger-border",
  info: "bg-info-border",
  neutral: "bg-neutral-border",
};

/** The colour of a tile's figure: as its tone, black while all is well. */
const FIGURE: Record<StatusTone, string> = {
  success: "text-ink",
  warning: "text-warning-text",
  danger: "text-danger-text",
  info: "text-ink",
  neutral: "text-ink",
};

/** A fact under a tile's figure, with its icon. */
function Fact({ icon, title, children }: { icon: IconName; title?: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5" title={title}>
      <Icon name={icon} />
      {children}
    </span>
  );
}

/**
 * One figure at a glance: what it is about, the figure, a bar of one segment per machine or slot
 * in its colour (the figure says the same in words, so the bar is hidden from screen readers),
 * then a few facts.
 */
function Tile({
  label,
  figure,
  tone,
  segments,
  children,
}: {
  label: string;
  figure: string;
  tone: StatusTone;
  segments: readonly StatusTone[];
  children?: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-col gap-3 rounded-card bg-paper p-5 shadow-card"
    >
      <p className="text-sm text-muted">{label}</p>
      <p className={cn("text-2xl leading-tight font-semibold tracking-tight", FIGURE[tone])}>
        {figure}
      </p>
      {segments.length > 0 && (
        <div aria-hidden="true" className="flex h-2 gap-0.5">
          {segments.map((segment, index) => (
            <span key={index} className={cn("flex-1 rounded-sm", SEGMENT[segment])} />
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">{children}</div>
    </div>
  );
}

/** The next 06:00 run: how many machines will book, when, and whether the daily booking is on. */
function NextTile() {
  const { t } = useTranslation();
  const f = useFormat();
  const now = useNow();
  const overview = useOverview();
  const { rows, ready, total } = useNextRun();
  const schedule = overview.data?.schedule;
  if (schedule === undefined || rows === undefined) {
    return null;
  }
  const minutes = minutesUntil(now, schedule.next_start);
  const left =
    minutes >= 60
      ? t("pages.today.leftHours", { hours: Math.floor(minutes / 60), minutes: minutes % 60 })
      : t("pages.today.leftMinutes", { minutes });
  const title = t("pages.today.next.title", {
    time: f.time(schedule.next_start),
    when: f.when(schedule.next_start, localToday(now)),
  });
  const play = t("pages.today.playOn", { day: f.date(schedule.next_play_date, "short") });
  const stopped = total - ready;
  return (
    <Tile
      label={`${title} · ${play}`}
      figure={
        total === 0 ? t("pages.today.next.none") : t("pages.today.next.ready", { ready, total })
      }
      tone={total === 0 ? "danger" : countTone(ready, total)}
      segments={rows.filter(({ books }) => books).map(({ tone }) => tone)}
    >
      {stopped > 0 && (
        <span className="font-medium text-danger-text">
          {t("pages.today.next.stopped", { count: stopped })}
        </span>
      )}
      {schedule.enabled && (
        <Fact icon="left" title={t("pages.today.next.left")}>
          {left}
        </Fact>
      )}
      <Fact icon="alarm">
        {schedule.enabled ? t("pages.today.next.on") : t("pages.today.next.off")}
      </Fact>
    </Tile>
  );
}

/** The newest 06:00 run: the slots booked of those tried, and the tickets left to send. */
function MorningTile() {
  const { t } = useTranslation();
  const f = useFormat();
  const { rows, day, playDate, booked, total, unsent } = useMorning();
  if (rows === undefined || rows.length === 0 || day === undefined) {
    return null;
  }
  const title =
    day === localToday()
      ? t("pages.today.morning.title")
      : t("pages.today.morning.before", { day: f.date(day, "short") });
  const label =
    playDate === null
      ? title
      : `${title} · ${t("pages.today.playOn", { day: f.date(playDate, "short") })}`;
  const counted = rows.every(({ tickets }) => tickets !== undefined);
  const slots = rows.flatMap(({ run }) =>
    run.slots.length === 0
      ? Array.from({ length: Math.max(run.total, 1) }, (): StatusTone => "danger")
      : run.slots.map(({ ok }): StatusTone => (ok ? "success" : "danger")),
  );
  return (
    <Tile
      label={label}
      figure={t("pages.today.morning.slots", { booked, total })}
      tone={countTone(booked, total)}
      segments={slots}
    >
      {counted && unsent > 0 && (
        <Link to={paths.tickets} className="font-medium">
          {t("pages.today.morning.unsent", { count: unsent })}
        </Link>
      )}
      {counted && unsent === 0 && booked > 0 && (
        <Fact icon="check">{t("pages.today.morning.allSent")}</Fact>
      )}
    </Tile>
  );
}

/** The two figures at the top of the page: the next run, then the newest one. */
export function Summary() {
  return (
    <div className="grid grid-cols-2 gap-4">
      <NextTile />
      <MorningTile />
    </div>
  );
}
