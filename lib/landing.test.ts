import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  countRange,
  countValue,
  easeOutCubic,
  heldFigure,
  LANDING,
  LandingDirector,
  landingAnnouncement,
  mostlyInView,
  type LandingEnv,
  type LandingEvent,
  type LandingItem,
  type LandingSnapshot,
} from "./landing";
import { toPaymentView } from "./payment-view";

function item(number: number, naira = 500, block = 1000 + number): LandingItem {
  const created = "2026-12-11T13:41:00.000Z";
  return {
    view: toPaymentView({
      id: `p-${number}`,
      number,
      amount_kobo: naira * 100,
      status: "confirmed",
      tx_hash: `0x${String(number).padStart(64, "a")}`,
      block_number: block,
      created_at: created,
      confirmed_at: "2026-12-11T13:41:00.400Z",
      reference: null,
      charge_note: null,
    }),
    blockNumber: block,
  };
}

type Harness = {
  director: LandingDirector;
  snap: () => LandingSnapshot;
  events: LandingEvent[];
  env: { inView: boolean; onCounter: boolean; reduced: boolean; hidden: boolean };
};

function harness(overrides: Partial<LandingEnv> = {}): Harness {
  const env = { inView: true, onCounter: false, reduced: false, hidden: false };
  const events: LandingEvent[] = [];
  let last: LandingSnapshot | null = null;
  const director = new LandingDirector({
    inView: () => env.inView,
    onCounter: () => env.onCounter,
    reducedMotion: () => env.reduced,
    hidden: () => env.hidden,
    onChange: (s) => {
      last = s;
    },
    onLand: (e) => events.push(e),
    ...overrides,
  });
  return { director, snap: () => last ?? director.snapshot(), events, env };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("the two beats", () => {
  it("lands the claim first, then resolves the proof after 600ms", () => {
    const h = harness();
    h.director.receive(item(459));

    expect(h.events).toHaveLength(1);
    expect(h.snap().current?.latest.view.no).toBe("0459");
    expect([...h.snap().finding]).toEqual(["p-459"]);
    expect([...h.snap().fresh]).toEqual(["p-459"]);

    vi.advanceTimersByTime(LANDING.proofBeatMs - 1);
    expect(h.snap().finding.size).toBe(1);

    vi.advanceTimersByTime(1);
    expect(h.snap().finding.size).toBe(0);
    // Still tinted: the tint outlasts the beat.
    expect(h.snap().fresh.has("p-459")).toBe(true);
  });

  it("clears the tint after 2.8s", () => {
    const h = harness();
    h.director.receive(item(459));
    vi.advanceTimersByTime(LANDING.tintMs - 1);
    expect(h.snap().fresh.has("p-459")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(h.snap().fresh.size).toBe(0);
  });

  it("flashes the tab title for 5s", () => {
    const h = harness();
    h.director.receive(item(459, 250));
    expect(h.snap().title).toBe("+₦250.00 received · xCEPT");
    vi.advanceTimersByTime(LANDING.titleMs - 1);
    expect(h.snap().title).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(h.snap().title).toBeNull();
  });

  it("announces politely, once per landing", () => {
    const h = harness();
    h.director.receive(item(459));
    expect(h.snap().announcement).toEqual({
      seq: 1,
      text: "Payment received: ₦500.00, confirmed on BNB Smart Chain Testnet.",
    });
    vi.advanceTimersByTime(LANDING.proofBeatMs);
    h.director.receive(item(460));
    expect(h.snap().announcement?.seq).toBe(2);
  });

  it("can stretch the first beat for still frames", () => {
    const h = harness({ proofBeatMs: 10_000 });
    h.director.receive(item(459));
    vi.advanceTimersByTime(9_999);
    expect(h.snap().finding.size).toBe(1);
    vi.advanceTimersByTime(1);
    expect(h.snap().finding.size).toBe(0);
  });
});

describe("payments close together", () => {
  it("merge into one landing: one beat, one pair, one announcement", () => {
    const h = harness();
    h.director.receive(item(459, 500));
    vi.advanceTimersByTime(300);
    h.director.receive(item(460, 250));

    const snap = h.snap();
    expect(snap.current?.items.map((i) => i.view.no)).toEqual(["0459", "0460"]);
    expect(snap.current?.latest.view.no).toBe("0460");
    expect([...snap.finding].sort()).toEqual(["p-459", "p-460"]);
    expect(snap.announcement?.text).toBe(
      "2 payments received, the latest ₦250.00, confirmed on BNB Smart Chain Testnet.",
    );
    // The second landing only adds its own amount to the count.
    expect(h.events[1].added.map((i) => i.view.no)).toEqual(["0460"]);

    // The beat restarts with the newcomer, and both rows resolve together.
    vi.advanceTimersByTime(LANDING.proofBeatMs - 1);
    expect(h.snap().finding.size).toBe(2);
    vi.advanceTimersByTime(1);
    expect(h.snap().finding.size).toBe(0);
  });

  it("start a new landing once the last one's proof has resolved", () => {
    const h = harness();
    h.director.receive(item(459));
    vi.advanceTimersByTime(LANDING.proofBeatMs);
    h.director.receive(item(460));
    expect(h.snap().current?.items.map((i) => i.view.no)).toEqual(["0460"]);
  });

  it("ignore a payment that already landed", () => {
    const h = harness();
    h.director.receive(item(459));
    h.director.receive(item(459));
    expect(h.events).toHaveLength(1);
  });
});

describe("a landing that waits for the merchant to look", () => {
  it("holds while the balance is out of view, then plays all of it as one landing", () => {
    const h = harness();
    h.env.inView = false;
    h.director.receive(item(459, 500));
    h.director.receive(item(460, 100));

    expect(h.events).toHaveLength(0);
    expect([...h.snap().held]).toEqual(["p-459", "p-460"]);
    expect(h.snap().heldItems.map((i) => i.view.no)).toEqual(["0459", "0460"]);
    expect(h.snap().finding.size).toBe(0);

    // Scrolling back, but not far enough yet.
    h.director.flush();
    expect(h.events).toHaveLength(0);

    h.env.inView = true;
    h.director.flush();
    expect(h.events).toHaveLength(1);
    expect(h.events[0].added.map((i) => i.view.no)).toEqual(["0459", "0460"]);
    expect(h.snap().held.size).toBe(0);
    expect(h.snap().finding.size).toBe(2);
    expect(h.snap().announcement?.text).toMatch(/^2 payments received, the latest ₦100\.00/);
  });

  it("says so in the title straight away when the browser tab is in the background", () => {
    const h = harness();
    h.env.inView = false;
    h.env.hidden = true;
    h.director.receive(item(459, 350));
    expect(h.snap().title).toBe("+₦350.00 received · xCEPT");
    // It stays until they come back, however long that takes.
    vi.advanceTimersByTime(60_000);
    expect(h.snap().title).toBe("+₦350.00 received · xCEPT");

    h.env.hidden = false;
    h.env.inView = true;
    h.director.flush();
    vi.advanceTimersByTime(LANDING.titleMs);
    expect(h.snap().title).toBeNull();
  });

  it("does nothing on flush with nothing held", () => {
    const h = harness();
    h.director.flush();
    expect(h.events).toHaveLength(0);
  });
});

describe("the counter display", () => {
  it("shows the overlay for 6s when the landing plays there", () => {
    const h = harness();
    h.env.onCounter = true;
    h.director.receive(item(459, 450));
    expect(h.snap().overlay?.view.amount).toBe("₦450.00");
    vi.advanceTimersByTime(LANDING.counterMs - 1);
    expect(h.snap().overlay).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(h.snap().overlay).toBeNull();
  });

  it("shows no overlay on the Payments tab", () => {
    const h = harness();
    h.director.receive(item(459));
    expect(h.snap().overlay).toBeNull();
  });
});

describe("reduced motion", () => {
  it("keeps the claim-then-proof beat: 'Finding…' is a state, not motion", () => {
    const h = harness();
    h.env.reduced = true;
    const seen: LandingSnapshot[] = [];
    const d = new LandingDirector({
      inView: () => true,
      onCounter: () => false,
      reducedMotion: () => true,
      hidden: () => false,
      onChange: (s) => seen.push(s),
      onLand: (e) => h.events.push(e),
    });
    d.receive(item(459));
    expect(seen.at(-1)?.finding.size).toBe(1);
    expect(h.events[0].reducedMotion).toBe(true);
    vi.advanceTimersByTime(LANDING.proofBeatMs);
    expect(seen.at(-1)?.finding.size).toBe(0);
    // The claim, the title and the announcement still happen.
    expect(seen.at(-1)?.current?.latest.view.no).toBe("0459");
    expect(seen.at(-1)?.title).toBe("+₦500.00 received · xCEPT");
    expect(seen.at(-1)?.announcement?.text).toMatch(/^Payment received/);
  });

  it("collapses the count-up to the new figure", () => {
    expect(countValue(1_250_000, 1_300_000, 0, 0)).toBe(1_300_000);
  });
});

describe("dispose", () => {
  it("stops every timer, so nothing changes after unmount", () => {
    const h = harness();
    h.director.receive(item(459));
    const before = h.snap();
    h.director.dispose();
    vi.advanceTimersByTime(10_000);
    expect(h.snap()).toBe(before);
    h.director.receive(item(460));
    expect(h.events).toHaveLength(1);
  });
});

describe("mostlyInView", () => {
  it("needs 60% of the element on screen", () => {
    expect(mostlyInView({ top: 0, bottom: 100, width: 300, height: 100 }, 800)).toBe(true);
    expect(mostlyInView({ top: 760, bottom: 860, width: 300, height: 100 }, 800)).toBe(false);
    expect(mostlyInView({ top: 740, bottom: 840, width: 300, height: 100 }, 800)).toBe(true);
    expect(mostlyInView({ top: -50, bottom: 50, width: 300, height: 100 }, 800)).toBe(false);
  });

  it("measures a taller-than-the-screen element against the screen", () => {
    expect(mostlyInView({ top: -200, bottom: 1400, width: 300, height: 1600 }, 800)).toBe(true);
  });

  it("is false for an element that isn't laid out (a hidden tab panel)", () => {
    expect(mostlyInView({ top: 0, bottom: 0, width: 0, height: 0 }, 800)).toBe(false);
  });
});

describe("the balance count-up", () => {
  it("eases out over 700ms and ends exactly on the new figure", () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(countValue(1_250_000, 1_300_000, 0)).toBe(1_250_000);
    const mid = countValue(1_250_000, 1_300_000, 350);
    expect(mid).toBeGreaterThan(1_275_000); // ease-out: past halfway at half time
    expect(mid).toBeLessThan(1_300_000);
    expect(countValue(1_250_000, 1_300_000, LANDING.countMs)).toBe(1_300_000);
    expect(countValue(1_250_000, 1_300_000, 5000)).toBe(1_300_000);
  });

  it("counts from the last read when the read is from before the payment's block", () => {
    expect(countRange({ readingKobo: 1_250_000, readingBlock: 1458, added: [item(459)], counting: null })).toEqual({
      from: 1_250_000,
      to: 1_300_000,
      settleBlock: 1459,
    });
  });

  it("counts up to the read when the read already includes the payment", () => {
    expect(countRange({ readingKobo: 1_300_000, readingBlock: 1460, added: [item(459)], counting: null })).toEqual({
      from: 1_250_000,
      to: 1_300_000,
      settleBlock: 1459,
    });
  });

  it("adds a payment that lands mid-count to where the count was heading", () => {
    const r = countRange({
      readingKobo: 1_250_000,
      readingBlock: 1458,
      added: [item(460, 250)],
      counting: { to: 1_300_000 },
    });
    expect(r).toEqual({ from: 1_300_000, to: 1_325_000, settleBlock: 1460 });
  });
});

describe("heldFigure", () => {
  it("leaves out a held payment the read already includes", () => {
    expect(heldFigure(1_300_000, 1459, [item(459)])).toBe(1_250_000);
    expect(heldFigure(1_250_000, 1458, [item(459)])).toBe(1_250_000);
    expect(heldFigure(1_335_000, 1500, [item(459), item(460, 350)])).toBe(1_250_000);
  });
});

describe("landingAnnouncement", () => {
  it("names one payment, or how many and the latest", () => {
    expect(landingAnnouncement([item(1)], item(1))).toBe(
      "Payment received: ₦500.00, confirmed on BNB Smart Chain Testnet.",
    );
    expect(landingAnnouncement([item(1), item(2, 100), item(3, 200)], item(3, 200))).toBe(
      "3 payments received, the latest ₦200.00, confirmed on BNB Smart Chain Testnet.",
    );
  });
});
