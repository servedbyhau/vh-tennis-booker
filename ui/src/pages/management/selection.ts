import { useEffect, useRef, useState } from "react";
import type { Ticket } from "../../api/types";

/**
 * The tickets ticked among those `shown`, in their order: one at a time, a range from the one
 * ticked last with Shift, a day or all of them at once. Escape clears them while `keys` is true
 * (not while a dialog over the page takes the keys). Tickets ticked and then filtered out of
 * the list count no more, and come back when shown again.
 */
export function useTicketSelection(shown: readonly Ticket[], keys: boolean) {
  const [codes, setCodes] = useState<ReadonlySet<string>>(new Set());
  /** The ticket ticked or unticked last, where a range starts. */
  const anchor = useRef<string | null>(null);
  const selected = shown.filter((ticket) => codes.has(ticket.code));
  const any = selected.length > 0;

  useEffect(() => {
    if (!keys || !any) {
      return undefined;
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setCodes(new Set());
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [keys, any]);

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
    has: (code: string) => codes.has(code),
    /** Tick `code` or untick it; with `range`, every ticket from the last one ticked too. */
    toggle(code: string, range: boolean) {
      const on = !codes.has(code);
      const order = shown.map((ticket) => ticket.code);
      const from = anchor.current === null ? -1 : order.indexOf(anchor.current);
      const to = order.indexOf(code);
      anchor.current = code;
      if (range && from >= 0 && to >= 0) {
        set(order.slice(Math.min(from, to), Math.max(from, to) + 1), on);
      } else {
        set([code], on);
      }
    },
    set,
    clear: () => setCodes(new Set()),
  };
}

export type TicketSelection = ReturnType<typeof useTicketSelection>;
