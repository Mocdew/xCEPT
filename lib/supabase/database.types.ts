/**
 * Database types for the tables in supabase/migrations, written by hand in the
 * shape `supabase gen types typescript` produces. Keep in step with the SQL.
 */

export type PaymentStatus = "pending" | "confirmed" | "failed";
export type ChargeStatus = "open" | "paid" | "underpaid" | "overpaid" | "expired";
/** How a payment met its charge, when not exactly (null: exactly, or no charge). */
export type ChargeNote = "underpaid" | "overpaid" | "duplicate" | "late";

export type Database = {
  public: {
    Tables: {
      merchants: {
        Row: {
          id: string;
          owner: string;
          name: string;
          area: string | null;
          wallet_address: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          owner: string;
          name: string;
          area?: string | null;
          wallet_address?: string | null;
          created_at?: string;
        };
        // Signed-in merchants may only update these three columns (column grants).
        Update: {
          name?: string;
          area?: string | null;
          wallet_address?: string | null;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          number: number;
          merchant_id: string;
          amount_kobo: number;
          status: PaymentStatus;
          tx_hash: string | null;
          block_number: number | null;
          idempotency_key: string;
          created_at: string;
          confirmed_at: string | null;
          charge_id: string | null;
          reference: string | null;
          charge_note: ChargeNote | null;
        };
        Insert: {
          id?: string;
          merchant_id: string;
          amount_kobo: number;
          status?: PaymentStatus;
          tx_hash?: string | null;
          block_number?: number | null;
          idempotency_key: string;
          created_at?: string;
          confirmed_at?: string | null;
          charge_id?: string | null;
          reference?: string | null;
          charge_note?: ChargeNote | null;
        };
        Update: {
          status?: PaymentStatus;
          tx_hash?: string | null;
          block_number?: number | null;
          confirmed_at?: string | null;
          charge_id?: string | null;
          reference?: string | null;
          charge_note?: ChargeNote | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_merchant_id_fkey";
            columns: ["merchant_id"];
            isOneToOne: false;
            referencedRelation: "merchants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "payments_charge_id_fkey";
            columns: ["charge_id"];
            isOneToOne: false;
            referencedRelation: "charges";
            referencedColumns: ["id"];
          },
        ];
      };
      charges: {
        Row: {
          id: string;
          merchant_id: string;
          reference: string;
          amount_kobo: number;
          amount_units: number;
          status: ChargeStatus;
          created_at: string;
          expires_at: string;
          paid_at: string | null;
        };
        Insert: {
          id?: string;
          merchant_id: string;
          reference: string;
          amount_kobo: number;
          amount_units: number;
          status?: ChargeStatus;
          created_at?: string;
          expires_at: string;
          paid_at?: string | null;
        };
        Update: {
          status?: ChargeStatus;
          paid_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "charges_merchant_id_fkey";
            columns: ["merchant_id"];
            isOneToOne: false;
            referencedRelation: "merchants";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: Record<never, never>;
    Functions: {
      get_public_merchant: {
        Args: { merchant_id: string };
        Returns: { id: string; name: string; area: string | null; has_wallet: boolean }[];
      };
      get_public_receipt: {
        Args: { payment_id: string };
        Returns: {
          id: string;
          number: number;
          merchant_id: string;
          merchant_name: string;
          amount_kobo: number;
          tx_hash: string;
          block_number: number;
          created_at: string;
          confirmed_at: string;
        }[];
      };
      acquire_payer_lock: {
        Args: { holder: string; ttl_seconds: number };
        Returns: boolean;
      };
      release_payer_lock: {
        Args: { holder: string };
        Returns: undefined;
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};

export type MerchantRow = Database["public"]["Tables"]["merchants"]["Row"];
export type PaymentRecord = Database["public"]["Tables"]["payments"]["Row"];
export type ChargeRecord = Database["public"]["Tables"]["charges"]["Row"];
