import type { ReactNode } from "react";

/** A part's title with its day of play beside it, its actions at the right end of the line. */
export function PartHead({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: string;
  /** A few words after the title, in grey: not part of its name. */
  note?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-9 items-center gap-3">
      <h2 id={id} className="text-lg leading-tight font-semibold">
        {title}
      </h2>
      {note !== undefined && <span className="text-sm text-muted">{note}</span>}
      {children !== undefined && <div className="ml-auto flex gap-2">{children}</div>}
    </div>
  );
}
