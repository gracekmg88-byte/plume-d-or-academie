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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      annotations: {
        Row: {
          color: string
          content: string
          created_at: string
          id: string
          kind: string
          page_number: number
          publication_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          color?: string
          content?: string
          created_at?: string
          id?: string
          kind?: string
          page_number: number
          publication_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          color?: string
          content?: string
          created_at?: string
          id?: string
          kind?: string
          page_number?: number
          publication_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "annotations_publication_id_fkey"
            columns: ["publication_id"]
            isOneToOne: false
            referencedRelation: "publications"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          action: string
          created_at: string
          id: string
          new_value: string | null
          old_value: string | null
          record_id: string | null
          table_name: string
          user_id: string
        }
        Insert: {
          action: string
          created_at?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          record_id?: string | null
          table_name: string
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
          record_id?: string | null
          table_name?: string
          user_id?: string
        }
        Relationships: []
      }
      auth_audit_log: {
        Row: {
          created_at: string
          email: string | null
          event_type: string
          id: string
          is_admin: boolean | null
          metadata: Json | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email?: string | null
          event_type: string
          id?: string
          is_admin?: boolean | null
          metadata?: Json | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          event_type?: string
          id?: string
          is_admin?: boolean | null
          metadata?: Json | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      author_adjustments: {
        Row: {
          amount: number
          author_profile_id: string
          created_at: string
          created_by: string | null
          id: string
          period: string | null
          reason: string
        }
        Insert: {
          amount: number
          author_profile_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          period?: string | null
          reason: string
        }
        Update: {
          amount?: number
          author_profile_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          period?: string | null
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "author_adjustments_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "author_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      author_contract_acceptances: {
        Row: {
          accepted_at: string
          author_profile_id: string
          contract_id: string
          contract_sha256: string
          contract_version: string
          id: string
          ip_address: string | null
          submission_id: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          accepted_at?: string
          author_profile_id: string
          contract_id: string
          contract_sha256: string
          contract_version: string
          id?: string
          ip_address?: string | null
          submission_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          accepted_at?: string
          author_profile_id?: string
          contract_id?: string
          contract_sha256?: string
          contract_version?: string
          id?: string
          ip_address?: string | null
          submission_id?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "author_contract_acceptances_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "author_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "author_contract_acceptances_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "author_contracts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "author_contract_acceptances_submission_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "author_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      author_contracts: {
        Row: {
          activated_at: string | null
          author_share_rate: number
          body: string
          created_at: string
          created_by: string | null
          exclusivity_months: number
          id: string
          status: string
          title: string
          updated_at: string
          version: string
        }
        Insert: {
          activated_at?: string | null
          author_share_rate?: number
          body: string
          created_at?: string
          created_by?: string | null
          exclusivity_months: number
          id?: string
          status?: string
          title: string
          updated_at?: string
          version: string
        }
        Update: {
          activated_at?: string | null
          author_share_rate?: number
          body?: string
          created_at?: string
          created_by?: string | null
          exclusivity_months?: number
          id?: string
          status?: string
          title?: string
          updated_at?: string
          version?: string
        }
        Relationships: []
      }
      author_payments: {
        Row: {
          amount: number
          author_profile_id: string
          created_at: string
          currency: string
          id: string
          method: string
          note: string | null
          paid_at: string
          recorded_by: string | null
          transaction_reference: string
          withdrawal_request_id: string
        }
        Insert: {
          amount: number
          author_profile_id: string
          created_at?: string
          currency?: string
          id?: string
          method: string
          note?: string | null
          paid_at: string
          recorded_by?: string | null
          transaction_reference: string
          withdrawal_request_id: string
        }
        Update: {
          amount?: number
          author_profile_id?: string
          created_at?: string
          currency?: string
          id?: string
          method?: string
          note?: string | null
          paid_at?: string
          recorded_by?: string | null
          transaction_reference?: string
          withdrawal_request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "author_payments_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "author_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "author_payments_withdrawal_request_id_fkey"
            columns: ["withdrawal_request_id"]
            isOneToOne: true
            referencedRelation: "withdrawal_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      author_profile_reviews: {
        Row: {
          ai: Json | null
          author_profile_id: string
          auto_approved: boolean
          checks: Json
          created_at: string
          id: string
          requested_by: string | null
          score: number
          trigger: string
          verdict: string
        }
        Insert: {
          ai?: Json | null
          author_profile_id: string
          auto_approved?: boolean
          checks?: Json
          created_at?: string
          id?: string
          requested_by?: string | null
          score: number
          trigger: string
          verdict: string
        }
        Update: {
          ai?: Json | null
          author_profile_id?: string
          auto_approved?: boolean
          checks?: Json
          created_at?: string
          id?: string
          requested_by?: string | null
          score?: number
          trigger?: string
          verdict?: string
        }
        Relationships: [
          {
            foreignKeyName: "author_profile_reviews_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "author_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      author_publication_fees: {
        Row: {
          amount: number
          currency: string
          email_sent_at: string | null
          message: string | null
          note: string | null
          payment_method: string | null
          payment_reference: string | null
          requested_at: string | null
          requested_by: string | null
          settled_at: string | null
          settled_by: string | null
          status: string
          submission_id: string
        }
        Insert: { amount: number; status: string; submission_id: string }
        Update: { status?: string }
        Relationships: []
      }
      author_profiles: {
        Row: {
          admin_note: string | null
          author_id: string | null
          biography: string | null
          city: string | null
          country: string | null
          created_at: string
          id: string
          legal_name: string | null
          pen_name: string
          phone: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          admin_note?: string | null
          author_id?: string | null
          biography?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          id?: string
          legal_name?: string | null
          pen_name: string
          phone?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          admin_note?: string | null
          author_id?: string | null
          biography?: string | null
          city?: string | null
          country?: string | null
          created_at?: string
          id?: string
          legal_name?: string | null
          pen_name?: string
          phone?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "author_profiles_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "authors"
            referencedColumns: ["id"]
          },
        ]
      }
      author_submission_events: {
        Row: {
          actor_id: string | null
          cover_path: string | null
          created_at: string
          from_status: string | null
          id: number
          note: string | null
          pdf_path: string | null
          submission_id: string
          to_status: string
          version: number
        }
        Insert: {
          actor_id?: string | null
          cover_path?: string | null
          created_at?: string
          from_status?: string | null
          id?: never
          note?: string | null
          pdf_path?: string | null
          submission_id: string
          to_status: string
          version: number
        }
        Update: {
          actor_id?: string | null
          cover_path?: string | null
          created_at?: string
          from_status?: string | null
          id?: never
          note?: string | null
          pdf_path?: string | null
          submission_id?: string
          to_status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "author_submission_events_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "author_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      author_submissions: {
        Row: {
          admin_note: string | null
          author_bio: string | null
          author_name: string
          author_profile_id: string
          category: Database["public"]["Enums"]["content_category"]
          contract_acceptance_id: string | null
          cover_path: string | null
          created_at: string
          genre: string | null
          id: string
          keywords: string[]
          language: string
          page_count: number | null
          pdf_path: string | null
          publication_id: string | null
          published_at: string | null
          reference: string
          rejection_reason: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          submitted_at: string | null
          subtitle: string | null
          summary: string | null
          title: string
          updated_at: string
          user_id: string | null
          version: number
        }
        Insert: {
          admin_note?: string | null
          author_bio?: string | null
          author_name: string
          author_profile_id: string
          category?: Database["public"]["Enums"]["content_category"]
          contract_acceptance_id?: string | null
          cover_path?: string | null
          created_at?: string
          genre?: string | null
          id?: string
          keywords?: string[]
          language?: string
          page_count?: number | null
          pdf_path?: string | null
          publication_id?: string | null
          published_at?: string | null
          reference: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_at?: string | null
          subtitle?: string | null
          summary?: string | null
          title: string
          updated_at?: string
          user_id?: string | null
          version?: number
        }
        Update: {
          admin_note?: string | null
          author_bio?: string | null
          author_name?: string
          author_profile_id?: string
          category?: Database["public"]["Enums"]["content_category"]
          contract_acceptance_id?: string | null
          cover_path?: string | null
          created_at?: string
          genre?: string | null
          id?: string
          keywords?: string[]
          language?: string
          page_count?: number | null
          pdf_path?: string | null
          publication_id?: string | null
          published_at?: string | null
          reference?: string
          rejection_reason?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          submitted_at?: string | null
          subtitle?: string | null
          summary?: string | null
          title?: string
          updated_at?: string
          user_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "author_submissions_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "author_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "author_submissions_contract_acceptance_id_fkey"
            columns: ["contract_acceptance_id"]
            isOneToOne: false
            referencedRelation: "author_contract_acceptances"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "author_submissions_publication_id_fkey"
            columns: ["publication_id"]
            isOneToOne: false
            referencedRelation: "publications"
            referencedColumns: ["id"]
          },
        ]
      }
      authors: {
        Row: {
          biography: string | null
          created_at: string
          id: string
          name: string
          photo_url: string | null
          slug: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          biography?: string | null
          created_at?: string
          id?: string
          name: string
          photo_url?: string | null
          slug: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          biography?: string | null
          created_at?: string
          id?: string
          name?: string
          photo_url?: string | null
          slug?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      certificates: {
        Row: {
          revocation_reason: string | null
          revoked_at: string | null
          revoked_by: string | null
          certificate_number: string
          certificate_pdf_url: string | null
          created_at: string
          id: string
          issued_at: string
          issued_by: string
          publication_author: string
          publication_category: string
          publication_date: string
          publication_id: string
          publication_number: string
          publication_title: string
          qr_code_url: string | null
          status: string
          updated_at: string
          verification_url: string
        }
        Insert: {
          revocation_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          certificate_number: string
          certificate_pdf_url?: string | null
          created_at?: string
          id?: string
          issued_at?: string
          issued_by: string
          publication_author: string
          publication_category: string
          publication_date: string
          publication_id: string
          publication_number: string
          publication_title: string
          qr_code_url?: string | null
          status?: string
          updated_at?: string
          verification_url: string
        }
        Update: {
          revocation_reason?: string | null
          revoked_at?: string | null
          revoked_by?: string | null
          certificate_number?: string
          certificate_pdf_url?: string | null
          created_at?: string
          id?: string
          issued_at?: string
          issued_by?: string
          publication_author?: string
          publication_category?: string
          publication_date?: string
          publication_id?: string
          publication_number?: string
          publication_title?: string
          qr_code_url?: string | null
          status?: string
          updated_at?: string
          verification_url?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          content: string
          created_at: string
          id: string
          user_id: string
          user_name: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          user_id: string
          user_name: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          user_id?: string
          user_name?: string
        }
        Relationships: []
      }
      client_events: {
        Row: {
          created_at: string
          id: number
          kind: string
          reason: string | null
          user_agent: string | null
        }
        Insert: {
          created_at?: string
          id?: never
          kind: string
          reason?: string | null
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          id?: never
          kind?: string
          reason?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      content_reports: {
        Row: {
          id: string
          kind: string
          target_id: string
          publication_id: string | null
          reporter_id: string
          reason: string | null
          target_user_id: string | null
          target_user_name: string | null
          content_snapshot: string | null
          status: string
          created_at: string
          resolved_at: string | null
          resolved_by: string | null
        }
        Insert: {
          id?: string
          kind: string
          target_id: string
          publication_id?: string | null
          reporter_id?: string
          reason?: string | null
          target_user_id?: string | null
          target_user_name?: string | null
          content_snapshot?: string | null
          status?: string
          created_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Update: {
          id?: string
          kind?: string
          target_id?: string
          publication_id?: string | null
          reporter_id?: string
          reason?: string | null
          target_user_id?: string | null
          target_user_name?: string | null
          content_snapshot?: string | null
          status?: string
          created_at?: string
          resolved_at?: string | null
          resolved_by?: string | null
        }
        Relationships: []
      }
      download_links: {
        Row: {
          id: string
          token: string
          publication_id: string
          created_by: string
          created_at: string
          expires_at: string
          used_at: string | null
          used_user_agent: string | null
          revoked_at: string | null
          note: string | null
        }
        Insert: {
          id?: string
          token?: string
          publication_id: string
          created_by?: string
          created_at?: string
          expires_at?: string
          used_at?: string | null
          used_user_agent?: string | null
          revoked_at?: string | null
          note?: string | null
        }
        Update: {
          id?: string
          token?: string
          publication_id?: string
          created_by?: string
          created_at?: string
          expires_at?: string
          used_at?: string | null
          used_user_agent?: string | null
          revoked_at?: string | null
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "download_links_publication_id_fkey"
            columns: ["publication_id"]
            isOneToOne: false
            referencedRelation: "publications"
            referencedColumns: ["id"]
          },
        ]
      }
      comments: {
        Row: {
          content: string
          created_at: string
          id: string
          publication_id: string
          user_id: string
          user_name: string
        }
        Insert: {
          content: string
          created_at?: string
          id?: string
          publication_id: string
          user_id: string
          user_name: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          publication_id?: string
          user_id?: string
          user_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_publication_id_fkey"
            columns: ["publication_id"]
            isOneToOne: false
            referencedRelation: "publications"
            referencedColumns: ["id"]
          },
        ]
      }
      contact_messages: {
        Row: {
          created_at: string
          email: string
          id: string
          is_read: boolean
          message: string
          name: string
          subject: string
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          is_read?: boolean
          message: string
          name: string
          subject: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          is_read?: boolean
          message?: string
          name?: string
          subject?: string
        }
        Relationships: []
      }
      device_tokens: {
        Row: {
          created_at: string
          id: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          platform?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      favorites: {
        Row: {
          created_at: string
          id: string
          publication_id: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          publication_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          publication_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "favorites_publication_id_fkey"
            columns: ["publication_id"]
            isOneToOne: false
            referencedRelation: "publications"
            referencedColumns: ["id"]
          },
        ]
      }
      monthly_author_statements: {
        Row: {
          amount_earned: number
          author_fund: number
          author_name: string
          author_profile_id: string
          balance_after: number
          books: Json
          closed_at: string | null
          created_at: string
          eligible_pages: number
          id: string
          paid_to_date: number
          period: string
          pool_id: string
          share_ratio: number
          status: string
          total_eligible_pages: number
          updated_at: string
        }
        Insert: {
          amount_earned?: number
          author_fund?: number
          author_name: string
          author_profile_id: string
          balance_after?: number
          books?: Json
          closed_at?: string | null
          created_at?: string
          eligible_pages?: number
          id?: string
          paid_to_date?: number
          period: string
          pool_id: string
          share_ratio?: number
          status?: string
          total_eligible_pages?: number
          updated_at?: string
        }
        Update: {
          amount_earned?: number
          author_fund?: number
          author_name?: string
          author_profile_id?: string
          balance_after?: number
          books?: Json
          closed_at?: string | null
          created_at?: string
          eligible_pages?: number
          id?: string
          paid_to_date?: number
          period?: string
          pool_id?: string
          share_ratio?: number
          status?: string
          total_eligible_pages?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "monthly_author_statements_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "author_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "monthly_author_statements_pool_id_fkey"
            columns: ["pool_id"]
            isOneToOne: false
            referencedRelation: "monthly_revenue_pools"
            referencedColumns: ["id"]
          },
        ]
      }
      monthly_revenue_pools: {
        Row: {
          author_fund: number
          author_share_rate: number
          authors_count: number
          calculated_at: string | null
          channel_fees: number
          closed_at: string | null
          closed_by: string | null
          created_at: string
          currency: string
          deductions_note: string | null
          details: Json
          eligible_pages: number
          gross_revenue: number
          id: string
          kmg_share: number
          net_eligible_revenue: number
          other_deductions: number
          period: string
          status: string
          total_pages_read: number
          updated_at: string
        }
        Insert: {
          author_fund?: number
          author_share_rate?: number
          authors_count?: number
          calculated_at?: string | null
          channel_fees?: number
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          currency?: string
          deductions_note?: string | null
          details?: Json
          eligible_pages?: number
          gross_revenue?: number
          id?: string
          kmg_share?: number
          net_eligible_revenue?: number
          other_deductions?: number
          period: string
          status?: string
          total_pages_read?: number
          updated_at?: string
        }
        Update: {
          author_fund?: number
          author_share_rate?: number
          authors_count?: number
          calculated_at?: string | null
          channel_fees?: number
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          currency?: string
          deductions_note?: string | null
          details?: Json
          eligible_pages?: number
          gross_revenue?: number
          id?: string
          kmg_share?: number
          net_eligible_revenue?: number
          other_deductions?: number
          period?: string
          status?: string
          total_pages_read?: number
          updated_at?: string
        }
        Relationships: []
      }
      newsletter_subscribers: {
        Row: {
          created_at: string
          email: string
          id: string
          is_active: boolean
          name: string | null
          unsubscribed_at: string | null
        }
        Insert: {
          created_at?: string
          email: string
          id?: string
          is_active?: boolean
          name?: string | null
          unsubscribed_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          is_active?: boolean
          name?: string | null
          unsubscribed_at?: string | null
        }
        Relationships: []
      }
      notification_preferences: {
        Row: {
          category: string
          created_at: string
          enabled: boolean
          id: string
          user_id: string
        }
        Insert: {
          category: string
          created_at?: string
          enabled?: boolean
          id?: string
          user_id: string
        }
        Update: {
          category?: string
          created_at?: string
          enabled?: boolean
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          is_read: boolean
          message: string
          reference_id: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          reference_id?: string | null
          title: string
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          reference_id?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      payment_events: {
        Row: {
          event_id: string
          event_type: string | null
          id: string
          payload: Json | null
          payment_provider: string
          processed_at: string | null
          processing_error: string | null
          received_at: string
          signature_valid: boolean | null
        }
        Insert: {
          event_id: string
          event_type?: string | null
          id?: string
          payload?: Json | null
          payment_provider: string
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
          signature_valid?: boolean | null
        }
        Update: {
          event_id?: string
          event_type?: string | null
          id?: string
          payload?: Json | null
          payment_provider?: string
          processed_at?: string | null
          processing_error?: string | null
          received_at?: string
          signature_valid?: boolean | null
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number | null
          confirmed_at: string | null
          created_at: string
          currency: string | null
          failure_reason: string | null
          id: string
          payment_provider: string
          plan_id: string | null
          provider_data: Json | null
          provider_reference: string
          status: string
          subscription_id: string | null
          updated_at: string
          user_id: string | null
        }
        Insert: {
          amount?: number | null
          confirmed_at?: string | null
          created_at?: string
          currency?: string | null
          failure_reason?: string | null
          id?: string
          payment_provider: string
          plan_id?: string | null
          provider_data?: Json | null
          provider_reference: string
          status?: string
          subscription_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          amount?: number | null
          confirmed_at?: string | null
          created_at?: string
          currency?: string | null
          failure_reason?: string | null
          id?: string
          payment_provider?: string
          plan_id?: string | null
          provider_data?: Json | null
          provider_reference?: string
          status?: string
          subscription_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      publications: {
        Row: {
          preview_file_path: string | null
          preview_url: string | null
          preview_pages: number | null
          preview_total_pages: number | null
          access_level: string
          allow_download: boolean
          author: string
          author_profile_id: string | null
          category: Database["public"]["Enums"]["content_category"]
          certification_status: Database["public"]["Enums"]["certification_status"]
          cover_image_url: string | null
          created_at: string
          description: string | null
          downloads_count: number
          file_url: string | null
          id: string
          is_featured: boolean
          is_published: boolean
          page_count: number | null
          premium_file_path: string | null
          publication_number: string | null
          royalty_eligible: boolean
          source_submission_id: string | null
          summary: string | null
          title: string
          updated_at: string
          views_count: number
          dewey_class: string | null
          faculty: string | null
          institution: string | null
          isbn: string | null
          keywords: string[]
          language: string
          publication_place: string | null
          publication_year: number | null
          publisher: string | null
          supervisor: string | null
        }
        Insert: {
          preview_file_path?: string | null
          preview_url?: string | null
          preview_pages?: number | null
          preview_total_pages?: number | null
          access_level?: string
          allow_download?: boolean
          author: string
          author_profile_id?: string | null
          category: Database["public"]["Enums"]["content_category"]
          certification_status?: Database["public"]["Enums"]["certification_status"]
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          downloads_count?: number
          file_url?: string | null
          id?: string
          is_featured?: boolean
          is_published?: boolean
          page_count?: number | null
          premium_file_path?: string | null
          publication_number?: string | null
          royalty_eligible?: boolean
          source_submission_id?: string | null
          summary?: string | null
          title: string
          updated_at?: string
          views_count?: number
          dewey_class?: string | null
          faculty?: string | null
          institution?: string | null
          isbn?: string | null
          keywords?: string[]
          language?: string
          publication_place?: string | null
          publication_year?: number | null
          publisher?: string | null
          supervisor?: string | null
        }
        Update: {
          preview_file_path?: string | null
          preview_url?: string | null
          preview_pages?: number | null
          preview_total_pages?: number | null
          access_level?: string
          allow_download?: boolean
          author?: string
          author_profile_id?: string | null
          category?: Database["public"]["Enums"]["content_category"]
          certification_status?: Database["public"]["Enums"]["certification_status"]
          cover_image_url?: string | null
          created_at?: string
          description?: string | null
          downloads_count?: number
          file_url?: string | null
          id?: string
          is_featured?: boolean
          is_published?: boolean
          page_count?: number | null
          premium_file_path?: string | null
          publication_number?: string | null
          royalty_eligible?: boolean
          source_submission_id?: string | null
          summary?: string | null
          title?: string
          updated_at?: string
          views_count?: number
          dewey_class?: string | null
          faculty?: string | null
          institution?: string | null
          isbn?: string | null
          keywords?: string[]
          language?: string
          publication_place?: string | null
          publication_year?: number | null
          publisher?: string | null
          supervisor?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "publications_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "author_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "publications_source_submission_id_fkey"
            columns: ["source_submission_id"]
            isOneToOne: false
            referencedRelation: "author_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_events: {
        Row: {
          active: boolean
          id: number
          outcome: string
          page: number
          received_at: string
          reported_visible_ms: number
          seq: number
          server_elapsed_ms: number | null
          session_id: string
        }
        Insert: {
          active?: boolean
          id?: never
          outcome: string
          page: number
          received_at?: string
          reported_visible_ms: number
          seq: number
          server_elapsed_ms?: number | null
          session_id: string
        }
        Update: {
          active?: boolean
          id?: never
          outcome?: string
          page?: number
          received_at?: string
          reported_visible_ms?: number
          seq?: number
          server_elapsed_ms?: number | null
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "reading_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_history: {
        Row: {
          created_at: string
          id: string
          last_page_read: number | null
          publication_id: string
          reading_duration_seconds: number
          started_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          last_page_read?: number | null
          publication_id: string
          reading_duration_seconds?: number
          started_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          last_page_read?: number | null
          publication_id?: string
          reading_duration_seconds?: number
          started_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_history_publication_id_fkey"
            columns: ["publication_id"]
            isOneToOne: false
            referencedRelation: "publications"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_pages: {
        Row: {
          author_profile_id: string
          counted_at: string
          event_id: number | null
          id: number
          ineligible_reason: string | null
          invalidated_at: string | null
          invalidated_by: string | null
          is_eligible: boolean
          page: number
          period: string
          publication_id: string
          session_id: string | null
          user_id: string | null
        }
        Insert: {
          author_profile_id: string
          counted_at?: string
          event_id?: number | null
          id?: never
          ineligible_reason?: string | null
          invalidated_at?: string | null
          invalidated_by?: string | null
          is_eligible?: boolean
          page: number
          period: string
          publication_id: string
          session_id?: string | null
          user_id?: string | null
        }
        Update: {
          author_profile_id?: string
          counted_at?: string
          event_id?: number | null
          id?: never
          ineligible_reason?: string | null
          invalidated_at?: string | null
          invalidated_by?: string | null
          is_eligible?: boolean
          page?: number
          period?: string
          publication_id?: string
          session_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reading_pages_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "author_profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_pages_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "reading_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_pages_publication_id_fkey"
            columns: ["publication_id"]
            isOneToOne: false
            referencedRelation: "publications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reading_pages_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "reading_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_sessions: {
        Row: {
          app_version: string | null
          client_session_key: string
          ended_at: string | null
          events_count: number
          flag_reasons: string[]
          flagged: boolean
          id: string
          ip_hash: string | null
          last_event_at: string | null
          pages_counted: number
          platform: string | null
          premium_at_start: boolean
          publication_id: string | null
          started_at: string
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          app_version?: string | null
          client_session_key: string
          ended_at?: string | null
          events_count?: number
          flag_reasons?: string[]
          flagged?: boolean
          id?: string
          ip_hash?: string | null
          last_event_at?: string | null
          pages_counted?: number
          platform?: string | null
          premium_at_start?: boolean
          publication_id?: string | null
          started_at?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          app_version?: string | null
          client_session_key?: string
          ended_at?: string | null
          events_count?: number
          flag_reasons?: string[]
          flagged?: boolean
          id?: string
          ip_hash?: string | null
          last_event_at?: string | null
          pages_counted?: number
          platform?: string | null
          premium_at_start?: boolean
          publication_id?: string | null
          started_at?: string
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "reading_sessions_publication_id_fkey"
            columns: ["publication_id"]
            isOneToOne: false
            referencedRelation: "publications"
            referencedColumns: ["id"]
          },
        ]
      }
      royalty_calculation_logs: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          id: number
          input: Json
          output: Json
          period: string | null
          pool_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          id?: never
          input?: Json
          output?: Json
          period?: string | null
          pool_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          id?: never
          input?: Json
          output?: Json
          period?: string | null
          pool_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "royalty_calculation_logs_pool_id_fkey"
            columns: ["pool_id"]
            isOneToOne: false
            referencedRelation: "monthly_revenue_pools"
            referencedColumns: ["id"]
          },
        ]
      }
      site_settings: {
        Row: {
          category: string
          created_at: string
          id: string
          key: string
          label: string
          updated_at: string
          value: string
        }
        Insert: {
          category?: string
          created_at?: string
          id?: string
          key: string
          label: string
          updated_at?: string
          value: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          key?: string
          label?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      submissions: {
        Row: {
          academic_year: string
          admin_note: string | null
          category: string
          cover_url: string | null
          created_at: string
          description: string | null
          faculty: string
          file_url: string | null
          id: string
          status: string
          student_name: string
          title: string
          university: string
          updated_at: string
          user_id: string
        }
        Insert: {
          academic_year: string
          admin_note?: string | null
          category?: string
          cover_url?: string | null
          created_at?: string
          description?: string | null
          faculty: string
          file_url?: string | null
          id?: string
          status?: string
          student_name: string
          title: string
          university: string
          updated_at?: string
          user_id: string
        }
        Update: {
          academic_year?: string
          admin_note?: string | null
          category?: string
          cover_url?: string | null
          created_at?: string
          description?: string | null
          faculty?: string
          file_url?: string | null
          id?: string
          status?: string
          student_name?: string
          title?: string
          university?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subscription_plans: {
        Row: {
          code: string
          created_at: string
          currency: string
          description: string | null
          duration_days: number
          google_play_base_plan_id: string | null
          google_play_product_id: string | null
          id: string
          is_active: boolean
          name: string
          price_amount: number | null
          sort_order: number
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          currency?: string
          description?: string | null
          duration_days: number
          google_play_base_plan_id?: string | null
          google_play_product_id?: string | null
          id?: string
          is_active?: boolean
          name: string
          price_amount?: number | null
          sort_order?: number
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          currency?: string
          description?: string | null
          duration_days?: number
          google_play_base_plan_id?: string | null
          google_play_product_id?: string | null
          id?: string
          is_active?: boolean
          name?: string
          price_amount?: number | null
          sort_order?: number
          updated_at?: string
        }
        Relationships: []
      }
      editorial_committee_members: {
        Row: { active: boolean; affiliation: string; created_at: string; full_name: string; honorific: string; id: string; role: string; sort_order: number; updated_at: string }
        Insert: { active?: boolean; affiliation?: string; created_at?: string; full_name: string; honorific?: string; id?: string; role?: string; sort_order?: number; updated_at?: string }
        Update: { active?: boolean; affiliation?: string; created_at?: string; full_name?: string; honorific?: string; id?: string; role?: string; sort_order?: number; updated_at?: string }
        Relationships: []
      }
      partnership_beneficiaries: {
        Row: { contract_id: string; created_at: string; email: string; full_name: string; id: string; subscription_id: string | null }
        Insert: { contract_id: string; created_at?: string; email: string; full_name?: string; id?: string; subscription_id?: string | null }
        Update: { contract_id?: string; created_at?: string; email?: string; full_name?: string; id?: string; subscription_id?: string | null }
        Relationships: [
          { foreignKeyName: "partnership_beneficiaries_contract_id_fkey"; columns: ["contract_id"]; isOneToOne: false; referencedRelation: "partnership_contracts"; referencedColumns: ["id"] },
          { foreignKeyName: "partnership_beneficiaries_subscription_id_fkey"; columns: ["subscription_id"]; isOneToOne: false; referencedRelation: "subscriptions"; referencedColumns: ["id"] },
        ]
      }
      partnership_payments: {
        Row: { amount: number; contract_id: string; created_at: string; created_by: string | null; id: string; method: string; received_on: string; reference: string }
        Insert: { amount: number; contract_id: string; created_at?: string; created_by?: string | null; id?: string; method?: string; received_on: string; reference?: string }
        Update: { amount?: number; contract_id?: string; created_at?: string; created_by?: string | null; id?: string; method?: string; received_on?: string; reference?: string }
        Relationships: [
          { foreignKeyName: "partnership_payments_contract_id_fkey"; columns: ["contract_id"]; isOneToOne: false; referencedRelation: "partnership_contracts"; referencedColumns: ["id"] },
        ]
      }
      partnership_contracts: {
        Row: { created_at: string; created_by: string | null; id: string; reference: string; signed_at: string | null; status: string; terms: Json; updated_at: string }
        Insert: { created_at?: string; created_by?: string | null; id?: string; reference?: string; signed_at?: string | null; status?: string; terms: Json; updated_at?: string }
        Update: { created_at?: string; created_by?: string | null; id?: string; reference?: string; signed_at?: string | null; status?: string; terms?: Json; updated_at?: string }
        Relationships: []
      }
      committee_attestations: {
        Row: { certificate_number: string; id: string; issued_at: string; issued_by: string | null; members: Json; pdf_path: string; publication_id: string; updated_at: string }
        Insert: { certificate_number: string; id?: string; issued_at?: string; issued_by?: string | null; members?: Json; pdf_path: string; publication_id: string; updated_at?: string }
        Update: { certificate_number?: string; id?: string; issued_at?: string; issued_by?: string | null; members?: Json; pdf_path?: string; publication_id?: string; updated_at?: string }
        Relationships: []
      }
      site_visits: {
        Row: { country: string | null; created_at: string; device: string; id: number; path: string; platform: string; referrer_host: string | null; session_id: string; user_id: string | null; visitor_id: string }
        Insert: { country?: string | null; created_at?: string; device: string; id?: never; path: string; platform: string; referrer_host?: string | null; session_id: string; user_id?: string | null; visitor_id: string }
        Update: { country?: string | null; created_at?: string; device?: string; id?: never; path?: string; platform?: string; referrer_host?: string | null; session_id?: string; user_id?: string | null; visitor_id?: string }
        Relationships: []
      }
      signup_invite_events: {
        Row: { created_at: string; event: string; id: number; platform: string; source: string }
        Insert: { created_at?: string; event: string; id?: never; platform: string; source: string }
        Update: { created_at?: string; event?: string; id?: never; platform?: string; source?: string }
        Relationships: []
      }
      student_submission_reviews: {
        Row: {
          ai: Json | null
          checks: Json
          created_at: string
          id: string
          pdf_sha256: string | null
          real_page_count: number | null
          requested_by: string | null
          score: number
          similar_works: Json
          submission_id: string
          verdict: string
        }
        Insert: {
          ai?: Json | null
          checks?: Json
          created_at?: string
          id?: string
          pdf_sha256?: string | null
          real_page_count?: number | null
          requested_by?: string | null
          score: number
          similar_works?: Json
          submission_id: string
          verdict: string
        }
        Update: {
          ai?: Json | null
          checks?: Json
          created_at?: string
          id?: string
          pdf_sha256?: string | null
          real_page_count?: number | null
          requested_by?: string | null
          score?: number
          similar_works?: Json
          submission_id?: string
          verdict?: string
        }
        Relationships: []
      }
      submission_reviews: {
        Row: {
          ai: Json | null
          checks: Json
          created_at: string
          id: string
          pdf_path: string | null
          pdf_sha256: string | null
          real_page_count: number | null
          requested_by: string | null
          score: number
          similar_works: Json
          submission_id: string
          suggestions: Json | null
          text_chars: number | null
          trigger: string
          verdict: string
          version: number
        }
        Insert: {
          ai?: Json | null
          checks?: Json
          created_at?: string
          id?: string
          pdf_path?: string | null
          pdf_sha256?: string | null
          real_page_count?: number | null
          requested_by?: string | null
          score: number
          similar_works?: Json
          submission_id: string
          suggestions?: Json | null
          text_chars?: number | null
          trigger: string
          verdict: string
          version: number
        }
        Update: {
          ai?: Json | null
          checks?: Json
          created_at?: string
          id?: string
          pdf_path?: string | null
          pdf_sha256?: string | null
          real_page_count?: number | null
          requested_by?: string | null
          score?: number
          similar_works?: Json
          submission_id?: string
          suggestions?: Json | null
          text_chars?: number | null
          trigger?: string
          verdict?: string
          version?: number
        }
        Relationships: []
      }
      subscription_reminders: {
        Row: {
          channels: string[]
          error: string | null
          expires_at: string
          id: string
          kind: string
          notification_id: string | null
          sent_at: string
          user_id: string
        }
        Insert: {
          channels?: string[]
          error?: string | null
          expires_at: string
          id?: string
          kind: string
          notification_id?: string | null
          sent_at?: string
          user_id: string
        }
        Update: {
          channels?: string[]
          error?: string | null
          expires_at?: string
          id?: string
          kind?: string
          notification_id?: string | null
          sent_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscription_reminders_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          note: string | null
          payment_provider: string
          plan_id: string | null
          provider_reference: string | null
          started_at: string
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          note?: string | null
          payment_provider: string
          plan_id?: string | null
          provider_reference?: string | null
          started_at: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          note?: string | null
          payment_provider?: string
          plan_id?: string | null
          provider_reference?: string | null
          started_at?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "subscription_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          created_at: string
          email: string
          full_name: string | null
          id: string
          personalized_recommendations: boolean
          subscription_type: Database["public"]["Enums"]["subscription_type"]
          subscription_updated_at: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          email: string
          full_name?: string | null
          id?: string
          personalized_recommendations?: boolean
          subscription_type?: Database["public"]["Enums"]["subscription_type"]
          subscription_updated_at?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          full_name?: string | null
          id?: string
          personalized_recommendations?: boolean
          subscription_type?: Database["public"]["Enums"]["subscription_type"]
          subscription_updated_at?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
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
      withdrawal_requests: {
        Row: {
          admin_note: string | null
          amount: number
          author_profile_id: string
          beneficiary_name: string
          created_at: string
          currency: string
          id: string
          method: string
          payment_details: Json
          reference: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          admin_note?: string | null
          amount: number
          author_profile_id: string
          beneficiary_name: string
          created_at?: string
          currency?: string
          id?: string
          method: string
          payment_details?: Json
          reference: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          admin_note?: string | null
          amount?: number
          author_profile_id?: string
          beneficiary_name?: string
          created_at?: string
          currency?: string
          id?: string
          method?: string
          payment_details?: Json
          reference?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "withdrawal_requests_author_profile_id_fkey"
            columns: ["author_profile_id"]
            isOneToOne: false
            referencedRelation: "author_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_reading_stats: { Args: { _days?: number | null; _authors_only?: boolean }; Returns: Json }
      admin_request_publication_fee: { Args: { _submission_id: string; _amount: number; _message: string }; Returns: undefined }
      admin_settle_publication_fee: {
        Args: { _submission_id: string; _status: string; _method?: string; _reference?: string; _note?: string }
        Returns: undefined
      }
      admin_signup_stats: { Args: { _days?: number }; Returns: Json }
      admin_visitor_stats: { Args: { _days?: number }; Returns: Json }
      download_link_info: {
        Args: { _token: string }
        Returns: {
          author: string
          category: string
          expires_at: string
          status: string
          title: string
        }[]
      }
      admin_partnership_add: { Args: { _contract: string; _people: Json }; Returns: Json }
      admin_partnership_payment_add: { Args: { _amount: number; _contract: string; _method?: string; _received_on: string; _reference?: string }; Returns: string }
      admin_partnership_payment_remove: { Args: { _payment: string }; Returns: undefined }
      admin_partnership_remove: { Args: { _beneficiary: string }; Returns: undefined }
      admin_grant_premium: {
        Args: { _days?: number; _note?: string; _user_id: string }
        Returns: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          note: string | null
          payment_provider: string
          plan_id: string | null
          provider_reference: string | null
          started_at: string
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "subscriptions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      admin_revoke_premium: {
        Args: { _note?: string; _user_id: string }
        Returns: number
      }
      apply_paid_period: {
        Args: {
          _amount: number
          _currency: string
          _plan_id: string
          _provider: string
          _provider_data?: Json
          _provider_reference: string
          _user_id: string
        }
        Returns: {
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          note: string | null
          payment_provider: string
          plan_id: string | null
          provider_reference: string | null
          started_at: string
          status: string
          updated_at: string
          user_id: string
        }
        SetofOptions: {
          from: "*"
          to: "subscriptions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      author_balance: {
        Args: { _author_profile_id: string }
        Returns: {
          adjustments: number
          available: number
          earned: number
          in_progress: number
          paid: number
        }[]
      }
      admin_author_overview: {
        Args: never
        Returns: {
          admin_note: string
          biography: string
          city: string
          country: string
          created_at: string
          email: string
          id: string
          legal_name: string
          pen_name: string
          phone: string
          published_count: number
          reviewed_at: string
          status: string
          submissions_count: number
          user_id: string
        }[]
      }
      admin_flagged_sessions: {
        Args: { _limit?: number }
        Returns: {
          eligible_pages: number
          events_count: number
          flag_reasons: string[]
          last_event_at: string
          pages_counted: number
          platform: string
          reader_email: string
          session_id: string
          started_at: string
          title: string
        }[]
      }
      admin_invalidate_session: {
        Args: { _reason: string; _session_id: string }
        Returns: number
      }
      admin_reading_overview: {
        Args: { _period?: string }
        Returns: {
          author_name: string
          eligible_pages: number
          flagged_sessions: number
          pages_counted: number
          publication_id: string
          sessions: number
          title: string
          unique_readers: number
        }[]
      }
      admin_calculate_month: { Args: { _period: string }; Returns: Json }
      admin_close_month: { Args: { _period: string }; Returns: Json }
      admin_subscription_stats: { Args: { _period?: string }; Returns: Json }
      author_dashboard: { Args: never; Returns: Json }
      admin_record_author_payment: {
        Args: { _method: string; _note?: string | null; _paid_at?: string; _transaction_reference: string; _withdrawal_id: string }
        Returns: string
      }
      admin_withdrawals: { Args: never; Returns: Json }
      author_program_settings: { Args: never; Returns: Json }
      reading_record_page: {
        Args: { _active: boolean; _page: number; _seq: number; _session_id: string; _visible_ms: number }
        Returns: string
      }
      reading_session_end: { Args: { _session_id: string }; Returns: undefined }
      recommend_for_you: {
        Args: { p_limit?: number }
        Returns: { publication_id: string; reason: string; score: number }[]
      }
      similar_publications: {
        Args: { p_id: string; p_limit?: number }
        Returns: { publication_id: string; score: number }[]
      }
      reading_session_start: {
        Args: { _app_version?: string; _client_key: string; _platform?: string; _publication_id: string }
        Returns: Json
      }
      author_submit: {
        Args: { _contract_id: string; _submission_id: string }
        Returns: string
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      increment_downloads: {
        Args: { publication_id: string }
        Returns: undefined
      }
      increment_views: { Args: { publication_id: string }; Returns: undefined }
      is_approved_author: { Args: { _user_id: string }; Returns: boolean }
      is_premium: { Args: { _user_id: string }; Returns: boolean }
      kmg_is_staff: { Args: never; Returns: boolean }
      kmg_next_reference: { Args: { _kind: string }; Returns: string }
      kmg_only_nulled: {
        Args: { _cols: string[]; _new: Json; _old: Json }
        Returns: boolean
      }
      kmg_period: { Args: { _ts?: string }; Returns: string }
      kmg_setting_num: {
        Args: { _default: number; _key: string }
        Returns: number
      }
      kmg_setting_text: {
        Args: { _default: string; _key: string }
        Returns: string
      }
      my_author_profile_id: { Args: never; Returns: string }
      next_certificate_number: { Args: { _category?: string }; Returns: string }
      next_publication_number: { Args: { _category: string }; Returns: string }
      premium_expires_at: { Args: { _user_id: string }; Returns: string }
      refresh_all_premium_status: { Args: never; Returns: number }
      refresh_premium_status: { Args: { _user_id: string }; Returns: undefined }
      user_has_premium: { Args: { _user_id: string }; Returns: boolean }
    }
    Enums: {
      app_role: "admin"
      certification_status: "not_certified" | "pending" | "certified"
      content_category: "livre" | "memoire" | "tfc" | "article"
      subscription_type: "free" | "premium"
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
      app_role: ["admin"],
      certification_status: ["not_certified", "pending", "certified"],
      content_category: ["livre", "memoire", "tfc", "article"],
      subscription_type: ["free", "premium"],
    },
  },
} as const
