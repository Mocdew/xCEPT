/**
 * Database types for the tables in supabase/migrations, written by hand in the
 * shape `supabase gen types typescript` produces. Keep in step with the SQL.
 */

export type PaymentStatus = "pending" | "confirmed" | "failed";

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
        };
        Update: {
          status?: PaymentStatus;
          tx_hash?: string | null;
          block_number?: number | null;
          confirmed_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payments_merchant_id_fkey";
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
        Returns: { id: string; name: string }[];
      };
    };
    Enums: Record<never, never>;
    CompositeTypes: Record<never, never>;
  };
};

export type MerchantRow = Database["public"]["Tables"]["merchants"]["Row"];
