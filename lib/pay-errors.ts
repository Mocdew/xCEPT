/**
 * Every way `POST /api/pay` can stop, with its HTTP status and a plain message.
 * Shared by the route (which sends `{ code, error }`) and the pay screen (which
 * picks a state from `code`). No secrets or request data ever go in here.
 */
export const PAY_ERRORS = {
  INVALID_REQUEST: { status: 400, message: "That request isn't a payment we can read" },
  RATE_LIMITED: { status: 429, message: "Too many payments from here, wait a minute" },
  RATE_LIMIT_UNAVAILABLE: { status: 503, message: "Payments are paused for a moment, try again" },
  WRONG_PIN: { status: 403, message: "That's not the demo PIN" },
  OVER_CAP: { status: 422, message: "Over the cap for one payment" },
  UNKNOWN_MERCHANT: { status: 404, message: "Unknown merchant" },
  NO_WALLET: { status: 409, message: "This merchant hasn't connected a wallet yet" },
  DEMO_WALLET_EMPTY: { status: 503, message: "Demo wallet empty" },
  KEY_REUSED: { status: 422, message: "That payment key was used for a different payment" },
  IN_PROGRESS: { status: 409, message: "This payment is already going through" },
  BUSY: { status: 503, message: "Another payment is sending, try again in a moment" },
  TX_FAILED: { status: 502, message: "Transfer not sent" },
  NOT_CONFIRMED: { status: 504, message: "Transfer not confirmed yet" },
  NOT_A_PAYMENT: { status: 422, message: "That transaction didn't send test cNGN to this shop" },
  CHAIN_UNAVAILABLE: { status: 502, message: "Could not reach BSC Testnet, try again" },
  DB_UNAVAILABLE: { status: 502, message: "Could not reach the database, try again" },
  MISCONFIGURED: { status: 500, message: "Server is misconfigured" },
} as const satisfies Record<string, { status: number; message: string }>;

export type PayErrorCode = keyof typeof PAY_ERRORS;

export function isPayErrorCode(value: unknown): value is PayErrorCode {
  return typeof value === "string" && Object.hasOwn(PAY_ERRORS, value);
}

/** The JSON body of a failed payment. `hash` and `explorer` only once something was sent. */
export type PayErrorBody = {
  code: PayErrorCode;
  error: string;
  paymentId?: string;
  hash?: string;
  explorer?: string;
};

/** The JSON body of a confirmed payment. */
export type PaySuccessBody = { paymentId: string; hash: string; explorer: string };

/**
 * One line of the progress stream (`Accept: application/x-ndjson`).
 * `accepted` means the PIN, cap, merchant and demo wallet all checked out and
 * the payment is recorded; `sent` that the transfer is broadcast; the stream
 * ends with exactly one `confirmed` or `error`. Success is only ever `confirmed`.
 */
export type PayEvent =
  | { type: "accepted"; paymentId: string }
  | { type: "sent"; paymentId: string; hash: string; explorer: string }
  | ({ type: "confirmed"; blockNumber: string; confirmedIn: string | null } & PaySuccessBody)
  | ({ type: "error" } & PayErrorBody);

export const NDJSON = "application/x-ndjson";
