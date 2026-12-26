import { useEffect, useRef, useState } from "react";
import type { Ticket } from "../../api/types";

/**
 * The tickets ticked among those `shown`, in their order, a group at a time (`groups` in the
 * order they show, a ticket each on the Tickets page): one group, a range of groups from the one ticked
 * last with Shift, or every group at once, while selecting ("Chọn nhiều") is on. Escape clears
 * them and ends it while `keys` is true (not while a dialog over the page takes the keys).
 * Tickets ticked and then filtered out of the list count no more, and come back when shown again.
 */
export function useTicketSelection(
  shown: readonly Ticket[],
  groups: readonly (readonly string[])[],
  keys: boolean,
) {
  const [codes, setCodes] = useState<ReadonlySet<string>>(new Set());
  const [selecting, setSelecting] = useState(false);
  /** The first ticket of the group ticked or unticked last, where a range starts. */
  const anchor = useRef<string | null>(null);
  const selected = shown.filter((ticket) => codes.has(ticket.code));

  useEffect(() => {
    if (!keys || !selecting) {
      return undefined;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setCodes(new Set());
        setSelecting(false);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [keys, selecting]);

  /** Tick or untick `list`, all alike. */
  function set(list: readonly string[], on: boolean) {
    const next = new Set(codes);
    for (const code of list) {
      if (on) {
        next.add(code);
      } else {
        next.delete(code);
      }
    }
    setCodes(next);
  }

  return {
    /** The tickets ticked, in the order the list shows them. */
    selected,
    /** Whether each session has its box, to tick it. */
    selecting,
    start: () => setSelecting(true),
    has: (code: string) => codes.has(code),
    /**
     * Tick the group `group` or untick it once all of it is ticked; with `range`, every group
     * from the one ticked last too.
     */
    toggle(group: readonly string[], range: boolean) {
      const on = !group.every((code) => codes.has(code));
      const from = groups.findIndex((item) => item.includes(anchor.current ?? ""));
      const to = groups.findIndex((item) => item.includes(group[0] ?? ""));
      anchor.current = group[0] ?? null;
      if (range && from >= 0 && to >= 0) {
        set(groups.slice(Math.min(from, to), Math.max(from, to) + 1).flat(), on);
      } else {
        set(group, on);
      }
    },
    set,
    /** Untick every ticket and end selecting. */
    clear: () => {
      setCodes(new Set());
      setSelecting(false);
    },
  };
}

export type TicketSelection = ReturnType<typeof useTicketSelection>;
