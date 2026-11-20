
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "advertiser_inquiries": {
                  Row: {
                    "campaign_interests": (string)[],"company": string,"contact_name": string,"created_at": string,"email": string,"handled_by": string | null,"id": string,"message": string,"phone": string | null,"staff_notes": string | null,"status": string,"timing": string | null,"updated_at": string,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "campaign_interests"?: (string)[],"company": string,"contact_name": string,"created_at"?: string,"email": string,"handled_by"?: string | null,"id"?: string,"message": string,"phone"?: string | null,"staff_notes"?: string | null,"status"?: string,"timing"?: string | null,"updated_at"?: string,"website"?: string | null
                  }
                  Update: {
                    "campaign_interests"?: (string)[],"company"?: string,"contact_name"?: string,"created_at"?: string,"email"?: string,"handled_by"?: string | null,"id"?: string,"message"?: string,"phone"?: string | null,"staff_notes"?: string | null,"status"?: string,"timing"?: string | null,"updated_at"?: string,"website"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"aggregate_analytics": {
                  Row: {
                    "count": number,"day": string,"dimension": string,"metric": string
                  }
                  ComputedFields: never
                  Insert: {
                    "count"?: number,"day": string,"dimension"?: string,"metric": string
                  }
                  Update: {
                    "count"?: number,"day"?: string,"dimension"?: string,"metric"?: string
                  }
                  Relationships: [
                    
                  ]
                },"audit_events": {
                  Row: {
                    "action": string,"actor_id": string | null,"actor_kind": string,"details": NonNullable<Json>,"id": number,"occurred_at": string,"revision_id": string | null,"target_id": string | null,"target_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"actor_kind"?: string,"details"?: NonNullable<Json>,"id"?: never,"occurred_at"?: string,"revision_id"?: string | null,"target_id"?: string | null,"target_type": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"actor_kind"?: string,"details"?: NonNullable<Json>,"id"?: never,"occurred_at"?: string,"revision_id"?: string | null,"target_id"?: string | null,"target_type"?: string
                  }
                  Relationships: [
                    
                  ]
                },"calculator_assumption_versions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"decided_at": string | null,"decided_by": string | null,"decided_by_name": string | null,"decision_notes": string | null,"id": string,"rationale": string,"status": string,"values": NonNullable<Json>,"version_label": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"decided_by_name"?: string | null,"decision_notes"?: string | null,"id"?: string,"rationale": string,"status"?: string,"values": NonNullable<Json>,"version_label": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"decided_by_name"?: string | null,"decision_notes"?: string | null,"id"?: string,"rationale"?: string,"status"?: string,"values"?: NonNullable<Json>,"version_label"?: string
                  }
                  Relationships: [
                    
                  ]
                },"campaign_documents": {
                  Row: {
                    "byte_size": number,"campaign_id": string,"file_name": string,"id": string,"kind": string,"mime_type": string,"storage_path": string,"uploaded_at": string,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "byte_size": number,"campaign_id": string,"file_name": string,"id"?: string,"kind": string,"mime_type": string,"storage_path": string,"uploaded_at"?: string,"uploaded_by"?: string | null
                  }
                  Update: {
                    "byte_size"?: number,"campaign_id"?: string,"file_name"?: string,"id"?: string,"kind"?: string,"mime_type"?: string,"storage_path"?: string,"uploaded_at"?: string,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "campaign_documents_campaign_id_fkey"
      columns: ["campaign_id"]
isOneToOne: false
      referencedRelation: "campaigns"
      referencedColumns: ["id"]
    }
                  ]
                },"campaigns": {
                  Row: {
                    "contract_reference": string | null,"covered_mortgage_advertising": boolean,"created_at": string,"created_by": string | null,"currency": string,"deliverables": string,"ends_at": string,"first_disseminated_at": string | null,"fixed_fee_cents": number,"id": string,"is_demo": boolean,"last_disseminated_at": string | null,"legal_hold": boolean,"legal_hold_reason": string | null,"name": string,"pricing_basis": string,"retention_months": number,"sponsor_id": string,"starts_at": string,"status": string,"suspended_at": string | null,"suspended_reason": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_reference"?: string | null,"covered_mortgage_advertising"?: boolean,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"deliverables": string,"ends_at": string,"first_disseminated_at"?: string | null,"fixed_fee_cents": number,"id"?: string,"is_demo"?: boolean,"last_disseminated_at"?: string | null,"legal_hold"?: boolean,"legal_hold_reason"?: string | null,"name": string,"pricing_basis": string,"retention_months"?: number,"sponsor_id": string,"starts_at": string,"status"?: string,"suspended_at"?: string | null,"suspended_reason"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "contract_reference"?: string | null,"covered_mortgage_advertising"?: boolean,"created_at"?: string,"created_by"?: string | null,"currency"?: string,"deliverables"?: string,"ends_at"?: string,"first_disseminated_at"?: string | null,"fixed_fee_cents"?: number,"id"?: string,"is_demo"?: boolean,"last_disseminated_at"?: string | null,"legal_hold"?: boolean,"legal_hold_reason"?: string | null,"name"?: string,"pricing_basis"?: string,"retention_months"?: number,"sponsor_id"?: string,"starts_at"?: string,"status"?: string,"suspended_at"?: string | null,"suspended_reason"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "campaigns_sponsor_id_fkey"
      columns: ["sponsor_id"]
isOneToOne: false
      referencedRelation: "sponsors"
      referencedColumns: ["id"]
    }
                  ]
                },"consent_events": {
                  Row: {
                    "consent_text": string | null,"consent_version": string | null,"email_hash": string,"event": string,"id": number,"occurred_at": string,"purpose": string,"source": string | null,"subscriber_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "consent_text"?: string | null,"consent_version"?: string | null,"email_hash": string,"event": string,"id"?: never,"occurred_at"?: string,"purpose"?: string,"source"?: string | null,"subscriber_id"?: string | null
                  }
                  Update: {
                    "consent_text"?: string | null,"consent_version"?: string | null,"email_hash"?: string,"event"?: string,"id"?: never,"occurred_at"?: string,"purpose"?: string,"source"?: string | null,"subscriber_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "consent_events_subscriber_id_fkey"
      columns: ["subscriber_id"]
isOneToOne: false
      referencedRelation: "newsletter_subscribers"
      referencedColumns: ["id"]
    }
                  ]
                },"content_items": {
                  Row: {
                    "created_at": string,"created_by": string | null,"current_revision_id": string | null,"id": string,"is_demo": boolean,"kind": Database["public"]['Enums']["content_kind"],"next_review_due": string | null,"published_revision_id": string | null,"slug": string,"status": Database["public"]['Enums']["content_status"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"current_revision_id"?: string | null,"id"?: string,"is_demo"?: boolean,"kind": Database["public"]['Enums']["content_kind"],"next_review_due"?: string | null,"published_revision_id"?: string | null,"slug": string,"status"?: Database["public"]['Enums']["content_status"],"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"current_revision_id"?: string | null,"id"?: string,"is_demo"?: boolean,"kind"?: Database["public"]['Enums']["content_kind"],"next_review_due"?: string | null,"published_revision_id"?: string | null,"slug"?: string,"status"?: Database["public"]['Enums']["content_status"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "content_items_current_revision_fk"
      columns: ["current_revision_id"]
isOneToOne: false
      referencedRelation: "content_revisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_items_published_revision_fk"
      columns: ["published_revision_id"]
isOneToOne: false
      referencedRelation: "content_revisions"
      referencedColumns: ["id"]
    }
                  ]
                },"content_revisions": {
                  Row: {
                    "author_name": string,"body_markdown": string,"change_note": string | null,"chapters": NonNullable<Json>,"content_id": string,"correction_note": string | null,"created_at": string,"created_by": string | null,"id": string,"is_correction": boolean,"related_slugs": (string)[],"related_tool": string | null,"review_items": string | null,"revision_number": number,"sponsorship_disclosure": string | null,"summary": string,"title": string,"topic": string,"transcript": string | null,"youtube_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_name": string,"body_markdown"?: string,"change_note"?: string | null,"chapters"?: NonNullable<Json>,"content_id": string,"correction_note"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_correction"?: boolean,"related_slugs"?: (string)[],"related_tool"?: string | null,"review_items"?: string | null,"revision_number": number,"sponsorship_disclosure"?: string | null,"summary": string,"title": string,"topic": string,"transcript"?: string | null,"youtube_id"?: string | null
                  }
                  Update: {
                    "author_name"?: string,"body_markdown"?: string,"change_note"?: string | null,"chapters"?: NonNullable<Json>,"content_id"?: string,"correction_note"?: string | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"is_correction"?: boolean,"related_slugs"?: (string)[],"related_tool"?: string | null,"review_items"?: string | null,"revision_number"?: number,"sponsorship_disclosure"?: string | null,"summary"?: string,"title"?: string,"topic"?: string,"transcript"?: string | null,"youtube_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "content_revisions_content_id_fkey"
      columns: ["content_id"]
isOneToOne: false
      referencedRelation: "content_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "content_revisions_topic_fkey"
      columns: ["topic"]
isOneToOne: false
      referencedRelation: "content_topics"
      referencedColumns: ["slug"]
    }
                  ]
                },"content_topics": {
                  Row: {
                    "description": string,"name": string,"slug": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "description"?: string,"name": string,"slug": string,"sort_order"?: number
                  }
                  Update: {
                    "description"?: string,"name"?: string,"slug"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"creative_revisions": {
                  Row: {
                    "body": string,"campaign_id": string,"created_at": string,"created_by": string | null,"decided_at": string | null,"decided_by": string | null,"decision_notes": string | null,"destination_url": string,"disclosure_text": string | null,"first_disseminated_at": string | null,"headline": string,"id": string,"image_alt": string | null,"image_path": string | null,"label_type": string,"last_disseminated_at": string | null,"status": string,"version": number
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"campaign_id": string,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"decision_notes"?: string | null,"destination_url": string,"disclosure_text"?: string | null,"first_disseminated_at"?: string | null,"headline": string,"id"?: string,"image_alt"?: string | null,"image_path"?: string | null,"label_type": string,"last_disseminated_at"?: string | null,"status"?: string,"version": number
                  }
                  Update: {
                    "body"?: string,"campaign_id"?: string,"created_at"?: string,"created_by"?: string | null,"decided_at"?: string | null,"decided_by"?: string | null,"decision_notes"?: string | null,"destination_url"?: string,"disclosure_text"?: string | null,"first_disseminated_at"?: string | null,"headline"?: string,"id"?: string,"image_alt"?: string | null,"image_path"?: string | null,"label_type"?: string,"last_disseminated_at"?: string | null,"status"?: string,"version"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "creative_revisions_campaign_id_fkey"
      columns: ["campaign_id"]
isOneToOne: false
      referencedRelation: "campaigns"
      referencedColumns: ["id"]
    }
                  ]
                },"email_outbox": {
                  Row: {
                    "attempts": number,"cancelled_reason": string | null,"created_at": string,"id": string,"idempotency_key": string,"kind": string,"last_error": string | null,"locked_at": string | null,"locked_by": string | null,"max_attempts": number,"next_attempt_at": string,"payload": NonNullable<Json>,"provider": string | null,"provider_message_id": string | null,"sent_at": string | null,"status": string,"subscriber_id": string | null,"subscription_version": number | null,"to_email": string,"token_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"cancelled_reason"?: string | null,"created_at"?: string,"id"?: string,"idempotency_key": string,"kind": string,"last_error"?: string | null,"locked_at"?: string | null,"locked_by"?: string | null,"max_attempts"?: number,"next_attempt_at"?: string,"payload"?: NonNullable<Json>,"provider"?: string | null,"provider_message_id"?: string | null,"sent_at"?: string | null,"status"?: string,"subscriber_id"?: string | null,"subscription_version"?: number | null,"to_email": string,"token_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"cancelled_reason"?: string | null,"created_at"?: string,"id"?: string,"idempotency_key"?: string,"kind"?: string,"last_error"?: string | null,"locked_at"?: string | null,"locked_by"?: string | null,"max_attempts"?: number,"next_attempt_at"?: string,"payload"?: NonNullable<Json>,"provider"?: string | null,"provider_message_id"?: string | null,"sent_at"?: string | null,"status"?: string,"subscriber_id"?: string | null,"subscription_version"?: number | null,"to_email"?: string,"token_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_outbox_subscriber_id_fkey"
      columns: ["subscriber_id"]
isOneToOne: false
      referencedRelation: "newsletter_subscribers"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_outbox_token_id_fkey"
      columns: ["token_id"]
isOneToOne: false
      referencedRelation: "subscription_tokens"
      referencedColumns: ["id"]
    }
                  ]
                },"media_assets": {
                  Row: {
                    "alt_text": string | null,"bucket": string,"byte_size": number,"created_at": string,"id": string,"mime_type": string,"object_path": string,"purpose": string,"uploaded_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "alt_text"?: string | null,"bucket": string,"byte_size": number,"created_at"?: string,"id"?: string,"mime_type": string,"object_path": string,"purpose": string,"uploaded_by"?: string | null
                  }
                  Update: {
                    "alt_text"?: string | null,"bucket"?: string,"byte_size"?: number,"created_at"?: string,"id"?: string,"mime_type"?: string,"object_path"?: string,"purpose"?: string,"uploaded_by"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"newsletter_subscribers": {
                  Row: {
                    "confirmed_at": string | null,"consent_version": string,"created_at": string,"email": string,"id": string,"requested_at": string,"source": string,"status": string,"subscription_version": number,"unsubscribed_at": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "confirmed_at"?: string | null,"consent_version": string,"created_at"?: string,"email": string,"id"?: string,"requested_at"?: string,"source": string,"status"?: string,"subscription_version"?: number,"unsubscribed_at"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "confirmed_at"?: string | null,"consent_version"?: string,"created_at"?: string,"email"?: string,"id"?: string,"requested_at"?: string,"source"?: string,"status"?: string,"subscription_version"?: number,"unsubscribed_at"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"placement_slots": {
                  Row: {
                    "description": string,"key": string,"location": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "description": string,"key": string,"location": string,"name": string
                  }
                  Update: {
                    "description"?: string,"key"?: string,"location"?: string,"name"?: string
                  }
                  Relationships: [
                    
                  ]
                },"placements": {
                  Row: {
                    "campaign_id": string,"created_at": string,"created_by": string | null,"creative_revision_id": string,"ends_at": string,"id": string,"slot_key": string,"starts_at": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "campaign_id": string,"created_at"?: string,"created_by"?: string | null,"creative_revision_id": string,"ends_at": string,"id"?: string,"slot_key": string,"starts_at": string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "campaign_id"?: string,"created_at"?: string,"created_by"?: string | null,"creative_revision_id"?: string,"ends_at"?: string,"id"?: string,"slot_key"?: string,"starts_at"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "placements_campaign_id_fkey"
      columns: ["campaign_id"]
isOneToOne: false
      referencedRelation: "campaigns"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "placements_creative_revision_id_fkey"
      columns: ["creative_revision_id"]
isOneToOne: false
      referencedRelation: "creative_revisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "placements_slot_key_fkey"
      columns: ["slot_key"]
isOneToOne: false
      referencedRelation: "placement_slots"
      referencedColumns: ["key"]
    }
                  ]
                },"published_content": {
                  Row: {
                    "author_name": string,"body_markdown": string,"chapters": NonNullable<Json>,"content_id": string,"corrections": NonNullable<Json>,"first_published_at": string,"is_demo": boolean,"kind": Database["public"]['Enums']["content_kind"],"next_review_due": string | null,"published_at": string,"related_slugs": (string)[],"related_tool": string | null,"reviewed_at": string | null,"reviewer_name": string | null,"reviewer_qualification": string | null,"revision_id": string,"search": unknown,"slug": string,"sources": NonNullable<Json>,"sponsorship_disclosure": string | null,"summary": string,"title": string,"topic": string,"transcript": string | null,"youtube_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_name": string,"body_markdown": string,"chapters"?: NonNullable<Json>,"content_id": string,"corrections"?: NonNullable<Json>,"first_published_at": string,"is_demo"?: boolean,"kind": Database["public"]['Enums']["content_kind"],"next_review_due"?: string | null,"published_at": string,"related_slugs"?: (string)[],"related_tool"?: string | null,"reviewed_at"?: string | null,"reviewer_name"?: string | null,"reviewer_qualification"?: string | null,"revision_id": string,"search"?: never,"slug": string,"sources"?: NonNullable<Json>,"sponsorship_disclosure"?: string | null,"summary": string,"title": string,"topic": string,"transcript"?: string | null,"youtube_id"?: string | null
                  }
                  Update: {
                    "author_name"?: string,"body_markdown"?: string,"chapters"?: NonNullable<Json>,"content_id"?: string,"corrections"?: NonNullable<Json>,"first_published_at"?: string,"is_demo"?: boolean,"kind"?: Database["public"]['Enums']["content_kind"],"next_review_due"?: string | null,"published_at"?: string,"related_slugs"?: (string)[],"related_tool"?: string | null,"reviewed_at"?: string | null,"reviewer_name"?: string | null,"reviewer_qualification"?: string | null,"revision_id"?: string,"search"?: never,"slug"?: string,"sources"?: NonNullable<Json>,"sponsorship_disclosure"?: string | null,"summary"?: string,"title"?: string,"topic"?: string,"transcript"?: string | null,"youtube_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "published_content_content_id_fkey"
      columns: ["content_id"]
isOneToOne: true
      referencedRelation: "content_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "published_content_revision_id_fkey"
      columns: ["revision_id"]
isOneToOne: false
      referencedRelation: "content_revisions"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "published_content_topic_fkey"
      columns: ["topic"]
isOneToOne: false
      referencedRelation: "content_topics"
      referencedColumns: ["slug"]
    }
                  ]
                },"rate_limit_hits": {
                  Row: {
                    "bucket": string,"hits": number,"window_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"hits"?: number,"window_start": string
                  }
                  Update: {
                    "bucket"?: string,"hits"?: number,"window_start"?: string
                  }
                  Relationships: [
                    
                  ]
                },"review_decisions": {
                  Row: {
                    "content_id": string,"decided_at": string,"decision": Database["public"]['Enums']["review_outcome"],"id": string,"next_review_due": string | null,"notes": string | null,"reviewer_id": string,"reviewer_name": string,"reviewer_qualification": string,"revision_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content_id": string,"decided_at"?: string,"decision": Database["public"]['Enums']["review_outcome"],"id"?: string,"next_review_due"?: string | null,"notes"?: string | null,"reviewer_id": string,"reviewer_name": string,"reviewer_qualification": string,"revision_id": string
                  }
                  Update: {
                    "content_id"?: string,"decided_at"?: string,"decision"?: Database["public"]['Enums']["review_outcome"],"id"?: string,"next_review_due"?: string | null,"notes"?: string | null,"reviewer_id"?: string,"reviewer_name"?: string,"reviewer_qualification"?: string,"revision_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "review_decisions_content_id_fkey"
      columns: ["content_id"]
isOneToOne: false
      referencedRelation: "content_items"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "review_decisions_revision_id_fkey"
      columns: ["revision_id"]
isOneToOne: false
      referencedRelation: "content_revisions"
      referencedColumns: ["id"]
    }
                  ]
                },"site_settings": {
                  Row: {
                    "is_public": boolean,"key": string,"updated_at": string,"updated_by": string | null,"value": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "is_public"?: boolean,"key": string,"updated_at"?: string,"updated_by"?: string | null,"value": NonNullable<Json>
                  }
                  Update: {
                    "is_public"?: boolean,"key"?: string,"updated_at"?: string,"updated_by"?: string | null,"value"?: NonNullable<Json>
                  }
                  Relationships: [
                    
                  ]
                },"source_references": {
                  Row: {
                    "accessed_on": string | null,"id": string,"position": number,"publisher": string | null,"revision_id": string,"title": string,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accessed_on"?: string | null,"id"?: string,"position": number,"publisher"?: string | null,"revision_id": string,"title": string,"url": string
                  }
                  Update: {
                    "accessed_on"?: string | null,"id"?: string,"position"?: number,"publisher"?: string | null,"revision_id"?: string,"title"?: string,"url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "source_references_revision_id_fkey"
      columns: ["revision_id"]
isOneToOne: false
      referencedRelation: "content_revisions"
      referencedColumns: ["id"]
    }
                  ]
                },"sponsors": {
                  Row: {
                    "created_at": string,"created_by": string | null,"default_disclosure": string | null,"display_name": string,"id": string,"is_demo": boolean,"is_mortgage_advertiser": boolean,"legal_name": string,"licensing_notes": string | null,"nmls_id": string | null,"updated_at": string,"verification_notes": string | null,"verification_status": string,"verified_at": string | null,"verified_by": string | null,"website": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"default_disclosure"?: string | null,"display_name": string,"id"?: string,"is_demo"?: boolean,"is_mortgage_advertiser"?: boolean,"legal_name": string,"licensing_notes"?: string | null,"nmls_id"?: string | null,"updated_at"?: string,"verification_notes"?: string | null,"verification_status"?: string,"verified_at"?: string | null,"verified_by"?: string | null,"website"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"default_disclosure"?: string | null,"display_name"?: string,"id"?: string,"is_demo"?: boolean,"is_mortgage_advertiser"?: boolean,"legal_name"?: string,"licensing_notes"?: string | null,"nmls_id"?: string | null,"updated_at"?: string,"verification_notes"?: string | null,"verification_status"?: string,"verified_at"?: string | null,"verified_by"?: string | null,"website"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"staff_members": {
                  Row: {
                    "active": boolean,"can_publish": boolean,"can_review": boolean,"created_at": string,"display_name": string,"email": string,"invited_by": string | null,"review_qualification": string | null,"review_qualification_verified_at": string | null,"review_qualification_verified_by": string | null,"revoked_at": string | null,"revoked_by": string | null,"role": Database["public"]['Enums']["staff_role"],"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"can_publish"?: boolean,"can_review"?: boolean,"created_at"?: string,"display_name": string,"email": string,"invited_by"?: string | null,"review_qualification"?: string | null,"review_qualification_verified_at"?: string | null,"review_qualification_verified_by"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"role": Database["public"]['Enums']["staff_role"],"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "active"?: boolean,"can_publish"?: boolean,"can_review"?: boolean,"created_at"?: string,"display_name"?: string,"email"?: string,"invited_by"?: string | null,"review_qualification"?: string | null,"review_qualification_verified_at"?: string | null,"review_qualification_verified_by"?: string | null,"revoked_at"?: string | null,"revoked_by"?: string | null,"role"?: Database["public"]['Enums']["staff_role"],"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"subscription_tokens": {
                  Row: {
                    "created_at": string,"expires_at": string,"id": string,"invalidated_at": string | null,"purpose": string,"subscriber_id": string,"subscription_version": number,"token_hash": string,"used_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"id"?: string,"invalidated_at"?: string | null,"purpose": string,"subscriber_id": string,"subscription_version": number,"token_hash": string,"used_at"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"id"?: string,"invalidated_at"?: string | null,"purpose"?: string,"subscriber_id"?: string,"subscription_version"?: number,"token_hash"?: string,"used_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "subscription_tokens_subscriber_id_fkey"
      columns: ["subscriber_id"]
isOneToOne: false
      referencedRelation: "newsletter_subscribers"
      referencedColumns: ["id"]
    }
                  ]
                },"suppression_records": {
                  Row: {
                    "created_at": string,"email_hash": string,"note": string | null,"reason": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email_hash": string,"note"?: string | null,"reason": string
                  }
                  Update: {
                    "created_at"?: string,"email_hash"?: string,"note"?: string | null,"reason"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "assumptions_create":
{ Args: { "p_label": string,"p_rationale": string,"p_values": Json }; Returns: {
              "created_at": string,
"created_by": string | null,
"decided_at": string | null,
"decided_by": string | null,
"decided_by_name": string | null,
"decision_notes": string | null,
"id": string,
"rationale": string,
"status": string,
"values": NonNullable<Json>,
"version_label": string
            }
                          SetofOptions: {
        from: "*"
        to: "calculator_assumption_versions"
        isOneToOne: true
        isSetofReturn: false
      } },
"assumptions_decide":
{ Args: { "p_approve": boolean,"p_id": string,"p_notes": string }; Returns: undefined
                           },
"campaign_set_legal_hold":
{ Args: { "p_hold": boolean,"p_id": string,"p_reason": string }; Returns: undefined
                           },
"campaign_set_status":
{ Args: { "p_id": string,"p_reason": string,"p_status": string }; Returns: undefined
                           },
"content_create":
{ Args: { "p_fields": Json,"p_kind": Database["public"]['Enums']["content_kind"],"p_slug": string,"p_sources"?: Json }; Returns: {
              "created_at": string,
"created_by": string | null,
"current_revision_id": string | null,
"id": string,
"is_demo": boolean,
"kind": Database["public"]['Enums']["content_kind"],
"next_review_due": string | null,
"published_revision_id": string | null,
"slug": string,
"status": Database["public"]['Enums']["content_status"],
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "content_items"
        isOneToOne: true
        isSetofReturn: false
      } },
"content_publish":
{ Args: { "p_content_id": string,"p_revision_id": string }; Returns: {
              "author_name": string,
"body_markdown": string,
"chapters": NonNullable<Json>,
"content_id": string,
"corrections": NonNullable<Json>,
"first_published_at": string,
"is_demo": boolean,
"kind": Database["public"]['Enums']["content_kind"],
"next_review_due": string | null,
"published_at": string,
"related_slugs": (string)[],
"related_tool": string | null,
"reviewed_at": string | null,
"reviewer_name": string | null,
"reviewer_qualification": string | null,
"revision_id": string,
"search": unknown,
"slug": string,
"sources": NonNullable<Json>,
"sponsorship_disclosure": string | null,
"summary": string,
"title": string,
"topic": string,
"transcript": string | null,
"youtube_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "published_content"
        isOneToOne: true
        isSetofReturn: false
      } },
"content_review":
{ Args: { "p_decision": Database["public"]['Enums']["review_outcome"],"p_next_review_due": string,"p_notes": string,"p_revision_id": string }; Returns: {
              "content_id": string,
"decided_at": string,
"decision": Database["public"]['Enums']["review_outcome"],
"id": string,
"next_review_due": string | null,
"notes": string | null,
"reviewer_id": string,
"reviewer_name": string,
"reviewer_qualification": string,
"revision_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "review_decisions"
        isOneToOne: true
        isSetofReturn: false
      } },
"content_save_revision":
{ Args: { "p_base_revision_id": string,"p_content_id": string,"p_fields": Json,"p_sources"?: Json }; Returns: {
              "author_name": string,
"body_markdown": string,
"change_note": string | null,
"chapters": NonNullable<Json>,
"content_id": string,
"correction_note": string | null,
"created_at": string,
"created_by": string | null,
"id": string,
"is_correction": boolean,
"related_slugs": (string)[],
"related_tool": string | null,
"review_items": string | null,
"revision_number": number,
"sponsorship_disclosure": string | null,
"summary": string,
"title": string,
"topic": string,
"transcript": string | null,
"youtube_id": string | null
            }
                          SetofOptions: {
        from: "*"
        to: "content_revisions"
        isOneToOne: true
        isSetofReturn: false
      } },
"content_submit":
{ Args: { "p_content_id": string,"p_revision_id": string }; Returns: undefined
                           },
"content_unpublish":
{ Args: { "p_content_id": string,"p_reason": string }; Returns: undefined
                           },
"creative_decide":
{ Args: { "p_decision": string,"p_id": string,"p_notes": string }; Returns: undefined
                           },
"get_live_placement":
{ Args: { "p_slot": string }; Returns: {
              "body": string,"disclosure_text": string,"headline": string,"image_alt": string,"image_path": string,"is_demo": boolean,"label_type": string,"placement_id": string,"sponsor_name": string
            }[]
                           },
"inquiry_update":
{ Args: { "p_id": string,"p_notes": string,"p_status": string }; Returns: undefined
                           },
"my_permissions":
{ Args: Record<PropertyKey, never>; Returns: (string)[]
                           },
"outbox_requeue":
{ Args: { "p_id": string }; Returns: undefined
                           },
"placement_set_status":
{ Args: { "p_id": string,"p_status": string }; Returns: undefined
                           },
"record_staff_event":
{ Args: { "p_action": string }; Returns: undefined
                           },
"search_published_content":
{ Args: { "p_kind"?: Database["public"]['Enums']["content_kind"],"p_limit"?: number,"p_query"?: string,"p_topic"?: string }; Returns: {
              "kind": Database["public"]['Enums']["content_kind"],"published_at": string,"rank": number,"slug": string,"summary": string,"title": string,"topic": string,"youtube_id": string
            }[]
                           },
"sponsor_set_verification":
{ Args: { "p_id": string,"p_notes": string,"p_verified": boolean }; Returns: undefined
                           },
"staff_set_active":
{ Args: { "p_active": boolean,"p_user_id": string }; Returns: undefined
                           },
"staff_upsert_member":
{ Args: { "p_can_publish": boolean,"p_can_review": boolean,"p_display_name": string,"p_email": string,"p_review_qualification": string,"p_role": Database["public"]['Enums']["staff_role"],"p_user_id": string }; Returns: {
              "active": boolean,
"can_publish": boolean,
"can_review": boolean,
"created_at": string,
"display_name": string,
"email": string,
"invited_by": string | null,
"review_qualification": string | null,
"review_qualification_verified_at": string | null,
"review_qualification_verified_by": string | null,
"revoked_at": string | null,
"revoked_by": string | null,
"role": Database["public"]['Enums']["staff_role"],
"updated_at": string,
"user_id": string
            }
                          SetofOptions: {
        from: "*"
        to: "staff_members"
        isOneToOne: true
        isSetofReturn: false
      } },
"subscribers_export":
{ Args: Record<PropertyKey, never>; Returns: {
              "confirmed_at": string,"consent_version": string,"email": string,"requested_at": string,"source": string,"status": string,"suppressed": boolean,"suppression_reason": string,"unsubscribed_at": string
            }[]
                           },
"suppression_add":
{ Args: { "p_email": string,"p_note": string,"p_reason": string }; Returns: undefined
                           },
"system_import_draft":
{ Args: { "p_fields": Json,"p_is_demo"?: boolean,"p_kind": Database["public"]['Enums']["content_kind"],"p_slug": string,"p_sources": Json }; Returns: string
                           },
"system_newsletter_confirm":
{ Args: { "p_token_hash": string }; Returns: string
                           },
"system_newsletter_request":
{ Args: { "p_confirm_token_hash": string,"p_confirm_url": string,"p_consent_text": string,"p_consent_version": string,"p_email": string,"p_source": string,"p_unsubscribe_token_hash": string,"p_unsubscribe_url": string }; Returns: string
                           },
"system_newsletter_unsubscribe_email":
{ Args: { "p_email": string }; Returns: undefined
                           },
"system_newsletter_unsubscribe_token":
{ Args: { "p_token_hash": string }; Returns: string
                           },
"system_outbox_claim":
{ Args: { "p_limit": number,"p_worker": string }; Returns: {
              "attempts": number,
"cancelled_reason": string | null,
"created_at": string,
"id": string,
"idempotency_key": string,
"kind": string,
"last_error": string | null,
"locked_at": string | null,
"locked_by": string | null,
"max_attempts": number,
"next_attempt_at": string,
"payload": NonNullable<Json>,
"provider": string | null,
"provider_message_id": string | null,
"sent_at": string | null,
"status": string,
"subscriber_id": string | null,
"subscription_version": number | null,
"to_email": string,
"token_id": string | null,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "email_outbox"
        isOneToOne: false
        isSetofReturn: true
      } },
"system_outbox_mark_failed":
{ Args: { "p_error": string,"p_id": string,"p_retryable": boolean }; Returns: string
                           },
"system_outbox_mark_sent":
{ Args: { "p_id": string,"p_message_id": string,"p_provider": string }; Returns: undefined
                           },
"system_outbox_precheck":
{ Args: { "p_id": string }; Returns: string
                           },
"system_placement_destination":
{ Args: { "p_placement_id": string }; Returns: string
                           },
"system_queue_staff_email":
{ Args: { "p_key": string,"p_kind": string,"p_payload": Json,"p_to": string }; Returns: undefined
                           },
"system_rate_limit":
{ Args: { "p_bucket": string,"p_limit": number,"p_window_seconds": number }; Returns: boolean
                           },
"system_record_metric":
{ Args: { "p_dimension": string,"p_metric": string }; Returns: undefined
                           },
"system_retention_sweep":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"system_submit_inquiry":
{ Args: { "p": Json,"p_notify_email": string }; Returns: string
                           }
          }
          Enums: {
            "content_kind": "article"|"video","content_status": "draft"|"submitted"|"reviewed"|"published"|"archived","review_outcome": "approved"|"changes_requested","staff_role": "owner"|"editor"|"reviewer"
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
  "public": {
          Enums: {
            "content_kind": ["article", "video"],"content_status": ["draft", "submitted", "reviewed", "published", "archived"],"review_outcome": ["approved", "changes_requested"],"staff_role": ["owner", "editor", "reviewer"]
          }
        }
} as const
