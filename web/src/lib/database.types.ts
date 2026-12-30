import type {
  FgReason,
  GrnLineStatus,
  JobStatus,
  ProductionStage,
  PurchaseStatus,
  StockDirection,
  TicketStatus,
  UserRole,
} from "./format";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          role: UserRole;
          created_at: string;
        };
        Insert: {
          id: string;
          email?: string;
          full_name?: string;
          role?: UserRole;
          created_at?: string;
        };
        Update: {
          email?: string;
          full_name?: string;
          role?: UserRole;
        };
        Relationships: [];
      };
      customers: {
        Row: {
          id: number;
          name: string;
          active: boolean;
          created_at: string;
        };
        Insert: {
          name: string;
          active?: boolean;
        };
        Update: {
          name?: string;
          active?: boolean;
        };
        Relationships: [];
      };
      plants: {
        Row: {
          id: number;
          customer_id: number;
          unit: string;
          section: string | null;
          active: boolean;
          created_at: string;
        };
        Insert: {
          customer_id: number;
          unit: string;
          section?: string | null;
          active?: boolean;
        };
        Update: {
          customer_id?: number;
          unit?: string;
          section?: string | null;
          active?: boolean;
        };
        Relationships: [];
      };
      items: {
        Row: {
          id: number;
          code: string;
          description: string;
          ply: number;
          length_mm: number | null;
          width_mm: number | null;
          height_mm: number | null;
          rate: number;
          bundle_size: number;
          min_stock_pcs: number;
          active: boolean;
          created_at: string;
        };
        Insert: {
          code: string;
          description?: string;
          ply?: number;
          length_mm?: number | null;
          width_mm?: number | null;
          height_mm?: number | null;
          rate?: number;
          bundle_size?: number;
          min_stock_pcs?: number;
          active?: boolean;
        };
        Update: {
          code?: string;
          description?: string;
          ply?: number;
          length_mm?: number | null;
          width_mm?: number | null;
          height_mm?: number | null;
          rate?: number;
          bundle_size?: number;
          min_stock_pcs?: number;
          active?: boolean;
        };
        Relationships: [];
      };
      papers: {
        Row: {
          id: number;
          bf: number;
          gsm: number;
          width_inch: number;
          width_mm: number;
          colour: string;
          low_stock_kg: number;
          low_stock_reels: number;
          active: boolean;
          created_at: string;
        };
        Insert: {
          bf: number;
          gsm: number;
          width_inch: number;
          colour?: string;
          low_stock_kg?: number;
          low_stock_reels?: number;
          active?: boolean;
        };
        Update: {
          bf?: number;
          gsm?: number;
          width_inch?: number;
          colour?: string;
          low_stock_kg?: number;
          low_stock_reels?: number;
          active?: boolean;
        };
        Relationships: [];
      };
      loose_materials: {
        Row: {
          id: number;
          name: string;
          size_inch: string | null;
          unit: string;
          min_stock_qty: number;
          active: boolean;
          created_at: string;
        };
        Insert: {
          name: string;
          size_inch?: string | null;
          unit?: string;
          min_stock_qty?: number;
          active?: boolean;
        };
        Update: {
          name?: string;
          size_inch?: string | null;
          unit?: string;
          min_stock_qty?: number;
          active?: boolean;
        };
        Relationships: [];
      };
      item_papers: {
        Row: {
          id: number;
          item_id: number;
          layer: number;
          paper_id: number;
          kg_per_1000: number;
        };
        Insert: {
          item_id: number;
          layer: number;
          paper_id: number;
          kg_per_1000: number;
        };
        Update: {
          item_id?: number;
          layer?: number;
          paper_id?: number;
          kg_per_1000?: number;
        };
        Relationships: [];
      };
      suppliers: {
        Row: {
          id: number;
          name: string;
          email: string | null;
          phone: string | null;
          supplies: string;
          address: string;
          active: boolean;
          created_at: string;
        };
        Insert: {
          name: string;
          email?: string | null;
          phone?: string | null;
          supplies?: string;
          address?: string;
          active?: boolean;
        };
        Update: {
          name?: string;
          email?: string | null;
          phone?: string | null;
          supplies?: string;
          address?: string;
          active?: boolean;
        };
        Relationships: [];
      };
      machines: {
        Row: {
          id: number;
          name: string;
          stage: ProductionStage;
          has_counter: boolean;
          pcs_per_pulse: number;
          created_at: string;
        };
        Insert: {
          name: string;
          stage: ProductionStage;
          has_counter?: boolean;
          pcs_per_pulse?: number;
        };
        Update: {
          name?: string;
          stage?: ProductionStage;
          has_counter?: boolean;
          pcs_per_pulse?: number;
        };
        Relationships: [];
      };
      sales_orders: {
        Row: {
          id: number;
          po_no: string;
          po_date: string;
          customer_id: number;
          plant_id: number;
          notes: string;
          cancelled: boolean;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          po_no: string;
          po_date: string;
          customer_id: number;
          plant_id: number;
          notes?: string;
          cancelled?: boolean;
          created_by?: string | null;
        };
        Update: {
          po_no?: string;
          po_date?: string;
          customer_id?: number;
          plant_id?: number;
          notes?: string;
          cancelled?: boolean;
        };
        Relationships: [];
      };
      sales_order_lines: {
        Row: {
          id: number;
          order_id: number;
          item_id: number;
          qty: number;
          rate: number;
        };
        Insert: {
          order_id: number;
          item_id: number;
          qty: number;
          rate: number;
        };
        Update: {
          qty?: number;
          rate?: number;
        };
        Relationships: [];
      };
      dispatches: {
        Row: {
          id: number;
          order_line_id: number;
          dispatch_date: string;
          qty: number;
          challan_no: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          order_line_id: number;
          dispatch_date: string;
          qty: number;
          challan_no?: string | null;
          created_by?: string | null;
        };
        Update: never;
        Relationships: [];
      };
      job_cards: {
        Row: {
          id: number;
          order_line_id: number | null;
          item_id: number;
          qty: number;
          status: JobStatus;
          completed_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          order_line_id?: number | null;
          item_id: number;
          qty: number;
          status?: JobStatus;
          completed_at?: string | null;
          created_by?: string | null;
        };
        Update: {
          status?: JobStatus;
          completed_at?: string | null;
        };
        Relationships: [];
      };
      job_stage_logs: {
        Row: {
          id: number;
          job_card_id: number;
          stage: ProductionStage;
          machine_id: number;
          counter_start: number | null;
          counter_end: number | null;
          good_qty: number;
          reject_qty: number;
          started_at: string;
          ended_at: string | null;
          started_by: string | null;
          ended_by: string | null;
        };
        Insert: {
          job_card_id: number;
          stage: ProductionStage;
          machine_id: number;
          counter_start?: number | null;
          counter_end?: number | null;
          good_qty?: number;
          reject_qty?: number;
        };
        Update: {
          counter_end?: number | null;
          good_qty?: number;
          reject_qty?: number;
          ended_at?: string | null;
        };
        Relationships: [];
      };
      purchase_orders: {
        Row: {
          id: number;
          supplier_id: number;
          status: PurchaseStatus;
          job_card_id: number | null;
          po_number: string | null;
          approved_by: string | null;
          approved_at: string | null;
          sent_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          supplier_id: number;
          status?: PurchaseStatus;
          job_card_id?: number | null;
          po_number?: string | null;
          created_by?: string | null;
        };
        Update: {
          supplier_id?: number;
          status?: PurchaseStatus;
          po_number?: string | null;
        };
        Relationships: [];
      };
      purchase_order_lines: {
        Row: {
          id: number;
          po_id: number;
          paper_id: number | null;
          loose_material_id: number | null;
          reels: number | null;
          qty: number;
          rate: number;
        };
        Insert: {
          po_id: number;
          paper_id?: number | null;
          loose_material_id?: number | null;
          reels?: number | null;
          qty: number;
          rate?: number;
        };
        Update: {
          reels?: number | null;
          qty?: number;
          rate?: number;
        };
        Relationships: [];
      };
      supplier_invoices: {
        Row: {
          id: number;
          po_id: number;
          invoice_no: string;
          invoice_date: string;
          due_date: string;
          amount: number;
          paid_amount: number;
          file_path: string | null;
          file_name: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          po_id: number;
          invoice_no: string;
          invoice_date: string;
          due_date?: string;
          amount: number;
          paid_amount?: number;
          file_path?: string | null;
          file_name?: string | null;
          created_by?: string | null;
        };
        Update: {
          due_date?: string;
          paid_amount?: number;
        };
        Relationships: [];
      };
      grns: {
        Row: {
          id: number;
          po_id: number;
          received_date: string;
          notes: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          po_id: number;
          received_date: string;
          notes?: string;
          created_by?: string | null;
        };
        Update: never;
        Relationships: [];
      };
      grn_lines: {
        Row: {
          id: number;
          grn_id: number;
          po_line_id: number;
          reels: number;
          qty: number;
          status: GrnLineStatus;
          remarks: string;
        };
        Insert: {
          grn_id: number;
          po_line_id: number;
          reels?: number;
          qty?: number;
          status?: GrnLineStatus;
          remarks?: string;
        };
        Update: never;
        Relationships: [];
      };
      tickets: {
        Row: {
          id: number;
          grn_line_id: number;
          issue: Exclude<GrnLineStatus, "ok">;
          status: TicketStatus;
          remarks: string;
          resolution_remarks: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          created_at: string;
        };
        Insert: never;
        Update: {
          status?: TicketStatus;
          resolution_remarks?: string | null;
          resolved_at?: string | null;
          resolved_by?: string | null;
        };
        Relationships: [];
      };
      reel_moves: {
        Row: {
          id: number;
          paper_id: number;
          direction: StockDirection;
          move_date: string;
          reels: number;
          kg: number | null;
          job_card_id: number | null;
          grn_line_id: number | null;
          remarks: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          paper_id: number;
          direction: StockDirection;
          move_date: string;
          reels?: number;
          kg?: number | null;
          job_card_id?: number | null;
          grn_line_id?: number | null;
          remarks?: string;
          created_by?: string | null;
        };
        Update: {
          kg?: number | null;
        };
        Relationships: [];
      };
      loose_moves: {
        Row: {
          id: number;
          loose_material_id: number;
          direction: StockDirection;
          move_date: string;
          qty: number;
          job_card_id: number | null;
          grn_line_id: number | null;
          remarks: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          loose_material_id: number;
          direction: StockDirection;
          move_date: string;
          qty: number;
          job_card_id?: number | null;
          grn_line_id?: number | null;
          remarks?: string;
          created_by?: string | null;
        };
        Update: never;
        Relationships: [];
      };
      fg_moves: {
        Row: {
          id: number;
          item_id: number;
          qty: number;
          reason: FgReason;
          job_card_id: number | null;
          dispatch_id: number | null;
          remarks: string;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          item_id: number;
          qty: number;
          reason: FgReason;
          job_card_id?: number | null;
          dispatch_id?: number | null;
          remarks?: string;
          created_by?: string | null;
        };
        Update: never;
        Relationships: [];
      };
      stock_notifications: {
        Row: {
          id: number;
          category: "paper" | "fg" | "loose" | "payable";
          ref_id: number;
          title: string;
          message: string;
          current_qty: number;
          min_qty: number;
          unit: string;
          href: string;
          is_read: boolean;
          read_at: string | null;
          created_at: string;
        };
        Insert: never;
        Update: {
          is_read?: boolean;
          read_at?: string | null;
        };
        Relationships: [];
      };
    };
    Views: {
      v_reel_stock: {
        Row: {
          paper_id: number;
          bf: number;
          gsm: number;
          width_inch: number;
          width_mm: number;
          colour: string;
          low_stock_kg: number;
          low_stock_reels: number;
          active: boolean;
          reels_in: number;
          reels_used: number;
          reels_balance: number;
          kg_in: number;
          kg_used: number;
          kg_balance: number;
          reels_unweighed: number;
          is_low: boolean;
          is_low_kg: boolean;
          is_low_reels: boolean;
        };
        Relationships: [];
      };
      v_loose_stock: {
        Row: {
          loose_material_id: number;
          name: string;
          size_inch: string | null;
          unit: string;
          active: boolean;
          qty_in: number;
          qty_used: number;
          qty_balance: number;
          min_stock_qty: number;
          is_low: boolean;
        };
        Relationships: [];
      };
      v_fg_stock: {
        Row: {
          item_id: number;
          code: string;
          description: string;
          ply: number;
          rate: number;
          bundle_size: number;
          active: boolean;
          fg_pcs: number;
          fg_bundles: number;
          min_stock_pcs: number;
          is_low: boolean;
        };
        Relationships: [];
      };
      v_low_stock_items: {
        Row: {
          category: "paper" | "fg" | "loose";
          ref_id: number;
          label: string;
          current_qty: number;
          min_qty: number;
          shortfall: number;
          unit: string;
          href: string;
          detail: string;
          shortfall_label: string;
        };
        Relationships: [];
      };
      v_order_lines: {
        Row: {
          order_line_id: number;
          order_id: number;
          po_no: string;
          po_date: string;
          customer_id: number;
          customer_name: string;
          plant_id: number;
          unit: string;
          section: string | null;
          notes: string;
          cancelled: boolean;
          item_id: number;
          item_code: string;
          item_description: string;
          bundle_size: number;
          qty: number;
          rate: number;
          dispatched_qty: number;
          remaining_qty: number;
          in_production_qty: number;
          fg_pcs: number;
          need_jc_qty: number;
        };
        Relationships: [];
      };
      v_job_material_check: {
        Row: {
          job_card_id: number;
          layer: number;
          paper_id: number;
          bf: number;
          gsm: number;
          width_inch: number;
          colour: string;
          kg_per_1000: number;
          kg_required: number;
          kg_available: number;
          kg_short: number;
        };
        Relationships: [];
      };
      v_job_cards: {
        Row: {
          id: number;
          order_line_id: number | null;
          po_no: string | null;
          customer_name: string | null;
          plant_unit: string | null;
          plant_section: string | null;
          item_id: number;
          item_code: string;
          item_description: string;
          bundle_size: number;
          qty: number;
          status: JobStatus;
          completed_at: string | null;
          created_at: string;
          produced_qty: number;
          paper_issued_kg: number;
          has_open_stage: boolean;
          short_layers_count: number;
          order_id: number | null;
        };
        Relationships: [];
      };
      v_job_stages: {
        Row: {
          job_card_id: number;
          stage: ProductionStage;
          stage_order: number;
          machine_id: number;
          machine_name: string;
          has_counter: boolean;
          pcs_per_pulse: number;
          runs_count: number;
          good_total: number;
          reject_total: number;
          open_log_id: number | null;
          open_counter_start: number | null;
          open_started_at: string | null;
          stage_state: "running" | "completed" | "not_started";
        };
        Relationships: [];
      };
      v_machine_status: {
        Row: {
          machine_id: number;
          name: string;
          stage: ProductionStage;
          has_counter: boolean;
          pcs_per_pulse: number;
          open_log_id: number | null;
          current_job_card_id: number | null;
          current_item_code: string | null;
          job_qty: number | null;
          open_counter_start: number | null;
          open_started_at: string | null;
        };
        Relationships: [];
      };
      v_purchase_lines: {
        Row: {
          id: number;
          po_id: number;
          paper_id: number | null;
          loose_material_id: number | null;
          material_name: string;
          unit: string;
          reels: number | null;
          qty: number;
          rate: number;
          line_value: number;
          received_qty: number;
          received_reels: number;
          paper_bf: number | null;
          paper_gsm: number | null;
          paper_width_inch: number | null;
        };
        Relationships: [];
      };
      v_payables: {
        Row: {
          invoice_id: number;
          po_id: number;
          supplier_id: number;
          supplier_name: string;
          invoice_no: string;
          invoice_date: string;
          due_date: string;
          amount: number;
          paid_amount: number;
          payable_amount: number;
          days_left: number;
          urgency: "overdue" | "due_today" | "due_soon" | "ok";
          is_alert: boolean;
          po_number: string;
        };
        Relationships: [];
      };
      v_purchase_orders: {
        Row: {
          id: number;
          supplier_id: number;
          supplier_name: string;
          supplier_email: string | null;
          supplier_phone: string | null;
          status: PurchaseStatus;
          job_card_id: number | null;
          approved_by: string | null;
          approved_at: string | null;
          sent_at: string | null;
          created_at: string;
          line_count: number;
          order_value: number;
          invoiced_amount: number;
          paid_amount: number;
          payable_amount: number;
          open_tickets: number;
          next_due_date: string | null;
          min_days_left: number | null;
          overdue_invoices: number;
          due_soon_invoices: number;
          po_number: string;
          supplier_address: string;
          approved_by_name: string | null;
        };
        Relationships: [];
      };
      v_tickets: {
        Row: {
          id: number;
          grn_line_id: number;
          grn_id: number;
          po_id: number;
          supplier_id: number;
          supplier_name: string;
          material_name: string;
          unit: string;
          received_qty: number;
          received_reels: number;
          issue: Exclude<GrnLineStatus, "ok">;
          status: TicketStatus;
          remarks: string;
          resolution_remarks: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          resolved_by_name: string | null;
          created_at: string;
          po_number: string;
        };
        Relationships: [];
      };
    };
    Functions: {
      my_role: { Args: Record<string, never>; Returns: UserRole };
      set_role: { Args: { p_user: string; p_role: UserRole }; Returns: undefined };
      update_machine_pulse: {
        Args: { p_machine_id: number; p_pcs_per_pulse: number };
        Returns: undefined;
      };
      create_customer_order: {
        Args: {
          p_po_no: string;
          p_po_date: string;
          p_customer_id: number;
          p_plant_id: number;
          p_notes: string;
          p_lines: Json;
        };
        Returns: number;
      };
      dispatch_order_line: {
        Args: {
          p_order_line_id: number;
          p_dispatch_date: string;
          p_qty: number;
          p_challan_no?: string | null;
        };
        Returns: number;
      };
      record_reel_move: {
        Args: {
          p_paper_id: number;
          p_direction: StockDirection;
          p_move_date: string;
          p_reels: number;
          p_kg: number | null;
          p_remarks?: string;
        };
        Returns: number;
      };
      weigh_unweighed_reels: {
        Args: { p_paper_id: number; p_total_kg: number };
        Returns: number;
      };
      record_loose_move: {
        Args: {
          p_loose_material_id: number;
          p_direction: StockDirection;
          p_move_date: string;
          p_qty: number;
          p_remarks?: string;
        };
        Returns: number;
      };
      adjust_fg_stock: {
        Args: {
          p_item_id: number;
          p_qty: number;
          p_reason: FgReason;
          p_remarks: string;
        };
        Returns: number;
      };
      start_job_card: { Args: { p_job_id: number }; Returns: JobStatus };
      cancel_job_card: { Args: { p_job_id: number }; Returns: undefined };
      order_short_paper: {
        Args: { p_job_id: number; p_supplier_id: number };
        Returns: number;
      };
      issue_recipe_paper: { Args: { p_job_id: number }; Returns: number };
      start_stage: {
        Args: {
          p_job_id: number;
          p_stage: ProductionStage;
          p_counter_start?: number | null;
        };
        Returns: number;
      };
      end_stage: {
        Args: {
          p_log_id: number;
          p_good_qty?: number | null;
          p_reject_qty?: number;
          p_counter_end?: number | null;
        };
        Returns: number;
      };
      finish_job: { Args: { p_job_id: number; p_good_qty: number }; Returns: undefined };
      receive_goods: {
        Args: {
          p_po_id: number;
          p_received_date: string;
          p_notes: string;
          p_lines: Json;
        };
        Returns: number;
      };
      reset_operational_data: { Args: Record<string, never>; Returns: undefined };
      seed_demo_data: { Args: Record<string, never>; Returns: undefined };
      get_my_session: { Args: Record<string, never>; Returns: Json };
      get_today_summary: { Args: Record<string, never>; Returns: Json };
    };
    Enums: {
      user_role: UserRole;
      production_stage: ProductionStage;
      job_status: JobStatus;
      purchase_status: PurchaseStatus;
      grn_line_status: GrnLineStatus;
      ticket_status: TicketStatus;
      fg_reason: FgReason;
      stock_direction: StockDirection;
    };
    CompositeTypes: Record<string, never>;
  };
}
