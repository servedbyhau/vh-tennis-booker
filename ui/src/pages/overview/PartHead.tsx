import type { ReactNode } from "react";

/** A part's title, its actions at the right end of the line. */
export function PartHead({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-9 items-center gap-3">
      <h2 id={id} className="text-lg leading-tight font-semibold">
        {title}
      </h2>
      {children !== undefined && <div className="ml-auto flex gap-2">{children}</div>}
    </div>
  );
}
