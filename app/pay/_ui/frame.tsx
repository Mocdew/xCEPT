import type { ReactNode } from "react";

import { AlertIcon, BackIcon, BrandMark, CheckIcon, ScanIcon, WalletIcon } from "../../ui/icons";

/**
 * The customer's phone column. Full-bleed on a phone; on a wider screen a
 * phone-width card on the soft radial ground (see .cust in globals.css).
 */
export function CustomerFrame({ children }: { children: ReactNode }) {
  return (
    <main className="cust">
      <div className="capp">{children}</div>
    </main>
  );
}

/** The bar at the top of a customer screen: the brand, with an optional back button. */
export function CustomerBar({ onBack, backLabel }: { onBack?: () => void; backLabel?: string }) {
  return (
    <div className="cbar">
      {onBack ? (
        <button className="iconbtn" type="button" onClick={onBack} aria-label={backLabel}>
          <BackIcon />
        </button>
      ) : null}
      <span className="brand brand--sm">
        <BrandMark className="brand__mark" />
        <span>xCEPT</span>
      </span>
      {onBack ? <span className="cbar__spacer" aria-hidden="true" /> : null}
    </div>
  );
}

const NOTICE_ICONS = { scan: ScanIcon, wallet: WalletIcon, alert: AlertIcon, check: CheckIcon } as const;

/**
 * A whole-screen message: the concept's "Demo wallet empty" layout, reused for
 * every state where there is nothing to pay or show.
 */
export function NoticeScreen({
  icon,
  title,
  children,
  actions,
  tone = "warn",
}: {
  icon: keyof typeof NOTICE_ICONS;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  tone?: "warn" | "quiet";
}) {
  const Icon = NOTICE_ICONS[icon];
  return (
    <div className="cscreen fail" data-tone={tone}>
      <Icon className="ic fail__icon" />
      <h1 className="cscreen__title" tabIndex={-1}>
        {title}
      </h1>
      <div className="fail__text">{children}</div>
      {actions ? <div className="fail__actions">{actions}</div> : null}
    </div>
  );
}

/** Placeholder while the merchant is looked up. */
export function PaySkeleton() {
  return (
    <CustomerFrame>
      <div className="cscreen pay" aria-busy="true" aria-label="Loading the shop">
        <CustomerBar />
        <div className="payee">
          <span className="payee__avatar skel" aria-hidden="true" />
          <div className="payee__text">
            <span className="skel skel--title" aria-hidden="true" />
          </div>
        </div>
      </div>
    </CustomerFrame>
  );
}
