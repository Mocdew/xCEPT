import type { PaymentView } from "./payment-view";

/**
 * The landing: how a confirmed payment arrives on the merchant's screen.
 * Ported from the concept (concept/app.js: receive, land, renderPair,
 * resolveRows, playPending). The claim lands first; its proof resolves a beat
 * later, in the pair and the ledger in the same tick.
 *
 * Framework-free and timer-driven, so the beats can be tested with fake timers.
 */

/** Motion values from DESIGN.md. */
export const LANDING = {
  /** The claim lands, then its proof resolves this much later. */
  proofBeatMs: 600,
  /** The balance counts up from the old figure to the new one. */
  countMs: 700,
  /** The new ledger row's green tint (the CSS animation runs this long too). */
  tintMs: 2800,
  /** "+₦500.00 received · xCEPT" in the tab title. */
  titleMs: 5000,
  /** The counter display's "₦500.00 received" overlay. */
  counterMs: 6000,
} as const;

/** A confirmed payment, ready to land. */
export type LandingItem = {
  view: PaymentView;
  /** The block it was confirmed in, to tell whether a balance read includes it. */
  blockNumber: number | null;
};

/** One landing: a single payment, or several that arrived close together. */
export type LandingEvent = {
  seq: number;
  /** Everything in this landing so far (several, if more arrived during the beat). */
  items: LandingItem[];
  /** What this call added: the balance counts these on top of what it shows. */
  added: LandingItem[];
  /** The newest payment: the one the pair and the counter display show. */
  latest: LandingItem;
  reducedMotion: boolean;
};

export type LandingSnapshot = {
  /** Confirmed, but waiting for the merchant to look: shown as still sending. */
  held: ReadonlySet<string>;
  /** The same, in full: the balance holds its old figure until they land. */
  heldItems: readonly LandingItem[];
  /** Landed, proof not yet found: the pair and these rows read "Finding…". */
  finding: ReadonlySet<string>;
  /** Landed in the last 2.8s: the rows take the green tint. */
  fresh: ReadonlySet<string>;
  /** The latest landing, for the pair's rise. Null until something lands. */
  current: LandingEvent | null;
  /** The counter display's overlay, for 6s after a landing there. */
  overlay: LandingItem | null;
  /** The tab title while it flashes, else null. */
  title: string | null;
  /** The polite screen-reader announcement, with a sequence so a repeat re-announces. */
  announcement: { seq: number; text: string } | null;
};

export type LandingEnv = {
  /** Is the balance (or the counter display) at least 60% in view, with the tab showing? */
  inView: () => boolean;
  /** Is the counter display what the merchant is looking at? */
  onCounter: () => boolean;
  reducedMotion: () => boolean;
  /** Is the browser tab in the background? */
  hidden: () => boolean;
  onChange: (snapshot: LandingSnapshot) => void;
  onLand?: (event: LandingEvent) => void;
  /** For the dev preview's still frames; defaults to LANDING.proofBeatMs. */
  proofBeatMs?: number;
};

export function landingTitle(item: LandingItem): string {
  return `+${item.view.amount} received · xCEPT`;
}

export function landingAnnouncement(items: LandingItem[], latest: LandingItem): string {
  return items.length > 1
    ? `${items.length} payments received, the latest ${latest.view.amount}, confirmed on BNB Smart Chain Testnet.`
    : `Payment received: ${latest.view.amount}, confirmed on BNB Smart Chain Testnet.`;
}

/** Newest first, by payment number. */
function newest(items: LandingItem[]): LandingItem {
  return items.reduce((a, b) => (Number(b.view.no) > Number(a.view.no) ? b : a));
}

/**
 * Queues and plays landings. `receive` a confirmed payment; it lands now if
 * the merchant can see it, or waits (held) until `flush` finds them looking.
 */
export class LandingDirector {
  private held: LandingItem[] = [];
  private finding = new Set<string>();
  private fresh = new Set<string>();
  private seen = new Set<string>();
  private current: LandingEvent | null = null;
  private overlay: LandingItem | null = null;
  private title: string | null = null;
  private announcement: LandingSnapshot["announcement"] = null;
  private seq = 0;
  private announceSeq = 0;
  private beatTimer: ReturnType<typeof setTimeout> | null = null;
  private overlayTimer: ReturnType<typeof setTimeout> | null = null;
  private titleTimer: ReturnType<typeof setTimeout> | null = null;
  private tintTimers = new Set<ReturnType<typeof setTimeout>>();
  private disposed = false;

  constructor(private readonly env: LandingEnv) {}

  /** Payments that already landed (or never need to): a later `receive` ignores them. */
  markSeen(ids: Iterable<string>) {
    for (const id of ids) this.seen.add(id);
  }

  receive(item: LandingItem) {
    if (this.disposed || this.seen.has(item.view.id)) return;
    this.seen.add(item.view.id);
    if (this.env.inView()) {
      this.land([item]);
      return;
    }
    this.held.push(item);
    // In a background tab, the title says so straight away and keeps saying it until they look.
    if (this.env.hidden()) {
      this.clearTimer("titleTimer");
      this.title = landingTitle(newest(this.held));
    }
    this.emit();
  }

  /** The merchant may be looking now: play what's held. */
  flush() {
    if (this.disposed || this.held.length === 0 || !this.env.inView()) return;
    const items = this.held;
    this.held = [];
    this.land(items);
  }

  snapshot(): LandingSnapshot {
    return {
      held: new Set(this.held.map((i) => i.view.id)),
      heldItems: [...this.held],
      finding: new Set(this.finding),
      fresh: new Set(this.fresh),
      current: this.current,
      overlay: this.overlay,
      title: this.title,
      announcement: this.announcement,
    };
  }

  dispose() {
    this.disposed = true;
    this.clearTimer("beatTimer");
    this.clearTimer("overlayTimer");
    this.clearTimer("titleTimer");
    this.tintTimers.forEach(clearTimeout);
    this.tintTimers.clear();
  }

  private land(added: LandingItem[]) {
    const reduced = this.env.reducedMotion();
    // A landing whose proof is still being found takes the newcomers in:
    // one beat, one pair, one announcement (the concept's renderPair restarts the beat).
    const merging = this.finding.size > 0 && this.current !== null;
    const items = merging ? [...this.current!.items, ...added] : added;
    const latest = newest(items);
    const event: LandingEvent = { seq: ++this.seq, items, added, latest, reducedMotion: reduced };
    this.current = event;

    const ids = added.map((i) => i.view.id);
    for (const id of ids) this.fresh.add(id);
    const tint = setTimeout(() => {
      this.tintTimers.delete(tint);
      for (const id of ids) this.fresh.delete(id);
      this.emit();
    }, LANDING.tintMs);
    this.tintTimers.add(tint);

    this.clearTimer("beatTimer");
    // The claim, then its proof a beat later. Reduced motion keeps this beat:
    // "Finding its record…" is a state, not movement (DESIGN.md: cut animation
    // time, never skip a state). Only the rise and the count-up collapse.
    for (const id of ids) this.finding.add(id);
    this.beatTimer = setTimeout(() => {
      this.beatTimer = null;
      this.finding.clear();
      this.emit();
    }, this.env.proofBeatMs ?? LANDING.proofBeatMs);

    if (this.env.onCounter()) {
      this.overlay = latest;
      this.clearTimer("overlayTimer");
      this.overlayTimer = setTimeout(() => {
        this.overlayTimer = null;
        this.overlay = null;
        this.emit();
      }, LANDING.counterMs);
    }

    this.announcement = { seq: ++this.announceSeq, text: landingAnnouncement(items, latest) };
    this.title = landingTitle(latest);
    this.clearTimer("titleTimer");
    this.titleTimer = setTimeout(() => {
      this.titleTimer = null;
      this.title = null;
      this.emit();
    }, LANDING.titleMs);

    this.env.onLand?.(event);
    this.emit();
  }

  private clearTimer(name: "beatTimer" | "overlayTimer" | "titleTimer") {
    const t = this[name];
    if (t !== null) clearTimeout(t);
    this[name] = null;
  }

  private emit() {
    if (!this.disposed) this.env.onChange(this.snapshot());
  }
}

/**
 * The concept's inView: at least 60% of the element (or of the viewport, for
 * an element taller than it) is on screen.
 */
export function mostlyInView(rect: { top: number; bottom: number; width: number; height: number }, viewportHeight: number) {
  if (!rect.width || !rect.height) return false;
  const seen = Math.min(rect.bottom, viewportHeight) - Math.max(rect.top, 0);
  return seen >= Math.min(rect.height, viewportHeight) * 0.6;
}

/* ---------- The balance count-up ---------- */

/** The concept's ease: 1 − (1 − k)³. */
export function easeOutCubic(k: number) {
  return 1 - Math.pow(1 - k, 3);
}

/** The figure, in kobo, `elapsed` ms into a count from `from` to `to`. Whole kobo, ending exactly on `to`. */
export function countValue(from: number, to: number, elapsed: number, duration: number = LANDING.countMs) {
  if (duration <= 0 || elapsed >= duration) return to;
  const k = Math.max(0, elapsed / duration);
  return Math.round(from + (to - from) * easeOutCubic(k));
}

/**
 * The balance while payments are held: a read that already includes them
 * (read at or after their block) shows the figure from before, so the count
 * still has somewhere to start when they land.
 */
export function heldFigure(readingKobo: number, readingBlock: number, held: readonly LandingItem[]): number {
  return held.reduce(
    (kobo, i) => (i.blockNumber !== null && readingBlock >= i.blockNumber ? kobo - i.view.amountKobo : kobo),
    readingKobo,
  );
}

/**
 * Where the count starts and ends. The balance is read from the chain every
 * few seconds, so the last read may or may not include the new payments yet:
 * if it was read at or after their block, it already does.
 *
 * `counting` is the count already under way, if any: a payment that lands
 * mid-count adds to where that count was heading.
 */
export function countRange(args: {
  readingKobo: number;
  readingBlock: number;
  added: LandingItem[];
  counting: { to: number } | null;
}): { from: number; to: number; settleBlock: number } {
  const sum = args.added.reduce((s, i) => s + i.view.amountKobo, 0);
  const settleBlock = Math.max(0, ...args.added.map((i) => i.blockNumber ?? 0));
  if (args.counting) return { from: args.counting.to, to: args.counting.to + sum, settleBlock };
  const from = args.readingBlock >= settleBlock ? args.readingKobo - sum : args.readingKobo;
  return { from, to: from + sum, settleBlock };
}
