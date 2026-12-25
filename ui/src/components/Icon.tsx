import {
  AlarmClock,
  ArrowRight,
  Bell,
  CalendarDays,
  CalendarX,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleX,
  CircleDashed,
  Clock,
  Copy,
  Download,
  Ellipsis,
  Gauge,
  HardDriveDownload,
  History,
  House,
  Hourglass,
  Info,
  Image,
  KeyRound,
  LifeBuoy,
  MapPin,
  ListChecks,
  Lock,
  Minus,
  RotateCw,
  Search,
  Send,
  Settings,
  MonitorSmartphone,
  Pencil,
  Phone,
  Play,
  Plug,
  Plus,
  Power,
  StickyNote,
  Sun,
  Ticket,
  Trash2,
  Upload,
  UserRound,
  UserRoundX,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";

/** The drawings the app uses, all of one set (Lucide), by what they stand for here. */
const DRAWINGS = {
  /** The pages: the Overview, the customers, their quota, the runs that went, the settings. */
  overview: House,
  customers: UsersRound,
  quota: Gauge,
  history: History,
  settings: Settings,
  /** A time set ahead, such as the wake time or a run on schedule. */
  clock: Clock,
  /** Something the booking lacks. */
  warn: CircleAlert,
  /** Something that failed, or blocks the 06:00 run. */
  failed: CircleX,
  /** Something to know, nothing to do. */
  info: Info,
  /** Over, nothing more to do: a ticket cancelled or used. */
  minus: Minus,
  /** Something not known yet. */
  unknown: CircleDashed,
  /** Someone: a customer, who speaks for them, or a run started by hand. */
  person: UserRound,
  /** How to reach someone. */
  phone: Phone,
  /** Something written down. */
  note: StickyNote,
  /** A login. */
  key: KeyRound,
  /** Something that opens as a picture. */
  picture: Image,
  /** Something locked, or kept to itself. */
  lock: Lock,
  /** Tasks to tick. */
  tasks: ListChecks,
  /** What happens by itself every morning. */
  alarm: AlarmClock,
  /** This morning, the 06:00 run that went. */
  morning: Sun,
  /** The day of play. */
  day: CalendarDays,
  /** The time left until something starts. */
  left: Hourglass,
  /** A court. */
  court: MapPin,
  /** The Windows notification. */
  bell: Bell,
  /** A message sent to Zalo or Discord. */
  send: Send,
  /** The Vinhomes app installed from a file. */
  install: HardDriveDownload,
  /** A file to choose and send. */
  upload: Upload,
  /** The PC kept on while plugged in. */
  power: Plug,
  /** A MuMu instance. */
  machine: MonitorSmartphone,
  /** Start something now. */
  play: Play,
  /** What to do when something goes wrong. */
  help: LifeBuoy,
  add: Plus,
  edit: Pencil,
  remove: Trash2,
  /** A ticket to cancel. */
  cancel: CalendarX,
  /** A ticket of the app, none of which there is yet. */
  ticket: Ticket,
  /** More actions on a thing, in a menu. */
  more: Ellipsis,
  /** Read again in the app. */
  refresh: RotateCw,
  /** Start a machine's MuMu, or bring its window to the front. */
  start: Power,
  /** Agree, keep what was typed. */
  check: Check,
  /** Close what is open, give it up. */
  close: X,
  /** Find among many. */
  search: Search,
  /** Copy, to paste elsewhere. */
  copy: Copy,
  /** Save as a file. */
  save: Download,
  /** Open the list under it, to choose another. */
  choose: ChevronDown,
  /** Nothing chosen. */
  none: UserRoundX,
  /** Go to another page. */
  go: ArrowRight,
  /** The one before, the one after. */
  back: ChevronLeft,
  forward: ChevronRight,
} as const satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof DRAWINGS;

/**
 * A small icon in the colour of the text around it, sized to it. Screen readers skip it: it
 * only adds to the words next to it, and a button of an icon alone has a label of its own.
 */
export function Icon({ name }: { name: IconName }) {
  const Drawing = DRAWINGS[name];
  return (
    <Drawing
      className="size-[1.15em] flex-none stroke-[1.75]"
      aria-hidden="true"
      focusable="false"
    />
  );
}
