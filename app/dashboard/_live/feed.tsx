"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefCallback,
} from "react";

import {
  LandingDirector,
  mostlyInView,
  type LandingEvent,
  type LandingSnapshot,
} from "@/lib/landing";
import { mergeRows, toLandingItem, type RowSource } from "@/lib/live-payments";
import type { PaymentRow } from "@/lib/payment-view";

/**
 * The live payments feed for the merchant screens. It sits in the dashboard
 * layout, so it keeps listening (and keeps a landing that's waiting) while the
 * merchant switches between Payments and the counter display.
 *
 * - Live: merchants sign in with their wallet, not a Supabase session, so
 *   browser Realtime can't read the payments table. Instead the feed polls
 *   /api/payments?merchant={id} (the signed-in shop's rows, read on the
 *   server) every POLL_MS. A pending row joins the ledger as "Sending…";
 *   when a poll sees it confirmed, it lands.
 * - Missed nothing: tab focus and coming back online poll at once.
 * - The landing waits until the balance (or the counter display) is 60% in view.
 */

/** "off" until the first poll answers; "down" while polls fail. */
export type RealtimeStatus = "off" | "live" | "down";
type TargetKind = "balance" | "counter";

type Feed = {
  /** Today's rows as the feed knows them; null until a page hands over its first read. */
  rows: ReadonlyMap<string, PaymentRow> | null;
  landing: LandingSnapshot;
  realtime: RealtimeStatus;
  /** A page names its merchant (and hands over the server's first read, if it has one). */
  connect: (merchantId: string, initial?: readonly PaymentRow[]) => void;
  /** Dev preview only: a change as Realtime would deliver it. */
  inject: (row: PaymentRow) => void;
  /** Where the merchant looks for a landing: the balance, or the counter display. */
  target: (kind: TargetKind) => RefCallback<HTMLElement>;
  /** Hear each landing as it plays (the balance counts up from it). */
  onLand: (listener: (event: LandingEvent) => void) => () => void;
};

const EMPTY: LandingSnapshot = {
  held: new Set(),
  heldItems: [],
  finding: new Set(),
  fresh: new Set(),
  current: null,
  overlay: null,
  title: null,
  announcement: null,
};

const FeedContext = createContext<Feed | null>(null);

export function useFeed(): Feed {
  const feed = useContext(FeedContext);
  if (!feed) throw new Error("useFeed needs a LiveFeedProvider");
  return feed;
}

/** A page's half of the feed: names the merchant, and hands over the server's first read. */
export function useFeedSource(merchantId: string, initial?: readonly PaymentRow[]) {
  const { connect } = useFeed();
  useEffect(() => {
    connect(merchantId, initial);
  }, [connect, merchantId, initial]);
}

const IO_THRESHOLDS = [0, 0.2, 0.4, 0.6, 0.8, 1];
/** How often the feed asks for today's payments: a payment lands within this of confirming. */
export const POLL_MS = 2000;

export function LiveFeedProvider({
  children,
  offline = false,
  proofBeatMs,
}: {
  children: ReactNode;
  /** Dev preview: no Supabase; changes arrive through `inject`. */
  offline?: boolean;
  /** Dev preview: a longer first beat, for still frames. */
  proofBeatMs?: number;
}) {
  const [merchantId, setMerchantId] = useState<string | null>(null);
  const [rows, setRows] = useState<ReadonlyMap<string, PaymentRow> | null>(null);
  const [landing, setLanding] = useState<LandingSnapshot>(EMPTY);
  const [realtime, setRealtime] = useState<RealtimeStatus>("off");

  const merchantRef = useRef<string | null>(null);
  const rowsRef = useRef<Map<string, PaymentRow> | null>(null);
  const baselineRef = useRef(false);
  const directorRef = useRef<LandingDirector | null>(null);
  const targetsRef = useRef(new Map<HTMLElement, TargetKind>());
  const ioRef = useRef<IntersectionObserver | null>(null);
  const listenersRef = useRef(new Set<(event: LandingEvent) => void>());
  const refetchRef = useRef<(() => void) | null>(null);

  const ingest = useCallback((incoming: readonly PaymentRow[], source: RowSource) => {
    // Until a first full read has landed, a read is the baseline: nothing in it lands.
    const effective = source === "refetch" && !baselineRef.current ? "baseline" : source;
    if (effective === "baseline") baselineRef.current = true;
    const { rows: next, landed } = mergeRows(rowsRef.current ?? new Map(), incoming, effective);
    rowsRef.current = next;
    // The rows and the landing update in one render, so no frame shows a
    // confirmed row before it reads "Finding…".
    setRows(next);
    const director = directorRef.current;
    if (!director) return;
    for (const row of [...landed].sort((a, b) => a.number - b.number)) director.receive(toLandingItem(row));
  }, []);

  // The landing director: it decides when a payment lands, and times the beats.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const targets = targetsRef.current;
    const director = new LandingDirector({
      inView: () =>
        !document.hidden &&
        [...targets.keys()].some((el) => el.isConnected && mostlyInView(el.getBoundingClientRect(), window.innerHeight)),
      onCounter: () => [...targets].some(([el, kind]) => kind === "counter" && el.isConnected),
      reducedMotion: () => reduce.matches,
      hidden: () => document.hidden,
      onChange: setLanding,
      onLand: (event) => listenersRef.current.forEach((listen) => listen(event)),
      proofBeatMs,
    });
    directorRef.current = director;
    // A waiting landing plays once the balance (or the counter display) is back in sight.
    const io = new IntersectionObserver(() => director.flush(), { threshold: IO_THRESHOLDS });
    targets.forEach((_, el) => io.observe(el));
    ioRef.current = io;
    return () => {
      io.disconnect();
      ioRef.current = null;
      director.dispose();
      directorRef.current = null;
    };
  }, [proofBeatMs]);

  // Poll the signed-in shop's payments; ingest what changed (merging lands newly confirmed rows).
  useEffect(() => {
    if (offline || !merchantId) return;
    let disposed = false;
    let inflight = false;

    const refetch = async () => {
      if (inflight || disposed) return;
      inflight = true;
      try {
        const res = await fetch(`/api/payments?merchant=${encodeURIComponent(merchantId)}`, { cache: "no-store" });
        if (!res.ok) {
          console.warn(`[dashboard] payments poll failed: ${res.status}`);
          if (!disposed) setRealtime("down");
          return;
        }
        const body = (await res.json()) as { merchantId: string; rows: PaymentRow[] };
        if (disposed || body.merchantId !== merchantId) return;
        ingest(body.rows, "refetch");
        setRealtime("live");
      } catch {
        // Offline: the next poll, focus or "online" tries again.
        if (!disposed) setRealtime("down");
      } finally {
        inflight = false;
      }
    };
    refetchRef.current = () => void refetch();

    void refetch();
    const id = setInterval(() => void refetch(), POLL_MS);
    return () => {
      disposed = true;
      clearInterval(id);
      refetchRef.current = null;
      setRealtime("off");
    };
  }, [merchantId, offline, ingest]);

  // Back to the tab, or back online: catch up, and play what was waiting.
  useEffect(() => {
    const wake = () => {
      if (document.hidden) return;
      refetchRef.current?.();
      directorRef.current?.flush();
    };
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    return () => {
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);

  // "+₦500.00 received · xCEPT" for 5s, then the page's own title again.
  useTitleFlash(landing.title);

  const connect = useCallback(
    (id: string, initial?: readonly PaymentRow[]) => {
      if (merchantRef.current !== null && merchantRef.current !== id) {
        // Another merchant: start over.
        rowsRef.current = null;
        baselineRef.current = false;
        setRows(null);
      }
      merchantRef.current = id;
      if (initial) ingest(initial, "baseline");
      setMerchantId(id);
    },
    [ingest],
  );

  const inject = useCallback((row: PaymentRow) => ingest([row], "live"), [ingest]);

  const target = useCallback(
    (kind: TargetKind): RefCallback<HTMLElement> =>
      (el) => {
        if (!el) return;
        const targets = targetsRef.current;
        targets.set(el, kind);
        ioRef.current?.observe(el);
        // Coming back to a tab with a landing waiting: play it once laid out.
        const frame = requestAnimationFrame(() => directorRef.current?.flush());
        return () => {
          cancelAnimationFrame(frame);
          targets.delete(el);
          ioRef.current?.unobserve(el);
        };
      },
    [],
  );

  const onLand = useCallback((listener: (event: LandingEvent) => void) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const value = useMemo<Feed>(
    () => ({ rows, landing, realtime, connect, inject, target, onLand }),
    [rows, landing, realtime, connect, inject, target, onLand],
  );

  return (
    <FeedContext.Provider value={value}>
      {children}
      <Announcer announcement={landing.announcement} />
    </FeedContext.Provider>
  );
}

function useTitleFlash(title: string | null) {
  const savedRef = useRef<string | null>(null);
  useEffect(() => {
    if (title) {
      savedRef.current ??= document.title;
      document.title = title;
      return;
    }
    const saved = savedRef.current;
    savedRef.current = null;
    // Leave it alone if the page has set its own title since (a tab switch).
    if (saved !== null && document.title.endsWith(" received · xCEPT")) document.title = saved;
  }, [title]);
}

/** The polite live region. Cleared first, so the same words twice are still read twice. */
function Announcer({ announcement }: { announcement: LandingSnapshot["announcement"] }) {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !announcement) return;
    el.textContent = "";
    const id = setTimeout(() => {
      el.textContent = announcement.text;
    }, 40);
    return () => clearTimeout(id);
  }, [announcement]);
  return <p ref={ref} className="sr-only" aria-live="polite" />;
}
