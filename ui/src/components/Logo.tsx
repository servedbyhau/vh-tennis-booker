import { cn } from "../cn";

/**
 * The clock that stands for the "o" of "court": 06:00, the minute hand up and the hour hand
 * down in one line. Drawn in the current colour, as wide and high as a bold "o" of its text.
 */
export function ClockO({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden="true"
      className={cn("inline-block size-[0.6em] align-baseline", className)}
    >
      <circle cx="10" cy="10" r="8.1" fill="none" stroke="currentColor" strokeWidth="3.8" />
      <line
        x1="10"
        y1="10"
        x2="10"
        y2="5.6"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <line
        x1="10"
        y1="10"
        x2="10"
        y2="13"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <circle cx="10" cy="10" r="1.7" fill="currentColor" />
    </svg>
  );
}

/**
 * The app's name as its logo: "court" in ink, its "o" the clock of the 06:00 run, then
 * "booker" in blue, read out as "Court Booker". Below 1280 wide only the clock is left, white
 * on a blue tile as on the app's icon.
 */
export function Logo() {
  return (
    <span className="inline-flex items-baseline max-xl:items-center">
      <span className="sr-only">Court Booker</span>
      <span
        aria-hidden="true"
        className="text-xl leading-none font-[750] tracking-[-0.045em] whitespace-nowrap max-xl:hidden"
      >
        c<ClockO className="mx-[0.03em] text-stamp" />
        urt<span className="text-stamp">booker</span>
      </span>
      <span
        aria-hidden="true"
        className="hidden size-8 place-items-center rounded-button bg-stamp text-on-ink max-xl:grid"
      >
        <ClockO className="size-5" />
      </span>
    </span>
  );
}
