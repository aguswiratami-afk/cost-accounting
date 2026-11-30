export interface TableDefinition<Row, Insert = Partial<Row>, Update = Partial<Insert>> {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
}

export interface Database {
  public: {
    Tables: {
      organizations: TableDefinition<
        {
          id: string;
          name: string;
          slug: string;
          base_currency: string;
          industry: string;
          scale_tier: 'SME' | 'ENTERPRISE';
          is_active: boolean;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        },
        {
          id?: string;
          name: string;
          slug: string;
          base_currency?: string;
          industry?: string;
          scale_tier?: 'SME' | 'ENTERPRISE';
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
          deleted_at?: string | null;
        }
      >;
      organization_settings: TableDefinition<{
        id: string;
        organization_id: string;
        fiscal_year_start_month: number;
        default_costing_method: 'ACTUAL' | 'STANDARD' | 'ABC' | 'JOB' | 'PROCESS';
        default_fx_rate_type: 'SPOT' | 'AVERAGE' | 'CLOSING' | 'BUDGET';
        allow_offline_draft_entry: boolean;
        require_approval_before_post: boolean;
        enforce_segregation_of_duties: boolean;
        decimal_display_precision: number;
        industry_template_config: Record<string, unknown>;
        created_at: string;
        updated_at: string;
      }>;
      user_profiles: TableDefinition<
        {
          id: string;
          full_name: string;
          email: string;
          default_organization_id: string | null;
          locale: string;
          theme_preference: 'dark' | 'light';
          is_active: boolean;
          created_at: string;
          updated_at: string;
        },
        {
          id: string;
          full_name: string;
          email: string;
          default_organization_id?: string | null;
          locale?: string;
          theme_preference?: 'dark' | 'light';
          is_active?: boolean;
          created_at?: string;
          updated_at?: string;
        }
      >;
      roles: TableDefinition<{
        id: string;
        code: string;
        name: string;
        description: string;
        is_system_role: boolean;
        created_at: string;
      }>;
      permissions: TableDefinition<{
        id: string;
        code: string;
        module: string;
        action: string;
        description: string;
        created_at: string;
      }>;
      organization_members: TableDefinition<
        {
          id: string;
          organization_id: string;
          user_id: string;
          role_id: string;
          status: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
          invited_by: string | null;
          joined_at: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          user_id: string;
          role_id: string;
          status?: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
          invited_by?: string | null;
          joined_at?: string | null;
        }
      >;
      branches: TableDefinition<
        {
          id: string;
          organization_id: string;
          code: string;
          name: string;
          currency_code: string;
          is_active: boolean;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        },
        {
          id?: string;
          organization_id: string;
          code: string;
          name: string;
          currency_code?: string;
          is_active?: boolean;
        }
      >;
      departments: TableDefinition<
        {
          id: string;
          organization_id: string;
          branch_id: string | null;
          code: string;
          name: string;
          is_active: boolean;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        },
        {
          id?: string;
          organization_id: string;
          branch_id?: string | null;
          code: string;
          name: string;
          is_active?: boolean;
        }
      >;
      cost_centers: TableDefinition<
        {
          id: string;
          organization_id: string;
          department_id: string | null;
          parent_cost_center_id: string | null;
          code: string;
          name: string;
          cost_center_type: 'PRODUCTION' | 'SERVICE' | 'ADMINISTRATIVE' | 'COMMERCIAL' | 'SHARED';
          is_active: boolean;
          created_at: string;
          updated_at: string;
          deleted_at: string | null;
        },
        {
          id?: string;
          organization_id: string;
          department_id?: string | null;
          parent_cost_center_id?: string | null;
          code: string;
          name: string;
          cost_center_type?: 'PRODUCTION' | 'SERVICE' | 'ADMINISTRATIVE' | 'COMMERCIAL' | 'SHARED';
          is_active?: boolean;
        }
      >;
      projects: TableDefinition<{
        id: string;
        organization_id: string;
        branch_id: string | null;
        department_id: string | null;
        cost_center_id: string | null;
        code: string;
        name: string;
        project_type: 'INTERNAL' | 'CLIENT' | 'CAPEX' | 'R_AND_D';
        status: 'PLANNED' | 'ACTIVE' | 'ON_HOLD' | 'COMPLETED' | 'CANCELLED';
        is_active: boolean;
        created_at: string;
        updated_at: string;
        deleted_at: string | null;
      }>;
      customers: TableDefinition<{
        id: string;
        organization_id: string;
        code: string;
        name: string;
        is_active: boolean;
      }>;
      vendors: TableDefinition<{
        id: string;
        organization_id: string;
        code: string;
        name: string;
        is_active: boolean;
      }>;
      accounting_periods: TableDefinition<{
        id: string;
        organization_id: string;
        fiscal_year_id: string;
        period_number: number;
        name: string;
        start_date: string;
        end_date: string;
        status: 'OPEN' | 'SOFT_CLOSED' | 'CLOSED';
        closed_at: string | null;
        closed_by: string | null;
        created_at: string;
        updated_at: string;
      }>;
      chart_of_accounts: TableDefinition<{
        id: string;
        organization_id: string;
        category_id: string;
        parent_account_id: string | null;
        code: string;
        name: string;
        account_class: string;
        currency_code: string | null;
        is_postable: boolean;
        is_active: boolean;
        created_at: string;
        updated_at: string;
        deleted_at: string | null;
      }>;
      fx_rates: TableDefinition<
        {
          id: string;
          organization_id: string | null;
          source_currency: string;
          target_currency: string;
          fx_rate: string;
          rate_date: string;
          rate_source: string;
          rate_type: 'SPOT' | 'AVERAGE' | 'CLOSING' | 'BUDGET';
          effective_from: string;
          effective_to: string | null;
          created_by: string | null;
          created_at: string;
        },
        {
          id?: string;
          organization_id: string;
          source_currency: string;
          target_currency: string;
          fx_rate: string | number;
          rate_date: string;
          rate_source: string;
          rate_type?: 'SPOT' | 'AVERAGE' | 'CLOSING' | 'BUDGET';
          effective_from: string;
          effective_to?: string | null;
          created_by?: string | null;
        }
      >;
      transaction_classifications: TableDefinition<{
        id: string;
        organization_id: string | null;
        code: string;
        name: string;
        base_transaction_type: string;
        impact_direction: 'INFLOW' | 'OUTFLOW' | 'ADJUSTMENT';
        default_cost_behavior: 'FIXED' | 'VARIABLE' | 'SEMI_VARIABLE' | 'STEP' | null;
        default_directness: 'DIRECT' | 'INDIRECT' | null;
        required_dimensions: string[];
        description: string | null;
        is_system: boolean;
        is_active: boolean;
      }>;
      transaction_import_batches: TableDefinition<
        {
          id: string;
          organization_id: string;
          source_type: 'CSV' | 'EXCEL' | 'EXTERNAL_API' | 'INTERNAL_API';
          file_name: string | null;
          idempotency_key: string;
          total_rows: number;
          valid_rows: number;
          error_rows: number;
          status: 'STAGED' | 'VALIDATED' | 'COMMITTED' | 'FAILED' | 'ROLLED_BACK';
          uploaded_by: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          organization_id: string;
          source_type: 'CSV' | 'EXCEL' | 'EXTERNAL_API' | 'INTERNAL_API';
          file_name?: string | null;
          idempotency_key: string;
          total_rows: number;
          valid_rows: number;
          error_rows: number;
          status: 'STAGED' | 'VALIDATED' | 'COMMITTED' | 'FAILED' | 'ROLLED_BACK';
          uploaded_by?: string | null;
        }
      >;
      transactions: TableDefinition<
        {
          id: string;
          organization_id: string;
          branch_id: string | null;
          department_id: string | null;
          cost_center_id: string | null;
          project_id: string | null;
          accounting_period_id: string;
          customer_id: string | null;
          vendor_id: string | null;
          import_batch_id: string | null;
          reversed_transaction_id: string | null;
          reversal_reason: string | null;
          transaction_number: string;
          transaction_type: string;
          classification_code: string;
          transaction_date: string;
          posting_date: string | null;
          currency_code: string;
          functional_currency_code: string;
          gross_amount: string;
          discount_amount: string;
          tax_amount: string;
          net_amount: string;
          original_amount: string;
          exchange_rate: string;
          functional_amount: string;
          payment_status: string;
          approval_status: string;
          description: string;
          source_channel: string;
          idempotency_key: string | null;
          version: number;
          status: string;
          created_by: string;
          approved_by: string | null;
          posted_by: string | null;
          posted_at: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          branch_id?: string | null;
          department_id?: string | null;
          cost_center_id?: string | null;
          project_id?: string | null;
          accounting_period_id: string;
          customer_id?: string | null;
          vendor_id?: string | null;
          import_batch_id?: string | null;
          reversed_transaction_id?: string | null;
          reversal_reason?: string | null;
          transaction_number: string;
          transaction_type: string;
          classification_code: string;
          transaction_date: string;
          posting_date?: string | null;
          currency_code: string;
          functional_currency_code: string;
          gross_amount: string;
          discount_amount: string;
          tax_amount: string;
          net_amount: string;
          original_amount: string;
          exchange_rate: string;
          functional_amount: string;
          payment_status?: string;
          approval_status?: string;
          description: string;
          source_channel?: string;
          idempotency_key?: string | null;
          version?: number;
          status?: string;
          created_by: string;
          approved_by?: string | null;
          posted_by?: string | null;
          posted_at?: string | null;
        }
      >;
      transaction_lines: TableDefinition<
        {
          id: string;
          organization_id: string;
          transaction_id: string;
          line_number: number;
          account_id: string;
          cost_center_id: string | null;
          project_id: string | null;
          unit_of_measure: string | null;
          quantity: string;
          unit_price: string;
          discount_amount: string;
          tax_amount: string;
          original_line_amount: string;
          functional_line_amount: string;
          cost_behavior_override: string | null;
          directness_override: string | null;
          description: string | null;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          transaction_id: string;
          line_number: number;
          account_id: string;
          cost_center_id?: string | null;
          project_id?: string | null;
          unit_of_measure?: string | null;
          quantity: string;
          unit_price: string;
          discount_amount?: string;
          tax_amount?: string;
          original_line_amount: string;
          functional_line_amount: string;
          cost_behavior_override?: string | null;
          directness_override?: string | null;
          description?: string | null;
        }
      >;
      transaction_attachments: TableDefinition<
        {
          id: string;
          organization_id: string;
          transaction_id: string;
          bucket_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          checksum_sha256: string | null;
          uploaded_by: string | null;
          created_at: string;
        },
        {
          id?: string;
          organization_id: string;
          transaction_id: string;
          bucket_id?: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          checksum_sha256?: string | null;
          uploaded_by?: string | null;
        }
      >;
      transaction_status_history: TableDefinition<
        {
          id: string;
          organization_id: string;
          transaction_id: string;
          from_status: string | null;
          to_status: string;
          changed_by: string;
          reason: string | null;
          changed_at: string;
        },
        {
          organization_id: string;
          transaction_id: string;
          from_status: string | null;
          to_status: string;
          changed_by: string;
          reason?: string | null;
        }
      >;
      cost_classifications: TableDefinition<
        {
          id: string;
          organization_id: string;
          account_id: string | null;
          cost_center_id: string | null;
          rule_name: string;
          cost_category: string;
          directness: 'DIRECT' | 'INDIRECT';
          cost_behavior: 'FIXED' | 'VARIABLE' | 'SEMI_VARIABLE' | 'STEP';
          controllability: 'CONTROLLABLE' | 'UNCONTROLLABLE';
          product_period_type: 'PRODUCT' | 'PERIOD';
          operating_scope: 'OPERATING' | 'NON_OPERATING';
          recurrence: 'RECURRING' | 'NON_RECURRING';
          cash_nature: 'CASH' | 'NON_CASH';
          expenditure_nature: 'CAPITAL' | 'REVENUE';
          functional_scope: 'MANUFACTURING' | 'NON_MANUFACTURING';
          measurement_basis: 'STANDARD' | 'ACTUAL';
          traceability_type: 'TRACEABLE' | 'ALLOCATED';
          decision_relevance: 'RELEVANT' | 'IRRELEVANT';
          industry_classification: string;
          fixed_component_ratio: string | null;
          priority_order: number;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          account_id?: string | null;
          cost_center_id?: string | null;
          rule_name: string;
          cost_category: string;
          directness: 'DIRECT' | 'INDIRECT';
          cost_behavior: 'FIXED' | 'VARIABLE' | 'SEMI_VARIABLE' | 'STEP';
          controllability: 'CONTROLLABLE' | 'UNCONTROLLABLE';
          product_period_type: 'PRODUCT' | 'PERIOD';
          operating_scope?: 'OPERATING' | 'NON_OPERATING';
          recurrence: 'RECURRING' | 'NON_RECURRING';
          cash_nature: 'CASH' | 'NON_CASH';
          expenditure_nature: 'CAPITAL' | 'REVENUE';
          functional_scope?: 'MANUFACTURING' | 'NON_MANUFACTURING';
          measurement_basis?: 'STANDARD' | 'ACTUAL';
          traceability_type?: 'TRACEABLE' | 'ALLOCATED';
          decision_relevance?: 'RELEVANT' | 'IRRELEVANT';
          industry_classification?: string;
          fixed_component_ratio?: string | null;
          priority_order?: number;
          is_active?: boolean;
        }
      >;
      cost_pools: TableDefinition<
        {
          id: string;
          organization_id: string;
          cost_center_id: string | null;
          code: string;
          name: string;
          pool_type: 'SERVICE' | 'PRODUCTION' | 'ACTIVITY' | 'OVERHEAD' | 'SHARED';
          is_active: boolean;
          created_at: string;
          updated_at: string;
        },
        {
          id?: string;
          organization_id: string;
          cost_center_id?: string | null;
          code: string;
          name: string;
          pool_type: 'SERVICE' | 'PRODUCTION' | 'ACTIVITY' | 'OVERHEAD' | 'SHARED';
        }
      >;
      cost_allocation_runs: TableDefinition<
        {
          id: string;
          organization_id: string;
          accounting_period_id: string;
          allocation_method: 'DIRECT' | 'STEP_DOWN' | 'RECIPROCAL' | 'ABC';
          currency_code: string;
          total_pool_amount: string;
          total_allocated_amount: string;
          reconciliation_variance: string;
          status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
          executed_by: string | null;
          executed_at: string;
        },
        {
          id?: string;
          organization_id: string;
          accounting_period_id: string;
          allocation_method: 'DIRECT' | 'STEP_DOWN' | 'RECIPROCAL' | 'ABC';
          currency_code: string;
          total_pool_amount: string;
          total_allocated_amount: string;
          reconciliation_variance: string;
          status?: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
          executed_by?: string | null;
        }
      >;
      cost_allocation_details: TableDefinition<
        {
          id: string;
          organization_id: string;
          allocation_run_id: string;
          source_cost_pool_id: string;
          target_cost_center_id: string | null;
          target_cost_object_id: string | null;
          driver_quantity: string;
          allocation_rate: string;
          allocated_amount: string;
          step_order: number;
          created_at: string;
        },
        {
          organization_id: string;
          allocation_run_id: string;
          source_cost_pool_id: string;
          target_cost_center_id?: string | null;
          target_cost_object_id?: string | null;
          driver_quantity: string;
          allocation_rate: string;
          allocated_amount: string;
          step_order: number;
        }
      >;
      sync_operations: TableDefinition<
        {
          id: string;
          organization_id: string;
          user_id: string;
          entity_type: string;
          entity_id: string | null;
          operation_type: 'CREATE' | 'UPDATE' | 'DELETE';
          base_version: number;
          payload: Record<string, unknown>;
          client_timestamp: string;
          server_timestamp: string;
          idempotency_key: string;
          sync_status: 'PENDING' | 'ACKED' | 'CONFLICT' | 'REJECTED' | 'FAILED';
          conflict_status: string;
          error_message: string | null;
        },
        {
          id?: string;
          organization_id: string;
          user_id: string;
          entity_type: string;
          entity_id?: string | null;
          operation_type: 'CREATE' | 'UPDATE' | 'DELETE';
          base_version: number;
          payload: Record<string, unknown>;
          client_timestamp: string;
          idempotency_key: string;
          sync_status?: 'PENDING' | 'ACKED' | 'CONFLICT' | 'REJECTED' | 'FAILED';
          conflict_status?: string;
          error_message?: string | null;
        }
      >;
      audit_logs: TableDefinition<
        {
          id: string;
          organization_id: string | null;
          actor_user_id: string | null;
          module: string;
          action: string;
          entity_type: string;
          entity_id: string | null;
          request_id: string;
          result_status: 'SUCCESS' | 'DENIED' | 'FAILED';
          error_code: string | null;
          metadata: Record<string, unknown>;
          created_at: string;
        },
        {
          organization_id?: string | null;
          actor_user_id?: string | null;
          module: string;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          request_id: string;
          result_status: 'SUCCESS' | 'DENIED' | 'FAILED';
          error_code?: string | null;
          metadata?: Record<string, unknown>;
        }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      bootstrap_tenant_organization: {
        Args: {
          p_org_name: string;
          p_slug?: string | null;
          p_base_currency?: string;
          p_industry?: string;
        };
        Returns: Record<string, unknown>;
      };
    };
    Enums: Record<string, never>;
  };
}
