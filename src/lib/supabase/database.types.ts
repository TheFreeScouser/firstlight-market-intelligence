
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "mi_agent_runs": {
                  Row: {
                    "agent": string,"attempt": number,"cost_gbp": number,"created_at": string,"duration_ms": number | null,"error": string | null,"id": string,"input_tokens": number,"job_id": string | null,"model": string,"org_id": string,"output": Json | null,"output_tokens": number,"provider": string,"status": string,"step": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "agent": string,"attempt"?: number,"cost_gbp"?: number,"created_at"?: string,"duration_ms"?: number | null,"error"?: string | null,"id"?: string,"input_tokens"?: number,"job_id"?: string | null,"model": string,"org_id": string,"output"?: Json | null,"output_tokens"?: number,"provider": string,"status": string,"step"?: string | null
                  }
                  Update: {
                    "agent"?: string,"attempt"?: number,"cost_gbp"?: number,"created_at"?: string,"duration_ms"?: number | null,"error"?: string | null,"id"?: string,"input_tokens"?: number,"job_id"?: string | null,"model"?: string,"org_id"?: string,"output"?: Json | null,"output_tokens"?: number,"provider"?: string,"status"?: string,"step"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_agent_runs_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_agent_runs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_alerts": {
                  Row: {
                    "body": string,"created_at": string,"data": NonNullable<Json>,"dedupe_key": string,"emailed_at": string | null,"id": string,"job_id": string | null,"kind": Database["public"]['Enums']["mi_alert_kind"],"market_id": string | null,"opportunity_id": string | null,"org_id": string,"read_at": string | null,"severity": Database["public"]['Enums']["mi_alert_severity"],"title": string,"watchlist_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string,"created_at"?: string,"data"?: NonNullable<Json>,"dedupe_key": string,"emailed_at"?: string | null,"id"?: string,"job_id"?: string | null,"kind": Database["public"]['Enums']["mi_alert_kind"],"market_id"?: string | null,"opportunity_id"?: string | null,"org_id": string,"read_at"?: string | null,"severity"?: Database["public"]['Enums']["mi_alert_severity"],"title": string,"watchlist_id"?: string | null
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"data"?: NonNullable<Json>,"dedupe_key"?: string,"emailed_at"?: string | null,"id"?: string,"job_id"?: string | null,"kind"?: Database["public"]['Enums']["mi_alert_kind"],"market_id"?: string | null,"opportunity_id"?: string | null,"org_id"?: string,"read_at"?: string | null,"severity"?: Database["public"]['Enums']["mi_alert_severity"],"title"?: string,"watchlist_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_alerts_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_alerts_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_alerts_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_alerts_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_alerts_watchlist_id_fkey"
      columns: ["watchlist_id"]
isOneToOne: false
      referencedRelation: "mi_watchlists"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_api_usage": {
                  Row: {
                    "cached": boolean,"cost_gbp": number,"created_at": string,"id": number,"input_tokens": number,"job_id": string | null,"kind": string,"model": string | null,"operation": string,"org_id": string,"output_tokens": number,"provider": string,"units": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cached"?: boolean,"cost_gbp"?: number,"created_at"?: string,"id"?: never,"input_tokens"?: number,"job_id"?: string | null,"kind": string,"model"?: string | null,"operation": string,"org_id": string,"output_tokens"?: number,"provider": string,"units"?: number
                  }
                  Update: {
                    "cached"?: boolean,"cost_gbp"?: number,"created_at"?: string,"id"?: never,"input_tokens"?: number,"job_id"?: string | null,"kind"?: string,"model"?: string | null,"operation"?: string,"org_id"?: string,"output_tokens"?: number,"provider"?: string,"units"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_api_usage_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_api_usage_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_commercial_proposals": {
                  Row: {
                    "build_value_gbp": number | null,"created_at": string,"created_by": string | null,"customer_name": string,"deposit_gbp": number | null,"id": string,"letter_of_intent": boolean,"monthly_retainer_gbp": number | null,"notes": string | null,"opportunity_id": string,"org_id": string,"rejection_reason": string | null,"sent_at": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "build_value_gbp"?: number | null,"created_at"?: string,"created_by"?: string | null,"customer_name": string,"deposit_gbp"?: number | null,"id"?: string,"letter_of_intent"?: boolean,"monthly_retainer_gbp"?: number | null,"notes"?: string | null,"opportunity_id": string,"org_id": string,"rejection_reason"?: string | null,"sent_at"?: string | null,"status"?: string
                  }
                  Update: {
                    "build_value_gbp"?: number | null,"created_at"?: string,"created_by"?: string | null,"customer_name"?: string,"deposit_gbp"?: number | null,"id"?: string,"letter_of_intent"?: boolean,"monthly_retainer_gbp"?: number | null,"notes"?: string | null,"opportunity_id"?: string,"org_id"?: string,"rejection_reason"?: string | null,"sent_at"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_commercial_proposals_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_commercial_proposals_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_competitor_assessments": {
                  Row: {
                    "accessibility_score": number | null,"caveats": (string)[],"classification": Database["public"]['Enums']["mi_supply_classification"],"created_at": string,"delivery_evidence_score": number | null,"evidence_ids": (string)[],"id": string,"job_id": string | null,"market_id": string,"org_id": string,"pricing_transparency_score": number | null,"rationale": string,"relevance_score": number | null,"satisfaction_score": number | null,"specialisation_score": number | null,"suppliers_identified": number,"unmet_requirements": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "accessibility_score"?: number | null,"caveats"?: (string)[],"classification": Database["public"]['Enums']["mi_supply_classification"],"created_at"?: string,"delivery_evidence_score"?: number | null,"evidence_ids"?: (string)[],"id"?: string,"job_id"?: string | null,"market_id": string,"org_id": string,"pricing_transparency_score"?: number | null,"rationale": string,"relevance_score"?: number | null,"satisfaction_score"?: number | null,"specialisation_score"?: number | null,"suppliers_identified"?: number,"unmet_requirements"?: (string)[]
                  }
                  Update: {
                    "accessibility_score"?: number | null,"caveats"?: (string)[],"classification"?: Database["public"]['Enums']["mi_supply_classification"],"created_at"?: string,"delivery_evidence_score"?: number | null,"evidence_ids"?: (string)[],"id"?: string,"job_id"?: string | null,"market_id"?: string,"org_id"?: string,"pricing_transparency_score"?: number | null,"rationale"?: string,"relevance_score"?: number | null,"satisfaction_score"?: number | null,"specialisation_score"?: number | null,"suppliers_identified"?: number,"unmet_requirements"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_competitor_assessments_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_competitor_assessments_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_competitor_assessments_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_competitors": {
                  Row: {
                    "case_studies": NonNullable<Json>,"competitor_type": Database["public"]['Enums']["mi_competitor_type"],"created_at": string,"delivery_evidence": string | null,"domain": string | null,"geographic_coverage": string | null,"id": string,"last_verified_at": string | null,"name": string,"offering": string | null,"org_id": string,"positioning": string | null,"pricing": string | null,"pricing_source_url": string | null,"review_count": number | null,"review_rating": number | null,"review_summary": string | null,"strengths": (string)[],"target_industries": (string)[],"updated_at": string,"weaknesses": (string)[],"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "case_studies"?: NonNullable<Json>,"competitor_type"?: Database["public"]['Enums']["mi_competitor_type"],"created_at"?: string,"delivery_evidence"?: string | null,"domain"?: string | null,"geographic_coverage"?: string | null,"id"?: string,"last_verified_at"?: string | null,"name": string,"offering"?: string | null,"org_id": string,"positioning"?: string | null,"pricing"?: string | null,"pricing_source_url"?: string | null,"review_count"?: number | null,"review_rating"?: number | null,"review_summary"?: string | null,"strengths"?: (string)[],"target_industries"?: (string)[],"updated_at"?: string,"weaknesses"?: (string)[],"website"?: string | null
                  }
                  Update: {
                    "case_studies"?: NonNullable<Json>,"competitor_type"?: Database["public"]['Enums']["mi_competitor_type"],"created_at"?: string,"delivery_evidence"?: string | null,"domain"?: string | null,"geographic_coverage"?: string | null,"id"?: string,"last_verified_at"?: string | null,"name"?: string,"offering"?: string | null,"org_id"?: string,"positioning"?: string | null,"pricing"?: string | null,"pricing_source_url"?: string | null,"review_count"?: number | null,"review_rating"?: number | null,"review_summary"?: string | null,"strengths"?: (string)[],"target_industries"?: (string)[],"updated_at"?: string,"weaknesses"?: (string)[],"website"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_competitors_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_critical_reviews": {
                  Row: {
                    "alternative_explanations": NonNullable<Json>,"challenges": NonNullable<Json>,"created_at": string,"disconfirming_tests": (string)[],"id": string,"job_id": string | null,"opportunity_id": string,"org_id": string,"summary": string,"verdict": string,"weak_evidence": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "alternative_explanations"?: NonNullable<Json>,"challenges"?: NonNullable<Json>,"created_at"?: string,"disconfirming_tests"?: (string)[],"id"?: string,"job_id"?: string | null,"opportunity_id": string,"org_id": string,"summary": string,"verdict": string,"weak_evidence"?: NonNullable<Json>
                  }
                  Update: {
                    "alternative_explanations"?: NonNullable<Json>,"challenges"?: NonNullable<Json>,"created_at"?: string,"disconfirming_tests"?: (string)[],"id"?: string,"job_id"?: string | null,"opportunity_id"?: string,"org_id"?: string,"summary"?: string,"verdict"?: string,"weak_evidence"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_critical_reviews_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_critical_reviews_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_critical_reviews_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_customer_interviews": {
                  Row: {
                    "budget_available": boolean | null,"consent_recorded": boolean,"contact_email": string | null,"contact_phone": string | null,"created_at": string,"created_by": string | null,"current_spend_gbp": number | null,"existing_solution": string | null,"has_buying_authority": boolean | null,"id": string,"interview_date": string,"interviewee_name": string | null,"interviewee_role": string | null,"is_relevant": boolean,"notes": string | null,"opportunity_id": string,"org_id": string,"organisation_name": string,"pricing_feedback": string | null,"problem_confirmed": boolean | null,"problem_frequency": string | null,"problem_severity": number | null,"source": string,"willingness_to_pay": string
                  }
                  ComputedFields: never
                  Insert: {
                    "budget_available"?: boolean | null,"consent_recorded"?: boolean,"contact_email"?: string | null,"contact_phone"?: string | null,"created_at"?: string,"created_by"?: string | null,"current_spend_gbp"?: number | null,"existing_solution"?: string | null,"has_buying_authority"?: boolean | null,"id"?: string,"interview_date"?: string,"interviewee_name"?: string | null,"interviewee_role"?: string | null,"is_relevant"?: boolean,"notes"?: string | null,"opportunity_id": string,"org_id": string,"organisation_name": string,"pricing_feedback"?: string | null,"problem_confirmed"?: boolean | null,"problem_frequency"?: string | null,"problem_severity"?: number | null,"source"?: string,"willingness_to_pay"?: string
                  }
                  Update: {
                    "budget_available"?: boolean | null,"consent_recorded"?: boolean,"contact_email"?: string | null,"contact_phone"?: string | null,"created_at"?: string,"created_by"?: string | null,"current_spend_gbp"?: number | null,"existing_solution"?: string | null,"has_buying_authority"?: boolean | null,"id"?: string,"interview_date"?: string,"interviewee_name"?: string | null,"interviewee_role"?: string | null,"is_relevant"?: boolean,"notes"?: string | null,"opportunity_id"?: string,"org_id"?: string,"organisation_name"?: string,"pricing_feedback"?: string | null,"problem_confirmed"?: boolean | null,"problem_frequency"?: string | null,"problem_severity"?: number | null,"source"?: string,"willingness_to_pay"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_customer_interviews_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_customer_interviews_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_demand_signal_evidence": {
                  Row: {
                    "evidence_id": string,"org_id": string,"signal_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "evidence_id": string,"org_id": string,"signal_id": string
                  }
                  Update: {
                    "evidence_id"?: string,"org_id"?: string,"signal_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_demand_signal_evidence_evidence_id_fkey"
      columns: ["evidence_id"]
isOneToOne: false
      referencedRelation: "mi_evidence"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_demand_signal_evidence_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_demand_signal_evidence_signal_id_fkey"
      columns: ["signal_id"]
isOneToOne: false
      referencedRelation: "mi_demand_signals"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_demand_signals": {
                  Row: {
                    "basis": Database["public"]['Enums']["mi_evidence_type"],"confidence": Database["public"]['Enums']["mi_confidence"],"created_at": string,"demand_driver": Database["public"]['Enums']["mi_demand_driver"],"description": string,"estimated_commercial_impact": string | null,"event_date": string | null,"evidence_extract": string | null,"geography": string,"id": string,"impact_level": Database["public"]['Enums']["mi_confidence"] | null,"industry": string | null,"job_id": string | null,"market_id": string | null,"org_id": string,"publication_date": string | null,"research_timestamp": string,"source_url": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "basis"?: Database["public"]['Enums']["mi_evidence_type"],"confidence": Database["public"]['Enums']["mi_confidence"],"created_at"?: string,"demand_driver": Database["public"]['Enums']["mi_demand_driver"],"description": string,"estimated_commercial_impact"?: string | null,"event_date"?: string | null,"evidence_extract"?: string | null,"geography"?: string,"id"?: string,"impact_level"?: Database["public"]['Enums']["mi_confidence"] | null,"industry"?: string | null,"job_id"?: string | null,"market_id"?: string | null,"org_id": string,"publication_date"?: string | null,"research_timestamp"?: string,"source_url"?: string | null,"title": string
                  }
                  Update: {
                    "basis"?: Database["public"]['Enums']["mi_evidence_type"],"confidence"?: Database["public"]['Enums']["mi_confidence"],"created_at"?: string,"demand_driver"?: Database["public"]['Enums']["mi_demand_driver"],"description"?: string,"estimated_commercial_impact"?: string | null,"event_date"?: string | null,"evidence_extract"?: string | null,"geography"?: string,"id"?: string,"impact_level"?: Database["public"]['Enums']["mi_confidence"] | null,"industry"?: string | null,"job_id"?: string | null,"market_id"?: string | null,"org_id"?: string,"publication_date"?: string | null,"research_timestamp"?: string,"source_url"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_demand_signals_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_demand_signals_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_demand_signals_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_evidence": {
                  Row: {
                    "category": Database["public"]['Enums']["mi_evidence_category"],"claim": string,"confidence": Database["public"]['Enums']["mi_confidence"],"contradicts_evidence_id": string | null,"created_at": string,"created_by": string | null,"evidence_type": Database["public"]['Enums']["mi_evidence_type"],"extract": string | null,"extracted_by": string | null,"id": string,"job_id": string | null,"market_id": string | null,"org_id": string,"published_at": string | null,"quote_verified": boolean,"retrieved_at": string | null,"source_id": string | null,"superseded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: Database["public"]['Enums']["mi_evidence_category"],"claim": string,"confidence"?: Database["public"]['Enums']["mi_confidence"],"contradicts_evidence_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"evidence_type": Database["public"]['Enums']["mi_evidence_type"],"extract"?: string | null,"extracted_by"?: string | null,"id"?: string,"job_id"?: string | null,"market_id"?: string | null,"org_id": string,"published_at"?: string | null,"quote_verified"?: boolean,"retrieved_at"?: string | null,"source_id"?: string | null,"superseded_by"?: string | null
                  }
                  Update: {
                    "category"?: Database["public"]['Enums']["mi_evidence_category"],"claim"?: string,"confidence"?: Database["public"]['Enums']["mi_confidence"],"contradicts_evidence_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"evidence_type"?: Database["public"]['Enums']["mi_evidence_type"],"extract"?: string | null,"extracted_by"?: string | null,"id"?: string,"job_id"?: string | null,"market_id"?: string | null,"org_id"?: string,"published_at"?: string | null,"quote_verified"?: boolean,"retrieved_at"?: string | null,"source_id"?: string | null,"superseded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_evidence_contradicts_evidence_id_fkey"
      columns: ["contradicts_evidence_id"]
isOneToOne: false
      referencedRelation: "mi_evidence"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_evidence_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_evidence_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_evidence_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_evidence_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "mi_research_sources"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_evidence_superseded_by_fkey"
      columns: ["superseded_by"]
isOneToOne: false
      referencedRelation: "mi_evidence"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_financial_scenarios": {
                  Row: {
                    "blueprint_id": string | null,"created_at": string,"created_by": string | null,"id": string,"inputs": NonNullable<Json>,"name": string,"notes": string | null,"opportunity_id": string | null,"org_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blueprint_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"inputs": NonNullable<Json>,"name": string,"notes"?: string | null,"opportunity_id"?: string | null,"org_id": string,"updated_at"?: string
                  }
                  Update: {
                    "blueprint_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"inputs"?: NonNullable<Json>,"name"?: string,"notes"?: string | null,"opportunity_id"?: string | null,"org_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_financial_scenarios_blueprint_id_fkey"
      columns: ["blueprint_id"]
isOneToOne: false
      referencedRelation: "mi_product_blueprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_financial_scenarios_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_financial_scenarios_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_five_forces_assessments": {
                  Row: {
                    "basis": Database["public"]['Enums']["mi_evidence_type"],"created_at": string,"evidence_ids": (string)[],"force": Database["public"]['Enums']["mi_five_force"],"id": string,"intensity": number | null,"job_id": string | null,"market_id": string,"org_id": string,"rationale": string
                  }
                  ComputedFields: never
                  Insert: {
                    "basis": Database["public"]['Enums']["mi_evidence_type"],"created_at"?: string,"evidence_ids"?: (string)[],"force": Database["public"]['Enums']["mi_five_force"],"id"?: string,"intensity"?: number | null,"job_id"?: string | null,"market_id": string,"org_id": string,"rationale": string
                  }
                  Update: {
                    "basis"?: Database["public"]['Enums']["mi_evidence_type"],"created_at"?: string,"evidence_ids"?: (string)[],"force"?: Database["public"]['Enums']["mi_five_force"],"id"?: string,"intensity"?: number | null,"job_id"?: string | null,"market_id"?: string,"org_id"?: string,"rationale"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_five_forces_assessments_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_five_forces_assessments_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_five_forces_assessments_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_icp_exports": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"opportunity_id": string,"org_id": string,"payload": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"opportunity_id": string,"org_id": string,"payload": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"opportunity_id"?: string,"org_id"?: string,"payload"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_icp_exports_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_icp_exports_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_industries": {
                  Row: {
                    "created_at": string,"description": string,"id": string,"name": string,"org_id": string,"parent_id": string | null,"sic_codes": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"description"?: string,"id"?: string,"name": string,"org_id": string,"parent_id"?: string | null,"sic_codes"?: (string)[]
                  }
                  Update: {
                    "created_at"?: string,"description"?: string,"id"?: string,"name"?: string,"org_id"?: string,"parent_id"?: string | null,"sic_codes"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_industries_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_industries_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "mi_industries"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_integration_tokens": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"last_used_at": string | null,"name": string,"org_id": string,"revoked_at": string | null,"scopes": (string)[],"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"last_used_at"?: string | null,"name": string,"org_id": string,"revoked_at"?: string | null,"scopes"?: (string)[],"token_hash": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"last_used_at"?: string | null,"name"?: string,"org_id"?: string,"revoked_at"?: string | null,"scopes"?: (string)[],"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_integration_tokens_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_job_logs": {
                  Row: {
                    "created_at": string,"data": NonNullable<Json>,"id": number,"job_id": string,"level": string,"message": string,"org_id": string,"step": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"data"?: NonNullable<Json>,"id"?: never,"job_id": string,"level": string,"message": string,"org_id": string,"step"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"data"?: NonNullable<Json>,"id"?: never,"job_id"?: string,"level"?: string,"message"?: string,"org_id"?: string,"step"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_job_logs_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_job_logs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_job_sources": {
                  Row: {
                    "job_id": string,"org_id": string,"query": string | null,"rank": number | null,"source_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "job_id": string,"org_id": string,"query"?: string | null,"rank"?: number | null,"source_id": string
                  }
                  Update: {
                    "job_id"?: string,"org_id"?: string,"query"?: string | null,"rank"?: number | null,"source_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_job_sources_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_job_sources_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_job_sources_source_id_fkey"
      columns: ["source_id"]
isOneToOne: false
      referencedRelation: "mi_research_sources"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_market_competitors": {
                  Row: {
                    "competitor_id": string,"evidence_ids": (string)[],"first_seen_at": string,"last_seen_job_id": string | null,"market_id": string,"org_id": string,"relevance": number | null,"relevance_rationale": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "competitor_id": string,"evidence_ids"?: (string)[],"first_seen_at"?: string,"last_seen_job_id"?: string | null,"market_id": string,"org_id": string,"relevance"?: number | null,"relevance_rationale"?: string | null
                  }
                  Update: {
                    "competitor_id"?: string,"evidence_ids"?: (string)[],"first_seen_at"?: string,"last_seen_job_id"?: string | null,"market_id"?: string,"org_id"?: string,"relevance"?: number | null,"relevance_rationale"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_market_competitors_competitor_id_fkey"
      columns: ["competitor_id"]
isOneToOne: false
      referencedRelation: "mi_competitors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_market_competitors_last_seen_job_id_fkey"
      columns: ["last_seen_job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_market_competitors_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_market_competitors_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_market_segments": {
                  Row: {
                    "company_size_band": string | null,"created_at": string,"description": string,"geography": string,"id": string,"industry_id": string | null,"name": string,"org_id": string,"turnover_band": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "company_size_band"?: string | null,"created_at"?: string,"description"?: string,"geography"?: string,"id"?: string,"industry_id"?: string | null,"name": string,"org_id": string,"turnover_band"?: string | null
                  }
                  Update: {
                    "company_size_band"?: string | null,"created_at"?: string,"description"?: string,"geography"?: string,"id"?: string,"industry_id"?: string | null,"name"?: string,"org_id"?: string,"turnover_band"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_market_segments_industry_id_fkey"
      columns: ["industry_id"]
isOneToOne: false
      referencedRelation: "mi_industries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_market_segments_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_markets": {
                  Row: {
                    "archived": boolean,"business_model": string | null,"created_at": string,"created_by": string | null,"customer_segment": string | null,"description": string,"geography": string,"id": string,"industry_id": string | null,"last_researched_at": string | null,"name": string,"org_id": string,"problem_focus": string | null,"segment_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived"?: boolean,"business_model"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_segment"?: string | null,"description"?: string,"geography"?: string,"id"?: string,"industry_id"?: string | null,"last_researched_at"?: string | null,"name": string,"org_id": string,"problem_focus"?: string | null,"segment_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "archived"?: boolean,"business_model"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_segment"?: string | null,"description"?: string,"geography"?: string,"id"?: string,"industry_id"?: string | null,"last_researched_at"?: string | null,"name"?: string,"org_id"?: string,"problem_focus"?: string | null,"segment_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_markets_industry_id_fkey"
      columns: ["industry_id"]
isOneToOne: false
      referencedRelation: "mi_industries"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_markets_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_markets_segment_id_fkey"
      columns: ["segment_id"]
isOneToOne: false
      referencedRelation: "mi_market_segments"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_memberships": {
                  Row: {
                    "created_at": string,"org_id": string,"role": Database["public"]['Enums']["mi_member_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"org_id": string,"role"?: Database["public"]['Enums']["mi_member_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"org_id"?: string,"role"?: Database["public"]['Enums']["mi_member_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_memberships_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_opportunities": {
                  Row: {
                    "ai_score": number | null,"annual_profit_potential_gbp": number | null,"archived": boolean,"classification": string | null,"competing_explanations": NonNullable<Json>,"created_at": string,"created_by": string | null,"current_workaround": string | null,"customer_problem": string,"delivery_effort": string | null,"delivery_hours_estimate": number | null,"demand_summary": string | null,"ease_rationale": string | null,"ease_score": number | null,"evidence_confidence": number | null,"founder_hours_estimate": number | null,"geography": string,"id": string,"industry": string | null,"job_id": string | null,"key_assumptions": (string)[],"market_id": string | null,"market_size_basis": string | null,"market_size_estimate": string | null,"money_rationale": string | null,"money_score": number | null,"name": string,"org_id": string,"pricing_rationale": string | null,"problem_cost_estimate": string | null,"proposed_solution": string | null,"recommended_validation": (string)[],"recurring_revenue_potential": string | null,"red_team_verdict": string | null,"regulatory_considerations": string | null,"required_capital_gbp": number | null,"risks": (string)[],"score_coverage": number | null,"suggested_build_price_gbp": number | null,"suggested_retainer_gbp": number | null,"supply_gap_summary": string | null,"target_customer": string,"updated_at": string,"user_score": number | null,"validation_stage": Database["public"]['Enums']["mi_validation_stage"]
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_score"?: number | null,"annual_profit_potential_gbp"?: number | null,"archived"?: boolean,"classification"?: string | null,"competing_explanations"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"current_workaround"?: string | null,"customer_problem": string,"delivery_effort"?: string | null,"delivery_hours_estimate"?: number | null,"demand_summary"?: string | null,"ease_rationale"?: string | null,"ease_score"?: number | null,"evidence_confidence"?: number | null,"founder_hours_estimate"?: number | null,"geography"?: string,"id"?: string,"industry"?: string | null,"job_id"?: string | null,"key_assumptions"?: (string)[],"market_id"?: string | null,"market_size_basis"?: string | null,"market_size_estimate"?: string | null,"money_rationale"?: string | null,"money_score"?: number | null,"name": string,"org_id": string,"pricing_rationale"?: string | null,"problem_cost_estimate"?: string | null,"proposed_solution"?: string | null,"recommended_validation"?: (string)[],"recurring_revenue_potential"?: string | null,"red_team_verdict"?: string | null,"regulatory_considerations"?: string | null,"required_capital_gbp"?: number | null,"risks"?: (string)[],"score_coverage"?: number | null,"suggested_build_price_gbp"?: number | null,"suggested_retainer_gbp"?: number | null,"supply_gap_summary"?: string | null,"target_customer": string,"updated_at"?: string,"user_score"?: number | null,"validation_stage"?: Database["public"]['Enums']["mi_validation_stage"]
                  }
                  Update: {
                    "ai_score"?: number | null,"annual_profit_potential_gbp"?: number | null,"archived"?: boolean,"classification"?: string | null,"competing_explanations"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"current_workaround"?: string | null,"customer_problem"?: string,"delivery_effort"?: string | null,"delivery_hours_estimate"?: number | null,"demand_summary"?: string | null,"ease_rationale"?: string | null,"ease_score"?: number | null,"evidence_confidence"?: number | null,"founder_hours_estimate"?: number | null,"geography"?: string,"id"?: string,"industry"?: string | null,"job_id"?: string | null,"key_assumptions"?: (string)[],"market_id"?: string | null,"market_size_basis"?: string | null,"market_size_estimate"?: string | null,"money_rationale"?: string | null,"money_score"?: number | null,"name"?: string,"org_id"?: string,"pricing_rationale"?: string | null,"problem_cost_estimate"?: string | null,"proposed_solution"?: string | null,"recommended_validation"?: (string)[],"recurring_revenue_potential"?: string | null,"red_team_verdict"?: string | null,"regulatory_considerations"?: string | null,"required_capital_gbp"?: number | null,"risks"?: (string)[],"score_coverage"?: number | null,"suggested_build_price_gbp"?: number | null,"suggested_retainer_gbp"?: number | null,"supply_gap_summary"?: string | null,"target_customer"?: string,"updated_at"?: string,"user_score"?: number | null,"validation_stage"?: Database["public"]['Enums']["mi_validation_stage"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_opportunities_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_opportunities_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_opportunities_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_opportunity_events": {
                  Row: {
                    "created_at": string,"created_by": string | null,"from_stage": Database["public"]['Enums']["mi_validation_stage"] | null,"id": number,"kind": string,"note": string | null,"opportunity_id": string,"org_id": string,"to_stage": Database["public"]['Enums']["mi_validation_stage"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"from_stage"?: Database["public"]['Enums']["mi_validation_stage"] | null,"id"?: never,"kind": string,"note"?: string | null,"opportunity_id": string,"org_id": string,"to_stage"?: Database["public"]['Enums']["mi_validation_stage"] | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"from_stage"?: Database["public"]['Enums']["mi_validation_stage"] | null,"id"?: never,"kind"?: string,"note"?: string | null,"opportunity_id"?: string,"org_id"?: string,"to_stage"?: Database["public"]['Enums']["mi_validation_stage"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_opportunity_events_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_opportunity_events_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_opportunity_evidence": {
                  Row: {
                    "evidence_id": string,"opportunity_id": string,"org_id": string,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "evidence_id": string,"opportunity_id": string,"org_id": string,"role"?: string
                  }
                  Update: {
                    "evidence_id"?: string,"opportunity_id"?: string,"org_id"?: string,"role"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_opportunity_evidence_evidence_id_fkey"
      columns: ["evidence_id"]
isOneToOne: false
      referencedRelation: "mi_evidence"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_opportunity_evidence_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_opportunity_evidence_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_opportunity_scores": {
                  Row: {
                    "ai_score": number | null,"confidence": Database["public"]['Enums']["mi_confidence"] | null,"created_at": string,"criterion_key": string,"evidence_ids": (string)[],"id": string,"opportunity_id": string,"org_id": string,"rationale": string | null,"updated_at": string,"updated_by": string | null,"user_rationale": string | null,"user_score": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "ai_score"?: number | null,"confidence"?: Database["public"]['Enums']["mi_confidence"] | null,"created_at"?: string,"criterion_key": string,"evidence_ids"?: (string)[],"id"?: string,"opportunity_id": string,"org_id": string,"rationale"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"user_rationale"?: string | null,"user_score"?: number | null
                  }
                  Update: {
                    "ai_score"?: number | null,"confidence"?: Database["public"]['Enums']["mi_confidence"] | null,"created_at"?: string,"criterion_key"?: string,"evidence_ids"?: (string)[],"id"?: string,"opportunity_id"?: string,"org_id"?: string,"rationale"?: string | null,"updated_at"?: string,"updated_by"?: string | null,"user_rationale"?: string | null,"user_score"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_opportunity_scores_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_opportunity_scores_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_opportunity_signals": {
                  Row: {
                    "opportunity_id": string,"org_id": string,"signal_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "opportunity_id": string,"org_id": string,"signal_id": string
                  }
                  Update: {
                    "opportunity_id"?: string,"org_id"?: string,"signal_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_opportunity_signals_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_opportunity_signals_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_opportunity_signals_signal_id_fkey"
      columns: ["signal_id"]
isOneToOne: false
      referencedRelation: "mi_demand_signals"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_organisations": {
                  Row: {
                    "created_at": string,"id": string,"is_demo": boolean,"name": string,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"is_demo"?: boolean,"name": string,"slug": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"is_demo"?: boolean,"name"?: string,"slug"?: string
                  }
                  Relationships: [
                    
                  ]
                },"mi_outreach_feedback": {
                  Row: {
                    "external_id": string | null,"id": string,"opportunity_id": string | null,"org_id": string,"outcome": string,"payload": NonNullable<Json>,"received_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "external_id"?: string | null,"id"?: string,"opportunity_id"?: string | null,"org_id": string,"outcome": string,"payload": NonNullable<Json>,"received_at"?: string
                  }
                  Update: {
                    "external_id"?: string | null,"id"?: string,"opportunity_id"?: string | null,"org_id"?: string,"outcome"?: string,"payload"?: NonNullable<Json>,"received_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_outreach_feedback_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_outreach_feedback_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_paid_pilots": {
                  Row: {
                    "created_at": string,"created_by": string | null,"customer_name": string,"delivery_cost_gbp": number | null,"delivery_hours": number | null,"end_date": string | null,"fee_gbp": number,"id": string,"notes": string | null,"opportunity_id": string,"org_id": string,"outcome": string,"proposal_id": string | null,"start_date": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"customer_name": string,"delivery_cost_gbp"?: number | null,"delivery_hours"?: number | null,"end_date"?: string | null,"fee_gbp": number,"id"?: string,"notes"?: string | null,"opportunity_id": string,"org_id": string,"outcome"?: string,"proposal_id"?: string | null,"start_date"?: string | null,"status"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"customer_name"?: string,"delivery_cost_gbp"?: number | null,"delivery_hours"?: number | null,"end_date"?: string | null,"fee_gbp"?: number,"id"?: string,"notes"?: string | null,"opportunity_id"?: string,"org_id"?: string,"outcome"?: string,"proposal_id"?: string | null,"start_date"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_paid_pilots_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_paid_pilots_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_paid_pilots_proposal_id_fkey"
      columns: ["proposal_id"]
isOneToOne: false
      referencedRelation: "mi_commercial_proposals"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_pestle_assessments": {
                  Row: {
                    "basis": Database["public"]['Enums']["mi_evidence_type"],"created_at": string,"description": string,"evidence_ids": (string)[],"factor": Database["public"]['Enums']["mi_pestle_factor"],"id": string,"impact": string,"job_id": string | null,"magnitude": number | null,"market_id": string,"org_id": string,"time_horizon": string | null,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "basis": Database["public"]['Enums']["mi_evidence_type"],"created_at"?: string,"description": string,"evidence_ids"?: (string)[],"factor": Database["public"]['Enums']["mi_pestle_factor"],"id"?: string,"impact": string,"job_id"?: string | null,"magnitude"?: number | null,"market_id": string,"org_id": string,"time_horizon"?: string | null,"title": string
                  }
                  Update: {
                    "basis"?: Database["public"]['Enums']["mi_evidence_type"],"created_at"?: string,"description"?: string,"evidence_ids"?: (string)[],"factor"?: Database["public"]['Enums']["mi_pestle_factor"],"id"?: string,"impact"?: string,"job_id"?: string | null,"magnitude"?: number | null,"market_id"?: string,"org_id"?: string,"time_horizon"?: string | null,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_pestle_assessments_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_pestle_assessments_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_pestle_assessments_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_product_blueprints": {
                  Row: {
                    "build_price_gbp": number,"change_note": string | null,"components": NonNullable<Json>,"contractor_rate_gbp": number,"created_at": string,"created_by": string | null,"data_protection": string,"deliverables": (string)[],"deployment_process": string,"development_cost_gbp": number,"expected_customer_roi": string,"founder_share_pct": number,"founder_weekly_capacity_hours": number,"id": string,"integrations": (string)[],"is_template": boolean,"limitations": (string)[],"lineage_id": string,"monthly_retainer_gbp": number,"name": string,"operating_cost_monthly_gbp": number,"opportunity_id": string | null,"org_id": string,"problem": string,"productisation_review": Json | null,"standard_scope": string,"status": string,"support_hours_monthly": number,"support_requirements": string,"target_customer": string,"technology": (string)[],"value_proposition": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "build_price_gbp"?: number,"change_note"?: string | null,"components"?: NonNullable<Json>,"contractor_rate_gbp"?: number,"created_at"?: string,"created_by"?: string | null,"data_protection"?: string,"deliverables"?: (string)[],"deployment_process"?: string,"development_cost_gbp"?: number,"expected_customer_roi"?: string,"founder_share_pct"?: number,"founder_weekly_capacity_hours"?: number,"id"?: string,"integrations"?: (string)[],"is_template"?: boolean,"limitations"?: (string)[],"lineage_id"?: string,"monthly_retainer_gbp"?: number,"name": string,"operating_cost_monthly_gbp"?: number,"opportunity_id"?: string | null,"org_id": string,"problem"?: string,"productisation_review"?: Json | null,"standard_scope"?: string,"status"?: string,"support_hours_monthly"?: number,"support_requirements"?: string,"target_customer"?: string,"technology"?: (string)[],"value_proposition"?: string,"version"?: number
                  }
                  Update: {
                    "build_price_gbp"?: number,"change_note"?: string | null,"components"?: NonNullable<Json>,"contractor_rate_gbp"?: number,"created_at"?: string,"created_by"?: string | null,"data_protection"?: string,"deliverables"?: (string)[],"deployment_process"?: string,"development_cost_gbp"?: number,"expected_customer_roi"?: string,"founder_share_pct"?: number,"founder_weekly_capacity_hours"?: number,"id"?: string,"integrations"?: (string)[],"is_template"?: boolean,"limitations"?: (string)[],"lineage_id"?: string,"monthly_retainer_gbp"?: number,"name"?: string,"operating_cost_monthly_gbp"?: number,"opportunity_id"?: string | null,"org_id"?: string,"problem"?: string,"productisation_review"?: Json | null,"standard_scope"?: string,"status"?: string,"support_hours_monthly"?: number,"support_requirements"?: string,"target_customer"?: string,"technology"?: (string)[],"value_proposition"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_product_blueprints_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_product_blueprints_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_profiles": {
                  Row: {
                    "active_org_id": string | null,"created_at": string,"display_name": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active_org_id"?: string | null,"created_at"?: string,"display_name"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "active_org_id"?: string | null,"created_at"?: string,"display_name"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_profiles_active_org_id_fkey"
      columns: ["active_org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_rate_limits": {
                  Row: {
                    "bucket": string,"count": number,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"count": number,"window_start": string
                  }
                  Update: {
                    "bucket"?: string,"count"?: number,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"mi_research_jobs": {
                  Row: {
                    "actual_cost_gbp": number,"approved_at": string | null,"approved_by": string | null,"attempts": number,"budget_gbp": number,"cancel_requested": boolean,"created_at": string,"created_by": string | null,"current_step": string | null,"depth": Database["public"]['Enums']["mi_research_depth"],"error": string | null,"estimated_cost_gbp": number | null,"filters": NonNullable<Json>,"finished_at": string | null,"id": string,"idempotency_key": string | null,"kind": string,"locked_by": string | null,"locked_until": string | null,"market_id": string | null,"max_attempts": number,"mode": Database["public"]['Enums']["mi_research_mode"],"objective": string,"org_id": string,"progress": number,"run_after": string,"schedule_id": string | null,"started_at": string | null,"state": NonNullable<Json>,"status": Database["public"]['Enums']["mi_job_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actual_cost_gbp"?: number,"approved_at"?: string | null,"approved_by"?: string | null,"attempts"?: number,"budget_gbp"?: number,"cancel_requested"?: boolean,"created_at"?: string,"created_by"?: string | null,"current_step"?: string | null,"depth"?: Database["public"]['Enums']["mi_research_depth"],"error"?: string | null,"estimated_cost_gbp"?: number | null,"filters"?: NonNullable<Json>,"finished_at"?: string | null,"id"?: string,"idempotency_key"?: string | null,"kind"?: string,"locked_by"?: string | null,"locked_until"?: string | null,"market_id"?: string | null,"max_attempts"?: number,"mode"?: Database["public"]['Enums']["mi_research_mode"],"objective": string,"org_id": string,"progress"?: number,"run_after"?: string,"schedule_id"?: string | null,"started_at"?: string | null,"state"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["mi_job_status"],"updated_at"?: string
                  }
                  Update: {
                    "actual_cost_gbp"?: number,"approved_at"?: string | null,"approved_by"?: string | null,"attempts"?: number,"budget_gbp"?: number,"cancel_requested"?: boolean,"created_at"?: string,"created_by"?: string | null,"current_step"?: string | null,"depth"?: Database["public"]['Enums']["mi_research_depth"],"error"?: string | null,"estimated_cost_gbp"?: number | null,"filters"?: NonNullable<Json>,"finished_at"?: string | null,"id"?: string,"idempotency_key"?: string | null,"kind"?: string,"locked_by"?: string | null,"locked_until"?: string | null,"market_id"?: string | null,"max_attempts"?: number,"mode"?: Database["public"]['Enums']["mi_research_mode"],"objective"?: string,"org_id"?: string,"progress"?: number,"run_after"?: string,"schedule_id"?: string | null,"started_at"?: string | null,"state"?: NonNullable<Json>,"status"?: Database["public"]['Enums']["mi_job_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_research_jobs_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_research_jobs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_research_jobs_schedule_id_fkey"
      columns: ["schedule_id"]
isOneToOne: false
      referencedRelation: "mi_schedules"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_research_reports": {
                  Row: {
                    "blueprint_id": string | null,"content": NonNullable<Json>,"content_md": string,"created_at": string,"created_by": string | null,"id": string,"job_id": string | null,"market_id": string | null,"opportunity_id": string | null,"org_id": string,"report_type": string,"research_date": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blueprint_id"?: string | null,"content": NonNullable<Json>,"content_md": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"job_id"?: string | null,"market_id"?: string | null,"opportunity_id"?: string | null,"org_id": string,"report_type": string,"research_date"?: string,"title": string
                  }
                  Update: {
                    "blueprint_id"?: string | null,"content"?: NonNullable<Json>,"content_md"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"job_id"?: string | null,"market_id"?: string | null,"opportunity_id"?: string | null,"org_id"?: string,"report_type"?: string,"research_date"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_research_reports_blueprint_id_fkey"
      columns: ["blueprint_id"]
isOneToOne: false
      referencedRelation: "mi_product_blueprints"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_research_reports_job_id_fkey"
      columns: ["job_id"]
isOneToOne: false
      referencedRelation: "mi_research_jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_research_reports_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_research_reports_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_research_reports_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_research_sources": {
                  Row: {
                    "adapter": string,"content_hash": string | null,"content_text": string | null,"created_at": string,"domain": string,"fetch_status": string,"id": string,"injection_suspected": boolean,"org_id": string,"published_at": string | null,"publisher": string | null,"reliability": Database["public"]['Enums']["mi_confidence"],"retrieved_at": string | null,"snippet": string | null,"source_type": Database["public"]['Enums']["mi_source_type"],"title": string | null,"url": string,"url_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "adapter": string,"content_hash"?: string | null,"content_text"?: string | null,"created_at"?: string,"domain": string,"fetch_status"?: string,"id"?: string,"injection_suspected"?: boolean,"org_id": string,"published_at"?: string | null,"publisher"?: string | null,"reliability"?: Database["public"]['Enums']["mi_confidence"],"retrieved_at"?: string | null,"snippet"?: string | null,"source_type"?: Database["public"]['Enums']["mi_source_type"],"title"?: string | null,"url": string,"url_hash": string
                  }
                  Update: {
                    "adapter"?: string,"content_hash"?: string | null,"content_text"?: string | null,"created_at"?: string,"domain"?: string,"fetch_status"?: string,"id"?: string,"injection_suspected"?: boolean,"org_id"?: string,"published_at"?: string | null,"publisher"?: string | null,"reliability"?: Database["public"]['Enums']["mi_confidence"],"retrieved_at"?: string | null,"snippet"?: string | null,"source_type"?: Database["public"]['Enums']["mi_source_type"],"title"?: string | null,"url"?: string,"url_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_research_sources_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_schedules": {
                  Row: {
                    "cadence": string,"config": NonNullable<Json>,"created_at": string,"created_by": string | null,"id": string,"last_enqueued_at": string | null,"name": string,"next_run_at": string | null,"org_id": string,"paused": boolean,"task": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cadence": string,"config"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"last_enqueued_at"?: string | null,"name": string,"next_run_at"?: string | null,"org_id": string,"paused"?: boolean,"task": string,"updated_at"?: string
                  }
                  Update: {
                    "cadence"?: string,"config"?: NonNullable<Json>,"created_at"?: string,"created_by"?: string | null,"id"?: string,"last_enqueued_at"?: string | null,"name"?: string,"next_run_at"?: string | null,"org_id"?: string,"paused"?: boolean,"task"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_schedules_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_score_history": {
                  Row: {
                    "changed_by": string | null,"created_at": string,"criterion_key": string | null,"field": string,"id": number,"new_value": number | null,"old_value": number | null,"opportunity_id": string,"org_id": string,"reason": string | null,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_by"?: string | null,"created_at"?: string,"criterion_key"?: string | null,"field": string,"id"?: never,"new_value"?: number | null,"old_value"?: number | null,"opportunity_id": string,"org_id": string,"reason"?: string | null,"source"?: string
                  }
                  Update: {
                    "changed_by"?: string | null,"created_at"?: string,"criterion_key"?: string | null,"field"?: string,"id"?: never,"new_value"?: number | null,"old_value"?: number | null,"opportunity_id"?: string,"org_id"?: string,"reason"?: string | null,"source"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_score_history_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_score_history_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_scoring_criteria": {
                  Row: {
                    "active": boolean,"created_at": string,"description": string,"id": string,"key": string,"label": string,"org_id": string,"sort_order": number,"updated_at": string,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"description"?: string,"id"?: string,"key": string,"label": string,"org_id": string,"sort_order"?: number,"updated_at"?: string,"weight": number
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"description"?: string,"id"?: string,"key"?: string,"label"?: string,"org_id"?: string,"sort_order"?: number,"updated_at"?: string,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_scoring_criteria_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_search_cache": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"org_id": string,"provider": string,"query": string,"query_hash": string,"results": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"id"?: string,"org_id": string,"provider": string,"query": string,"query_hash": string,"results": NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"org_id"?: string,"provider"?: string,"query"?: string,"query_hash"?: string,"results"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_search_cache_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_settings": {
                  Row: {
                    "ai": NonNullable<Json>,"budgets": NonNullable<Json>,"commercial": NonNullable<Json>,"email": NonNullable<Json>,"org_id": string,"privacy": NonNullable<Json>,"scoring": NonNullable<Json>,"search": NonNullable<Json>,"updated_at": string,"updated_by": string | null,"validation_gates": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "ai"?: NonNullable<Json>,"budgets"?: NonNullable<Json>,"commercial"?: NonNullable<Json>,"email"?: NonNullable<Json>,"org_id": string,"privacy"?: NonNullable<Json>,"scoring"?: NonNullable<Json>,"search"?: NonNullable<Json>,"updated_at"?: string,"updated_by"?: string | null,"validation_gates"?: NonNullable<Json>
                  }
                  Update: {
                    "ai"?: NonNullable<Json>,"budgets"?: NonNullable<Json>,"commercial"?: NonNullable<Json>,"email"?: NonNullable<Json>,"org_id"?: string,"privacy"?: NonNullable<Json>,"scoring"?: NonNullable<Json>,"search"?: NonNullable<Json>,"updated_at"?: string,"updated_by"?: string | null,"validation_gates"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_settings_org_id_fkey"
      columns: ["org_id"]
isOneToOne: true
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_validation_experiments": {
                  Row: {
                    "created_at": string,"created_by": string | null,"ended_at": string | null,"hypothesis": string,"id": string,"kind": string,"learning": string | null,"method": string | null,"opportunity_id": string,"org_id": string,"result": string | null,"started_at": string | null,"status": string,"success_metric": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"ended_at"?: string | null,"hypothesis": string,"id"?: string,"kind": string,"learning"?: string | null,"method"?: string | null,"opportunity_id": string,"org_id": string,"result"?: string | null,"started_at"?: string | null,"status"?: string,"success_metric": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"ended_at"?: string | null,"hypothesis"?: string,"id"?: string,"kind"?: string,"learning"?: string | null,"method"?: string | null,"opportunity_id"?: string,"org_id"?: string,"result"?: string | null,"started_at"?: string | null,"status"?: string,"success_metric"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_validation_experiments_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_validation_experiments_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                },"mi_watchlists": {
                  Row: {
                    "active": boolean,"competitor_id": string | null,"created_at": string,"created_by": string | null,"email_alerts": boolean,"id": string,"keywords": (string)[],"kind": string,"market_id": string | null,"name": string,"opportunity_id": string | null,"org_id": string,"score_change_threshold": number,"stale_after_days": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"competitor_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"email_alerts"?: boolean,"id"?: string,"keywords"?: (string)[],"kind": string,"market_id"?: string | null,"name": string,"opportunity_id"?: string | null,"org_id": string,"score_change_threshold"?: number,"stale_after_days"?: number
                  }
                  Update: {
                    "active"?: boolean,"competitor_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"email_alerts"?: boolean,"id"?: string,"keywords"?: (string)[],"kind"?: string,"market_id"?: string | null,"name"?: string,"opportunity_id"?: string | null,"org_id"?: string,"score_change_threshold"?: number,"stale_after_days"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "mi_watchlists_competitor_id_fkey"
      columns: ["competitor_id"]
isOneToOne: false
      referencedRelation: "mi_competitors"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_watchlists_market_id_fkey"
      columns: ["market_id"]
isOneToOne: false
      referencedRelation: "mi_markets"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_watchlists_opportunity_id_fkey"
      columns: ["opportunity_id"]
isOneToOne: false
      referencedRelation: "mi_opportunities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "mi_watchlists_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "mi_organisations"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "mi_add_job_cost":
{ Args: { "p_cost": number,"p_job": string }; Returns: number
                           },
"mi_can_write":
{ Args: { "p_org": string }; Returns: boolean
                           },
"mi_claim_jobs":
{ Args: { "p_job"?: string,"p_lease_seconds"?: number,"p_limit"?: number,"p_worker": string }; Returns: {
              "actual_cost_gbp": number,
"approved_at": string | null,
"approved_by": string | null,
"attempts": number,
"budget_gbp": number,
"cancel_requested": boolean,
"created_at": string,
"created_by": string | null,
"current_step": string | null,
"depth": Database["public"]['Enums']["mi_research_depth"],
"error": string | null,
"estimated_cost_gbp": number | null,
"filters": NonNullable<Json>,
"finished_at": string | null,
"id": string,
"idempotency_key": string | null,
"kind": string,
"locked_by": string | null,
"locked_until": string | null,
"market_id": string | null,
"max_attempts": number,
"mode": Database["public"]['Enums']["mi_research_mode"],
"objective": string,
"org_id": string,
"progress": number,
"run_after": string,
"schedule_id": string | null,
"started_at": string | null,
"state": NonNullable<Json>,
"status": Database["public"]['Enums']["mi_job_status"],
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "mi_research_jobs"
        isOneToOne: false
        isSetofReturn: true
      } },
"mi_find_user_by_email":
{ Args: { "p_email": string }; Returns: string
                           },
"mi_heartbeat_job":
{ Args: { "p_job": string,"p_lease_seconds"?: number,"p_worker": string }; Returns: boolean
                           },
"mi_is_admin":
{ Args: { "p_org": string }; Returns: boolean
                           },
"mi_is_member":
{ Args: { "p_org": string }; Returns: boolean
                           },
"mi_org_members":
{ Args: { "p_org": string }; Returns: {
              "display_name": string,"email": string,"joined_at": string,"last_sign_in_at": string,"role": Database["public"]['Enums']["mi_member_role"],"user_id": string
            }[]
                           },
"mi_org_spend":
{ Args: { "p_org": string,"p_since": string }; Returns: number
                           },
"mi_rate_limit":
{ Args: { "p_bucket": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           }
          }
          Enums: {
            "mi_alert_kind": "new_regulation"|"new_demand_evidence"|"score_change"|"competitor_entry"|"new_opportunity"|"stale_intelligence"|"contradiction"|"budget"|"job","mi_alert_severity": "info"|"warning"|"critical","mi_competitor_type": "direct"|"indirect"|"software"|"internal_workaround"|"outsourcer"|"consultancy","mi_confidence": "high"|"medium"|"low","mi_demand_driver": "increasing_demand"|"regulatory_change"|"labour_shortage"|"demographic_shift"|"technological_disruption"|"rising_costs"|"poor_supplier_satisfaction"|"underserved_geography"|"unfashionable_industry"|"recurring_requirement"|"procurement_activity"|"process_inefficiency"|"other","mi_evidence_category": "demand"|"supply"|"regulatory"|"pricing"|"market_size"|"labour"|"technology"|"customer_pain"|"procurement"|"macro"|"other","mi_evidence_type": "verified_fact"|"reported_claim"|"ai_inference"|"financial_estimate"|"unverified_assumption"|"customer_validated","mi_five_force": "competitive_rivalry"|"threat_of_new_entrants"|"threat_of_substitutes"|"supplier_power"|"buyer_power","mi_job_status": "queued"|"awaiting_approval"|"running"|"succeeded"|"failed"|"cancelled"|"paused","mi_member_role": "owner"|"admin"|"analyst"|"viewer","mi_pestle_factor": "political"|"economic"|"social"|"technological"|"legal"|"environmental","mi_research_depth": "quick"|"standard"|"deep","mi_research_mode": "firstlight"|"general"|"custom","mi_source_type": "official_statistics"|"government"|"regulator"|"procurement"|"company_registry"|"company_website"|"news"|"trade_publication"|"industry_association"|"review_platform"|"forum"|"job_advert"|"search_trend"|"other","mi_supply_classification": "oversupplied"|"competitively_balanced"|"underserved"|"potentially_underserved"|"insufficiently_researched","mi_validation_stage": "discovered"|"researched"|"shortlisted"|"customer_discovery"|"commercial_proposal"|"paid_pilot"|"validated"|"productised"|"scaling"|"rejected"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "mi_alert_kind": ["new_regulation", "new_demand_evidence", "score_change", "competitor_entry", "new_opportunity", "stale_intelligence", "contradiction", "budget", "job"],"mi_alert_severity": ["info", "warning", "critical"],"mi_competitor_type": ["direct", "indirect", "software", "internal_workaround", "outsourcer", "consultancy"],"mi_confidence": ["high", "medium", "low"],"mi_demand_driver": ["increasing_demand", "regulatory_change", "labour_shortage", "demographic_shift", "technological_disruption", "rising_costs", "poor_supplier_satisfaction", "underserved_geography", "unfashionable_industry", "recurring_requirement", "procurement_activity", "process_inefficiency", "other"],"mi_evidence_category": ["demand", "supply", "regulatory", "pricing", "market_size", "labour", "technology", "customer_pain", "procurement", "macro", "other"],"mi_evidence_type": ["verified_fact", "reported_claim", "ai_inference", "financial_estimate", "unverified_assumption", "customer_validated"],"mi_five_force": ["competitive_rivalry", "threat_of_new_entrants", "threat_of_substitutes", "supplier_power", "buyer_power"],"mi_job_status": ["queued", "awaiting_approval", "running", "succeeded", "failed", "cancelled", "paused"],"mi_member_role": ["owner", "admin", "analyst", "viewer"],"mi_pestle_factor": ["political", "economic", "social", "technological", "legal", "environmental"],"mi_research_depth": ["quick", "standard", "deep"],"mi_research_mode": ["firstlight", "general", "custom"],"mi_source_type": ["official_statistics", "government", "regulator", "procurement", "company_registry", "company_website", "news", "trade_publication", "industry_association", "review_platform", "forum", "job_advert", "search_trend", "other"],"mi_supply_classification": ["oversupplied", "competitively_balanced", "underserved", "potentially_underserved", "insufficiently_researched"],"mi_validation_stage": ["discovered", "researched", "shortlisted", "customer_discovery", "commercial_proposal", "paid_pilot", "validated", "productised", "scaling", "rejected"]
          }
        }
} as const
