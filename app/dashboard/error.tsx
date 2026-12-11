"use client";

import { AlertIcon } from "../ui/icons";
import { SignOutButton } from "./sign-out-button";

// Shown if the merchant row can't be loaded (database unreachable, say).
export default function DashboardError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="dash dash--solo">
      <div className="dash__main">
        <div className="empty" role="alert">
          <AlertIcon className="ic empty__icon" />
          <h1 className="empty__title">Couldn&apos;t load your shop</h1>
          <p className="empty__text">
            The database didn&apos;t answer. Check your connection, then try again.
          </p>
          <div className="empty__actions">
            <button className="btn btn--ghost btn--sm" type="button" onClick={() => retry()}>
              Try again
            </button>
            <SignOutButton />
          </div>
        </div>
      </div>
    </main>
  );
}
