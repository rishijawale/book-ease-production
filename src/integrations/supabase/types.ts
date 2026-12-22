export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      billing_events: {
        Row: {
          cashfree_subscription_id: string | null
          cf_payment_id: string | null
          cf_subscription_id: string | null
          created_at: string
          event_key: string
          event_type: string
          id: string
          payment_id: string | null
          payload: Json
          processed_at: string
          result: Json | null
        }
        ComputedFields: never
        Insert: {
          cashfree_subscription_id?: string | null
          cf_payment_id?: string | null
          cf_subscription_id?: string | null
          created_at?: string
          event_key: string
          event_type: string
          id?: string
          payment_id?: string | null
          payload: Json
          processed_at?: string
          result?: Json | null
        }
        Update: {
          cashfree_subscription_id?: string | null
          cf_payment_id?: string | null
          cf_subscription_id?: string | null
          created_at?: string
          event_key?: string
          event_type?: string
          id?: string
          payment_id?: string | null
          payload?: Json
          processed_at?: string
          result?: Json | null
        }
        Relationships: []
      }
      billing_orders: {
        Row: {
          amount_paise: number
          cashfree_cf_subscription_id: string | null
          cashfree_session_id: string | null
          cashfree_subscription_id: string
          created_at: string
          id: string
          plan_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_paise: number
          cashfree_cf_subscription_id?: string | null
          cashfree_session_id?: string | null
          cashfree_subscription_id: string
          created_at?: string
          id?: string
          plan_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_paise?: number
          cashfree_cf_subscription_id?: string | null
          cashfree_session_id?: string | null
          cashfree_subscription_id?: string
          created_at?: string
          id?: string
          plan_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "billing_orders_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_services: {
        Row: {
          booking_id: string
          created_at: string
          duration_minutes: number
          id: string
          position: number
          price_inr: number
          service_id: string | null
          service_name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          created_at?: string
          duration_minutes: number
          id?: string
          position?: number
          price_inr: number
          service_id?: string | null
          service_name: string
          user_id: string
        }
        Update: {
          booking_id?: string
          created_at?: string
          duration_minutes?: number
          id?: string
          position?: number
          price_inr?: number
          service_id?: string | null
          service_name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_services_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_services_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          advance_paid: number
          amount: number
          booking_date: string
          booking_time: string | null
          client_email: string | null
          client_id: string | null
          client_name: string
          client_phone: string | null
          created_at: string
          duration_minutes: number
          id: string
          notes: string | null
          service_id: string | null
          service_name: string
          source: Database["public"]["Enums"]["booking_source"]
          status: Database["public"]["Enums"]["booking_status"]
          updated_at: string
          user_id: string
          venue: string | null
          whatsapp_message_opt_in_at: string | null
          whatsapp_messages_opt_in: boolean
          whatsapp_opt_in_at: string | null
          whatsapp_reminders_opt_in: boolean
          whatsapp_revision: number
        }
        ComputedFields: never
        Insert: {
          advance_paid?: number
          amount?: number
          booking_date: string
          booking_time?: string | null
          client_email?: string | null
          client_id?: string | null
          client_name: string
          client_phone?: string | null
          created_at?: string
          duration_minutes: number
          id?: string
          notes?: string | null
          service_id?: string | null
          service_name: string
          source?: Database["public"]["Enums"]["booking_source"]
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
          user_id: string
          venue?: string | null
          whatsapp_message_opt_in_at?: string | null
          whatsapp_messages_opt_in?: boolean
          whatsapp_opt_in_at?: string | null
          whatsapp_reminders_opt_in?: boolean
          whatsapp_revision?: number
        }
        Update: {
          advance_paid?: number
          amount?: number
          booking_date?: string
          booking_time?: string | null
          client_email?: string | null
          client_id?: string | null
          client_name?: string
          client_phone?: string | null
          created_at?: string
          duration_minutes?: number
          id?: string
          notes?: string | null
          service_id?: string | null
          service_name?: string
          source?: Database["public"]["Enums"]["booking_source"]
          status?: Database["public"]["Enums"]["booking_status"]
          updated_at?: string
          user_id?: string
          venue?: string | null
          whatsapp_message_opt_in_at?: string | null
          whatsapp_messages_opt_in?: boolean
          whatsapp_opt_in_at?: string | null
          whatsapp_reminders_opt_in?: boolean
          whatsapp_revision?: number
        }
        Relationships: [
          {
            foreignKeyName: "bookings_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          created_at: string
          email: string | null
          id: string
          is_favorite: boolean
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          is_favorite?: boolean
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          is_favorite?: boolean
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          booking_id: string | null
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["payment_kind"]
          method: string | null
          note: string | null
          paid_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          booking_id?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["payment_kind"]
          method?: string | null
          note?: string | null
          paid_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          booking_id?: string | null
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["payment_kind"]
          method?: string | null
          note?: string | null
          paid_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          active: boolean
          billing_interval: string
          cashfree_plan_name: string | null
          created_at: string
          currency: string
          description: string | null
          duration_days: number | null
          features: Json
          id: string
          interval_count: number
          name: string
          price_paise: number
          trial_days: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          billing_interval?: string
          cashfree_plan_name?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          duration_days?: number | null
          features?: Json
          id: string
          interval_count?: number
          name: string
          price_paise?: number
          trial_days?: number
        }
        Update: {
          active?: boolean
          billing_interval?: string
          cashfree_plan_name?: string | null
          created_at?: string
          currency?: string
          description?: string | null
          duration_days?: number | null
          features?: Json
          id?: string
          interval_count?: number
          name?: string
          price_paise?: number
          trial_days?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          address: string | null
          available_days: string[] | null
          bio: string | null
          business_name: string | null
          category: Database["public"]["Enums"]["artist_category"] | null
          city: string | null
          created_at: string
          id: string
          instagram: string | null
          onboarded: boolean
          owner_name: string | null
          phone: string | null
          profile_photo_url: string | null
          slug: string | null
          updated_at: string
          upi_id: string | null
          working_hours: Json | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          available_days?: string[] | null
          bio?: string | null
          business_name?: string | null
          category?: Database["public"]["Enums"]["artist_category"] | null
          city?: string | null
          created_at?: string
          id: string
          instagram?: string | null
          onboarded?: boolean
          owner_name?: string | null
          phone?: string | null
          profile_photo_url?: string | null
          slug?: string | null
          updated_at?: string
          upi_id?: string | null
          working_hours?: Json | null
        }
        Update: {
          address?: string | null
          available_days?: string[] | null
          bio?: string | null
          business_name?: string | null
          category?: Database["public"]["Enums"]["artist_category"] | null
          city?: string | null
          created_at?: string
          id?: string
          instagram?: string | null
          onboarded?: boolean
          owner_name?: string | null
          phone?: string | null
          profile_photo_url?: string | null
          slug?: string | null
          updated_at?: string
          upi_id?: string | null
          working_hours?: Json | null
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          activated_at: string | null
          cancel_at_period_end: boolean
          cancelled_at: string | null
          cashfree_cf_subscription_id: string | null
          cashfree_session_id: string | null
          cashfree_subscription_id: string | null
          cashfree_subscription_status: string | null
          charges_applied: number
          created_at: string
          current_period_end: string | null
          current_period_start: string | null
          id: string
          last_charge_payment_id: string | null
          last_payment_at: string | null
          last_payment_error: string | null
          last_payment_failure_at: string | null
          last_payment_id: string | null
          last_status_event_at: string | null
          next_charge_at: string | null
          plan_id: string | null
          status: string
          trial_ends_at: string
          trial_started_at: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activated_at?: string | null
          cancel_at_period_end?: boolean
          cancelled_at?: string | null
          cashfree_cf_subscription_id?: string | null
          cashfree_session_id?: string | null
          cashfree_subscription_id?: string | null
          cashfree_subscription_status?: string | null
          charges_applied?: number
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          last_charge_payment_id?: string | null
          last_payment_at?: string | null
          last_payment_error?: string | null
          last_payment_failure_at?: string | null
          last_payment_id?: string | null
          last_status_event_at?: string | null
          next_charge_at?: string | null
          plan_id?: string | null
          status?: string
          trial_ends_at?: string
          trial_started_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          activated_at?: string | null
          cancel_at_period_end?: boolean
          cancelled_at?: string | null
          cashfree_cf_subscription_id?: string | null
          cashfree_session_id?: string | null
          cashfree_subscription_id?: string | null
          cashfree_subscription_status?: string | null
          charges_applied?: number
          created_at?: string
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          last_charge_payment_id?: string | null
          last_payment_at?: string | null
          last_payment_error?: string | null
          last_payment_failure_at?: string | null
          last_payment_id?: string | null
          last_status_event_at?: string | null
          next_charge_at?: string | null
          plan_id?: string | null
          status?: string
          trial_ends_at?: string
          trial_started_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          active: boolean
          created_at: string
          description: string | null
          duration_minutes: number
          id: string
          image_url: string | null
          name: string
          price_inr: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          description?: string | null
          duration_minutes?: number
          id?: string
          image_url?: string | null
          name: string
          price_inr?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          description?: string | null
          duration_minutes?: number
          id?: string
          image_url?: string | null
          name?: string
          price_inr?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_message_requests: {
        Row: {
          booking_id: string
          created_at: string
          error_code: string | null
          id: string
          kind: string
          provider_message_id: string | null
          recipient_phone: string
          request_key: string
          send_token: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          booking_id: string
          created_at?: string
          error_code?: string | null
          id?: string
          kind: string
          provider_message_id?: string | null
          recipient_phone: string
          request_key: string
          send_token?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          booking_id?: string
          created_at?: string
          error_code?: string | null
          id?: string
          kind?: string
          provider_message_id?: string | null
          recipient_phone?: string
          request_key?: string
          send_token?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_message_requests_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_reminder_jobs: {
        Row: {
          appointment_at: string
          attempts: number
          booking_id: string
          booking_revision: number
          claim_token: string | null
          due_at: string
          error_code: string | null
          id: string
          lease_until: string | null
          next_attempt_at: string
          offset_hours: number
          provider_message_id: string | null
          recipient_phone: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          appointment_at: string
          attempts?: number
          booking_id: string
          booking_revision: number
          claim_token?: string | null
          due_at: string
          error_code?: string | null
          id?: string
          lease_until?: string | null
          next_attempt_at?: string
          offset_hours: number
          provider_message_id?: string | null
          recipient_phone?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          appointment_at?: string
          attempts?: number
          booking_id?: string
          booking_revision?: number
          claim_token?: string | null
          due_at?: string
          error_code?: string | null
          id?: string
          lease_until?: string | null
          next_attempt_at?: string
          offset_hours?: number
          provider_message_id?: string | null
          recipient_phone?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_reminder_jobs_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_reminder_settings: {
        Row: {
          enabled: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          enabled?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_suppressions: {
        Row: {
          opted_out_at: string
          phone: string
        }
        ComputedFields: never
        Insert: {
          opted_out_at?: string
          phone: string
        }
        Update: {
          opted_out_at?: string
          phone?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_whatsapp_reminders: {
        Args: { p_limit?: number }
        Returns: {
          job_id: string
          token: string
        }[]
      }
      create_public_booking: {
        Args: {
          p_client_email?: string
          p_client_name: string
          p_client_phone: string
          p_date: string
          p_notes?: string
          p_service_id: string
          p_slug: string
          p_time: string
          p_venue?: string
        }
        Returns: string
      }
      create_public_booking_for_services: {
        Args: {
          p_client_email?: string
          p_client_name: string
          p_client_phone: string
          p_date: string
          p_notes?: string
          p_service_ids: string[]
          p_slug: string
          p_time: string
          p_venue?: string
        }
        Returns: Json
      }
      create_public_booking_for_services_with_reminders: {
        Args: {
          p_client_email?: string
          p_client_name: string
          p_client_phone: string
          p_date: string
          p_notes?: string
          p_service_ids: string[]
          p_slug: string
          p_time: string
          p_venue?: string
          p_whatsapp_opt_in?: boolean
        }
        Returns: Json
      }
      create_public_booking_with_reminders: {
        Args: {
          p_client_email?: string
          p_client_name: string
          p_client_phone: string
          p_date: string
          p_notes?: string
          p_service_id: string
          p_slug: string
          p_time: string
          p_venue?: string
          p_whatsapp_opt_in?: boolean
        }
        Returns: string
      }
      finish_booking_whatsapp_message: {
        Args: {
          p_error_code?: string
          p_id: string
          p_message_id?: string
          p_outcome: string
          p_token: string
        }
        Returns: undefined
      }
      finish_whatsapp_reminder: {
        Args: {
          p_error_code?: string
          p_id: string
          p_message_id?: string
          p_outcome: string
          p_token: string
        }
        Returns: undefined
      }
      get_available_booking_slots: {
        Args: { p_date: string; p_service_id: string; p_slug: string }
        Returns: {
          slot_time: string
        }[]
      }
      get_available_booking_slots_for_services: {
        Args: { p_date: string; p_service_ids: string[]; p_slug: string }
        Returns: {
          slot_time: string
        }[]
      }
      get_my_entitlements: {
        Args: Record<string, never>
        Returns: Json
      }
      get_public_artist_profile: {
        Args: { p_slug: string }
        Returns: {
          bio: string
          business_name: string
          city: string
          id: string
          instagram: string
          onboarded: boolean
          owner_name: string
          profile_photo_url: string
          slug: string
          upi_id: string
        }[]
      }
      get_public_booking_page_status: {
        Args: { p_slug: string }
        Returns: Json
      }
      prepare_booking_whatsapp_message: {
        Args: { p_booking_id: string; p_kind: string; p_request_key: string }
        Returns: {
          advance_paid: number
          amount: number
          appointment_date: string
          appointment_time: string
          business_name: string
          client_name: string
          phone: string
          request_id: string
          send_status: string
          send_token: string
          service_name: string
          should_send: boolean
          upi_id: string
        }[]
      }
      prepare_whatsapp_reminder: {
        Args: { p_id: string; p_token: string }
        Returns: {
          appointment_at: string
          business_name: string
          client_name: string
          job_id: string
          phone: string
          service_name: string
        }[]
      }
      record_booking_whatsapp_delivery: {
        Args: {
          p_error_code?: string
          p_message_id: string
          p_phone: string
          p_request_id?: string
          p_status: string
        }
        Returns: undefined
      }
      record_whatsapp_delivery: {
        Args: {
          p_error_code?: string
          p_job_id?: string
          p_message_id: string
          p_phone: string
          p_status: string
        }
        Returns: undefined
      }
      set_booking_services: {
        Args: { p_booking_id: string; p_service_ids: string[] }
        Returns: undefined
      }
      set_whatsapp_reminders: {
        Args: { p_enabled: boolean }
        Returns: undefined
      }
      suppress_whatsapp_recipient: {
        Args: { p_phone: string }
        Returns: undefined
      }
      sync_booking_whatsapp_reminders: {
        Args: { p_booking_id: string }
        Returns: undefined
      }
    }
    Enums: {
      artist_category: "makeup" | "mehendi" | "both"
      booking_source: "manual" | "online"
      booking_status: "pending" | "confirmed" | "completed" | "cancelled"
      payment_kind: "advance" | "remaining" | "refund"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      artist_category: ["makeup", "mehendi", "both"],
      booking_source: ["manual", "online"],
      booking_status: ["pending", "confirmed", "completed", "cancelled"],
      payment_kind: ["advance", "remaining", "refund"],
    },
  },
} as const

