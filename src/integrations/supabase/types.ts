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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      avaliacoes: {
        Row: {
          autorizacao_publicacao: boolean
          autorizado_em: string
          avaliacao_passeio: string
          avaliado_em: string
          cliente_nome: string
          convite_id: string
          expira_em: string
          id: string
          media_final: number
          melhoria: string | null
          nota_atendimento: number
          nota_passeio: number
          nota_plataforma: number
          nota_recomendacao: number
          observacoes: string | null
          passeio_key: string
          passeio_nome: string
          reserva_id: string
          status_admin: string
          status_publicacao: string
        }
        ComputedFields: never
        Insert: {
          autorizacao_publicacao: boolean
          autorizado_em: string
          avaliacao_passeio: string
          avaliado_em?: string
          cliente_nome: string
          convite_id: string
          expira_em: string
          id?: string
          media_final: number
          melhoria?: string | null
          nota_atendimento: number
          nota_passeio: number
          nota_plataforma: number
          nota_recomendacao: number
          observacoes?: string | null
          passeio_key: string
          passeio_nome: string
          reserva_id: string
          status_admin?: string
          status_publicacao?: string
        }
        Update: {
          autorizacao_publicacao?: boolean
          autorizado_em?: string
          avaliacao_passeio?: string
          avaliado_em?: string
          cliente_nome?: string
          convite_id?: string
          expira_em?: string
          id?: string
          media_final?: number
          melhoria?: string | null
          nota_atendimento?: number
          nota_passeio?: number
          nota_plataforma?: number
          nota_recomendacao?: number
          observacoes?: string | null
          passeio_key?: string
          passeio_nome?: string
          reserva_id?: string
          status_admin?: string
          status_publicacao?: string
        }
        Relationships: [
          {
            foreignKeyName: "avaliacoes_convite_id_fkey"
            columns: ["convite_id"]
            isOneToOne: true
            referencedRelation: "convites_avaliacao"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "avaliacoes_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      booking_terms_acceptances: {
        Row: {
          accepted_at: string
          context: string
          id: string
          language: string
          payload_hash: string | null
          request_id: string
          reserva_id: string | null
          reserva_reference: string | null
          tour_keys: NonNullable<Json>
          version: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string
          context: string
          id?: string
          language: string
          payload_hash?: string | null
          request_id: string
          reserva_id?: string | null
          reserva_reference?: string | null
          tour_keys: NonNullable<Json>
          version: string
        }
        Update: {
          accepted_at?: string
          context?: string
          id?: string
          language?: string
          payload_hash?: string | null
          request_id?: string
          reserva_id?: string | null
          reserva_reference?: string | null
          tour_keys?: NonNullable<Json>
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "booking_terms_acceptances_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "booking_terms_acceptances_version_fkey"
            columns: ["version"]
            isOneToOne: false
            referencedRelation: "booking_terms_versions"
            referencedColumns: ["version"]
          },
        ]
      }
      booking_terms_versions: {
        Row: {
          content: string
          content_sha256: string
          created_at: string
          version: string
        }
        ComputedFields: never
        Insert: {
          content: string
          content_sha256: string
          created_at?: string
          version: string
        }
        Update: {
          content?: string
          content_sha256?: string
          created_at?: string
          version?: string
        }
        Relationships: []
      }
      config_global: {
        Row: {
          chave: string
          descricao: string | null
          updated_at: string
          valor: string | null
          valor_jsonb: Json | null
        }
        ComputedFields: never
        Insert: {
          chave: string
          descricao?: string | null
          updated_at?: string
          valor?: string | null
          valor_jsonb?: Json | null
        }
        Update: {
          chave?: string
          descricao?: string | null
          updated_at?: string
          valor?: string | null
          valor_jsonb?: Json | null
        }
        Relationships: []
      }
      convites_avaliacao: {
        Row: {
          codigo_curto: string | null
          criado_em: string
          id: string
          passeio_keys: string[]
          reserva_id: string
          token_hash: string
          usado_em: string | null
        }
        ComputedFields: never
        Insert: {
          codigo_curto?: string | null
          criado_em?: string
          id?: string
          passeio_keys: string[]
          reserva_id: string
          token_hash: string
          usado_em?: string | null
        }
        Update: {
          codigo_curto?: string | null
          criado_em?: string
          id?: string
          passeio_keys?: string[]
          reserva_id?: string
          token_hash?: string
          usado_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "convites_avaliacao_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: true
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      cupons: {
        Row: {
          codigo: string
          created_at: string
          criado_em: string
          desconto_percentual: number
          email: string | null
          expira_em: string
          id: string
          telefone: string
          usado: boolean
          usado_em: string | null
        }
        ComputedFields: never
        Insert: {
          codigo: string
          created_at?: string
          criado_em?: string
          desconto_percentual?: number
          email?: string | null
          expira_em: string
          id?: string
          telefone: string
          usado?: boolean
          usado_em?: string | null
        }
        Update: {
          codigo?: string
          created_at?: string
          criado_em?: string
          desconto_percentual?: number
          email?: string | null
          expira_em?: string
          id?: string
          telefone?: string
          usado?: boolean
          usado_em?: string | null
        }
        Relationships: []
      }
      depoimentos: {
        Row: {
          ativo: boolean
          avatar_url: string | null
          created_at: string
          id: string
          nome: string
          nota: number
          ordem: number
          texto_en: string | null
          texto_es: string | null
          texto_fr: string | null
          texto_it: string | null
          texto_pt: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          avatar_url?: string | null
          created_at?: string
          id?: string
          nome: string
          nota?: number
          ordem?: number
          texto_en?: string | null
          texto_es?: string | null
          texto_fr?: string | null
          texto_it?: string | null
          texto_pt?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          avatar_url?: string | null
          created_at?: string
          id?: string
          nome?: string
          nota?: number
          ordem?: number
          texto_en?: string | null
          texto_es?: string | null
          texto_fr?: string | null
          texto_it?: string | null
          texto_pt?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      home_content: {
        Row: {
          ativo: boolean
          created_at: string
          cta_link: string | null
          cta_texto_en: string | null
          cta_texto_es: string | null
          cta_texto_fr: string | null
          cta_texto_it: string | null
          cta_texto_pt: string | null
          id: string
          imagem_url: string | null
          ordem: number
          secao: string
          subtitulo_en: string | null
          subtitulo_es: string | null
          subtitulo_fr: string | null
          subtitulo_it: string | null
          subtitulo_pt: string | null
          titulo_en: string | null
          titulo_es: string | null
          titulo_fr: string | null
          titulo_it: string | null
          titulo_pt: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          cta_link?: string | null
          cta_texto_en?: string | null
          cta_texto_es?: string | null
          cta_texto_fr?: string | null
          cta_texto_it?: string | null
          cta_texto_pt?: string | null
          id?: string
          imagem_url?: string | null
          ordem?: number
          secao: string
          subtitulo_en?: string | null
          subtitulo_es?: string | null
          subtitulo_fr?: string | null
          subtitulo_it?: string | null
          subtitulo_pt?: string | null
          titulo_en?: string | null
          titulo_es?: string | null
          titulo_fr?: string | null
          titulo_it?: string | null
          titulo_pt?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          cta_link?: string | null
          cta_texto_en?: string | null
          cta_texto_es?: string | null
          cta_texto_fr?: string | null
          cta_texto_it?: string | null
          cta_texto_pt?: string | null
          id?: string
          imagem_url?: string | null
          ordem?: number
          secao?: string
          subtitulo_en?: string | null
          subtitulo_es?: string | null
          subtitulo_fr?: string | null
          subtitulo_it?: string | null
          subtitulo_pt?: string | null
          titulo_en?: string | null
          titulo_es?: string | null
          titulo_fr?: string | null
          titulo_it?: string | null
          titulo_pt?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      leads: {
        Row: {
          created_at: string
          email: string | null
          id: string
          nome: string
          origem: string | null
          telefone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          nome: string
          origem?: string | null
          telefone: string
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          nome?: string
          origem?: string | null
          telefone?: string
        }
        Relationships: []
      }
      modais: {
        Row: {
          ativo: boolean
          codigo: string | null
          cor_borda: string | null
          created_at: string
          id: string
          key: string
          mensagem_en: string | null
          mensagem_es: string | null
          mensagem_fr: string | null
          mensagem_it: string | null
          mensagem_pt: string | null
          percentual: number
          regra: Json | null
          titulo_en: string | null
          titulo_es: string | null
          titulo_fr: string | null
          titulo_it: string | null
          titulo_pt: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          codigo?: string | null
          cor_borda?: string | null
          created_at?: string
          id?: string
          key: string
          mensagem_en?: string | null
          mensagem_es?: string | null
          mensagem_fr?: string | null
          mensagem_it?: string | null
          mensagem_pt?: string | null
          percentual?: number
          regra?: Json | null
          titulo_en?: string | null
          titulo_es?: string | null
          titulo_fr?: string | null
          titulo_it?: string | null
          titulo_pt?: string | null
          updated_at?: string
        }
        Update: {
          ativo?: boolean
          codigo?: string | null
          cor_borda?: string | null
          created_at?: string
          id?: string
          key?: string
          mensagem_en?: string | null
          mensagem_es?: string | null
          mensagem_fr?: string | null
          mensagem_it?: string | null
          mensagem_pt?: string | null
          percentual?: number
          regra?: Json | null
          titulo_en?: string | null
          titulo_es?: string | null
          titulo_fr?: string | null
          titulo_it?: string | null
          titulo_pt?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      onix_android_booking_push: {
        Row: {
          auth: string
          endpoint: string
          enrolled_at: string
          last_event: string | null
          p256dh: string
          show_client_first_name: boolean
          slot: number
          window_count: number
          window_started_at: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          endpoint: string
          enrolled_at?: string
          last_event?: string | null
          p256dh: string
          show_client_first_name?: boolean
          slot?: number
          window_count?: number
          window_started_at?: string
        }
        Update: {
          auth?: string
          endpoint?: string
          enrolled_at?: string
          last_event?: string | null
          p256dh?: string
          show_client_first_name?: boolean
          slot?: number
          window_count?: number
          window_started_at?: string
        }
        Relationships: []
      }
      pacotes: {
        Row: {
          ativo: boolean
          badge: string | null
          created_at: string
          descricao_en: string | null
          descricao_es: string | null
          descricao_fr: string | null
          descricao_it: string | null
          descricao_pt: string | null
          destaque: boolean
          id: string
          imagem_url: string | null
          info_adicional: string | null
          key: string
          nome_en: string | null
          nome_es: string | null
          nome_fr: string | null
          nome_it: string | null
          nome_pt: string
          observacoes: string | null
          ordem: number
          preco: number
          preco_original: number | null
          tour_keys: string[]
          updated_at: string
          urgencia: string | null
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          badge?: string | null
          created_at?: string
          descricao_en?: string | null
          descricao_es?: string | null
          descricao_fr?: string | null
          descricao_it?: string | null
          descricao_pt?: string | null
          destaque?: boolean
          id?: string
          imagem_url?: string | null
          info_adicional?: string | null
          key: string
          nome_en?: string | null
          nome_es?: string | null
          nome_fr?: string | null
          nome_it?: string | null
          nome_pt: string
          observacoes?: string | null
          ordem?: number
          preco?: number
          preco_original?: number | null
          tour_keys?: string[]
          updated_at?: string
          urgencia?: string | null
          video_url?: string | null
        }
        Update: {
          ativo?: boolean
          badge?: string | null
          created_at?: string
          descricao_en?: string | null
          descricao_es?: string | null
          descricao_fr?: string | null
          descricao_it?: string | null
          descricao_pt?: string | null
          destaque?: boolean
          id?: string
          imagem_url?: string | null
          info_adicional?: string | null
          key?: string
          nome_en?: string | null
          nome_es?: string | null
          nome_fr?: string | null
          nome_it?: string | null
          nome_pt?: string
          observacoes?: string | null
          ordem?: number
          preco?: number
          preco_original?: number | null
          tour_keys?: string[]
          updated_at?: string
          urgencia?: string | null
          video_url?: string | null
        }
        Relationships: []
      }
      reserva_passeios: {
        Row: {
          codigo_passeio: string
          criado_em: string
          data_viagem: string
          emissao_id: string
          horario_snapshot: string
          id: string
          nome_snapshot: string
          ordem: number
          template_key: string | null
          template_version: number
          tour_key: string
        }
        ComputedFields: never
        Insert: {
          codigo_passeio: string
          criado_em?: string
          data_viagem: string
          emissao_id: string
          horario_snapshot: string
          id?: string
          nome_snapshot: string
          ordem: number
          template_key?: string | null
          template_version?: number
          tour_key: string
        }
        Update: {
          codigo_passeio?: string
          criado_em?: string
          data_viagem?: string
          emissao_id?: string
          horario_snapshot?: string
          id?: string
          nome_snapshot?: string
          ordem?: number
          template_key?: string | null
          template_version?: number
          tour_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "reserva_passeios_emissao_id_fkey"
            columns: ["emissao_id"]
            isOneToOne: false
            referencedRelation: "reserva_voucher_emissoes"
            referencedColumns: ["id"]
          },
        ]
      }
      reserva_voucher_acessos: {
        Row: {
          criado_em: string
          emissao_id: string
          id: string
          revogado_em: string | null
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          criado_em?: string
          emissao_id: string
          id?: string
          revogado_em?: string | null
          token_hash: string
        }
        Update: {
          criado_em?: string
          emissao_id?: string
          id?: string
          revogado_em?: string | null
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "reserva_voucher_acessos_emissao_id_fkey"
            columns: ["emissao_id"]
            isOneToOne: false
            referencedRelation: "reserva_voucher_emissoes"
            referencedColumns: ["id"]
          },
        ]
      }
      reserva_voucher_emissoes: {
        Row: {
          atualizado_em: string
          codigo_numero: number | null
          codigo_reserva: string | null
          contract_version: number
          criado_em: string
          id: string
          idioma: string
          mensagem_ciphertext: string | null
          mensagem_iv: string | null
          request_expires_at: string
          request_id: string
          request_proof_hash: string
          reserva_id: string
          status: string
          template_version: number
          total_pessoas: number
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          codigo_numero?: number | null
          codigo_reserva?: string | null
          contract_version?: number
          criado_em?: string
          id?: string
          idioma: string
          mensagem_ciphertext?: string | null
          mensagem_iv?: string | null
          request_expires_at: string
          request_id: string
          request_proof_hash: string
          reserva_id: string
          status?: string
          template_version?: number
          total_pessoas: number
        }
        Update: {
          atualizado_em?: string
          codigo_numero?: number | null
          codigo_reserva?: string | null
          contract_version?: number
          criado_em?: string
          id?: string
          idioma?: string
          mensagem_ciphertext?: string | null
          mensagem_iv?: string | null
          request_expires_at?: string
          request_id?: string
          request_proof_hash?: string
          reserva_id?: string
          status?: string
          template_version?: number
          total_pessoas?: number
        }
        Relationships: [
          {
            foreignKeyName: "reserva_voucher_emissoes_reserva_id_fkey"
            columns: ["reserva_id"]
            isOneToOne: true
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      reservas: {
        Row: {
          created_at: string
          cupom_aplicado: string | null
          data_viagem: string | null
          destino: string
          email: string | null
          id: string
          nome: string
          passageiros: number | null
          status: string
          telefone: string
          valor_com_desconto: number | null
          valor_original: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          cupom_aplicado?: string | null
          data_viagem?: string | null
          destino: string
          email?: string | null
          id?: string
          nome: string
          passageiros?: number | null
          status?: string
          telefone: string
          valor_com_desconto?: number | null
          valor_original?: number | null
        }
        Update: {
          created_at?: string
          cupom_aplicado?: string | null
          data_viagem?: string | null
          destino?: string
          email?: string | null
          id?: string
          nome?: string
          passageiros?: number | null
          status?: string
          telefone?: string
          valor_com_desconto?: number | null
          valor_original?: number | null
        }
        Relationships: []
      }
      reservation_seat_confirmations: {
        Row: {
          adults: number
          children: number
          confirmed_at: string
          reservation_id: string
          tour_key: string
          travel_date: string
        }
        ComputedFields: never
        Insert: {
          adults: number
          children: number
          confirmed_at?: string
          reservation_id: string
          tour_key: string
          travel_date: string
        }
        Update: {
          adults?: number
          children?: number
          confirmed_at?: string
          reservation_id?: string
          tour_key?: string
          travel_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_seat_confirmations_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservas"
            referencedColumns: ["id"]
          },
        ]
      }
      tour_day_occupancy: {
        Row: {
          external_seats: number
          reviewed_at: string
          tour_key: string
          travel_date: string
        }
        ComputedFields: never
        Insert: {
          external_seats?: number
          reviewed_at?: string
          tour_key: string
          travel_date: string
        }
        Update: {
          external_seats?: number
          reviewed_at?: string
          tour_key?: string
          travel_date?: string
        }
        Relationships: []
      }
      tours: {
        Row: {
          ativo: boolean
          badge: string | null
          capacidade_max: number | null
          created_at: string
          descricao_en: string | null
          descricao_es: string | null
          descricao_fr: string | null
          descricao_it: string | null
          descricao_pt: string | null
          destaque: boolean
          duracao: string | null
          gallery_imagens: NonNullable<Json>
          horario: string | null
          id: string
          imagem_url: string | null
          info_adicional: string | null
          key: string
          local_saida: string | null
          nome_en: string | null
          nome_es: string | null
          nome_fr: string | null
          nome_it: string | null
          nome_pt: string
          observacoes: string | null
          ordem: number
          preco: number
          updated_at: string
          urgencia: string | null
          video_2_url: string | null
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          badge?: string | null
          capacidade_max?: number | null
          created_at?: string
          descricao_en?: string | null
          descricao_es?: string | null
          descricao_fr?: string | null
          descricao_it?: string | null
          descricao_pt?: string | null
          destaque?: boolean
          duracao?: string | null
          gallery_imagens?: NonNullable<Json>
          horario?: string | null
          id?: string
          imagem_url?: string | null
          info_adicional?: string | null
          key: string
          local_saida?: string | null
          nome_en?: string | null
          nome_es?: string | null
          nome_fr?: string | null
          nome_it?: string | null
          nome_pt: string
          observacoes?: string | null
          ordem?: number
          preco?: number
          updated_at?: string
          urgencia?: string | null
          video_2_url?: string | null
          video_url?: string | null
        }
        Update: {
          ativo?: boolean
          badge?: string | null
          capacidade_max?: number | null
          created_at?: string
          descricao_en?: string | null
          descricao_es?: string | null
          descricao_fr?: string | null
          descricao_it?: string | null
          descricao_pt?: string | null
          destaque?: boolean
          duracao?: string | null
          gallery_imagens?: NonNullable<Json>
          horario?: string | null
          id?: string
          imagem_url?: string | null
          info_adicional?: string | null
          key?: string
          local_saida?: string | null
          nome_en?: string | null
          nome_es?: string | null
          nome_fr?: string | null
          nome_it?: string | null
          nome_pt?: string
          observacoes?: string | null
          ordem?: number
          preco?: number
          updated_at?: string
          urgencia?: string | null
          video_2_url?: string | null
          video_url?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_onix_android_booking_notice: {
        Args: { event_id: string }
        Returns: {
          auth: string
          endpoint: string
          p256dh: string
        }[]
      }
      confirm_reservation_seats: {
        Args: {
          p_adults: number
          p_children: number
          p_confirm: boolean
          p_date: string
          p_id: string
          p_key: string
        }
        Returns: undefined
      }
      create_reserva_voucher_request: {
        Args: {
          p_cupom_aplicado: string
          p_data_viagem: string
          p_destino: string
          p_email: string
          p_idioma: string
          p_nome: string
          p_passageiros: number
          p_proof_hash: string
          p_request_id: string
          p_telefone: string
          p_total_pessoas: number
          p_valor_com_desconto: number
          p_valor_original: number
        }
        Returns: string
      }
      create_reserva_with_terms: {
        Args: { p_reserva: Json; p_terms: Json; p_voucher?: Json }
        Returns: string
      }
      issue_reserva_vouchers: {
        Args: {
          p_access_token_hash: string
          p_idioma: string
          p_items: Json
          p_proof_hash: string
          p_request_id: string
          p_reserva_id: string
          p_total_pessoas: number
        }
        Returns: Json
      }
      save_reserva_voucher_message: {
        Args: {
          p_ciphertext: string
          p_iv: string
          p_proof_hash: string
          p_request_id: string
          p_reserva_id: string
        }
        Returns: boolean
      }
      set_tour_day_occupancy: {
        Args: { p_date: string; p_key: string; p_seats: number }
        Returns: undefined
      }
      tour_day_availability: { Args: { p_date: string }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
