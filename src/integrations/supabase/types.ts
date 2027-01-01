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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      admin_audit_log: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          details: NonNullable<Json>
          id: string
          target_post_id: string | null
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_post_id?: string | null
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          details?: NonNullable<Json>
          id?: string
          target_post_id?: string | null
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admin_audit_log_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      admin_permissions: {
        Row: {
          granted_at: string
          granted_by: string | null
          permission: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          granted_at?: string
          granted_by?: string | null
          permission: string
          user_id: string
        }
        Update: {
          granted_at?: string
          granted_by?: string | null
          permission?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admin_permissions_granted_by_fkey"
            columns: ["granted_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admin_permissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_creations: {
        Row: {
          created_at: string
          id: string
          kind: string
          media_path: string | null
          mime_type: string | null
          prompt: string
          text_result: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          media_path?: string | null
          mime_type?: string | null
          prompt: string
          text_result?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          media_path?: string | null
          mime_type?: string | null
          prompt?: string
          text_result?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_creations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_provider_checks: {
        Row: {
          checked_at: string
          details: NonNullable<Json>
          ok: boolean
          provider: string
          summary: string
        }
        ComputedFields: never
        Insert: {
          checked_at?: string
          details?: NonNullable<Json>
          ok: boolean
          provider: string
          summary: string
        }
        Update: {
          checked_at?: string
          details?: NonNullable<Json>
          ok?: boolean
          provider?: string
          summary?: string
        }
        Relationships: []
      }
      ai_provider_events: {
        Row: {
          capability: string
          created_at: string
          duration_ms: number | null
          id: number
          message: string | null
          ok: boolean
          provider: string
        }
        ComputedFields: never
        Insert: {
          capability: string
          created_at?: string
          duration_ms?: number | null
          id?: never
          message?: string | null
          ok: boolean
          provider: string
        }
        Update: {
          capability?: string
          created_at?: string
          duration_ms?: number | null
          id?: never
          message?: string | null
          ok?: boolean
          provider?: string
        }
        Relationships: []
      }
      ai_provider_settings: {
        Row: {
          enabled: boolean
          provider: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          provider: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          provider?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ai_routing: {
        Row: {
          capability: string
          provider_order: string[]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          capability: string
          provider_order: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          capability?: string
          provider_order?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      ai_templates: {
        Row: {
          category: string
          cover_url: string | null
          created_at: string
          created_by: string | null
          credit_cost: number
          description: string
          fields: NonNullable<Json>
          id: string
          input_kind: string
          is_published: boolean
          kind: string
          prompt_template: string
          settings: NonNullable<Json>
          slug: string
          subcategory: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          credit_cost: number
          description: string
          fields?: NonNullable<Json>
          id?: string
          input_kind?: string
          is_published?: boolean
          kind: string
          prompt_template: string
          settings?: NonNullable<Json>
          slug: string
          subcategory: string
          title: string
          updated_at?: string
        }
        Update: {
          category?: string
          cover_url?: string | null
          created_at?: string
          created_by?: string | null
          credit_cost?: number
          description?: string
          fields?: NonNullable<Json>
          id?: string
          input_kind?: string
          is_published?: boolean
          kind?: string
          prompt_template?: string
          settings?: NonNullable<Json>
          slug?: string
          subcategory?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_templates_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_conversations: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_conversations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_messages: {
        Row: {
          attachment_name: string | null
          content: string
          conversation_id: string
          created_at: string
          id: number
          provider: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attachment_name?: string | null
          content: string
          conversation_id: string
          created_at?: string
          id?: never
          provider?: string | null
          role: string
          user_id: string
        }
        Update: {
          attachment_name?: string | null
          content?: string
          conversation_id?: string
          created_at?: string
          id?: never
          provider?: string | null
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "assistant_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assistant_messages_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      assistant_settings: {
        Row: {
          daily_limit: number
          enabled: boolean
          hourly_limit: number
          id: boolean
          model_tier: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          daily_limit?: number
          enabled?: boolean
          hourly_limit?: number
          id?: boolean
          model_tier?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          daily_limit?: number
          enabled?: boolean
          hourly_limit?: number
          id?: boolean
          model_tier?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      assistant_usage: {
        Row: {
          chars_in: number
          chars_out: number
          created_at: string
          id: number
          kind: string
          ok: boolean | null
          provider: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          chars_in?: number
          chars_out?: number
          created_at?: string
          id?: never
          kind: string
          ok?: boolean | null
          provider?: string | null
          user_id: string
        }
        Update: {
          chars_in?: number
          chars_out?: number
          created_at?: string
          id?: never
          kind?: string
          ok?: boolean | null
          provider?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "assistant_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      audience_visit_days: {
        Row: {
          day: string
          visitor_id: string
          visits: number
        }
        ComputedFields: never
        Insert: {
          day: string
          visitor_id: string
          visits?: number
        }
        Update: {
          day?: string
          visitor_id?: string
          visits?: number
        }
        Relationships: [
          {
            foreignKeyName: "audience_visit_days_visitor_id_fkey"
            columns: ["visitor_id"]
            isOneToOne: false
            referencedRelation: "audience_visitors"
            referencedColumns: ["id"]
          },
        ]
      }
      audience_visitors: {
        Row: {
          country_code: string | null
          device: string | null
          first_seen_at: string
          id: string
          key_hash: string | null
          label: number
          last_seen_at: string
          user_id: string | null
          visits: number
        }
        ComputedFields: never
        Insert: {
          country_code?: string | null
          device?: string | null
          first_seen_at?: string
          id?: string
          key_hash?: string | null
          label?: number
          last_seen_at?: string
          user_id?: string | null
          visits?: number
        }
        Update: {
          country_code?: string | null
          device?: string | null
          first_seen_at?: string
          id?: string
          key_hash?: string | null
          label?: number
          last_seen_at?: string
          user_id?: string | null
          visits?: number
        }
        Relationships: [
          {
            foreignKeyName: "audience_visitors_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      biometric_consents: {
        Row: {
          granted_at: string
          kind: string
          user_id: string
          version: string
          withdrawn_at: string | null
        }
        ComputedFields: never
        Insert: {
          granted_at?: string
          kind: string
          user_id: string
          version: string
          withdrawn_at?: string | null
        }
        Update: {
          granted_at?: string
          kind?: string
          user_id?: string
          version?: string
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "biometric_consents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      blocks: {
        Row: {
          blocked_id: string
          blocker_id: string
          created_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_id: string
          blocker_id: string
          created_at?: string
        }
        Update: {
          blocked_id?: string
          blocker_id?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "blocks_blocked_id_fkey"
            columns: ["blocked_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "blocks_blocker_id_fkey"
            columns: ["blocker_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      boost_audiences: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          id: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          config: NonNullable<Json>
          created_at?: string
          id?: string
          name: string
          user_id: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "boost_audiences_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      boost_campaigns: {
        Row: {
          amount_minor: number
          audience_country: string | null
          checkout_url: string | null
          config: NonNullable<Json>
          countries: string[]
          created_at: string
          currency: string
          days: number
          ends_at: string | null
          exponent: number
          external_reference: string | null
          id: string
          paid_at: string | null
          paused_at: string | null
          post_id: string
          provider: string
          request_id: string
          scheduled_start: string | null
          session_id: string | null
          starts_at: string | null
          status: string
          stopped_at: string | null
          test: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          audience_country?: string | null
          checkout_url?: string | null
          config?: NonNullable<Json>
          countries?: string[]
          created_at?: string
          currency: string
          days: number
          ends_at?: string | null
          exponent?: number
          external_reference?: string | null
          id?: string
          paid_at?: string | null
          paused_at?: string | null
          post_id: string
          provider: string
          request_id: string
          scheduled_start?: string | null
          session_id?: string | null
          starts_at?: string | null
          status?: string
          stopped_at?: string | null
          test: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_minor?: number
          audience_country?: string | null
          checkout_url?: string | null
          config?: NonNullable<Json>
          countries?: string[]
          created_at?: string
          currency?: string
          days?: number
          ends_at?: string | null
          exponent?: number
          external_reference?: string | null
          id?: string
          paid_at?: string | null
          paused_at?: string | null
          post_id?: string
          provider?: string
          request_id?: string
          scheduled_start?: string | null
          session_id?: string | null
          starts_at?: string | null
          status?: string
          stopped_at?: string | null
          test?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "boost_campaigns_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "boost_campaigns_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      boost_settings: {
        Row: {
          cpm_minor: number
          currency: string
          id: boolean
          max_days: number
          max_minor: number
          min_minor: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          cpm_minor?: number
          currency?: string
          id?: boolean
          max_days?: number
          max_minor?: number
          min_minor?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          cpm_minor?: number
          currency?: string
          id?: boolean
          max_days?: number
          max_minor?: number
          min_minor?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      coin_channels: {
        Row: {
          channel: string
          country: string
          created_at: string
          currency: string
          enabled: boolean
          id: string
          name: string
          provider: string
          updated_at: string
          verification_reference: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          channel: string
          country: string
          created_at?: string
          currency: string
          enabled?: boolean
          id?: string
          name: string
          provider: string
          updated_at?: string
          verification_reference?: string | null
          verified_at?: string | null
        }
        Update: {
          channel?: string
          country?: string
          created_at?: string
          currency?: string
          enabled?: boolean
          id?: string
          name?: string
          provider?: string
          updated_at?: string
          verification_reference?: string | null
          verified_at?: string | null
        }
        Relationships: []
      }
      coin_ledger: {
        Row: {
          amount: number
          created_at: string
          gift_id: string | null
          id: string
          kind: string
          order_id: string | null
          recipient_id: string | null
          reference: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          gift_id?: string | null
          id?: string
          kind: string
          order_id?: string | null
          recipient_id?: string | null
          reference: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          gift_id?: string | null
          id?: string
          kind?: string
          order_id?: string | null
          recipient_id?: string | null
          reference?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coin_ledger_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "coin_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      coin_net_verifications: {
        Row: {
          created_at: string
          currency: string
          exponent: number
          external_reference: string
          fee_minor: number
          gross_minor: number
          id: string
          net_minor: number
          order_id: string
          provider: string
          receipt_id: string
          verification_reference: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          currency: string
          exponent: number
          external_reference: string
          fee_minor: number
          gross_minor: number
          id?: string
          net_minor: number
          order_id: string
          provider: string
          receipt_id: string
          verification_reference: string
        }
        Update: {
          created_at?: string
          currency?: string
          exponent?: number
          external_reference?: string
          fee_minor?: number
          gross_minor?: number
          id?: string
          net_minor?: number
          order_id?: string
          provider?: string
          receipt_id?: string
          verification_reference?: string
        }
        Relationships: [
          {
            foreignKeyName: "coin_net_verifications_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "coin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coin_net_verifications_receipt_id_fkey"
            columns: ["receipt_id"]
            isOneToOne: true
            referencedRelation: "coin_receipts"
            referencedColumns: ["id"]
          },
        ]
      }
      coin_order_events: {
        Row: {
          created_at: string
          id: string
          order_id: string
          previous_status: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          order_id: string
          previous_status?: string | null
          status: string
        }
        Update: {
          created_at?: string
          id?: string
          order_id?: string
          previous_status?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "coin_order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "coin_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      coin_orders: {
        Row: {
          amount_minor: number
          bonus: number
          channel: string
          channel_id: string
          checkout_url: string | null
          coins: number
          country: string
          created_at: string
          currency: string
          exponent: number
          external_reference: string | null
          id: string
          pack_name: string
          price_id: string
          provider: string
          request_id: string
          status: string
          transaction_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          bonus: number
          channel: string
          channel_id: string
          checkout_url?: string | null
          coins: number
          country: string
          created_at?: string
          currency: string
          exponent: number
          external_reference?: string | null
          id?: string
          pack_name: string
          price_id: string
          provider: string
          request_id: string
          status?: string
          transaction_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_minor?: number
          bonus?: number
          channel?: string
          channel_id?: string
          checkout_url?: string | null
          coins?: number
          country?: string
          created_at?: string
          currency?: string
          exponent?: number
          external_reference?: string | null
          id?: string
          pack_name?: string
          price_id?: string
          provider?: string
          request_id?: string
          status?: string
          transaction_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "coin_orders_channel_id_fkey"
            columns: ["channel_id"]
            isOneToOne: false
            referencedRelation: "coin_channels"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "coin_orders_price_id_fkey"
            columns: ["price_id"]
            isOneToOne: false
            referencedRelation: "coin_prices"
            referencedColumns: ["id"]
          },
        ]
      }
      coin_packs: {
        Row: {
          active: boolean
          bonus: number
          coins: number
          created_at: string
          id: string
          name: string
          popular: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          bonus?: number
          coins: number
          created_at?: string
          id?: string
          name: string
          popular?: boolean
          updated_at?: string
        }
        Update: {
          active?: boolean
          bonus?: number
          coins?: number
          created_at?: string
          id?: string
          name?: string
          popular?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      coin_prices: {
        Row: {
          active: boolean
          amount_minor: number
          country: string
          created_at: string
          currency: string
          exponent: number
          google_product_id: string | null
          id: string
          pack_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          amount_minor: number
          country: string
          created_at?: string
          currency: string
          exponent?: number
          google_product_id?: string | null
          id?: string
          pack_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          amount_minor?: number
          country?: string
          created_at?: string
          currency?: string
          exponent?: number
          google_product_id?: string | null
          id?: string
          pack_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coin_prices_pack_id_fkey"
            columns: ["pack_id"]
            isOneToOne: false
            referencedRelation: "coin_packs"
            referencedColumns: ["id"]
          },
        ]
      }
      coin_receipts: {
        Row: {
          amount_minor: number
          currency: string
          event_id: string
          external_reference: string
          id: string
          order_id: string
          provider: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          currency: string
          event_id: string
          external_reference: string
          id?: string
          order_id: string
          provider: string
          verified_at?: string
        }
        Update: {
          amount_minor?: number
          currency?: string
          event_id?: string
          external_reference?: string
          id?: string
          order_id?: string
          provider?: string
          verified_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coin_receipts_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "coin_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      coin_refunds: {
        Row: {
          coins: number
          created_at: string
          event_id: string
          external_reference: string
          id: string
          order_id: string
          provider: string
          reason: string
          source: string
          user_id: string
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          coins: number
          created_at?: string
          event_id: string
          external_reference: string
          id?: string
          order_id: string
          provider: string
          reason?: string
          source?: string
          user_id: string
          voided_at?: string | null
        }
        Update: {
          coins?: number
          created_at?: string
          event_id?: string
          external_reference?: string
          id?: string
          order_id?: string
          provider?: string
          reason?: string
          source?: string
          user_id?: string
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "coin_refunds_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: true
            referencedRelation: "coin_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      communication_push_devices: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          label: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          label?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          label?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "communication_push_devices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      content_reports: {
        Row: {
          created_at: string
          details: string | null
          group_id: string | null
          group_name: string | null
          handled_at: string | null
          handled_by: string | null
          id: string
          post_id: string | null
          post_title: string | null
          reason: string
          reporter_id: string
          resolution_note: string | null
          status: string
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string | null
          group_id?: string | null
          group_name?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          post_id?: string | null
          post_title?: string | null
          reason: string
          reporter_id: string
          resolution_note?: string | null
          status?: string
          target_user_id?: string | null
        }
        Update: {
          created_at?: string
          details?: string | null
          group_id?: string | null
          group_name?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          post_id?: string | null
          post_title?: string | null
          reason?: string
          reporter_id?: string
          resolution_note?: string | null
          status?: string
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_reports_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_reports_handled_by_fkey"
            columns: ["handled_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_reports_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_reports_target_user_id_fkey"
            columns: ["target_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      creator_rules: {
        Row: {
          active_days: number
          id: boolean
          min_age: number
          post_views: number
          tier1_followers: number
          tier2_followers: number
          updated_at: string
          verified_tiers: string[]
          video_views: number
        }
        ComputedFields: never
        Insert: {
          active_days: number
          id?: boolean
          min_age: number
          post_views: number
          tier1_followers: number
          tier2_followers: number
          updated_at?: string
          verified_tiers: string[]
          video_views: number
        }
        Update: {
          active_days?: number
          id?: boolean
          min_age?: number
          post_views?: number
          tier1_followers?: number
          tier2_followers?: number
          updated_at?: string
          verified_tiers?: string[]
          video_views?: number
        }
        Relationships: []
      }
      creator_source_states: {
        Row: {
          reason: string
          source: string
          status: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          reason?: string
          source: string
          status: string
          updated_at?: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          reason?: string
          source?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "creator_source_states_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_transactions: {
        Row: {
          amount: number
          created_at: string
          id: string
          reason: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          id?: string
          reason: string
          user_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          reason?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      direct_conversations: {
        Row: {
          created_at: string
          high_read_at: string | null
          id: string
          low_read_at: string | null
          user_high: string
          user_low: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          high_read_at?: string | null
          id?: string
          low_read_at?: string | null
          user_high: string
          user_low: string
        }
        Update: {
          created_at?: string
          high_read_at?: string | null
          id?: string
          low_read_at?: string | null
          user_high?: string
          user_low?: string
        }
        Relationships: [
          {
            foreignKeyName: "direct_conversations_user_high_fkey"
            columns: ["user_high"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "direct_conversations_user_low_fkey"
            columns: ["user_low"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      direct_messages: {
        Row: {
          body: string
          conversation_id: string
          created_at: string
          id: string
          post_id: string | null
          sender_id: string
          voice_duration: number | null
          voice_mime: string | null
          voice_path: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          conversation_id: string
          created_at?: string
          id?: string
          post_id?: string | null
          sender_id: string
          voice_duration?: number | null
          voice_mime?: string | null
          voice_path?: string | null
        }
        Update: {
          body?: string
          conversation_id?: string
          created_at?: string
          id?: string
          post_id?: string | null
          sender_id?: string
          voice_duration?: number | null
          voice_mime?: string | null
          voice_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "direct_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "direct_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "direct_messages_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "direct_messages_sender_id_fkey"
            columns: ["sender_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      follows: {
        Row: {
          created_at: string
          follower_id: string
          following_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          follower_id: string
          following_id: string
        }
        Update: {
          created_at?: string
          follower_id?: string
          following_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "follows_following_id_fkey"
            columns: ["following_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_catalogue: {
        Row: {
          active: boolean
          animation: string
          animation_path: string | null
          available: boolean
          category: string
          created_at: string
          description: string
          id: string
          image_path: string
          name: string
          popular: boolean
          position: number
          price_coins: number
          rarity: string
          scene: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          animation?: string
          animation_path?: string | null
          available?: boolean
          category: string
          created_at?: string
          description?: string
          id?: string
          image_path: string
          name: string
          popular?: boolean
          position?: number
          price_coins: number
          rarity?: string
          scene?: string
          slug: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          animation?: string
          animation_path?: string | null
          available?: boolean
          category?: string
          created_at?: string
          description?: string
          id?: string
          image_path?: string
          name?: string
          popular?: boolean
          position?: number
          price_coins?: number
          rarity?: string
          scene?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      gift_earnings: {
        Row: {
          coins_allocated: number
          created_at: string
          creator_minor: number
          currency: string
          exponent: number
          id: string
          net_minor: number
          net_verification_id: string
          order_id: string
          panu_minor: number
          recipient_id: string
          send_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          coins_allocated: number
          created_at?: string
          creator_minor: number
          currency: string
          exponent: number
          id?: string
          net_minor: number
          net_verification_id: string
          order_id: string
          panu_minor: number
          recipient_id: string
          send_id: string
          status?: string
        }
        Update: {
          coins_allocated?: number
          created_at?: string
          creator_minor?: number
          currency?: string
          exponent?: number
          id?: string
          net_minor?: number
          net_verification_id?: string
          order_id?: string
          panu_minor?: number
          recipient_id?: string
          send_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_earnings_net_verification_id_fkey"
            columns: ["net_verification_id"]
            isOneToOne: false
            referencedRelation: "coin_net_verifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_earnings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "coin_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gift_earnings_send_id_fkey"
            columns: ["send_id"]
            isOneToOne: false
            referencedRelation: "gift_sends"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_revenue_config: {
        Row: {
          calculation_basis: string
          creator_percent: number
          panu_percent: number
          singleton: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          calculation_basis?: string
          creator_percent?: number
          panu_percent?: number
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          calculation_basis?: string
          creator_percent?: number
          panu_percent?: number
          singleton?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      gift_send_holds: {
        Row: {
          placed_at: string
          placed_by: string
          reason: string
          release_note: string
          released_at: string | null
          released_by: string | null
          send_id: string
        }
        ComputedFields: never
        Insert: {
          placed_at?: string
          placed_by: string
          reason: string
          release_note?: string
          released_at?: string | null
          released_by?: string | null
          send_id: string
        }
        Update: {
          placed_at?: string
          placed_by?: string
          reason?: string
          release_note?: string
          released_at?: string | null
          released_by?: string | null
          send_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_send_holds_send_id_fkey"
            columns: ["send_id"]
            isOneToOne: true
            referencedRelation: "gift_sends"
            referencedColumns: ["id"]
          },
        ]
      }
      gift_sends: {
        Row: {
          animation: string
          animation_path: string | null
          coins_spent: number
          created_at: string
          creator_percent: number
          gift_id: string
          gift_name: string
          id: string
          image_path: string
          message: string
          panu_percent: number
          quantity: number
          recipient_avatar_path: string | null
          recipient_id: string
          recipient_name: string
          recipient_username: string
          request_id: string
          sender_avatar_path: string | null
          sender_id: string
          sender_name: string
          sender_username: string
          status: string
          target_id: string
          target_kind: string
        }
        ComputedFields: never
        Insert: {
          animation: string
          animation_path?: string | null
          coins_spent: number
          created_at?: string
          creator_percent: number
          gift_id: string
          gift_name: string
          id?: string
          image_path: string
          message?: string
          panu_percent: number
          quantity?: number
          recipient_avatar_path?: string | null
          recipient_id: string
          recipient_name: string
          recipient_username: string
          request_id: string
          sender_avatar_path?: string | null
          sender_id: string
          sender_name: string
          sender_username: string
          status?: string
          target_id: string
          target_kind: string
        }
        Update: {
          animation?: string
          animation_path?: string | null
          coins_spent?: number
          created_at?: string
          creator_percent?: number
          gift_id?: string
          gift_name?: string
          id?: string
          image_path?: string
          message?: string
          panu_percent?: number
          quantity?: number
          recipient_avatar_path?: string | null
          recipient_id?: string
          recipient_name?: string
          recipient_username?: string
          request_id?: string
          sender_avatar_path?: string | null
          sender_id?: string
          sender_name?: string
          sender_username?: string
          status?: string
          target_id?: string
          target_kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "gift_sends_gift_id_fkey"
            columns: ["gift_id"]
            isOneToOne: false
            referencedRelation: "gift_catalogue"
            referencedColumns: ["id"]
          },
        ]
      }
      group_members: {
        Row: {
          group_id: string
          joined_at: string
          permissions: string[]
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          joined_at?: string
          permissions?: string[]
          role?: string
          user_id: string
        }
        Update: {
          group_id?: string
          joined_at?: string
          permissions?: string[]
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      group_requests: {
        Row: {
          actor_id: string | null
          created_at: string
          group_id: string
          kind: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          group_id: string
          kind: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          group_id?: string
          kind?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "group_requests_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_requests_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "group_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      groups: {
        Row: {
          avatar_path: string | null
          category: string
          cover_path: string | null
          created_at: string
          created_by: string | null
          description: string
          disabled_at: string | null
          disabled_by_staff: boolean
          disabled_reason: string | null
          id: string
          join_mode: string
          name: string
          privacy: string
          rules: string
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          category?: string
          cover_path?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          disabled_at?: string | null
          disabled_by_staff?: boolean
          disabled_reason?: string | null
          id?: string
          join_mode?: string
          name: string
          privacy?: string
          rules?: string
        }
        Update: {
          avatar_path?: string | null
          category?: string
          cover_path?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          disabled_at?: string | null
          disabled_by_staff?: boolean
          disabled_reason?: string | null
          id?: string
          join_mode?: string
          name?: string
          privacy?: string
          rules?: string
        }
        Relationships: []
      }
      integrity_challenges: {
        Row: {
          created_at: string
          id: string
          nonce: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nonce: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          nonce?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "integrity_challenges_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      integrity_verdicts: {
        Row: {
          created_at: string
          detail: string | null
          id: string
          level: string | null
          outcome: string
          sdk_version: number | null
          signals: NonNullable<Json>
          user_id: string
          version_code: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detail?: string | null
          id?: string
          level?: string | null
          outcome: string
          sdk_version?: number | null
          signals?: NonNullable<Json>
          user_id: string
          version_code?: string | null
        }
        Update: {
          created_at?: string
          detail?: string | null
          id?: string
          level?: string | null
          outcome?: string
          sdk_version?: number | null
          signals?: NonNullable<Json>
          user_id?: string
          version_code?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "integrity_verdicts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      legal_consents: {
        Row: {
          accepted_at: string
          checked_at: string | null
          documents: string[]
          id: string
          source: string
          user_agent: string | null
          user_id: string
          version: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          checked_at?: string | null
          documents: string[]
          id?: string
          source: string
          user_agent?: string | null
          user_id: string
          version: string
        }
        Update: {
          accepted_at?: string
          checked_at?: string | null
          documents?: string[]
          id?: string
          source?: string
          user_agent?: string | null
          user_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "legal_consents_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      live_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          stream_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          stream_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          stream_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_comments_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
        ]
      }
      live_exclusions: {
        Row: {
          created_at: string
          excluded_by: string
          session_id: string | null
          stream_id: string
          subject_key: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          excluded_by: string
          session_id?: string | null
          stream_id: string
          subject_key: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          excluded_by?: string
          session_id?: string | null
          stream_id?: string
          subject_key?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "live_exclusions_excluded_by_fkey"
            columns: ["excluded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_exclusions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "visitor_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_exclusions_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_exclusions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      live_moderators: {
        Row: {
          appointed_by: string
          created_at: string
          stream_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          appointed_by: string
          created_at?: string
          stream_id: string
          user_id: string
        }
        Update: {
          appointed_by?: string
          created_at?: string
          stream_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_moderators_appointed_by_fkey"
            columns: ["appointed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_moderators_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_moderators_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      live_panel_members: {
        Row: {
          audio_track: string | null
          camera_off_by_host: boolean
          cf_session_id: string | null
          created_at: string
          invite_expires_at: string | null
          last_seen_at: string | null
          muted_by_host: boolean
          role: string
          status: string
          stream_id: string
          updated_at: string
          user_id: string
          video_track: string | null
        }
        ComputedFields: never
        Insert: {
          audio_track?: string | null
          camera_off_by_host?: boolean
          cf_session_id?: string | null
          created_at?: string
          invite_expires_at?: string | null
          last_seen_at?: string | null
          muted_by_host?: boolean
          role?: string
          status: string
          stream_id: string
          updated_at?: string
          user_id: string
          video_track?: string | null
        }
        Update: {
          audio_track?: string | null
          camera_off_by_host?: boolean
          cf_session_id?: string | null
          created_at?: string
          invite_expires_at?: string | null
          last_seen_at?: string | null
          muted_by_host?: boolean
          role?: string
          status?: string
          stream_id?: string
          updated_at?: string
          user_id?: string
          video_track?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "live_panel_members_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_panel_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      live_reaction_batches: {
        Row: {
          created_at: string
          quantity: number
          request_id: string
          session_id: string
          stream_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          quantity: number
          request_id: string
          session_id: string
          stream_id: string
        }
        Update: {
          created_at?: string
          quantity?: number
          request_id?: string
          session_id?: string
          stream_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_reaction_batches_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "visitor_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_reaction_batches_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
        ]
      }
      live_reports: {
        Row: {
          created_at: string
          id: string
          reason: string
          reporter_id: string
          stream_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          reason: string
          reporter_id: string
          stream_id: string
        }
        Update: {
          created_at?: string
          id?: string
          reason?: string
          reporter_id?: string
          stream_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_reports_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
        ]
      }
      live_rtc_sessions: {
        Row: {
          created_at: string
          session_id: string
          stream_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          session_id: string
          stream_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          session_id?: string
          stream_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_rtc_sessions_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_rtc_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      live_streams: {
        Row: {
          audio_track: string | null
          category: string
          cf_session_id: string | null
          cover_path: string | null
          created_at: string
          description: string
          ended_at: string | null
          focus_user_id: string | null
          hearts_total: number
          host_id: string
          id: string
          last_heartbeat_at: string
          panel_capacity: number
          panel_layout: string
          panel_open: boolean
          peak_viewers: number
          presentation_mode: string
          replay_duration: number | null
          replay_mime: string | null
          replay_path: string | null
          replay_post_id: string | null
          scheduled_at: string | null
          source_kind: string
          started_at: string
          status: string
          title: string
          video_track: string | null
        }
        ComputedFields: never
        Insert: {
          audio_track?: string | null
          category?: string
          cf_session_id?: string | null
          cover_path?: string | null
          created_at?: string
          description?: string
          ended_at?: string | null
          focus_user_id?: string | null
          hearts_total?: number
          host_id: string
          id?: string
          last_heartbeat_at?: string
          panel_capacity?: number
          panel_layout?: string
          panel_open?: boolean
          peak_viewers?: number
          presentation_mode?: string
          replay_duration?: number | null
          replay_mime?: string | null
          replay_path?: string | null
          replay_post_id?: string | null
          scheduled_at?: string | null
          source_kind?: string
          started_at?: string
          status?: string
          title?: string
          video_track?: string | null
        }
        Update: {
          audio_track?: string | null
          category?: string
          cf_session_id?: string | null
          cover_path?: string | null
          created_at?: string
          description?: string
          ended_at?: string | null
          focus_user_id?: string | null
          hearts_total?: number
          host_id?: string
          id?: string
          last_heartbeat_at?: string
          panel_capacity?: number
          panel_layout?: string
          panel_open?: boolean
          peak_viewers?: number
          presentation_mode?: string
          replay_duration?: number | null
          replay_mime?: string | null
          replay_path?: string | null
          replay_post_id?: string | null
          scheduled_at?: string | null
          source_kind?: string
          started_at?: string
          status?: string
          title?: string
          video_track?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "live_streams_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_streams_replay_post_id_fkey"
            columns: ["replay_post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      live_view_visits: {
        Row: {
          first_viewed_at: string
          last_viewed_at: string
          stream_id: string
          user_id: string | null
          viewer_key: string
          visitor_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          first_viewed_at?: string
          last_viewed_at?: string
          stream_id: string
          user_id?: string | null
          viewer_key: string
          visitor_session_id?: string | null
        }
        Update: {
          first_viewed_at?: string
          last_viewed_at?: string
          stream_id?: string
          user_id?: string | null
          viewer_key?: string
          visitor_session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "live_view_visits_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_view_visits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_view_visits_visitor_session_id_fkey"
            columns: ["visitor_session_id"]
            isOneToOne: false
            referencedRelation: "visitor_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      live_viewers: {
        Row: {
          joined_at: string
          last_seen_at: string | null
          left_at: string | null
          stream_id: string
          viewer_id: string
        }
        ComputedFields: never
        Insert: {
          joined_at?: string
          last_seen_at?: string | null
          left_at?: string | null
          stream_id: string
          viewer_id: string
        }
        Update: {
          joined_at?: string
          last_seen_at?: string | null
          left_at?: string | null
          stream_id?: string
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_viewers_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_viewers_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      live_watch_sessions: {
        Row: {
          created_at: string
          last_seen_at: string | null
          left_at: string | null
          rtc_session_id: string
          stream_id: string
          token_hash: string
          user_id: string | null
          visitor_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          last_seen_at?: string | null
          left_at?: string | null
          rtc_session_id: string
          stream_id: string
          token_hash: string
          user_id?: string | null
          visitor_session_id?: string | null
        }
        Update: {
          created_at?: string
          last_seen_at?: string | null
          left_at?: string | null
          rtc_session_id?: string
          stream_id?: string
          token_hash?: string
          user_id?: string | null
          visitor_session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "live_watch_sessions_stream_id_fkey"
            columns: ["stream_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_watch_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_watch_sessions_visitor_session_id_fkey"
            columns: ["visitor_session_id"]
            isOneToOne: false
            referencedRelation: "visitor_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      market_cart_items: {
        Row: {
          color: string
          created_at: string
          id: string
          product_id: string
          quantity: number
          size: string
          user_id: string
          variant_id: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          product_id: string
          quantity: number
          size?: string
          user_id: string
          variant_id?: string | null
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          product_id?: string
          quantity?: number
          size?: string
          user_id?: string
          variant_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "market_cart_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "market_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_cart_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_cart_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "market_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      market_categories: {
        Row: {
          active: boolean
          created_at: string
          id: string
          name: string
          position: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          name: string
          position?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          name?: string
          position?: number
        }
        Relationships: []
      }
      market_favorites: {
        Row: {
          created_at: string
          product_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          product_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          product_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_favorites_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "market_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_favorites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      market_order_events: {
        Row: {
          actor_id: string | null
          created_at: string
          id: string
          note: string
          order_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          id?: string
          note?: string
          order_id: string
          status: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          id?: string
          note?: string
          order_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "market_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      market_order_items: {
        Row: {
          color: string
          id: string
          image_path: string | null
          name: string
          order_id: string
          product_id: string | null
          quantity: number
          size: string
          unit_minor: number
          variant_id: string | null
          variant_label: string
        }
        ComputedFields: never
        Insert: {
          color?: string
          id?: string
          image_path?: string | null
          name: string
          order_id: string
          product_id?: string | null
          quantity: number
          size?: string
          unit_minor: number
          variant_id?: string | null
          variant_label?: string
        }
        Update: {
          color?: string
          id?: string
          image_path?: string | null
          name?: string
          order_id?: string
          product_id?: string | null
          quantity?: number
          size?: string
          unit_minor?: number
          variant_id?: string | null
          variant_label?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "market_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "market_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_order_items_variant_id_fkey"
            columns: ["variant_id"]
            isOneToOne: false
            referencedRelation: "market_product_variants"
            referencedColumns: ["id"]
          },
        ]
      }
      market_orders: {
        Row: {
          buyer_id: string | null
          buyer_note: string
          checkout_id: string
          commission_bps: number
          commission_minor: number
          created_at: string
          currency: string
          delivery_fee_minor: number
          delivery_method: string
          id: string
          number: string
          paid_at: string | null
          payment_method: string
          received_at: string | null
          recipient_address: string
          recipient_city: string
          recipient_name: string
          recipient_phone: string
          seller_id: string | null
          status: string
          store_id: string | null
          store_name: string
          subtotal_minor: number
          total_minor: number
          tracking: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          buyer_id?: string | null
          buyer_note?: string
          checkout_id: string
          commission_bps: number
          commission_minor: number
          created_at?: string
          currency: string
          delivery_fee_minor?: number
          delivery_method: string
          id?: string
          number: string
          paid_at?: string | null
          payment_method?: string
          received_at?: string | null
          recipient_address?: string
          recipient_city?: string
          recipient_name: string
          recipient_phone: string
          seller_id?: string | null
          status?: string
          store_id?: string | null
          store_name: string
          subtotal_minor: number
          total_minor: number
          tracking?: string
          updated_at?: string
        }
        Update: {
          buyer_id?: string | null
          buyer_note?: string
          checkout_id?: string
          commission_bps?: number
          commission_minor?: number
          created_at?: string
          currency?: string
          delivery_fee_minor?: number
          delivery_method?: string
          id?: string
          number?: string
          paid_at?: string | null
          payment_method?: string
          received_at?: string | null
          recipient_address?: string
          recipient_city?: string
          recipient_name?: string
          recipient_phone?: string
          seller_id?: string | null
          status?: string
          store_id?: string | null
          store_name?: string
          subtotal_minor?: number
          total_minor?: number
          tracking?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_orders_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_orders_seller_id_fkey"
            columns: ["seller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_orders_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "market_stores"
            referencedColumns: ["id"]
          },
        ]
      }
      market_payments: {
        Row: {
          amount_minor: number
          buyer_id: string | null
          created_at: string
          currency: string
          exponent: number
          external_reference: string | null
          id: string
          order_id: string
          paid_at: string | null
          provider: string
          refunded_at: string | null
          session_id: string | null
          session_url: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          buyer_id?: string | null
          created_at?: string
          currency: string
          exponent?: number
          external_reference?: string | null
          id?: string
          order_id: string
          paid_at?: string | null
          provider: string
          refunded_at?: string | null
          session_id?: string | null
          session_url?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount_minor?: number
          buyer_id?: string | null
          created_at?: string
          currency?: string
          exponent?: number
          external_reference?: string | null
          id?: string
          order_id?: string
          paid_at?: string | null
          provider?: string
          refunded_at?: string | null
          session_id?: string | null
          session_url?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_payments_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "market_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      market_product_images: {
        Row: {
          id: string
          path: string
          position: number
          product_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          path: string
          position?: number
          product_id: string
        }
        Update: {
          id?: string
          path?: string
          position?: number
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_product_images_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "market_products"
            referencedColumns: ["id"]
          },
        ]
      }
      market_product_variants: {
        Row: {
          id: string
          label: string
          position: number
          price_minor: number | null
          product_id: string
          stock: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          label: string
          position?: number
          price_minor?: number | null
          product_id: string
          stock?: number
        }
        Update: {
          id?: string
          label?: string
          position?: number
          price_minor?: number | null
          product_id?: string
          stock?: number
        }
        Relationships: [
          {
            foreignKeyName: "market_product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "market_products"
            referencedColumns: ["id"]
          },
        ]
      }
      market_products: {
        Row: {
          category_id: string | null
          colors: string[]
          condition: string
          created_at: string
          currency: string
          delivery_note: string
          description: string
          hidden_at: string | null
          hidden_by: string | null
          hidden_reason: string | null
          id: string
          name: string
          price_minor: number
          promo_minor: number | null
          sizes: string[]
          sku: string
          status: string
          stock: number
          store_id: string
          updated_at: string
          video_path: string | null
          views: number
        }
        ComputedFields: never
        Insert: {
          category_id?: string | null
          colors?: string[]
          condition?: string
          created_at?: string
          currency: string
          delivery_note?: string
          description?: string
          hidden_at?: string | null
          hidden_by?: string | null
          hidden_reason?: string | null
          id?: string
          name: string
          price_minor: number
          promo_minor?: number | null
          sizes?: string[]
          sku?: string
          status?: string
          stock?: number
          store_id: string
          updated_at?: string
          video_path?: string | null
          views?: number
        }
        Update: {
          category_id?: string | null
          colors?: string[]
          condition?: string
          created_at?: string
          currency?: string
          delivery_note?: string
          description?: string
          hidden_at?: string | null
          hidden_by?: string | null
          hidden_reason?: string | null
          id?: string
          name?: string
          price_minor?: number
          promo_minor?: number | null
          sizes?: string[]
          sku?: string
          status?: string
          stock?: number
          store_id?: string
          updated_at?: string
          video_path?: string | null
          views?: number
        }
        Relationships: [
          {
            foreignKeyName: "market_products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "market_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_products_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "market_stores"
            referencedColumns: ["id"]
          },
        ]
      }
      market_reports: {
        Row: {
          created_at: string
          details: string
          handled_at: string | null
          handled_by: string | null
          id: string
          product_id: string | null
          reason: string
          reporter_id: string | null
          resolution_note: string | null
          status: string
          store_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          product_id?: string | null
          reason: string
          reporter_id?: string | null
          resolution_note?: string | null
          status?: string
          store_id?: string | null
        }
        Update: {
          created_at?: string
          details?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          product_id?: string | null
          reason?: string
          reporter_id?: string | null
          resolution_note?: string | null
          status?: string
          store_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "market_reports_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "market_products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_reports_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_reports_store_id_fkey"
            columns: ["store_id"]
            isOneToOne: false
            referencedRelation: "market_stores"
            referencedColumns: ["id"]
          },
        ]
      }
      market_reviews: {
        Row: {
          buyer_id: string
          comment: string
          created_at: string
          id: string
          product_id: string
          rating: number
        }
        ComputedFields: never
        Insert: {
          buyer_id: string
          comment?: string
          created_at?: string
          id?: string
          product_id: string
          rating: number
        }
        Update: {
          buyer_id?: string
          comment?: string
          created_at?: string
          id?: string
          product_id?: string
          rating?: number
        }
        Relationships: [
          {
            foreignKeyName: "market_reviews_buyer_id_fkey"
            columns: ["buyer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_reviews_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "market_products"
            referencedColumns: ["id"]
          },
        ]
      }
      market_settings: {
        Row: {
          commission_bps: number
          id: boolean
          online_enabled: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          commission_bps?: number
          id?: boolean
          online_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          commission_bps?: number
          id?: boolean
          online_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      market_stores: {
        Row: {
          address: string
          category_id: string | null
          city: string
          country: string
          cover_path: string | null
          created_at: string
          currency: string
          delivers: boolean
          delivery_fee_minor: number
          delivery_info: string
          description: string
          email: string
          id: string
          logo_path: string | null
          name: string
          owner_id: string
          phone: string
          pickup: boolean
          reviewed_at: string | null
          reviewed_by: string | null
          slug: string
          status: string
          status_reason: string | null
          updated_at: string
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          category_id?: string | null
          city?: string
          country?: string
          cover_path?: string | null
          created_at?: string
          currency?: string
          delivers?: boolean
          delivery_fee_minor?: number
          delivery_info?: string
          description?: string
          email?: string
          id?: string
          logo_path?: string | null
          name: string
          owner_id: string
          phone?: string
          pickup?: boolean
          reviewed_at?: string | null
          reviewed_by?: string | null
          slug: string
          status?: string
          status_reason?: string | null
          updated_at?: string
          whatsapp?: string
        }
        Update: {
          address?: string
          category_id?: string | null
          city?: string
          country?: string
          cover_path?: string | null
          created_at?: string
          currency?: string
          delivers?: boolean
          delivery_fee_minor?: number
          delivery_info?: string
          description?: string
          email?: string
          id?: string
          logo_path?: string | null
          name?: string
          owner_id?: string
          phone?: string
          pickup?: boolean
          reviewed_at?: string | null
          reviewed_by?: string | null
          slug?: string
          status?: string
          status_reason?: string | null
          updated_at?: string
          whatsapp?: string
        }
        Relationships: [
          {
            foreignKeyName: "market_stores_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "market_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "market_stores_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      moderation_flags: {
        Row: {
          author_id: string
          categories: string[]
          created_at: string
          excerpt: string | null
          handled_at: string | null
          handled_by: string | null
          id: string
          note: string | null
          post_id: string | null
          severity: string
          status: string
          target_id: string
          target_kind: string
          top_score: number
        }
        ComputedFields: never
        Insert: {
          author_id: string
          categories?: string[]
          created_at?: string
          excerpt?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          note?: string | null
          post_id?: string | null
          severity: string
          status?: string
          target_id: string
          target_kind: string
          top_score?: number
        }
        Update: {
          author_id?: string
          categories?: string[]
          created_at?: string
          excerpt?: string | null
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          note?: string | null
          post_id?: string | null
          severity?: string
          status?: string
          target_id?: string
          target_kind?: string
          top_score?: number
        }
        Relationships: []
      }
      moderation_queue: {
        Row: {
          attempts: number
          author_id: string
          created_at: string
          id: string
          last_error: string | null
          processed_at: string | null
          status: string
          target_id: string
          target_kind: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          author_id: string
          created_at?: string
          id?: string
          last_error?: string | null
          processed_at?: string | null
          status?: string
          target_id: string
          target_kind: string
        }
        Update: {
          attempts?: number
          author_id?: string
          created_at?: string
          id?: string
          last_error?: string | null
          processed_at?: string | null
          status?: string
          target_id?: string
          target_kind?: string
        }
        Relationships: []
      }
      monetization_countries: {
        Row: {
          active: boolean
          country_code: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          country_code: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          country_code?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      monetization_source_switches: {
        Row: {
          enabled: boolean
          source: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          enabled: boolean
          source: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          enabled?: boolean
          source?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      notifications: {
        Row: {
          actor_id: string | null
          created_at: string
          gift_send_id: string | null
          group_id: string | null
          id: string
          live_id: string | null
          post_id: string | null
          read_at: string | null
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          gift_send_id?: string | null
          group_id?: string | null
          id?: string
          live_id?: string | null
          post_id?: string | null
          read_at?: string | null
          type: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          gift_send_id?: string | null
          group_id?: string | null
          id?: string
          live_id?: string | null
          post_id?: string | null
          read_at?: string | null
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_gift_send_id_fkey"
            columns: ["gift_send_id"]
            isOneToOne: false
            referencedRelation: "gift_sends"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_live_id_fkey"
            columns: ["live_id"]
            isOneToOne: false
            referencedRelation: "live_streams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      passkey_credentials: {
        Row: {
          backed_up: boolean
          counter: number
          created_at: string
          credential_id: string
          device_label: string
          id: string
          last_used_at: string | null
          public_key: string
          transports: string[]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          backed_up?: boolean
          counter?: number
          created_at?: string
          credential_id: string
          device_label?: string
          id?: string
          last_used_at?: string | null
          public_key: string
          transports?: string[]
          user_id: string
        }
        Update: {
          backed_up?: boolean
          counter?: number
          created_at?: string
          credential_id?: string
          device_label?: string
          id?: string
          last_used_at?: string | null
          public_key?: string
          transports?: string[]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "passkey_credentials_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_gateway_settings: {
        Row: {
          coins_enabled: boolean
          id: boolean
          live_enabled: boolean
          live_public: boolean
          methods: string[]
          premium_enabled: boolean
          pro_enabled: boolean
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          coins_enabled?: boolean
          id?: boolean
          live_enabled?: boolean
          live_public?: boolean
          methods?: string[]
          premium_enabled?: boolean
          pro_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          coins_enabled?: boolean
          id?: boolean
          live_enabled?: boolean
          live_public?: boolean
          methods?: string[]
          premium_enabled?: boolean
          pro_enabled?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      payment_methods: {
        Row: {
          account_identifier: string
          created_at: string
          currency: string
          id: string
          is_default: boolean
          label: string
          provider: string
          status: string
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_identifier: string
          created_at?: string
          currency: string
          id?: string
          is_default?: boolean
          label: string
          provider: string
          status?: string
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          account_identifier?: string
          created_at?: string
          currency?: string
          id?: string
          is_default?: boolean
          label?: string
          provider?: string
          status?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_methods_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payment_testers: {
        Row: {
          added_by: string | null
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          created_at?: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          created_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payment_testers_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payout_minimums: {
        Row: {
          currency: string
          exponent: number
          minimum_minor: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          currency: string
          exponent: number
          minimum_minor: number
          updated_at?: string
        }
        Update: {
          currency?: string
          exponent?: number
          minimum_minor?: number
          updated_at?: string
        }
        Relationships: []
      }
      payout_requests: {
        Row: {
          account: string
          amount_minor: number
          country: string
          created_at: string
          currency: string
          decided_at: string | null
          decided_by: string | null
          decision_note: string
          exponent: number
          holder: string
          id: string
          method: string
          paid_at: string | null
          payment_reference: string | null
          provider: string
          request_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account: string
          amount_minor: number
          country: string
          created_at?: string
          currency: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string
          exponent: number
          holder: string
          id?: string
          method: string
          paid_at?: string | null
          payment_reference?: string | null
          provider: string
          request_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          account?: string
          amount_minor?: number
          country?: string
          created_at?: string
          currency?: string
          decided_at?: string | null
          decided_by?: string | null
          decision_note?: string
          exponent?: number
          holder?: string
          id?: string
          method?: string
          paid_at?: string | null
          payment_reference?: string | null
          provider?: string
          request_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payout_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      payout_rules: {
        Row: {
          clean_days: number
          hold_applies_before: string | null
          hold_days: number
          id: boolean
          legacy_hold_released_at: string | null
          legacy_hold_released_by: string | null
          min_age: number
          min_followers: number
          min_views: number
          monthly_max: number
          paused: boolean
          paused_at: string | null
          paused_by: string | null
          paused_note: string
          updated_at: string
          views_window_days: number
        }
        ComputedFields: never
        Insert: {
          clean_days: number
          hold_applies_before?: string | null
          hold_days: number
          id?: boolean
          legacy_hold_released_at?: string | null
          legacy_hold_released_by?: string | null
          min_age: number
          min_followers: number
          min_views: number
          monthly_max: number
          paused?: boolean
          paused_at?: string | null
          paused_by?: string | null
          paused_note?: string
          updated_at?: string
          views_window_days: number
        }
        Update: {
          clean_days?: number
          hold_applies_before?: string | null
          hold_days?: number
          id?: boolean
          legacy_hold_released_at?: string | null
          legacy_hold_released_by?: string | null
          min_age?: number
          min_followers?: number
          min_views?: number
          monthly_max?: number
          paused?: boolean
          paused_at?: string | null
          paused_by?: string | null
          paused_note?: string
          updated_at?: string
          views_window_days?: number
        }
        Relationships: []
      }
      payout_transfers: {
        Row: {
          amount: string
          created_at: string
          created_by: string
          currency: string
          environment: string
          failure_code: string | null
          failure_message: string | null
          finished_at: string | null
          id: string
          operator: string
          phone: string
          provider_status: string
          provider_transaction_id: string | null
          request_id: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: string
          created_at?: string
          created_by: string
          currency: string
          environment: string
          failure_code?: string | null
          failure_message?: string | null
          finished_at?: string | null
          id?: string
          operator: string
          phone: string
          provider_status?: string
          provider_transaction_id?: string | null
          request_id?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          amount?: string
          created_at?: string
          created_by?: string
          currency?: string
          environment?: string
          failure_code?: string | null
          failure_message?: string | null
          finished_at?: string | null
          id?: string
          operator?: string
          phone?: string
          provider_status?: string
          provider_transaction_id?: string | null
          request_id?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "payout_transfers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payout_transfers_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "payout_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      phone_contacts: {
        Row: {
          created_at: string
          invited_at: string | null
          name: string
          other_numbers: string[]
          phone: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          invited_at?: string | null
          name?: string
          other_numbers?: string[]
          phone: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          invited_at?: string | null
          name?: string
          other_numbers?: string[]
          phone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "phone_contacts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      phone_lookup: {
        Row: {
          discoverable: boolean
          phone: string
          phone_hash: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          discoverable?: boolean
          phone: string
          phone_hash: string
          updated_at?: string
          user_id: string
        }
        Update: {
          discoverable?: boolean
          phone?: string
          phone_hash?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "phone_lookup_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_subscriptions: {
        Row: {
          amount_minor: number
          checkout_url: string | null
          created_at: string
          currency: string
          days: number
          ends_at: string | null
          exponent: number
          external_reference: string | null
          id: string
          paid_at: string | null
          plan: string
          provider: string
          request_id: string
          session_id: string | null
          starts_at: string | null
          status: string
          test: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          checkout_url?: string | null
          created_at?: string
          currency: string
          days: number
          ends_at?: string | null
          exponent?: number
          external_reference?: string | null
          id?: string
          paid_at?: string | null
          plan: string
          provider: string
          request_id: string
          session_id?: string | null
          starts_at?: string | null
          status?: string
          test: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_minor?: number
          checkout_url?: string | null
          created_at?: string
          currency?: string
          days?: number
          ends_at?: string | null
          exponent?: number
          external_reference?: string | null
          id?: string
          paid_at?: string | null
          plan?: string
          provider?: string
          request_id?: string
          session_id?: string | null
          starts_at?: string | null
          status?: string
          test?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "plan_subscriptions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_founder: {
        Row: {
          designated_at: string
          singleton: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          designated_at?: string
          singleton?: boolean
          user_id: string
        }
        Update: {
          designated_at?: string
          singleton?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_founder_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_comments: {
        Row: {
          author_id: string
          body: string
          created_at: string
          id: string
          parent_id: string | null
          post_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          body: string
          created_at?: string
          id?: string
          parent_id?: string | null
          post_id: string
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          id?: string
          parent_id?: string | null
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "post_comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_comments_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      post_contest_entries: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_contest_entries_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_contest_entries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_likes: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_likes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_media_purge: {
        Row: {
          path: string
          queued_at: string
        }
        ComputedFields: never
        Insert: {
          path: string
          queued_at?: string
        }
        Update: {
          path?: string
          queued_at?: string
        }
        Relationships: []
      }
      post_poll_votes: {
        Row: {
          created_at: string
          option: number
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          option: number
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          option?: number
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_poll_votes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_poll_votes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_saves: {
        Row: {
          created_at: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_saves_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_saves_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_shares: {
        Row: {
          channel: string
          created_at: string
          id: string
          post_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          channel: string
          created_at?: string
          id?: string
          post_id: string
          user_id?: string | null
        }
        Update: {
          channel?: string
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "post_shares_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_shares_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      post_view_events: {
        Row: {
          created_at: string
          event_id: string
          post_id: string
          user_id: string | null
          visitor_session_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id?: string
          post_id: string
          user_id?: string | null
          visitor_session_id?: string | null
        }
        Update: {
          created_at?: string
          event_id?: string
          post_id?: string
          user_id?: string | null
          visitor_session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "post_view_events_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_view_events_visitor_session_id_fkey"
            columns: ["visitor_session_id"]
            isOneToOne: false
            referencedRelation: "visitor_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      post_views: {
        Row: {
          created_at: string
          post_id: string
          viewer_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          post_id: string
          viewer_id: string
        }
        Update: {
          created_at?: string
          post_id?: string
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "post_views_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "post_views_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          allow_comments: boolean
          allow_remix: boolean
          author_id: string
          body: string | null
          caption: string | null
          category: string | null
          contest_ends_at: string | null
          contest_prize: string | null
          contest_winner_id: string | null
          cover_path: string | null
          created_at: string
          expires_at: string | null
          followers_notified_at: string | null
          format: string
          group_id: string | null
          hidden_at: string | null
          hidden_by: string | null
          hidden_reason: string | null
          id: string
          kind: string
          label: string | null
          media_duration: number | null
          notify_followers: boolean
          overlay_text: string | null
          poll_options: string[] | null
          premium_only: boolean
          quiet: boolean
          remix_of: string | null
          scheduled_for: string | null
          scheduled_visibility: string | null
          source: string
          title: string
          trim_end: number | null
          trim_start: number
          video_path: string | null
          visibility: string
          volume: number
        }
        ComputedFields: never
        Insert: {
          allow_comments?: boolean
          allow_remix?: boolean
          author_id: string
          body?: string | null
          caption?: string | null
          category?: string | null
          contest_ends_at?: string | null
          contest_prize?: string | null
          contest_winner_id?: string | null
          cover_path?: string | null
          created_at?: string
          expires_at?: string | null
          followers_notified_at?: string | null
          format?: string
          group_id?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          hidden_reason?: string | null
          id?: string
          kind?: string
          label?: string | null
          media_duration?: number | null
          notify_followers?: boolean
          overlay_text?: string | null
          poll_options?: string[] | null
          premium_only?: boolean
          quiet?: boolean
          remix_of?: string | null
          scheduled_for?: string | null
          scheduled_visibility?: string | null
          source?: string
          title?: string
          trim_end?: number | null
          trim_start?: number
          video_path?: string | null
          visibility?: string
          volume?: number
        }
        Update: {
          allow_comments?: boolean
          allow_remix?: boolean
          author_id?: string
          body?: string | null
          caption?: string | null
          category?: string | null
          contest_ends_at?: string | null
          contest_prize?: string | null
          contest_winner_id?: string | null
          cover_path?: string | null
          created_at?: string
          expires_at?: string | null
          followers_notified_at?: string | null
          format?: string
          group_id?: string | null
          hidden_at?: string | null
          hidden_by?: string | null
          hidden_reason?: string | null
          id?: string
          kind?: string
          label?: string | null
          media_duration?: number | null
          notify_followers?: boolean
          overlay_text?: string | null
          poll_options?: string[] | null
          premium_only?: boolean
          quiet?: boolean
          remix_of?: string | null
          scheduled_for?: string | null
          scheduled_visibility?: string | null
          source?: string
          title?: string
          trim_end?: number | null
          trim_start?: number
          video_path?: string | null
          visibility?: string
          volume?: number
        }
        Relationships: [
          {
            foreignKeyName: "posts_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_contest_winner_id_fkey"
            columns: ["contest_winner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "posts_remix_of_fkey"
            columns: ["remix_of"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
        ]
      }
      private_calls: {
        Row: {
          accepted_at: string | null
          callee_id: string
          callee_seen_at: string | null
          caller_id: string
          caller_seen_at: string
          connected_at: string | null
          created_at: string
          ended_at: string | null
          id: string
          kind: string
          status: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          callee_id: string
          callee_seen_at?: string | null
          caller_id: string
          caller_seen_at?: string
          connected_at?: string | null
          created_at?: string
          ended_at?: string | null
          id?: string
          kind: string
          status?: string
        }
        Update: {
          accepted_at?: string | null
          callee_id?: string
          callee_seen_at?: string | null
          caller_id?: string
          caller_seen_at?: string
          connected_at?: string | null
          created_at?: string
          ended_at?: string | null
          id?: string
          kind?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "private_calls_callee_id_fkey"
            columns: ["callee_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "private_calls_caller_id_fkey"
            columns: ["caller_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          account_type: string
          avatar_url: string | null
          bio: string | null
          birth_date: string | null
          categories: string[]
          city: string | null
          country: string | null
          country_code: string | null
          country_name: string | null
          cover_url: string | null
          created_at: string
          custom_category: string | null
          custom_category_status: string
          deactivated_at: string | null
          detected_network: string | null
          dial_code: string | null
          display_country: string | null
          display_name: string
          follow_policy: string
          id: string
          is_locked: boolean
          is_professional: boolean
          last_ip_region: string | null
          last_seen_at: string | null
          location: string | null
          searchable: boolean
          show_online: boolean
          social_links: NonNullable<Json>
          suspended_at: string | null
          suspended_by: string | null
          suspended_reason: string | null
          territory_detected_at: string | null
          timezone: string | null
          username: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          account_type?: string
          avatar_url?: string | null
          bio?: string | null
          birth_date?: string | null
          categories?: string[]
          city?: string | null
          country?: string | null
          country_code?: string | null
          country_name?: string | null
          cover_url?: string | null
          created_at?: string
          custom_category?: string | null
          custom_category_status?: string
          deactivated_at?: string | null
          detected_network?: string | null
          dial_code?: string | null
          display_country?: string | null
          display_name: string
          follow_policy?: string
          id: string
          is_locked?: boolean
          is_professional?: boolean
          last_ip_region?: string | null
          last_seen_at?: string | null
          location?: string | null
          searchable?: boolean
          show_online?: boolean
          social_links?: NonNullable<Json>
          suspended_at?: string | null
          suspended_by?: string | null
          suspended_reason?: string | null
          territory_detected_at?: string | null
          timezone?: string | null
          username: string
          website?: string | null
        }
        Update: {
          account_type?: string
          avatar_url?: string | null
          bio?: string | null
          birth_date?: string | null
          categories?: string[]
          city?: string | null
          country?: string | null
          country_code?: string | null
          country_name?: string | null
          cover_url?: string | null
          created_at?: string
          custom_category?: string | null
          custom_category_status?: string
          deactivated_at?: string | null
          detected_network?: string | null
          dial_code?: string | null
          display_country?: string | null
          display_name?: string
          follow_policy?: string
          id?: string
          is_locked?: boolean
          is_professional?: boolean
          last_ip_region?: string | null
          last_seen_at?: string | null
          location?: string | null
          searchable?: boolean
          show_online?: boolean
          social_links?: NonNullable<Json>
          suspended_at?: string | null
          suspended_by?: string | null
          suspended_reason?: string | null
          territory_detected_at?: string | null
          timezone?: string | null
          username?: string
          website?: string | null
        }
        Relationships: []
      }
      public_engagement: {
        Row: {
          action: string
          body: string | null
          channel: string | null
          created_at: string
          hidden_at: string | null
          id: string
          parent_id: string | null
          session_id: string
          share_ref: string | null
          target_id: string
          target_kind: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          body?: string | null
          channel?: string | null
          created_at?: string
          hidden_at?: string | null
          id?: string
          parent_id?: string | null
          session_id: string
          share_ref?: string | null
          target_id: string
          target_kind: string
          user_id?: string | null
        }
        Update: {
          action?: string
          body?: string | null
          channel?: string | null
          created_at?: string
          hidden_at?: string | null
          id?: string
          parent_id?: string | null
          session_id?: string
          share_ref?: string | null
          target_id?: string
          target_kind?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "public_engagement_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "visitor_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      push_deliveries: {
        Row: {
          accepted_at: string | null
          created_at: string
          device_id: string
          error_code: string | null
          event_id: string
          id: string
          opened_at: string | null
          provider_status: number | null
          received_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          device_id: string
          error_code?: string | null
          event_id: string
          id?: string
          opened_at?: string | null
          provider_status?: number | null
          received_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          device_id?: string
          error_code?: string | null
          event_id?: string
          id?: string
          opened_at?: string | null
          provider_status?: number | null
          received_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_deliveries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "push_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_deliveries_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_dispatch_config: {
        Row: {
          endpoint: string
          id: boolean
          secret: string
        }
        ComputedFields: never
        Insert: {
          endpoint: string
          id?: boolean
          secret: string
        }
        Update: {
          endpoint?: string
          id?: boolean
          secret?: string
        }
        Relationships: []
      }
      push_events: {
        Row: {
          actor_id: string | null
          created_at: string
          expires_at: string
          id: string
          path: string
          processed_at: string | null
          source_id: string
          status: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          created_at?: string
          expires_at: string
          id?: string
          path: string
          processed_at?: string | null
          source_id: string
          status?: string
          type: string
          user_id: string
        }
        Update: {
          actor_id?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          path?: string
          processed_at?: string | null
          source_id?: string
          status?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referral_codes: {
        Row: {
          code: string
          created_at: string
          shares_count: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          shares_count?: number
          user_id: string
        }
        Update: {
          code?: string
          created_at?: string
          shares_count?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referral_codes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          code: string
          created_at: string
          referred_id: string
          referrer_id: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          referred_id: string
          referrer_id: string
        }
        Update: {
          code?: string
          created_at?: string
          referred_id?: string
          referrer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_referred_id_fkey"
            columns: ["referred_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_id_fkey"
            columns: ["referrer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      security_events: {
        Row: {
          created_at: string
          device: string | null
          id: string
          ip_hash: string | null
          kind: string
          method: string | null
          success: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device?: string | null
          id?: string
          ip_hash?: string | null
          kind: string
          method?: string | null
          success?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          device?: string | null
          id?: string
          ip_hash?: string | null
          kind?: string
          method?: string | null
          success?: boolean
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "security_events_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      share_settings: {
        Row: {
          default_description: string
          default_image_path: string | null
          default_title: string
          id: boolean
          logo_path: string | null
          show_stats: boolean
          site_name: string
          twitter_handle: string | null
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          default_description?: string
          default_image_path?: string | null
          default_title?: string
          id?: boolean
          logo_path?: string | null
          show_stats?: boolean
          site_name?: string
          twitter_handle?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          default_description?: string
          default_image_path?: string | null
          default_title?: string
          id?: boolean
          logo_path?: string | null
          show_stats?: boolean
          site_name?: string
          twitter_handle?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      sms_otp_challenges: {
        Row: {
          attempts: number
          code_hash: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          ip_hash: string | null
          phone: string
          purpose: string
          sent: boolean
          user_id: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          consumed_at?: string | null
          created_at?: string
          expires_at: string
          id: string
          ip_hash?: string | null
          phone: string
          purpose: string
          sent?: boolean
          user_id?: string | null
          verified_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          ip_hash?: string | null
          phone?: string
          purpose?: string
          sent?: boolean
          user_id?: string | null
          verified_at?: string | null
        }
        Relationships: []
      }
      sport_api_usage: {
        Row: {
          day: string
          detail_requests: number
          list_requests: number
          provider_used: number
        }
        ComputedFields: never
        Insert: {
          day: string
          detail_requests?: number
          list_requests?: number
          provider_used?: number
        }
        Update: {
          day?: string
          detail_requests?: number
          list_requests?: number
          provider_used?: number
        }
        Relationships: []
      }
      sport_matches: {
        Row: {
          away_goals: number | null
          away_id: number | null
          away_logo: string | null
          away_name: string
          details: Json | null
          details_synced_at: string | null
          elapsed: number | null
          extra: number | null
          home_goals: number | null
          home_id: number | null
          home_logo: string | null
          home_name: string
          id: number
          kickoff: string
          league_country: string | null
          league_id: number
          league_logo: string | null
          league_name: string
          league_round: string | null
          match_date: string
          provider: string
          referee: string | null
          score: NonNullable<Json>
          season: number | null
          sport: string
          status_short: string
          updated_at: string
          venue: string | null
        }
        ComputedFields: never
        Insert: {
          away_goals?: number | null
          away_id?: number | null
          away_logo?: string | null
          away_name: string
          details?: Json | null
          details_synced_at?: string | null
          elapsed?: number | null
          extra?: number | null
          home_goals?: number | null
          home_id?: number | null
          home_logo?: string | null
          home_name: string
          id: number
          kickoff: string
          league_country?: string | null
          league_id: number
          league_logo?: string | null
          league_name: string
          league_round?: string | null
          match_date: string
          provider?: string
          referee?: string | null
          score?: NonNullable<Json>
          season?: number | null
          sport?: string
          status_short: string
          updated_at?: string
          venue?: string | null
        }
        Update: {
          away_goals?: number | null
          away_id?: number | null
          away_logo?: string | null
          away_name?: string
          details?: Json | null
          details_synced_at?: string | null
          elapsed?: number | null
          extra?: number | null
          home_goals?: number | null
          home_id?: number | null
          home_logo?: string | null
          home_name?: string
          id?: number
          kickoff?: string
          league_country?: string | null
          league_id?: number
          league_logo?: string | null
          league_name?: string
          league_round?: string | null
          match_date?: string
          provider?: string
          referee?: string | null
          score?: NonNullable<Json>
          season?: number | null
          sport?: string
          status_short?: string
          updated_at?: string
          venue?: string | null
        }
        Relationships: []
      }
      sport_sync_state: {
        Row: {
          attempted_at: string
          error: string | null
          key: string
          ok: boolean | null
          results: number | null
          synced_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          error?: string | null
          key: string
          ok?: boolean | null
          results?: number | null
          synced_at?: string | null
        }
        Update: {
          attempted_at?: string
          error?: string | null
          key?: string
          ok?: boolean | null
          results?: number | null
          synced_at?: string | null
        }
        Relationships: []
      }
      step_up_events: {
        Row: {
          id: string
          method: string
          user_id: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          method: string
          user_id: string
          verified_at?: string
        }
        Update: {
          id?: string
          method?: string
          user_id?: string
          verified_at?: string
        }
        Relationships: []
      }
      stories: {
        Row: {
          author_id: string
          created_at: string
          expires_at: string
          id: string
          media_path: string
          media_type: string
          overlay_text: string | null
        }
        ComputedFields: never
        Insert: {
          author_id: string
          created_at?: string
          expires_at?: string
          id?: string
          media_path: string
          media_type: string
          overlay_text?: string | null
        }
        Update: {
          author_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          media_path?: string
          media_type?: string
          overlay_text?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stories_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      story_views: {
        Row: {
          story_id: string
          viewed_at: string
          viewer_id: string
        }
        ComputedFields: never
        Insert: {
          story_id: string
          viewed_at?: string
          viewer_id: string
        }
        Update: {
          story_id?: string
          viewed_at?: string
          viewer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_views_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_views_viewer_id_fkey"
            columns: ["viewer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      template_uses: {
        Row: {
          created_at: string
          id: string
          ref_id: string
          template_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          ref_id: string
          template_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          ref_id?: string
          template_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "template_uses_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "ai_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "template_uses_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      transactions: {
        Row: {
          amount: number
          channel: string
          created_at: string
          currency: string
          direction: string
          external_reference: string | null
          id: string
          payment_method_id: string | null
          provider: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          channel: string
          created_at?: string
          currency: string
          direction: string
          external_reference?: string | null
          id?: string
          payment_method_id?: string | null
          provider: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          channel?: string
          created_at?: string
          currency?: string
          direction?: string
          external_reference?: string | null
          id?: string
          payment_method_id?: string | null
          provider?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_payment_method_id_fkey"
            columns: ["payment_method_id"]
            isOneToOne: false
            referencedRelation: "payment_methods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      treasury_withdrawals: {
        Row: {
          amount_minor: number
          cancel_note: string
          cancelled_at: string | null
          cancelled_by: string | null
          created_at: string
          created_by: string
          currency: string
          destination: string
          exponent: number
          id: string
          method: string
          note: string
          reference: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount_minor: number
          cancel_note?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by: string
          currency: string
          destination: string
          exponent: number
          id?: string
          method: string
          note?: string
          reference: string
          status?: string
        }
        Update: {
          amount_minor?: number
          cancel_note?: string
          cancelled_at?: string | null
          cancelled_by?: string | null
          created_at?: string
          created_by?: string
          currency?: string
          destination?: string
          exponent?: number
          id?: string
          method?: string
          note?: string
          reference?: string
          status?: string
        }
        Relationships: []
      }
      two_factor_codes: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          purpose: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          purpose: string
          user_id: string
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          purpose?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "two_factor_codes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      two_factor_recovery_codes: {
        Row: {
          code_hash: string
          created_at: string
          id: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          created_at?: string
          id?: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          code_hash?: string
          created_at?: string
          id?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "two_factor_recovery_codes_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      two_factor_sessions: {
        Row: {
          method: string
          session_id: string
          user_id: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          method: string
          session_id: string
          user_id: string
          verified_at?: string
        }
        Update: {
          method?: string
          session_id?: string
          user_id?: string
          verified_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "two_factor_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      two_factor_settings: {
        Row: {
          email_enabled: boolean
          email_pending_at: string | null
          enabled: boolean
          enabled_at: string | null
          totp_last_step: number
          totp_pending: string | null
          totp_pending_at: string | null
          totp_secret: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          email_enabled?: boolean
          email_pending_at?: string | null
          enabled?: boolean
          enabled_at?: string | null
          totp_last_step?: number
          totp_pending?: string | null
          totp_pending_at?: string | null
          totp_secret?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          email_enabled?: boolean
          email_pending_at?: string | null
          enabled?: boolean
          enabled_at?: string | null
          totp_last_step?: number
          totp_pending?: string | null
          totp_pending_at?: string | null
          totp_secret?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "two_factor_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_daily: {
        Row: {
          day: string
          seconds: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          day: string
          seconds?: number
          user_id: string
        }
        Update: {
          day?: string
          seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usage_daily_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_credits: {
        Row: {
          balance: number
          plan: string
          updated_at: string
          user_id: string
          welcome_granted_at: string | null
        }
        ComputedFields: never
        Insert: {
          balance?: number
          plan?: string
          updated_at?: string
          user_id: string
          welcome_granted_at?: string | null
        }
        Update: {
          balance?: number
          plan?: string
          updated_at?: string
          user_id?: string
          welcome_granted_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_credits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      user_settings: {
        Row: {
          default_allow_remix: boolean
          language: string
          notify_comments: boolean
          notify_follows: boolean
          notify_likes: boolean
          notify_messages: boolean
          prefs: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          default_allow_remix?: boolean
          language?: string
          notify_comments?: boolean
          notify_follows?: boolean
          notify_likes?: boolean
          notify_messages?: boolean
          prefs?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          default_allow_remix?: boolean
          language?: string
          notify_comments?: boolean
          notify_follows?: boolean
          notify_likes?: boolean
          notify_messages?: boolean
          prefs?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      verification_requests: {
        Row: {
          category: string
          consented_at: string
          country_code: string | null
          created_at: string
          currency: string
          decision_note: string
          exponent: number
          full_name: string
          id: string
          id_document_url: string
          payment_reference: string | null
          price_minor: number
          reviewed_at: string | null
          reviewed_by: string | null
          selfie_url: string
          status: string
          tier: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          consented_at?: string
          country_code?: string | null
          created_at?: string
          currency: string
          decision_note?: string
          exponent: number
          full_name: string
          id?: string
          id_document_url: string
          payment_reference?: string | null
          price_minor: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          selfie_url: string
          status?: string
          tier: string
          user_id: string
        }
        Update: {
          category?: string
          consented_at?: string
          country_code?: string | null
          created_at?: string
          currency?: string
          decision_note?: string
          exponent?: number
          full_name?: string
          id?: string
          id_document_url?: string
          payment_reference?: string | null
          price_minor?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          selfie_url?: string
          status?: string
          tier?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "verification_requests_tier_fkey"
            columns: ["tier"]
            isOneToOne: false
            referencedRelation: "verification_tiers"
            referencedColumns: ["tier"]
          },
          {
            foreignKeyName: "verification_requests_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      verification_tiers: {
        Row: {
          currency: string
          exponent: number
          position: number
          price_minor: number
          tier: string
        }
        ComputedFields: never
        Insert: {
          currency: string
          exponent: number
          position: number
          price_minor: number
          tier: string
        }
        Update: {
          currency?: string
          exponent?: number
          position?: number
          price_minor?: number
          tier?: string
        }
        Relationships: []
      }
      video_jobs: {
        Row: {
          created_at: string
          credit_cost: number | null
          error: string | null
          gateway_job_id: string
          id: string
          input_path: string | null
          prompt: string
          status: string
          template_id: string | null
          user_id: string
          video_path: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credit_cost?: number | null
          error?: string | null
          gateway_job_id: string
          id?: string
          input_path?: string | null
          prompt: string
          status?: string
          template_id?: string | null
          user_id: string
          video_path?: string | null
        }
        Update: {
          created_at?: string
          credit_cost?: number | null
          error?: string | null
          gateway_job_id?: string
          id?: string
          input_path?: string | null
          prompt?: string
          status?: string
          template_id?: string | null
          user_id?: string
          video_path?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "video_jobs_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "ai_templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_jobs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      visitor_sessions: {
        Row: {
          expires_at: string
          id: string
          label: number
          last_comment_at: string | null
          last_event_at: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          expires_at?: string
          id?: string
          label?: never
          last_comment_at?: string | null
          last_event_at?: string | null
          token_hash: string
        }
        Update: {
          expires_at?: string
          id?: string
          label?: never
          last_comment_at?: string | null
          last_event_at?: string | null
          token_hash?: string
        }
        Relationships: []
      }
      webauthn_challenges: {
        Row: {
          challenge: string
          created_at: string
          expires_at: string
          id: string
          ip_hash: string | null
          purpose: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          challenge: string
          created_at?: string
          expires_at?: string
          id?: string
          ip_hash?: string | null
          purpose: string
          user_id?: string | null
        }
        Update: {
          challenge?: string
          created_at?: string
          expires_at?: string
          id?: string
          ip_hash?: string | null
          purpose?: string
          user_id?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      account_status: { Args: { _uid: string }; Returns: string }
      ack_push_delivery: {
        Args: { _id: string; _opened: boolean }
        Returns: undefined
      }
      add_usage_seconds: {
        Args: { _day: string; _seconds: number }
        Returns: number
      }
      admin_audit: {
        Args: { _limit?: number }
        Returns: {
          action: string
          actor_username: string
          created_at: string
          details: Json
          id: string
          target_username: string
        }[]
      }
      admin_content_history: {
        Args: { _limit?: number }
        Returns: {
          action: string
          actor_username: string
          created_at: string
          details: Json
          id: string
          target_username: string
        }[]
      }
      admin_list_accounts: {
        Args: {
          _limit?: number
          _offset?: number
          _q?: string
          _status?: string
        }
        Returns: {
          country_name: string
          created_at: string
          deactivated_at: string
          dial_code: string
          display_name: string
          email: string
          followers_count: number
          id: string
          last_seen_at: string
          plan: string
          posts_count: number
          reports_against: number
          role: string
          status: string
          total: number
          username: string
        }[]
      }
      admin_list_admins: {
        Args: Record<PropertyKey, never>
        Returns: {
          display_name: string
          email: string
          id: string
          role: string
          username: string
        }[]
      }
      admin_list_comments: {
        Args: { _limit?: number; _offset?: number; _q?: string }
        Returns: {
          author_name: string
          author_username: string
          body: string
          created_at: string
          id: string
          post_author: string
          post_id: string
          post_title: string
        }[]
      }
      admin_list_custom_categories: {
        Args: Record<PropertyKey, never>
        Returns: {
          custom_category: string
          display_name: string
          user_id: string
          username: string
        }[]
      }
      admin_list_groups: {
        Args: { _offset?: number; _q?: string }
        Returns: {
          category: string
          created_at: string
          disabled_at: string
          disabled_by_staff: boolean
          disabled_reason: string
          id: string
          members_count: number
          name: string
          open_reports: number
          owner_id: string
          owner_username: string
          posts_count: number
          privacy: string
        }[]
      }
      admin_list_moderation_flags: {
        Args: { _status?: string }
        Returns: {
          author_username: string
          categories: string[]
          created_at: string
          excerpt: string
          handled_at: string
          handled_by_username: string
          id: string
          note: string
          post_id: string
          severity: string
          status: string
          target_id: string
          target_kind: string
          top_score: number
        }[]
      }
      admin_list_permissions: {
        Args: Record<PropertyKey, never>
        Returns: {
          permissions: string[]
          user_id: string
        }[]
      }
      admin_list_posts: {
        Args: {
          _from?: string
          _kind?: string
          _limit?: number
          _offset?: number
          _q?: string
          _sort?: string
          _status?: string
          _to?: string
        }
        Returns: {
          author_country: string
          author_id: string
          author_name: string
          author_username: string
          caption: string
          cover_path: string
          created_at: string
          hidden_at: string
          hidden_reason: string
          id: string
          kind: string
          media_duration: number
          media_path: string
          n_comments: number
          n_likes: number
          n_reports: number
          n_shares: number
          n_views: number
          title: string
          total: number
        }[]
      }
      admin_list_reports: {
        Args: { _status?: string }
        Returns: {
          created_at: string
          details: string
          group_id: string
          group_name: string
          handled_at: string
          handled_by_username: string
          id: string
          post_id: string
          post_kind: string
          post_title: string
          reason: string
          reporter_username: string
          resolution_note: string
          status: string
          target_user_id: string
          target_username: string
        }[]
      }
      admin_list_templates: {
        Args: Record<PropertyKey, never>
        Returns: {
          category: string
          cover_url: string
          created_at: string
          credit_cost: number
          description: string
          fields: Json
          id: string
          input_kind: string
          is_published: boolean
          kind: string
          prompt_template: string
          settings: Json
          slug: string
          subcategory: string
          title: string
          updated_at: string
          users_count: number
          uses_30d: number
          uses_7d: number
          uses_total: number
        }[]
      }
      admin_list_users: {
        Args: { _limit?: number; _offset?: number; _q?: string }
        Returns: {
          created_at: string
          deactivated_at: string
          display_name: string
          email: string
          followers_count: number
          id: string
          last_seen_at: string
          plan: string
          posts_count: number
          reports_against: number
          role: string
          username: string
        }[]
      }
      admin_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_post_media: { Args: { _post_id: string }; Returns: Json }
      admin_push_status: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_remove_comment: {
        Args: { _id: string; _reason: string }
        Returns: undefined
      }
      admin_remove_post: {
        Args: { _post_id: string; _reason?: string }
        Returns: Json
      }
      admin_resolve_moderation_flag: {
        Args: { _id: string; _note?: string; _status: string }
        Returns: undefined
      }
      admin_resolve_report: {
        Args: { _id: string; _note?: string; _status: string }
        Returns: undefined
      }
      admin_review_custom_category: {
        Args: { _approve: boolean; _user: string }
        Returns: undefined
      }
      admin_save_template: {
        Args: { _data: Json; _id: string }
        Returns: string
      }
      admin_set_admin: {
        Args: { _grant: boolean; _target: string }
        Returns: undefined
      }
      admin_set_group_disabled: {
        Args: { _disabled: boolean; _group: string; _reason?: string }
        Returns: undefined
      }
      admin_set_permissions: {
        Args: { _perms: string[]; _target: string }
        Returns: undefined
      }
      admin_set_plan: {
        Args: { _plan: string; _target: string }
        Returns: undefined
      }
      admin_set_post_hidden: {
        Args: { _hidden: boolean; _post_id: string; _reason?: string }
        Returns: undefined
      }
      admin_set_suspended: {
        Args: { _reason?: string; _suspended: boolean; _target: string }
        Returns: undefined
      }
      admin_set_template_published: {
        Args: { _id: string; _published: boolean }
        Returns: undefined
      }
      admin_update_share_settings: { Args: { _data: Json }; Returns: undefined }
      admin_user_detail: { Args: { _target: string }; Returns: Json }
      ai_admin_set_provider: {
        Args: { _enabled: boolean; _provider: string }
        Returns: Json
      }
      ai_admin_set_route: {
        Args: { _capability: string; _order: string[] }
        Returns: Json
      }
      ai_admin_state: { Args: Record<PropertyKey, never>; Returns: Json }
      assert_sensitive: { Args: Record<PropertyKey, never>; Returns: undefined }
      assert_step_up: { Args: Record<PropertyKey, never>; Returns: undefined }
      assistant_admin_set: {
        Args: {
          _daily: number
          _enabled: boolean
          _hourly: number
          _model_tier: string
        }
        Returns: Json
      }
      assistant_admin_state: { Args: Record<PropertyKey, never>; Returns: Json }
      assistant_begin: {
        Args: { _chars_in: number; _kind: string; _user: string }
        Returns: Json
      }
      assistant_finish: {
        Args: {
          _chars_out: number
          _id: number
          _ok: boolean
          _provider: string
        }
        Returns: undefined
      }
      assistant_status: { Args: Record<PropertyKey, never>; Returns: Json }
      audience_list: {
        Args: {
          _country?: string
          _from?: string
          _kind: string
          _limit?: number
          _offset?: number
          _q?: string
          _status?: string
          _to?: string
        }
        Returns: {
          account_status: string
          avatar_url: string
          country_code: string
          device: string
          display_name: string
          first_seen_at: string
          label: number
          last_seen_at: string
          registered_at: string
          row_id: string
          total: number
          user_id: string
          username: string
          visits: number
        }[]
      }
      audience_record_visit: {
        Args: {
          _country: string
          _device: string
          _key_hash: string
          _user_id: string
        }
        Returns: undefined
      }
      audience_summary: { Args: { _from: string; _to: string }; Returns: Json }
      boost_audience_size: {
        Args: {
          _age_max: number
          _age_min: number
          _cities: string[]
          _countries: string[]
          _type: string
          _user: string
        }
        Returns: number
      }
      boost_control: {
        Args: { _action: string; _id: string; _user: string }
        Returns: Json
      }
      boost_create: {
        Args: {
          _amount_minor: number
          _config: Json
          _countries: string[]
          _currency: string
          _days: number
          _post: string
          _provider: string
          _request: string
          _start: string
          _test: boolean
          _user: string
        }
        Returns: Json
      }
      boost_settings_set: {
        Args: {
          _cpm_minor: number
          _max_days: number
          _max_minor: number
          _min_minor: number
        }
        Returns: undefined
      }
      boost_settle: {
        Args: {
          _amount_minor: number
          _currency: string
          _id: string
          _provider: string
          _reference: string
        }
        Returns: boolean
      }
      boost_state: {
        Args: {
          _id: string
          _provider: string
          _session?: string
          _state: string
          _url?: string
        }
        Returns: undefined
      }
      can_join_live: { Args: { _id: string }; Returns: boolean }
      can_view_group: { Args: { _group: string }; Returns: boolean }
      can_view_post: {
        Args: {
          _author: string
          _deactivated: string
          _locked: boolean
          _visibility: string
        }
        Returns: boolean
      }
      claim_push_event: {
        Args: { _id: string }
        Returns: {
          actor_id: string | null
          created_at: string
          expires_at: string
          id: string
          path: string
          processed_at: string | null
          source_id: string
          status: string
          type: string
          user_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "push_events"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      claim_welcome_credits: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      clear_my_phone: { Args: Record<PropertyKey, never>; Returns: undefined }
      coin_admin_data: { Args: Record<PropertyKey, never>; Returns: Json }
      coin_admin_find_user: { Args: { _username: string }; Returns: Json }
      coin_admin_grant: {
        Args: {
          _channel: string
          _fee_minor: number
          _note?: string
          _price: string
          _reference: string
          _request: string
          _user: string
        }
        Returns: Json
      }
      coin_admin_save: { Args: { _data: Json; _kind: string }; Returns: string }
      coin_catalogue: { Args: Record<PropertyKey, never>; Returns: Json }
      coin_create_order: {
        Args: { _channel: string; _price: string; _request: string }
        Returns: Json
      }
      coin_debit_gift: {
        Args: {
          _amount: number
          _gift: string
          _recipient: string
          _reference: string
          _user: string
        }
        Returns: string
      }
      coin_get_wallet: { Args: Record<PropertyKey, never>; Returns: Json }
      coin_provider_state: {
        Args: {
          _order: string
          _provider: string
          _state: string
          _url?: string
        }
        Returns: undefined
      }
      coin_record_net_verification: {
        Args: {
          _fee_minor: number
          _net_minor: number
          _order: string
          _provider: string
          _reference: string
          _verification: string
        }
        Returns: string
      }
      coin_refund_verified: {
        Args: {
          _event: string
          _order: string
          _provider: string
          _reason: string
          _reference: string
          _source: string
          _voided_at: string
        }
        Returns: boolean
      }
      coin_set_default_method: { Args: { _id: string }; Returns: undefined }
      coin_settle_verified: {
        Args: {
          _amount_minor: number
          _currency: string
          _event: string
          _order: string
          _provider: string
          _reference: string
        }
        Returns: boolean
      }
      command_private_call: {
        Args: { _action: string; _id: string }
        Returns: undefined
      }
      confirm_private_call: {
        Args: { _connected: boolean; _id: string; _user: string }
        Returns: undefined
      }
      contest_draw: { Args: { _post: string }; Returns: string }
      contest_join: { Args: { _post: string }; Returns: undefined }
      creator_contents: {
        Args: { _kind: string; _limit?: number }
        Returns: Json
      }
      creator_dashboard: {
        Args: { _from: string; _to: string; _tz?: string }
        Returns: Json
      }
      creator_earnings: {
        Args: { _from: string; _kind?: string; _limit?: number; _to: string }
        Returns: Json
      }
      creator_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      creator_source_set: {
        Args: {
          _reason?: string
          _source: string
          _status: string
          _user: string
        }
        Returns: Json
      }
      creator_source_status: {
        Args: { _source: string; _user: string }
        Returns: string
      }
      creator_sources_admin: { Args: { _username: string }; Returns: Json }
      creator_sources_of: { Args: { _user: string }; Returns: Json }
      creator_stats: { Args: { _from: string; _to: string }; Returns: Json }
      disable_push_device: { Args: { _id: string }; Returns: undefined }
      expire_single_private_call: { Args: { _id: string }; Returns: undefined }
      founder_id: { Args: Record<PropertyKey, never>; Returns: string }
      get_group: {
        Args: { _id: string }
        Returns: {
          avatar_path: string
          can_view: boolean
          category: string
          cover_path: string
          created_at: string
          description: string
          disabled: boolean
          disabled_by_staff: boolean
          disabled_reason: string
          id: string
          join_mode: string
          members_count: number
          my_pending: string
          my_permissions: string[]
          my_role: string
          name: string
          pending_requests: number
          privacy: string
          rules: string
        }[]
      }
      get_live_public: {
        Args: { _id?: string }
        Returns: {
          cover_path: string
          host_avatar_url: string
          host_display_name: string
          host_id: string
          host_username: string
          id: string
          source_kind: string
          started_at: string
          status: string
          title: string
          total_views: number
          viewers_count: number
        }[]
      }
      get_public_profile: {
        Args: { _username: string }
        Returns: {
          account_type: string
          avatar_url: string
          bio: string
          categories: string[]
          city: string
          country: string
          country_code: string
          cover_url: string
          created_at: string
          custom_category: string
          display_name: string
          follow_policy: string
          followers_count: number
          following_count: number
          id: string
          is_founder: boolean
          is_locked: boolean
          is_professional: boolean
          likes_count: number
          online: boolean
          posts_count: number
          social_links: Json
          username: string
          website: string
        }[]
      }
      get_share_settings: { Args: Record<PropertyKey, never>; Returns: Json }
      get_story_share: {
        Args: { _story_id: string }
        Returns: {
          author_avatar_url: string
          author_display_name: string
          author_id: string
          author_username: string
          can_view: boolean
          created_at: string
          expires_at: string
          id: string
          is_expired: boolean
          media_path: string
          media_type: string
          overlay_text: string
        }[]
      }
      get_template_for_run: {
        Args: { _slug: string }
        Returns: {
          credit_cost: number
          fields: Json
          id: string
          input_kind: string
          kind: string
          prompt_template: string
          settings: Json
          slug: string
          title: string
        }[]
      }
      gift_admin_data: { Args: Record<PropertyKey, never>; Returns: Json }
      gift_admin_revenue_config: {
        Args: { _creator_percent: number }
        Returns: undefined
      }
      gift_admin_save: { Args: { _data: Json }; Returns: string }
      gift_catalogue_list: { Args: Record<PropertyKey, never>; Returns: Json }
      gift_earning_held: {
        Args: { _created: string; _send: string }
        Returns: boolean
      }
      gift_find_recipient: { Args: { _username: string }; Returns: Json }
      gift_history: {
        Args: { _direction?: string; _offset?: number }
        Returns: Json
      }
      gift_hold_set: {
        Args: { _hold: boolean; _reason?: string; _send: string }
        Returns: Json
      }
      gift_notification_context: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      gift_quote: {
        Args: { _gift: string; _kind: string; _target: string }
        Returns: Json
      }
      gift_resolve_recipient: {
        Args: { _kind: string; _target: string }
        Returns: string
      }
      gift_revenue_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      gift_send: {
        Args: {
          _expected_price: number
          _gift: string
          _kind: string
          _message?: string
          _quantity?: number
          _request: string
          _target: string
        }
        Returns: Json
      }
      group_can: {
        Args: { _cap: string; _group: string; _user: string }
        Returns: boolean
      }
      group_create: {
        Args: {
          _avatar?: string
          _category: string
          _cover?: string
          _description: string
          _join_mode: string
          _name: string
          _privacy: string
          _rules: string
        }
        Returns: string
      }
      group_delete: {
        Args: { _confirm_name: string; _group: string }
        Returns: undefined
      }
      group_image_ok: {
        Args: { _current: string; _path: string }
        Returns: boolean
      }
      group_invite: { Args: { _group: string; _user: string }; Returns: string }
      group_join: { Args: { _group: string }; Returns: string }
      group_leave: { Args: { _group: string }; Returns: undefined }
      group_notify: {
        Args: {
          _actor: string
          _group: string
          _post?: string
          _type: string
          _user: string
        }
        Returns: undefined
      }
      group_notify_staff: {
        Args: { _actor: string; _group: string; _type: string }
        Returns: undefined
      }
      group_rank: { Args: { _role: string }; Returns: number }
      group_remove_member: {
        Args: { _group: string; _user: string }
        Returns: undefined
      }
      group_remove_post: { Args: { _post: string }; Returns: undefined }
      group_review_request: {
        Args: { _accept: boolean; _group: string; _user: string }
        Returns: undefined
      }
      group_role: { Args: { _group: string; _user: string }; Returns: string }
      group_set_disabled: {
        Args: { _disabled: boolean; _group: string }
        Returns: undefined
      }
      group_set_role: {
        Args: {
          _group: string
          _permissions?: string[]
          _role: string
          _user: string
        }
        Returns: undefined
      }
      group_transfer_ownership: {
        Args: { _confirm_name: string; _group: string; _user: string }
        Returns: undefined
      }
      group_update: {
        Args: {
          _avatar: string
          _category: string
          _cover: string
          _description: string
          _group: string
          _join_mode: string
          _name: string
          _privacy: string
          _rules: string
        }
        Returns: undefined
      }
      has_admin_permission: {
        Args: { _perm: string; _uid: string }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      home_suggestions: {
        Args: { _limit?: number; _seed?: number }
        Returns: {
          avatar_url: string
          display_name: string
          id: string
          mutual_count: number
          reason: string
          username: string
        }[]
      }
      integrity_admin_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      integrity_use_challenge: {
        Args: { _nonce: string; _user: string }
        Returns: boolean
      }
      is_blocked_between: { Args: { _a: string; _b: string }; Returns: boolean }
      is_founder: { Args: { _uid: string }; Returns: boolean }
      is_post_owner: {
        Args: { _post_id: string; _user_id: string }
        Returns: boolean
      }
      is_published_video: { Args: { _path: string }; Returns: boolean }
      is_staff: { Args: { _uid: string }; Returns: boolean }
      is_verified: { Args: { _user: string }; Returns: boolean }
      list_active_stories: {
        Args: Record<PropertyKey, never>
        Returns: {
          author_avatar_url: string
          author_display_name: string
          author_id: string
          author_username: string
          created_at: string
          expires_at: string
          id: string
          media_path: string
          media_type: string
          overlay_text: string
          seen: boolean
          views_count: number
        }[]
      }
      list_blocked_users: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          blocked_at: string
          display_name: string
          id: string
          username: string
        }[]
      }
      list_comments: {
        Args: { _post_id: string }
        Returns: {
          author_avatar_url: string
          author_display_name: string
          author_id: string
          author_username: string
          body: string
          can_delete: boolean
          created_at: string
          id: string
          parent_id: string
        }[]
      }
      list_direct_conversations: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          conversation_id: string
          display_name: string
          last_at: string
          last_body: string
          last_post_id: string
          last_sender_id: string
          online: boolean
          other_id: string
          unread_count: number
          username: string
        }[]
      }
      list_direct_messages: {
        Args: { _conversation_id: string }
        Returns: {
          body: string
          created_at: string
          id: string
          post_id: string
          sender_id: string
        }[]
      }
      list_direct_presence: {
        Args: Record<PropertyKey, never>
        Returns: {
          last_seen_at: string
          online: boolean
          other_id: string
        }[]
      }
      list_follow_users: {
        Args: { _kind: string }
        Returns: {
          avatar_url: string
          display_name: string
          followed_at: string
          i_follow: boolean
          id: string
          is_founder: boolean
          username: string
        }[]
      }
      list_group_members: {
        Args: { _group: string; _limit?: number; _offset?: number }
        Returns: {
          avatar_url: string
          display_name: string
          joined_at: string
          permissions: string[]
          role: string
          user_id: string
          username: string
        }[]
      }
      list_group_posts: {
        Args: { _group: string; _limit?: number; _offset?: number }
        Returns: {
          allow_remix: boolean
          author_avatar_url: string
          author_display_name: string
          author_id: string
          author_location: string
          author_username: string
          caption: string
          category: string
          comments_count: number
          cover_path: string
          created_at: string
          id: string
          kind: string
          liked_by_me: boolean
          likes_count: number
          media_duration: number
          media_path: string
          overlay_text: string
          remix_of: string
          remix_of_title: string
          remix_of_username: string
          saved_by_me: boolean
          saves_count: number
          score: number
          shares_count: number
          source: string
          title: string
          trim_end: number
          trim_start: number
          views_count: number
          volume: number
        }[]
      }
      list_group_requests: {
        Args: { _group: string }
        Returns: {
          actor_username: string
          avatar_url: string
          created_at: string
          display_name: string
          kind: string
          user_id: string
          username: string
        }[]
      }
      list_groups: {
        Args: {
          _limit?: number
          _offset?: number
          _q?: string
          _scope?: string
        }
        Returns: {
          avatar_path: string
          category: string
          description: string
          disabled: boolean
          id: string
          join_mode: string
          members_count: number
          my_pending: string
          my_role: string
          name: string
          privacy: string
        }[]
      }
      list_live_comments: {
        Args: { _id: string }
        Returns: {
          body: string
          created_at: string
          display_name: string
          id: string
          username: string
        }[]
      }
      list_live_streams: {
        Args: Record<PropertyKey, never>
        Returns: {
          host_avatar_url: string
          host_display_name: string
          host_id: string
          host_username: string
          id: string
          peak_viewers: number
          started_at: string
          status: string
          title: string
          total_viewers: number
        }[]
      }
      list_my_referrals: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          created_at: string
          display_name: string
          id: string
          username: string
        }[]
      }
      list_notifications: {
        Args: Record<PropertyKey, never>
        Returns: {
          actor_avatar_url: string
          actor_display_name: string
          actor_id: string
          actor_username: string
          created_at: string
          group_id: string
          group_name: string
          id: string
          live_id: string
          live_title: string
          post_id: string
          post_title: string
          read_at: string
          type: string
        }[]
      }
      list_phone_contacts: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          display_name: string
          invited_at: string
          member_id: string
          name: string
          other_numbers: string[]
          phone: string
          username: string
        }[]
      }
      list_posts: {
        Args: {
          _author_id?: string
          _kind?: string
          _limit?: number
          _mode?: string
          _offset?: number
          _post_id?: string
        }
        Returns: {
          allow_remix: boolean
          author_avatar_url: string
          author_display_name: string
          author_id: string
          author_location: string
          author_username: string
          caption: string
          category: string
          comments_count: number
          cover_path: string
          created_at: string
          id: string
          kind: string
          liked_by_me: boolean
          likes_count: number
          media_duration: number
          media_path: string
          overlay_text: string
          remix_of: string
          remix_of_title: string
          remix_of_username: string
          saved_by_me: boolean
          saves_count: number
          score: number
          shares_count: number
          source: string
          title: string
          trim_end: number
          trim_start: number
          views_count: number
          volume: number
        }[]
      }
      list_private_calls: {
        Args: Record<PropertyKey, never>
        Returns: {
          accepted_at: string | null
          callee_id: string
          callee_seen_at: string | null
          caller_id: string
          caller_seen_at: string
          connected_at: string | null
          created_at: string
          ended_at: string | null
          id: string
          kind: string
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "private_calls"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      list_story_viewers: {
        Args: { _story_id: string }
        Returns: {
          avatar_url: string
          display_name: string
          username: string
          viewed_at: string
          viewer_id: string
        }[]
      }
      list_templates: {
        Args: Record<PropertyKey, never>
        Returns: {
          category: string
          cover_url: string
          created_at: string
          credit_cost: number
          description: string
          fields: Json
          id: string
          input_kind: string
          kind: string
          settings: Json
          slug: string
          subcategory: string
          title: string
          used_by_me: boolean
          uses_7d: number
          uses_total: number
        }[]
      }
      list_video_posts: {
        Args: { _author_id?: string }
        Returns: {
          author_avatar_url: string
          author_display_name: string
          author_id: string
          author_username: string
          caption: string
          created_at: string
          id: string
          overlay_text: string
          source: string
          title: string
          trim_end: number
          trim_start: number
          video_path: string
          volume: number
        }[]
      }
      list_voice_messages: {
        Args: { _conversation: string }
        Returns: {
          id: string
          sender_id: string
          voice_duration: number
          voice_mime: string
          voice_path: string
        }[]
      }
      live_finalize_replay: {
        Args: {
          _duration: number
          _mime: string
          _path: string
          _publish: boolean
          _stream: string
          _title: string
        }
        Returns: string
      }
      live_gift_totals: { Args: { _stream: string }; Returns: Json }
      live_host_audience: {
        Args: { _id: string }
        Returns: {
          avatar_url: string
          display_name: string
          user_id: string
          username: string
        }[]
      }
      live_invite_member: {
        Args: { _stream: string; _target: string }
        Returns: Json
      }
      live_social_counts: {
        Args: { _ids: string[] }
        Returns: {
          followers: number
          user_id: string
        }[]
      }
      mark_direct_conversation_read: {
        Args: { _conversation_id: string }
        Returns: undefined
      }
      mark_notifications_read: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      mark_phone_contact_invited: {
        Args: { _phone: string }
        Returns: undefined
      }
      market_admin: { Args: { _kind: string; _status?: string }; Returns: Json }
      market_admin_category: {
        Args: {
          _active: boolean
          _id: string
          _name: string
          _position: number
        }
        Returns: undefined
      }
      market_admin_commission: { Args: { _bps: number }; Returns: undefined }
      market_admin_online: { Args: { _on: boolean }; Returns: undefined }
      market_admin_payments: { Args: Record<PropertyKey, never>; Returns: Json }
      market_admin_product: {
        Args: { _hidden: boolean; _id: string; _reason?: string }
        Returns: undefined
      }
      market_admin_report: {
        Args: { _id: string; _note: string }
        Returns: undefined
      }
      market_admin_store: {
        Args: { _action: string; _id: string; _reason?: string }
        Returns: undefined
      }
      market_card: { Args: { _pid: string; _viewer: string }; Returns: Json }
      market_cart: { Args: Record<PropertyKey, never>; Returns: Json }
      market_cart_set: {
        Args: {
          _color: string
          _product: string
          _quantity: number
          _size: string
          _variant: string
        }
        Returns: Json
      }
      market_catalogue: { Args: { _f?: Json }; Returns: Json }
      market_checkout: { Args: { _p: Json }; Returns: Json }
      market_checkout_online: { Args: { _p: Json }; Returns: Json }
      market_favorite_set: {
        Args: { _on: boolean; _product: string }
        Returns: undefined
      }
      market_member: { Args: Record<PropertyKey, never>; Returns: string }
      market_order_action: {
        Args: { _action: string; _id: string; _note?: string }
        Returns: Json
      }
      market_order_json: { Args: { _oid: string }; Returns: Json }
      market_orders_list: { Args: { _role: string }; Returns: Json }
      market_overview: { Args: Record<PropertyKey, never>; Returns: Json }
      market_own_path: {
        Args: { _path: string; _uid: string }
        Returns: boolean
      }
      market_pay_access: { Args: Record<PropertyKey, never>; Returns: string }
      market_pay_begin: {
        Args: { _order: string; _provider: string; _uid: string }
        Returns: {
          amount_minor: number
          buyer_id: string | null
          created_at: string
          currency: string
          exponent: number
          external_reference: string | null
          id: string
          order_id: string
          paid_at: string | null
          provider: string
          refunded_at: string | null
          session_id: string | null
          session_url: string | null
          status: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "market_payments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      market_pay_mode: { Args: { _uid: string }; Returns: string }
      market_pay_refund: {
        Args: { _id: string; _provider: string; _reference: string }
        Returns: boolean
      }
      market_pay_session: {
        Args: { _id: string; _session_id: string; _url: string }
        Returns: undefined
      }
      market_pay_settle: {
        Args: {
          _amount_minor: number
          _currency: string
          _id: string
          _provider: string
          _reference: string
        }
        Returns: boolean
      }
      market_pay_state: {
        Args: { _id: string; _provider: string; _state: string }
        Returns: undefined
      }
      market_product: { Args: { _id: string }; Returns: Json }
      market_product_save: { Args: { _p: Json }; Returns: string }
      market_product_set: {
        Args: { _action: string; _id: string; _value?: number }
        Returns: undefined
      }
      market_report: {
        Args: {
          _details: string
          _product: string
          _reason: string
          _store: string
        }
        Returns: undefined
      }
      market_review_save: {
        Args: { _comment: string; _product: string; _rating: number }
        Returns: undefined
      }
      market_seller: { Args: Record<PropertyKey, never>; Returns: Json }
      market_seller_revenue: { Args: Record<PropertyKey, never>; Returns: Json }
      market_store_public: { Args: { _slug: string }; Returns: Json }
      market_store_save: { Args: { _p: Json }; Returns: Json }
      match_contacts: {
        Args: { _numbers: string[] }
        Returns: {
          avatar_url: string
          display_name: string
          i_follow: boolean
          id: string
          username: string
        }[]
      }
      match_selected_contacts: {
        Args: { _numbers: string[] }
        Returns: {
          avatar_url: string
          display_name: string
          i_follow: boolean
          id: string
          number: string
          username: string
        }[]
      }
      monetization_countries_admin: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      monetization_country_set: {
        Args: { _active: boolean; _code: string }
        Returns: Json
      }
      monetization_source_enabled: {
        Args: { _source: string }
        Returns: boolean
      }
      monetization_switch_set: {
        Args: { _enabled: boolean; _source: string }
        Returns: Json
      }
      monetization_switches: { Args: Record<PropertyKey, never>; Returns: Json }
      monetization_switches_all: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      my_admin_permissions: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      my_creator_sources: { Args: Record<PropertyKey, never>; Returns: Json }
      my_payment_access: { Args: Record<PropertyKey, never>; Returns: Json }
      my_push_devices: {
        Args: Record<PropertyKey, never>
        Returns: {
          enabled: boolean
          expired: boolean
          id: string
          label: string
          updated_at: string
        }[]
      }
      my_referral_code: { Args: Record<PropertyKey, never>; Returns: string }
      my_staff_role: { Args: Record<PropertyKey, never>; Returns: string }
      open_direct_conversation: {
        Args: { _recipient: string }
        Returns: string
      }
      owner_dashboard: { Args: Record<PropertyKey, never>; Returns: Json }
      payment_access: { Args: { _uid: string }; Returns: string }
      payment_admin_transactions: {
        Args: { _limit?: number; _mode: string; _status?: string }
        Returns: Json
      }
      payment_gateway_admin: { Args: Record<PropertyKey, never>; Returns: Json }
      payment_gateway_products: {
        Args: {
          _coins: boolean
          _methods: string[]
          _premium: boolean
          _pro: boolean
        }
        Returns: undefined
      }
      payment_gateway_set: {
        Args: { _live: boolean; _public: boolean }
        Returns: Json
      }
      payment_gateway_state: { Args: Record<PropertyKey, never>; Returns: Json }
      payment_product_access: {
        Args: { _product: string; _uid: string }
        Returns: string
      }
      payment_test_access: { Args: { _uid: string }; Returns: boolean }
      payment_tester_list: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          display_name: string
          user_id: string
          username: string
        }[]
      }
      payment_tester_set: {
        Args: { _on: boolean; _username: string }
        Returns: undefined
      }
      payout_admin_decide: {
        Args: {
          _action: string
          _id: string
          _note?: string
          _reference?: string
        }
        Returns: Json
      }
      payout_admin_list: { Args: Record<PropertyKey, never>; Returns: Json }
      payout_balances: {
        Args: { _user: string }
        Returns: {
          available_minor: number
          currency: string
          earned_minor: number
          exponent: number
          held_minor: number
          minimum_minor: number
          paid_minor: number
          reserved_minor: number
        }[]
      }
      payout_cancel: { Args: { _id: string }; Returns: Json }
      payout_eligibility: { Args: { _user: string }; Returns: Json }
      payout_hold_release: { Args: Record<PropertyKey, never>; Returns: Json }
      payout_hold_status: { Args: Record<PropertyKey, never>; Returns: Json }
      payout_month_count: { Args: { _user: string }; Returns: number }
      payout_pause_set: {
        Args: { _note?: string; _paused: boolean }
        Returns: Json
      }
      payout_pause_state: { Args: Record<PropertyKey, never>; Returns: Json }
      payout_request: {
        Args: {
          _account: string
          _amount_minor: number
          _country: string
          _currency: string
          _holder: string
          _method: string
          _provider: string
          _request: string
        }
        Returns: Json
      }
      payout_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      payout_transfer_admin_list: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      payout_transfer_apply: {
        Args: {
          _amount?: string
          _currency?: string
          _environment: string
          _failure_code?: string
          _failure_message?: string
          _id: string
          _provider_tx?: string
          _status: string
        }
        Returns: Json
      }
      payout_transfer_begin: {
        Args: { _environment: string; _operator?: string; _request: string }
        Returns: Json
      }
      payout_transfer_test_begin: {
        Args: {
          _amount: string
          _currency: string
          _operator: string
          _phone: string
        }
        Returns: Json
      }
      phone_key: { Args: { _raw: string }; Returns: string }
      plan_create: {
        Args: {
          _amount_minor: number
          _currency: string
          _days: number
          _plan: string
          _provider: string
          _request: string
          _test: boolean
          _user: string
        }
        Returns: Json
      }
      plan_current: { Args: { _uid: string }; Returns: string }
      plan_refund_verified: {
        Args: { _id: string; _provider: string; _reference: string }
        Returns: boolean
      }
      plan_settle: {
        Args: {
          _amount_minor: number
          _currency: string
          _id: string
          _provider: string
          _reference: string
        }
        Returns: boolean
      }
      plan_state: {
        Args: {
          _id: string
          _provider: string
          _session?: string
          _state: string
          _url?: string
        }
        Returns: undefined
      }
      poll_vote: {
        Args: { _option: number; _post: string }
        Returns: undefined
      }
      post_article: { Args: { _id: string }; Returns: string }
      post_due: { Args: { _id: string }; Returns: undefined }
      post_extras: {
        Args: { _ids: string[] }
        Returns: {
          contest_ends_at: string
          contest_entries: number
          contest_joined: boolean
          contest_prize: string
          contest_winner_username: string
          counts_hidden: boolean
          expires_at: string
          format: string
          label: string
          poll_counts: number[]
          poll_my_vote: number
          poll_options: string[]
          post_id: string
          quiet: boolean
          scheduled_for: string
          scheduled_visibility: string
        }[]
      }
      post_premium: {
        Args: { _ids: string[] }
        Returns: {
          locked: boolean
          post_id: string
        }[]
      }
      post_set_premium: {
        Args: { _on: boolean; _post: string }
        Returns: undefined
      }
      post_view_counts: {
        Args: { _ids: string[] }
        Returns: {
          post_id: string
          total_views: number
          unique_viewers: number
        }[]
      }
      posts_notify_followers: { Args: { _post: string }; Returns: undefined }
      push_notification: {
        Args: { _actor: string; _post: string; _type: string; _user: string }
        Returns: undefined
      }
      record_biometric_consent: {
        Args: { _kind: string; _version: string }
        Returns: undefined
      }
      record_invite_share: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      record_legal_consent: {
        Args: {
          _checked_at?: string
          _documents: string[]
          _source: string
          _user_agent?: string
          _version: string
        }
        Returns: string
      }
      record_live_hearts: {
        Args: {
          _quantity: number
          _request: string
          _session: string
          _stream: string
        }
        Returns: number
      }
      record_member_post_consultation: {
        Args: { _event: string; _post: string }
        Returns: undefined
      }
      record_post_share: {
        Args: { _channel: string; _post_id: string }
        Returns: undefined
      }
      record_post_view: { Args: { _post_id: string }; Returns: undefined }
      record_public_post_consultation: {
        Args: { _event: string; _hash: string; _post: string; _user?: string }
        Returns: undefined
      }
      record_story_view: { Args: { _story_id: string }; Returns: undefined }
      record_template_use: {
        Args: { _ref: string; _template_id: string; _user_id: string }
        Returns: undefined
      }
      redeem_referral: { Args: { _code: string }; Returns: string }
      refund_credits: {
        Args: { _amount: number; _reason: string; _user_id: string }
        Returns: undefined
      }
      register_communication_push: {
        Args: { _token: string }
        Returns: undefined
      }
      register_push_device: {
        Args: { _label: string; _token: string }
        Returns: string
      }
      remove_communication_push: {
        Args: { _token: string }
        Returns: undefined
      }
      revenue_dashboard: {
        Args: { _days?: number; _tz?: string }
        Returns: Json
      }
      save_phone_contacts: {
        Args: { _contacts: Json; _replace: boolean }
        Returns: number
      }
      search_profiles: {
        Args: { _q: string }
        Returns: {
          avatar_url: string
          display_name: string
          i_follow: boolean
          id: string
          is_founder: boolean
          username: string
        }[]
      }
      send_direct_message: {
        Args: { _body: string; _post_id?: string; _recipient_id: string }
        Returns: string
      }
      send_voice_message: {
        Args: {
          _duration: number
          _mime: string
          _path: string
          _recipient: string
        }
        Returns: string
      }
      set_my_phone: {
        Args: { _discoverable: boolean; _phone: string }
        Returns: undefined
      }
      set_phone_discoverable: {
        Args: { _discoverable: boolean }
        Returns: undefined
      }
      sms_auth_user_by_phone: { Args: { _phone: string }; Returns: string }
      sms_otp_begin: {
        Args: {
          _code_hash: string
          _daily_cap: number
          _id: string
          _ip_hash: string
          _phone: string
          _purpose: string
          _ttl_seconds: number
          _user: string
        }
        Returns: Json
      }
      sms_otp_mark: {
        Args: { _id: string; _sent: boolean }
        Returns: undefined
      }
      sms_otp_verify: {
        Args: {
          _code_hash: string
          _phone: string
          _purpose: string
          _user: string
        }
        Returns: Json
      }
      sms_signin_open: { Args: Record<PropertyKey, never>; Returns: boolean }
      spend_credits: {
        Args: { _amount: number; _reason: string }
        Returns: number
      }
      sport_claim_sync: {
        Args: {
          p_key: string
          p_kind: string
          p_kind_cap: number
          p_min_seconds: number
          p_total_cap: number
        }
        Returns: boolean
      }
      start_private_call: {
        Args: { _kind: string; _recipient: string }
        Returns: string
      }
      suggested_profiles: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_url: string
          display_name: string
          id: string
          mutual_count: number
          reason: string
          username: string
        }[]
      }
      touch_private_call: {
        Args: { _connected?: boolean; _id: string }
        Returns: undefined
      }
      treasury_balances: {
        Args: Record<PropertyKey, never>
        Returns: {
          available_minor: number
          currency: string
          exponent: number
          pending_minor: number
          refunded_minor: number
          total_minor: number
          withdrawn_minor: number
        }[]
      }
      treasury_summary: { Args: Record<PropertyKey, never>; Returns: Json }
      treasury_withdraw: {
        Args: {
          _amount_minor: number
          _currency: string
          _destination: string
          _method: string
          _note?: string
          _reference: string
        }
        Returns: Json
      }
      treasury_withdrawal_cancel: {
        Args: { _id: string; _note: string }
        Returns: Json
      }
      two_factor_gate: { Args: Record<PropertyKey, never>; Returns: undefined }
      unread_notifications_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      username_taken: { Args: { _username: string }; Returns: boolean }
      verification_admin_decide: {
        Args: {
          _action: string
          _id: string
          _note?: string
          _payment_reference?: string
        }
        Returns: Json
      }
      verification_admin_list: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      verification_cancel: { Args: Record<PropertyKey, never>; Returns: Json }
      verification_state: { Args: Record<PropertyKey, never>; Returns: Json }
      verification_submit: {
        Args: {
          _category: string
          _consent: boolean
          _document: string
          _full_name: string
          _selfie: string
          _tier: string
        }
        Returns: Json
      }
      verified_badges: { Args: { _ids: string[] }; Returns: string[] }
      viewer_relation: {
        Args: { _profile_id: string }
        Returns: {
          blocked_by_me: boolean
          blocked_me: boolean
          follows_me: boolean
          i_follow: boolean
        }[]
      }
      visitor_engage: {
        Args: {
          _action: string
          _body?: string
          _channel?: string
          _hash: string
          _kind: string
          _liked?: boolean
          _parent?: string
          _ref?: string
          _target: string
          _user?: string
        }
        Returns: undefined
      }
      withdraw_biometric_data: { Args: { _kind: string }; Returns: number }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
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
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
