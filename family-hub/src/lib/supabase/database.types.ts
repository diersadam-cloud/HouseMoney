
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "alexa_auth_codes": {
                  Row: {
                    "code_hash": string,"expires_at": string,"link_household_id": string,"member_id": string,"redirect_uri": string,"used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_hash": string,"expires_at"?: string,"link_household_id": string,"member_id": string,"redirect_uri": string,"used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "code_hash"?: string,"expires_at"?: string,"link_household_id"?: string,"member_id"?: string,"redirect_uri"?: string,"used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "alexa_auth_codes_link_household_id_fkey"
      columns: ["link_household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alexa_auth_codes_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"alexa_links": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"last_used_at": string | null,"member_id": string,"revoked_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string,"last_used_at"?: string | null,"member_id": string,"revoked_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"last_used_at"?: string | null,"member_id"?: string,"revoked_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "alexa_links_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "alexa_links_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"alexa_tokens": {
                  Row: {
                    "created_at": string,"expires_at": string,"kind": string,"link_id": string,"revoked_at": string | null,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"kind": string,"link_id": string,"revoked_at"?: string | null,"token_hash": string
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"kind"?: string,"link_id"?: string,"revoked_at"?: string | null,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "alexa_tokens_link_id_fkey"
      columns: ["link_id"]
isOneToOne: false
      referencedRelation: "alexa_links"
      referencedColumns: ["id"]
    }
                  ]
                },"allowance_ledger": {
                  Row: {
                    "amount": number,"created_at": string,"created_by_member": string | null,"household_id": string,"id": string,"kind": string,"member_id": string,"note": string | null,"points": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"created_by_member"?: string | null,"household_id": string,"id"?: string,"kind": string,"member_id": string,"note"?: string | null,"points"?: number | null
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"created_by_member"?: string | null,"household_id"?: string,"id"?: string,"kind"?: string,"member_id"?: string,"note"?: string | null,"points"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "allowance_ledger_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "allowance_ledger_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "allowance_ledger_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"allowance_settings": {
                  Row: {
                    "household_id": string,"minutes_per_point": number | null,"money_per_point": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"minutes_per_point"?: number | null,"money_per_point"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "household_id"?: string,"minutes_per_point"?: number | null,"money_per_point"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "allowance_settings_household_id_fkey"
      columns: ["household_id"]
isOneToOne: true
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"announcement_deliveries": {
                  Row: {
                    "announcement_id": string,"detail": string | null,"device_id": string,"household_id": string,"id": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "announcement_id": string,"detail"?: string | null,"device_id": string,"household_id": string,"id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "announcement_id"?: string,"detail"?: string | null,"device_id"?: string,"household_id"?: string,"id"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcement_deliveries_announcement_id_fkey"
      columns: ["announcement_id"]
isOneToOne: false
      referencedRelation: "announcements"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcement_deliveries_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcement_deliveries_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"announcement_rules": {
                  Row: {
                    "active": boolean,"created_at": string,"household_id": string,"id": string,"kind": string,"label": string,"last_fired_on": string | null,"minutes_before": number | null,"priority": string,"target_all": boolean,"target_device_ids": (string)[],"target_rooms": (string)[],"text": string | null,"time": string | null,"weekdays": (number)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"household_id": string,"id"?: string,"kind": string,"label": string,"last_fired_on"?: string | null,"minutes_before"?: number | null,"priority"?: string,"target_all"?: boolean,"target_device_ids"?: (string)[],"target_rooms"?: (string)[],"text"?: string | null,"time"?: string | null,"weekdays"?: (number)[]
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"household_id"?: string,"id"?: string,"kind"?: string,"label"?: string,"last_fired_on"?: string | null,"minutes_before"?: number | null,"priority"?: string,"target_all"?: boolean,"target_device_ids"?: (string)[],"target_rooms"?: (string)[],"text"?: string | null,"time"?: string | null,"weekdays"?: (number)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcement_rules_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"announcements": {
                  Row: {
                    "chime": boolean | null,"created_at": string,"created_by_member": string | null,"expires_at": string,"household_id": string,"id": string,"priority": string,"rate": number | null,"scheduled_for": string,"source": string,"source_key": string | null,"status": string,"target_all": boolean,"target_device_ids": (string)[],"target_rooms": (string)[],"text": string,"voice": string | null,"volume": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "chime"?: boolean | null,"created_at"?: string,"created_by_member"?: string | null,"expires_at": string,"household_id": string,"id"?: string,"priority"?: string,"rate"?: number | null,"scheduled_for"?: string,"source"?: string,"source_key"?: string | null,"status"?: string,"target_all"?: boolean,"target_device_ids"?: (string)[],"target_rooms"?: (string)[],"text": string,"voice"?: string | null,"volume"?: number | null
                  }
                  Update: {
                    "chime"?: boolean | null,"created_at"?: string,"created_by_member"?: string | null,"expires_at"?: string,"household_id"?: string,"id"?: string,"priority"?: string,"rate"?: number | null,"scheduled_for"?: string,"source"?: string,"source_key"?: string | null,"status"?: string,"target_all"?: boolean,"target_device_ids"?: (string)[],"target_rooms"?: (string)[],"text"?: string,"voice"?: string | null,"volume"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "announcements_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "announcements_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"assistant_conversations": {
                  Row: {
                    "created_at": string,"household_id": string,"id": string,"member_id": string,"pending": Json | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"household_id": string,"id"?: string,"member_id": string,"pending"?: Json | null,"title"?: string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"household_id"?: string,"id"?: string,"member_id"?: string,"pending"?: Json | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assistant_conversations_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assistant_conversations_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"assistant_messages": {
                  Row: {
                    "content": NonNullable<Json>,"conversation_id": string,"created_at": string,"household_id": string,"id": number,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "content": NonNullable<Json>,"conversation_id": string,"created_at"?: string,"household_id": string,"id"?: never,"role": string
                  }
                  Update: {
                    "content"?: NonNullable<Json>,"conversation_id"?: string,"created_at"?: string,"household_id"?: string,"id"?: never,"role"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "assistant_messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "assistant_conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "assistant_messages_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"assistant_usage": {
                  Row: {
                    "day": string,"household_id": string,"input_tokens": number,"output_tokens": number,"requests": number
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"household_id": string,"input_tokens"?: number,"output_tokens"?: number,"requests"?: number
                  }
                  Update: {
                    "day"?: string,"household_id"?: string,"input_tokens"?: number,"output_tokens"?: number,"requests"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "assistant_usage_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_logs": {
                  Row: {
                    "action": string,"actor_device_id": string | null,"actor_member_id": string | null,"actor_user_id": string | null,"created_at": string,"details": NonNullable<Json>,"entity_id": string | null,"entity_type": string,"household_id": string | null,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_device_id"?: string | null,"actor_member_id"?: string | null,"actor_user_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type": string,"household_id"?: string | null,"id"?: never
                  }
                  Update: {
                    "action"?: string,"actor_device_id"?: string | null,"actor_member_id"?: string | null,"actor_user_id"?: string | null,"created_at"?: string,"details"?: NonNullable<Json>,"entity_id"?: string | null,"entity_type"?: string,"household_id"?: string | null,"id"?: never
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_logs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"calendar_events": {
                  Row: {
                    "all_day": boolean,"calendar_id": string,"category": string | null,"color": string | null,"created_at": string,"created_by_member": string | null,"deleted_at": string | null,"description": string | null,"end_date": string | null,"ends_at": string,"external_etag": string | null,"external_id": string | null,"external_updated_at": string | null,"household_id": string,"id": string,"location": string | null,"recurrence_end": string | null,"rrule": string | null,"start_date": string | null,"starts_at": string,"sync_state": string,"timezone": string,"title": string,"travel_minutes_after": number,"travel_minutes_before": number,"updated_at": string,"version": number,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "all_day"?: boolean,"calendar_id": string,"category"?: string | null,"color"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"end_date"?: string | null,"ends_at": string,"external_etag"?: string | null,"external_id"?: string | null,"external_updated_at"?: string | null,"household_id": string,"id"?: string,"location"?: string | null,"recurrence_end"?: string | null,"rrule"?: string | null,"start_date"?: string | null,"starts_at": string,"sync_state"?: string,"timezone": string,"title": string,"travel_minutes_after"?: number,"travel_minutes_before"?: number,"updated_at"?: string,"version"?: number,"visibility"?: string
                  }
                  Update: {
                    "all_day"?: boolean,"calendar_id"?: string,"category"?: string | null,"color"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"deleted_at"?: string | null,"description"?: string | null,"end_date"?: string | null,"ends_at"?: string,"external_etag"?: string | null,"external_id"?: string | null,"external_updated_at"?: string | null,"household_id"?: string,"id"?: string,"location"?: string | null,"recurrence_end"?: string | null,"rrule"?: string | null,"start_date"?: string | null,"starts_at"?: string,"sync_state"?: string,"timezone"?: string,"title"?: string,"travel_minutes_after"?: number,"travel_minutes_before"?: number,"updated_at"?: string,"version"?: number,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_events_calendar_id_fkey"
      columns: ["calendar_id"]
isOneToOne: false
      referencedRelation: "calendars"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendar_events_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendar_events_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"calendar_sync_runs": {
                  Row: {
                    "calendar_id": string | null,"created_count": number,"deleted_count": number,"direction": string,"error": string | null,"finished_at": string | null,"household_id": string,"id": number,"integration_id": string,"skipped_count": number,"started_at": string,"status": string,"updated_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "calendar_id"?: string | null,"created_count"?: number,"deleted_count"?: number,"direction": string,"error"?: string | null,"finished_at"?: string | null,"household_id": string,"id"?: never,"integration_id": string,"skipped_count"?: number,"started_at"?: string,"status": string,"updated_count"?: number
                  }
                  Update: {
                    "calendar_id"?: string | null,"created_count"?: number,"deleted_count"?: number,"direction"?: string,"error"?: string | null,"finished_at"?: string | null,"household_id"?: string,"id"?: never,"integration_id"?: string,"skipped_count"?: number,"started_at"?: string,"status"?: string,"updated_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_sync_runs_calendar_id_fkey"
      columns: ["calendar_id"]
isOneToOne: false
      referencedRelation: "calendars"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendar_sync_runs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendar_sync_runs_integration_id_fkey"
      columns: ["integration_id"]
isOneToOne: false
      referencedRelation: "integrations"
      referencedColumns: ["id"]
    }
                  ]
                },"calendars": {
                  Row: {
                    "color": string,"created_at": string,"external_id": string | null,"household_id": string,"id": string,"integration_id": string | null,"kind": string,"last_synced_at": string | null,"name": string,"owner_member_id": string | null,"read_only": boolean,"show_on_dashboard": boolean,"source": string,"sync_token": string | null,"updated_at": string,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color"?: string,"created_at"?: string,"external_id"?: string | null,"household_id": string,"id"?: string,"integration_id"?: string | null,"kind"?: string,"last_synced_at"?: string | null,"name": string,"owner_member_id"?: string | null,"read_only"?: boolean,"show_on_dashboard"?: boolean,"source"?: string,"sync_token"?: string | null,"updated_at"?: string,"visibility"?: string
                  }
                  Update: {
                    "color"?: string,"created_at"?: string,"external_id"?: string | null,"household_id"?: string,"id"?: string,"integration_id"?: string | null,"kind"?: string,"last_synced_at"?: string | null,"name"?: string,"owner_member_id"?: string | null,"read_only"?: boolean,"show_on_dashboard"?: boolean,"source"?: string,"sync_token"?: string | null,"updated_at"?: string,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendars_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendars_integration_id_fkey"
      columns: ["integration_id"]
isOneToOne: false
      referencedRelation: "integrations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendars_owner_member_id_fkey"
      columns: ["owner_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"chore_completions": {
                  Row: {
                    "chore_id": string,"completed_at": string,"household_id": string,"id": string,"marked_by_device": string | null,"marked_by_member": string | null,"member_id": string,"occurrence_date": string,"points": number,"reviewed_at": string | null,"reviewed_by_member": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chore_id": string,"completed_at"?: string,"household_id": string,"id"?: string,"marked_by_device"?: string | null,"marked_by_member"?: string | null,"member_id": string,"occurrence_date": string,"points": number,"reviewed_at"?: string | null,"reviewed_by_member"?: string | null,"status": string
                  }
                  Update: {
                    "chore_id"?: string,"completed_at"?: string,"household_id"?: string,"id"?: string,"marked_by_device"?: string | null,"marked_by_member"?: string | null,"member_id"?: string,"occurrence_date"?: string,"points"?: number,"reviewed_at"?: string | null,"reviewed_by_member"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "chore_completions_chore_id_fkey"
      columns: ["chore_id"]
isOneToOne: false
      referencedRelation: "chores"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chore_completions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chore_completions_marked_by_device_fkey"
      columns: ["marked_by_device"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chore_completions_marked_by_member_fkey"
      columns: ["marked_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chore_completions_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chore_completions_reviewed_by_member_fkey"
      columns: ["reviewed_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"chores": {
                  Row: {
                    "active": boolean,"assignee_member_id": string | null,"created_at": string,"created_by_member": string | null,"description": string | null,"due_time": string | null,"emoji": string | null,"frequency": string,"household_id": string,"id": string,"points": number,"position": number,"requires_approval": boolean,"start_date": string,"title": string,"updated_at": string,"weekdays": (number)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"assignee_member_id"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"description"?: string | null,"due_time"?: string | null,"emoji"?: string | null,"frequency"?: string,"household_id": string,"id"?: string,"points"?: number,"position"?: number,"requires_approval"?: boolean,"start_date"?: string,"title": string,"updated_at"?: string,"weekdays"?: (number)[]
                  }
                  Update: {
                    "active"?: boolean,"assignee_member_id"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"description"?: string | null,"due_time"?: string | null,"emoji"?: string | null,"frequency"?: string,"household_id"?: string,"id"?: string,"points"?: number,"position"?: number,"requires_approval"?: boolean,"start_date"?: string,"title"?: string,"updated_at"?: string,"weekdays"?: (number)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "chores_assignee_member_id_fkey"
      columns: ["assignee_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chores_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chores_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"dashboard_layouts": {
                  Row: {
                    "columns": number,"created_at": string,"household_id": string,"id": string,"is_default": boolean,"name": string,"orientation": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "columns"?: number,"created_at"?: string,"household_id": string,"id"?: string,"is_default"?: boolean,"name": string,"orientation"?: string,"updated_at"?: string
                  }
                  Update: {
                    "columns"?: number,"created_at"?: string,"household_id"?: string,"id"?: string,"is_default"?: boolean,"name"?: string,"orientation"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "dashboard_layouts_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"dashboard_widgets": {
                  Row: {
                    "col_span": number,"created_at": string,"household_id": string,"id": string,"layout_id": string,"position": number,"row_span": number,"settings": NonNullable<Json>,"updated_at": string,"widget_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "col_span"?: number,"created_at"?: string,"household_id": string,"id"?: string,"layout_id": string,"position"?: number,"row_span"?: number,"settings"?: NonNullable<Json>,"updated_at"?: string,"widget_type": string
                  }
                  Update: {
                    "col_span"?: number,"created_at"?: string,"household_id"?: string,"id"?: string,"layout_id"?: string,"position"?: number,"row_span"?: number,"settings"?: NonNullable<Json>,"updated_at"?: string,"widget_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "dashboard_widgets_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "dashboard_widgets_layout_id_fkey"
      columns: ["layout_id"]
isOneToOne: false
      referencedRelation: "dashboard_layouts"
      referencedColumns: ["id"]
    }
                  ]
                },"device_commands": {
                  Row: {
                    "completed_at": string | null,"created_at": string,"created_by_member": string | null,"delivered_at": string | null,"device_id": string,"expires_at": string,"household_id": string,"id": string,"kind": string,"payload": NonNullable<Json>,"result": Json | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"delivered_at"?: string | null,"device_id": string,"expires_at"?: string,"household_id": string,"id"?: string,"kind": string,"payload"?: NonNullable<Json>,"result"?: Json | null,"status"?: string
                  }
                  Update: {
                    "completed_at"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"delivered_at"?: string | null,"device_id"?: string,"expires_at"?: string,"household_id"?: string,"id"?: string,"kind"?: string,"payload"?: NonNullable<Json>,"result"?: Json | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_commands_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "device_commands_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "device_commands_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"device_pairings": {
                  Row: {
                    "claimed_at": string | null,"code_hash": string,"created_at": string,"created_by": string | null,"device_id": string | null,"device_name": string,"expires_at": string,"household_id": string,"id": string,"layout_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "claimed_at"?: string | null,"code_hash": string,"created_at"?: string,"created_by"?: string | null,"device_id"?: string | null,"device_name": string,"expires_at": string,"household_id": string,"id"?: string,"layout_id"?: string | null
                  }
                  Update: {
                    "claimed_at"?: string | null,"code_hash"?: string,"created_at"?: string,"created_by"?: string | null,"device_id"?: string | null,"device_name"?: string,"expires_at"?: string,"household_id"?: string,"id"?: string,"layout_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_pairings_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "device_pairings_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "device_pairings_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "device_pairings_layout_id_fkey"
      columns: ["layout_id"]
isOneToOne: false
      referencedRelation: "dashboard_layouts"
      referencedColumns: ["id"]
    }
                  ]
                },"device_policies": {
                  Row: {
                    "household_id": string,"policy": NonNullable<Json>,"updated_at": string,"updated_by_member": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"policy"?: NonNullable<Json>,"updated_at"?: string,"updated_by_member"?: string | null
                  }
                  Update: {
                    "household_id"?: string,"policy"?: NonNullable<Json>,"updated_at"?: string,"updated_by_member"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_policies_household_id_fkey"
      columns: ["household_id"]
isOneToOne: true
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "device_policies_updated_by_member_fkey"
      columns: ["updated_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"device_sync_log": {
                  Row: {
                    "client_action_id": string,"created_at": string,"device_id": string,"household_id": string,"kind": string,"result": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_action_id": string,"created_at"?: string,"device_id": string,"household_id": string,"kind": string,"result"?: string | null
                  }
                  Update: {
                    "client_action_id"?: string,"created_at"?: string,"device_id"?: string,"household_id"?: string,"kind"?: string,"result"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "device_sync_log_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "device_sync_log_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"devices": {
                  Row: {
                    "allow_dropin": boolean,"allow_profile_switching": boolean,"app_version": string | null,"audio_devices": NonNullable<Json>,"audio_mismatch_since": string | null,"audio_output": string | null,"auth_user_id": string | null,"battery_level": number | null,"brightness": number | null,"capabilities": NonNullable<Json>,"charging": boolean | null,"created_at": string,"created_by": string | null,"device_type": string,"household_id": string,"id": string,"intercom_enabled": boolean,"last_seen_at": string | null,"last_sync_at": string | null,"layout_id": string | null,"max_profile_role": Database["public"]['Enums']["member_role"],"model": string | null,"muted": boolean | null,"name": string,"os_name": string | null,"os_version": string | null,"platform": string | null,"policy": NonNullable<Json>,"refresh_requested_at": string | null,"reported_at": string | null,"revoked_at": string | null,"room": string | null,"settings": NonNullable<Json>,"updated_at": string,"user_agent": string | null,"volume_level": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allow_dropin"?: boolean,"allow_profile_switching"?: boolean,"app_version"?: string | null,"audio_devices"?: NonNullable<Json>,"audio_mismatch_since"?: string | null,"audio_output"?: string | null,"auth_user_id"?: string | null,"battery_level"?: number | null,"brightness"?: number | null,"capabilities"?: NonNullable<Json>,"charging"?: boolean | null,"created_at"?: string,"created_by"?: string | null,"device_type"?: string,"household_id": string,"id"?: string,"intercom_enabled"?: boolean,"last_seen_at"?: string | null,"last_sync_at"?: string | null,"layout_id"?: string | null,"max_profile_role"?: Database["public"]['Enums']["member_role"],"model"?: string | null,"muted"?: boolean | null,"name": string,"os_name"?: string | null,"os_version"?: string | null,"platform"?: string | null,"policy"?: NonNullable<Json>,"refresh_requested_at"?: string | null,"reported_at"?: string | null,"revoked_at"?: string | null,"room"?: string | null,"settings"?: NonNullable<Json>,"updated_at"?: string,"user_agent"?: string | null,"volume_level"?: number | null
                  }
                  Update: {
                    "allow_dropin"?: boolean,"allow_profile_switching"?: boolean,"app_version"?: string | null,"audio_devices"?: NonNullable<Json>,"audio_mismatch_since"?: string | null,"audio_output"?: string | null,"auth_user_id"?: string | null,"battery_level"?: number | null,"brightness"?: number | null,"capabilities"?: NonNullable<Json>,"charging"?: boolean | null,"created_at"?: string,"created_by"?: string | null,"device_type"?: string,"household_id"?: string,"id"?: string,"intercom_enabled"?: boolean,"last_seen_at"?: string | null,"last_sync_at"?: string | null,"layout_id"?: string | null,"max_profile_role"?: Database["public"]['Enums']["member_role"],"model"?: string | null,"muted"?: boolean | null,"name"?: string,"os_name"?: string | null,"os_version"?: string | null,"platform"?: string | null,"policy"?: NonNullable<Json>,"refresh_requested_at"?: string | null,"reported_at"?: string | null,"revoked_at"?: string | null,"room"?: string | null,"settings"?: NonNullable<Json>,"updated_at"?: string,"user_agent"?: string | null,"volume_level"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "devices_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "devices_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "devices_layout_id_fkey"
      columns: ["layout_id"]
isOneToOne: false
      referencedRelation: "dashboard_layouts"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "category": string,"created_at": string,"created_by_member": string | null,"expires_on": string | null,"file_name": string | null,"file_path": string | null,"household_id": string,"id": string,"item_name": string | null,"mime_type": string | null,"notes": string | null,"purchased_on": string | null,"remind_days_before": number,"size_bytes": number | null,"title": string,"updated_at": string,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string,"created_at"?: string,"created_by_member"?: string | null,"expires_on"?: string | null,"file_name"?: string | null,"file_path"?: string | null,"household_id": string,"id"?: string,"item_name"?: string | null,"mime_type"?: string | null,"notes"?: string | null,"purchased_on"?: string | null,"remind_days_before"?: number,"size_bytes"?: number | null,"title": string,"updated_at"?: string,"visibility"?: string
                  }
                  Update: {
                    "category"?: string,"created_at"?: string,"created_by_member"?: string | null,"expires_on"?: string | null,"file_name"?: string | null,"file_path"?: string | null,"household_id"?: string,"id"?: string,"item_name"?: string | null,"mime_type"?: string | null,"notes"?: string | null,"purchased_on"?: string | null,"remind_days_before"?: number,"size_bytes"?: number | null,"title"?: string,"updated_at"?: string,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"event_exceptions": {
                  Row: {
                    "cancelled": boolean,"created_at": string,"description": string | null,"ends_at": string | null,"event_id": string,"external_id": string | null,"household_id": string,"id": string,"location": string | null,"original_start": string,"starts_at": string | null,"title": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled"?: boolean,"created_at"?: string,"description"?: string | null,"ends_at"?: string | null,"event_id": string,"external_id"?: string | null,"household_id": string,"id"?: string,"location"?: string | null,"original_start": string,"starts_at"?: string | null,"title"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "cancelled"?: boolean,"created_at"?: string,"description"?: string | null,"ends_at"?: string | null,"event_id"?: string,"external_id"?: string | null,"household_id"?: string,"id"?: string,"location"?: string | null,"original_start"?: string,"starts_at"?: string | null,"title"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_exceptions_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "calendar_events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_exceptions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"event_members": {
                  Row: {
                    "event_id": string,"household_id": string,"member_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"household_id": string,"member_id": string
                  }
                  Update: {
                    "event_id"?: string,"household_id"?: string,"member_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_members_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "calendar_events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_members_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"event_reminders": {
                  Row: {
                    "event_id": string,"household_id": string,"id": string,"minutes_before": number
                  }
                  ComputedFields: never
                  Insert: {
                    "event_id": string,"household_id": string,"id"?: string,"minutes_before": number
                  }
                  Update: {
                    "event_id"?: string,"household_id"?: string,"id"?: string,"minutes_before"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_reminders_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "calendar_events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_reminders_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"guest_passes": {
                  Row: {
                    "created_at": string,"created_by_member": string | null,"expires_at": string,"household_id": string,"id": string,"include": NonNullable<Json>,"label": string,"last_used_at": string | null,"revoked_at": string | null,"token_hash": string,"use_count": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by_member"?: string | null,"expires_at": string,"household_id": string,"id"?: string,"include"?: NonNullable<Json>,"label": string,"last_used_at"?: string | null,"revoked_at"?: string | null,"token_hash": string,"use_count"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by_member"?: string | null,"expires_at"?: string,"household_id"?: string,"id"?: string,"include"?: NonNullable<Json>,"label"?: string,"last_used_at"?: string | null,"revoked_at"?: string | null,"token_hash"?: string,"use_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "guest_passes_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "guest_passes_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"house_info": {
                  Row: {
                    "bedtimes": NonNullable<Json>,"emergency_contacts": NonNullable<Json>,"household_id": string,"notes": string | null,"updated_at": string,"wifi_name": string | null,"wifi_password": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bedtimes"?: NonNullable<Json>,"emergency_contacts"?: NonNullable<Json>,"household_id": string,"notes"?: string | null,"updated_at"?: string,"wifi_name"?: string | null,"wifi_password"?: string | null
                  }
                  Update: {
                    "bedtimes"?: NonNullable<Json>,"emergency_contacts"?: NonNullable<Json>,"household_id"?: string,"notes"?: string | null,"updated_at"?: string,"wifi_name"?: string | null,"wifi_password"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "house_info_household_id_fkey"
      columns: ["household_id"]
isOneToOne: true
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"household_invitations": {
                  Row: {
                    "accepted_at": string | null,"accepted_by": string | null,"created_at": string,"created_by": string | null,"email": string | null,"expires_at": string,"household_id": string,"id": string,"member_id": string | null,"revoked_at": string | null,"role": Database["public"]['Enums']["member_role"],"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"expires_at": string,"household_id": string,"id"?: string,"member_id"?: string | null,"revoked_at"?: string | null,"role": Database["public"]['Enums']["member_role"],"token_hash": string
                  }
                  Update: {
                    "accepted_at"?: string | null,"accepted_by"?: string | null,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"expires_at"?: string,"household_id"?: string,"id"?: string,"member_id"?: string | null,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_invitations_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "household_invitations_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "household_invitations_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"households": {
                  Row: {
                    "address_line": string | null,"city": string | null,"country": string | null,"created_at": string,"id": string,"latitude": number | null,"locale": string,"longitude": number | null,"name": string,"onboarding_completed_at": string | null,"postal_code": string | null,"region": string | null,"settings": NonNullable<Json>,"timezone": string,"units": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address_line"?: string | null,"city"?: string | null,"country"?: string | null,"created_at"?: string,"id"?: string,"latitude"?: number | null,"locale"?: string,"longitude"?: number | null,"name": string,"onboarding_completed_at"?: string | null,"postal_code"?: string | null,"region"?: string | null,"settings"?: NonNullable<Json>,"timezone"?: string,"units"?: string,"updated_at"?: string
                  }
                  Update: {
                    "address_line"?: string | null,"city"?: string | null,"country"?: string | null,"created_at"?: string,"id"?: string,"latitude"?: number | null,"locale"?: string,"longitude"?: number | null,"name"?: string,"onboarding_completed_at"?: string | null,"postal_code"?: string | null,"region"?: string | null,"settings"?: NonNullable<Json>,"timezone"?: string,"units"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"integration_health": {
                  Row: {
                    "check_key": string,"checked_at": string,"corrective_action": string | null,"detail": string | null,"household_id": string | null,"id": number,"latency_ms": number | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "check_key": string,"checked_at"?: string,"corrective_action"?: string | null,"detail"?: string | null,"household_id"?: string | null,"id"?: never,"latency_ms"?: number | null,"status": string
                  }
                  Update: {
                    "check_key"?: string,"checked_at"?: string,"corrective_action"?: string | null,"detail"?: string | null,"household_id"?: string | null,"id"?: never,"latency_ms"?: number | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_health_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"integration_secrets": {
                  Row: {
                    "ciphertext": string,"integration_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ciphertext": string,"integration_id": string,"updated_at"?: string
                  }
                  Update: {
                    "ciphertext"?: string,"integration_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integration_secrets_integration_id_fkey"
      columns: ["integration_id"]
isOneToOne: true
      referencedRelation: "integrations"
      referencedColumns: ["id"]
    }
                  ]
                },"integrations": {
                  Row: {
                    "account_label": string | null,"config": NonNullable<Json>,"created_at": string,"display_name": string,"household_id": string,"id": string,"last_error": string | null,"last_error_at": string | null,"last_success_at": string | null,"member_id": string | null,"provider": string,"scopes": (string)[],"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "account_label"?: string | null,"config"?: NonNullable<Json>,"created_at"?: string,"display_name": string,"household_id": string,"id"?: string,"last_error"?: string | null,"last_error_at"?: string | null,"last_success_at"?: string | null,"member_id"?: string | null,"provider": string,"scopes"?: (string)[],"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "account_label"?: string | null,"config"?: NonNullable<Json>,"created_at"?: string,"display_name"?: string,"household_id"?: string,"id"?: string,"last_error"?: string | null,"last_error_at"?: string | null,"last_success_at"?: string | null,"member_id"?: string | null,"provider"?: string,"scopes"?: (string)[],"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "integrations_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "integrations_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"intercom_calls": {
                  Row: {
                    "answer": string | null,"answered_at": string | null,"callee_device_id": string,"caller_device_id": string | null,"caller_member_id": string | null,"caller_user_id": string,"created_at": string,"ended_at": string | null,"household_id": string,"id": string,"mode": string,"offer": string | null,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "answer"?: string | null,"answered_at"?: string | null,"callee_device_id": string,"caller_device_id"?: string | null,"caller_member_id"?: string | null,"caller_user_id": string,"created_at"?: string,"ended_at"?: string | null,"household_id": string,"id"?: string,"mode"?: string,"offer"?: string | null,"status"?: string
                  }
                  Update: {
                    "answer"?: string | null,"answered_at"?: string | null,"callee_device_id"?: string,"caller_device_id"?: string | null,"caller_member_id"?: string | null,"caller_user_id"?: string,"created_at"?: string,"ended_at"?: string | null,"household_id"?: string,"id"?: string,"mode"?: string,"offer"?: string | null,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "intercom_calls_callee_device_id_fkey"
      columns: ["callee_device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intercom_calls_caller_device_id_fkey"
      columns: ["caller_device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intercom_calls_caller_member_id_fkey"
      columns: ["caller_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intercom_calls_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"intercom_messages": {
                  Row: {
                    "body": string,"created_at": string,"expires_at": string,"household_id": string,"id": string,"priority": string,"sender_device_id": string | null,"sender_member_id": string | null,"speak": boolean,"target_all": boolean,"target_device_ids": (string)[],"target_member_ids": (string)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"expires_at"?: string,"household_id": string,"id"?: string,"priority"?: string,"sender_device_id"?: string | null,"sender_member_id"?: string | null,"speak"?: boolean,"target_all"?: boolean,"target_device_ids"?: (string)[],"target_member_ids"?: (string)[]
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"expires_at"?: string,"household_id"?: string,"id"?: string,"priority"?: string,"sender_device_id"?: string | null,"sender_member_id"?: string | null,"speak"?: boolean,"target_all"?: boolean,"target_device_ids"?: (string)[],"target_member_ids"?: (string)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "intercom_messages_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intercom_messages_sender_device_id_fkey"
      columns: ["sender_device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intercom_messages_sender_member_id_fkey"
      columns: ["sender_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"intercom_replies": {
                  Row: {
                    "created_at": string,"device_id": string | null,"household_id": string,"id": string,"member_id": string | null,"message_id": string,"reply": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"device_id"?: string | null,"household_id": string,"id"?: string,"member_id"?: string | null,"message_id": string,"reply": string
                  }
                  Update: {
                    "created_at"?: string,"device_id"?: string | null,"household_id"?: string,"id"?: string,"member_id"?: string | null,"message_id"?: string,"reply"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "intercom_replies_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intercom_replies_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intercom_replies_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "intercom_replies_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "intercom_messages"
      referencedColumns: ["id"]
    }
                  ]
                },"job_schedules": {
                  Row: {
                    "created_at": string,"enabled": boolean,"household_id": string | null,"id": string,"interval_seconds": number,"kind": string,"last_enqueued_at": string | null,"next_run_at": string,"payload": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"enabled"?: boolean,"household_id"?: string | null,"id"?: string,"interval_seconds": number,"kind": string,"last_enqueued_at"?: string | null,"next_run_at"?: string,"payload"?: NonNullable<Json>
                  }
                  Update: {
                    "created_at"?: string,"enabled"?: boolean,"household_id"?: string | null,"id"?: string,"interval_seconds"?: number,"kind"?: string,"last_enqueued_at"?: string | null,"next_run_at"?: string,"payload"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_schedules_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "attempts": number,"created_at": string,"finished_at": string | null,"household_id": string | null,"id": number,"idempotency_key": string | null,"kind": string,"last_error": string | null,"locked_by": string | null,"locked_until": string | null,"max_attempts": number,"payload": NonNullable<Json>,"run_at": string,"status": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"created_at"?: string,"finished_at"?: string | null,"household_id"?: string | null,"id"?: never,"idempotency_key"?: string | null,"kind": string,"last_error"?: string | null,"locked_by"?: string | null,"locked_until"?: string | null,"max_attempts"?: number,"payload"?: NonNullable<Json>,"run_at"?: string,"status"?: string,"updated_at"?: string
                  }
                  Update: {
                    "attempts"?: number,"created_at"?: string,"finished_at"?: string | null,"household_id"?: string | null,"id"?: never,"idempotency_key"?: string | null,"kind"?: string,"last_error"?: string | null,"locked_by"?: string | null,"locked_until"?: string | null,"max_attempts"?: number,"payload"?: NonNullable<Json>,"run_at"?: string,"status"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "jobs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"list_items": {
                  Row: {
                    "assignee_member_id": string | null,"category": string | null,"created_at": string,"created_by_member": string | null,"done_at": string | null,"done_by_member": string | null,"due_date": string | null,"household_id": string,"id": string,"list_id": string,"notes": string | null,"position": number,"quantity": string | null,"source": string | null,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "assignee_member_id"?: string | null,"category"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"done_at"?: string | null,"done_by_member"?: string | null,"due_date"?: string | null,"household_id": string,"id"?: string,"list_id": string,"notes"?: string | null,"position"?: number,"quantity"?: string | null,"source"?: string | null,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "assignee_member_id"?: string | null,"category"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"done_at"?: string | null,"done_by_member"?: string | null,"due_date"?: string | null,"household_id"?: string,"id"?: string,"list_id"?: string,"notes"?: string | null,"position"?: number,"quantity"?: string | null,"source"?: string | null,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "list_items_assignee_member_id_fkey"
      columns: ["assignee_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_items_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_items_done_by_member_fkey"
      columns: ["done_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "list_items_list_id_fkey"
      columns: ["list_id"]
isOneToOne: false
      referencedRelation: "lists"
      referencedColumns: ["id"]
    }
                  ]
                },"lists": {
                  Row: {
                    "archived_at": string | null,"color": string | null,"created_at": string,"created_by_member": string | null,"household_id": string,"id": string,"kind": string,"name": string,"owner_member_id": string | null,"position": number,"updated_at": string,"visibility": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"household_id": string,"id"?: string,"kind"?: string,"name": string,"owner_member_id"?: string | null,"position"?: number,"updated_at"?: string,"visibility"?: string
                  }
                  Update: {
                    "archived_at"?: string | null,"color"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"household_id"?: string,"id"?: string,"kind"?: string,"name"?: string,"owner_member_id"?: string | null,"position"?: number,"updated_at"?: string,"visibility"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "lists_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lists_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "lists_owner_member_id_fkey"
      columns: ["owner_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_logs": {
                  Row: {
                    "cost_cents": number | null,"created_at": string,"done_by_member": string | null,"done_on": string,"household_id": string,"id": string,"notes": string | null,"task_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cost_cents"?: number | null,"created_at"?: string,"done_by_member"?: string | null,"done_on": string,"household_id": string,"id"?: string,"notes"?: string | null,"task_id": string
                  }
                  Update: {
                    "cost_cents"?: number | null,"created_at"?: string,"done_by_member"?: string | null,"done_on"?: string,"household_id"?: string,"id"?: string,"notes"?: string | null,"task_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_logs_done_by_member_fkey"
      columns: ["done_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_logs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_logs_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "maintenance_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"maintenance_tasks": {
                  Row: {
                    "active": boolean,"area": string | null,"assignee_member_id": string | null,"created_at": string,"created_by_member": string | null,"household_id": string,"id": string,"interval_days": number | null,"next_due": string,"notes": string | null,"remind_days_before": number,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"area"?: string | null,"assignee_member_id"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"household_id": string,"id"?: string,"interval_days"?: number | null,"next_due": string,"notes"?: string | null,"remind_days_before"?: number,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"area"?: string | null,"assignee_member_id"?: string | null,"created_at"?: string,"created_by_member"?: string | null,"household_id"?: string,"id"?: string,"interval_days"?: number | null,"next_due"?: string,"notes"?: string | null,"remind_days_before"?: number,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "maintenance_tasks_assignee_member_id_fkey"
      columns: ["assignee_member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_tasks_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "maintenance_tasks_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"meal_plan_entries": {
                  Row: {
                    "created_at": string,"created_by_member": string | null,"date": string,"household_id": string,"id": string,"notes": string | null,"recipe_id": string | null,"slot": string,"title": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by_member"?: string | null,"date": string,"household_id": string,"id"?: string,"notes"?: string | null,"recipe_id"?: string | null,"slot"?: string,"title"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by_member"?: string | null,"date"?: string,"household_id"?: string,"id"?: string,"notes"?: string | null,"recipe_id"?: string | null,"slot"?: string,"title"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "meal_plan_entries_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meal_plan_entries_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "meal_plan_entries_recipe_id_fkey"
      columns: ["recipe_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id"]
    }
                  ]
                },"member_permissions": {
                  Row: {
                    "action": string,"allowed": boolean,"household_id": string,"member_id": string,"module": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"allowed": boolean,"household_id": string,"member_id": string,"module": string,"updated_at"?: string
                  }
                  Update: {
                    "action"?: string,"allowed"?: boolean,"household_id"?: string,"member_id"?: string,"module"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_permissions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "member_permissions_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"member_pins": {
                  Row: {
                    "failed_attempts": number,"locked_until": string | null,"member_id": string,"pin_hash": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "failed_attempts"?: number,"locked_until"?: string | null,"member_id": string,"pin_hash": string,"updated_at"?: string
                  }
                  Update: {
                    "failed_attempts"?: number,"locked_until"?: string | null,"member_id"?: string,"pin_hash"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_pins_member_id_fkey"
      columns: ["member_id"]
isOneToOne: true
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"members": {
                  Row: {
                    "accessibility": NonNullable<Json>,"allergies": (string)[],"avatar_emoji": string | null,"birthday": string | null,"color": string,"created_at": string,"dietary_preferences": (string)[],"display_name": string,"household_id": string,"id": string,"interests": (string)[],"is_active": boolean,"kind": Database["public"]['Enums']["member_kind"],"notes": string | null,"notification_prefs": NonNullable<Json>,"photo_path": string | null,"role": Database["public"]['Enums']["member_role"],"simple_view": boolean | null,"sort_order": number,"species": string | null,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accessibility"?: NonNullable<Json>,"allergies"?: (string)[],"avatar_emoji"?: string | null,"birthday"?: string | null,"color"?: string,"created_at"?: string,"dietary_preferences"?: (string)[],"display_name": string,"household_id": string,"id"?: string,"interests"?: (string)[],"is_active"?: boolean,"kind"?: Database["public"]['Enums']["member_kind"],"notes"?: string | null,"notification_prefs"?: NonNullable<Json>,"photo_path"?: string | null,"role": Database["public"]['Enums']["member_role"],"simple_view"?: boolean | null,"sort_order"?: number,"species"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "accessibility"?: NonNullable<Json>,"allergies"?: (string)[],"avatar_emoji"?: string | null,"birthday"?: string | null,"color"?: string,"created_at"?: string,"dietary_preferences"?: (string)[],"display_name"?: string,"household_id"?: string,"id"?: string,"interests"?: (string)[],"is_active"?: boolean,"kind"?: Database["public"]['Enums']["member_kind"],"notes"?: string | null,"notification_prefs"?: NonNullable<Json>,"photo_path"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"simple_view"?: boolean | null,"sort_order"?: number,"species"?: string | null,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_deliveries": {
                  Row: {
                    "attempts": number,"channel": string,"created_at": string,"delivered_at": string | null,"household_id": string,"id": string,"last_error": string | null,"notification_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"channel": string,"created_at"?: string,"delivered_at"?: string | null,"household_id": string,"id"?: string,"last_error"?: string | null,"notification_id": string,"status"?: string
                  }
                  Update: {
                    "attempts"?: number,"channel"?: string,"created_at"?: string,"delivered_at"?: string | null,"household_id"?: string,"id"?: string,"last_error"?: string | null,"notification_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_deliveries_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_deliveries_notification_id_fkey"
      columns: ["notification_id"]
isOneToOne: false
      referencedRelation: "notifications"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "body": string | null,"category": string,"created_at": string,"dedupe_key": string | null,"expires_at": string | null,"household_id": string,"id": string,"link": string | null,"member_id": string | null,"priority": string,"read_at": string | null,"sensitive": boolean,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body"?: string | null,"category": string,"created_at"?: string,"dedupe_key"?: string | null,"expires_at"?: string | null,"household_id": string,"id"?: string,"link"?: string | null,"member_id"?: string | null,"priority"?: string,"read_at"?: string | null,"sensitive"?: boolean,"title": string
                  }
                  Update: {
                    "body"?: string | null,"category"?: string,"created_at"?: string,"dedupe_key"?: string | null,"expires_at"?: string | null,"household_id"?: string,"id"?: string,"link"?: string | null,"member_id"?: string | null,"priority"?: string,"read_at"?: string | null,"sensitive"?: boolean,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"oauth_states": {
                  Row: {
                    "code_verifier_ciphertext": string,"created_at": string,"expires_at": string,"household_id": string,"member_id": string,"provider": string,"state_hash": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code_verifier_ciphertext": string,"created_at"?: string,"expires_at": string,"household_id": string,"member_id": string,"provider": string,"state_hash": string,"user_id": string
                  }
                  Update: {
                    "code_verifier_ciphertext"?: string,"created_at"?: string,"expires_at"?: string,"household_id"?: string,"member_id"?: string,"provider"?: string,"state_hash"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "oauth_states_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "oauth_states_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"pantry_items": {
                  Row: {
                    "category": string | null,"created_at": string,"household_id": string,"id": string,"location": string,"low": boolean,"name": string,"quantity": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"created_at"?: string,"household_id": string,"id"?: string,"location"?: string,"low"?: boolean,"name": string,"quantity"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "category"?: string | null,"created_at"?: string,"household_id"?: string,"id"?: string,"location"?: string,"low"?: boolean,"name"?: string,"quantity"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "pantry_items_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"photos": {
                  Row: {
                    "caption": string | null,"created_at": string,"file_path": string,"household_id": string,"id": string,"mime_type": string,"on_frame": boolean,"size_bytes": number,"uploaded_by_member": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "caption"?: string | null,"created_at"?: string,"file_path": string,"household_id": string,"id"?: string,"mime_type": string,"on_frame"?: boolean,"size_bytes": number,"uploaded_by_member"?: string | null
                  }
                  Update: {
                    "caption"?: string | null,"created_at"?: string,"file_path"?: string,"household_id"?: string,"id"?: string,"mime_type"?: string,"on_frame"?: boolean,"size_bytes"?: number,"uploaded_by_member"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "photos_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "photos_uploaded_by_member_fkey"
      columns: ["uploaded_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"point_adjustments": {
                  Row: {
                    "created_at": string,"created_by_member": string | null,"household_id": string,"id": string,"kind": string,"member_id": string,"points": number,"reason": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by_member"?: string | null,"household_id": string,"id"?: string,"kind": string,"member_id": string,"points": number,"reason"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by_member"?: string | null,"household_id"?: string,"id"?: string,"kind"?: string,"member_id"?: string,"points"?: number,"reason"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "point_adjustments_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "point_adjustments_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "point_adjustments_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"profile_sessions": {
                  Row: {
                    "created_at": string,"device_id": string,"ended_at": string | null,"expires_at": string,"id": string,"member_id": string,"token_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"device_id": string,"ended_at"?: string | null,"expires_at": string,"id"?: string,"member_id": string,"token_hash": string
                  }
                  Update: {
                    "created_at"?: string,"device_id"?: string,"ended_at"?: string | null,"expires_at"?: string,"id"?: string,"member_id"?: string,"token_hash"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profile_sessions_device_id_fkey"
      columns: ["device_id"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "profile_sessions_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"categories": (string)[],"created_at": string,"disabled_at": string | null,"endpoint": string,"failure_count": number,"household_id": string,"id": string,"last_success_at": string | null,"member_id": string,"p256dh": string,"user_agent": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"categories"?: (string)[],"created_at"?: string,"disabled_at"?: string | null,"endpoint": string,"failure_count"?: number,"household_id": string,"id"?: string,"last_success_at"?: string | null,"member_id": string,"p256dh": string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Update: {
                    "auth"?: string,"categories"?: (string)[],"created_at"?: string,"disabled_at"?: string | null,"endpoint"?: string,"failure_count"?: number,"household_id"?: string,"id"?: string,"last_success_at"?: string | null,"member_id"?: string,"p256dh"?: string,"user_agent"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "push_subscriptions_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"recipe_ingredients": {
                  Row: {
                    "category": string | null,"household_id": string,"id": string,"name": string,"position": number,"quantity": string | null,"recipe_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "category"?: string | null,"household_id": string,"id"?: string,"name": string,"position"?: number,"quantity"?: string | null,"recipe_id": string
                  }
                  Update: {
                    "category"?: string | null,"household_id"?: string,"id"?: string,"name"?: string,"position"?: number,"quantity"?: string | null,"recipe_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipe_ingredients_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipe_ingredients_recipe_id_fkey"
      columns: ["recipe_id"]
isOneToOne: false
      referencedRelation: "recipes"
      referencedColumns: ["id"]
    }
                  ]
                },"recipes": {
                  Row: {
                    "created_at": string,"created_by_member": string | null,"household_id": string,"id": string,"notes": string | null,"servings": number | null,"source_url": string | null,"tags": (string)[],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by_member"?: string | null,"household_id": string,"id"?: string,"notes"?: string | null,"servings"?: number | null,"source_url"?: string | null,"tags"?: (string)[],"title": string,"updated_at"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by_member"?: string | null,"household_id"?: string,"id"?: string,"notes"?: string | null,"servings"?: number | null,"source_url"?: string | null,"tags"?: (string)[],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "recipes_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recipes_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"reward_redemptions": {
                  Row: {
                    "cost": number,"household_id": string,"id": string,"member_id": string,"requested_at": string,"reviewed_at": string | null,"reviewed_by_member": string | null,"reward_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "cost": number,"household_id": string,"id"?: string,"member_id": string,"requested_at"?: string,"reviewed_at"?: string | null,"reviewed_by_member"?: string | null,"reward_id": string,"status": string
                  }
                  Update: {
                    "cost"?: number,"household_id"?: string,"id"?: string,"member_id"?: string,"requested_at"?: string,"reviewed_at"?: string | null,"reviewed_by_member"?: string | null,"reward_id"?: string,"status"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reward_redemptions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reward_redemptions_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reward_redemptions_reviewed_by_member_fkey"
      columns: ["reviewed_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reward_redemptions_reward_id_fkey"
      columns: ["reward_id"]
isOneToOne: false
      referencedRelation: "rewards"
      referencedColumns: ["id"]
    }
                  ]
                },"rewards": {
                  Row: {
                    "active": boolean,"cost": number,"created_at": string,"emoji": string | null,"household_id": string,"id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"cost": number,"created_at"?: string,"emoji"?: string | null,"household_id": string,"id"?: string,"title": string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"cost"?: number,"created_at"?: string,"emoji"?: string | null,"household_id"?: string,"id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "rewards_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"role_permissions": {
                  Row: {
                    "action": string,"allowed": boolean,"household_id": string,"module": string,"role": Database["public"]['Enums']["member_role"],"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"allowed": boolean,"household_id": string,"module": string,"role": Database["public"]['Enums']["member_role"],"updated_at"?: string
                  }
                  Update: {
                    "action"?: string,"allowed"?: boolean,"household_id"?: string,"module"?: string,"role"?: Database["public"]['Enums']["member_role"],"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "role_permissions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"routine_completions": {
                  Row: {
                    "completed_at": string,"date": string,"household_id": string,"id": string,"member_id": string,"points": number,"routine_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "completed_at"?: string,"date": string,"household_id": string,"id"?: string,"member_id": string,"points": number,"routine_id": string
                  }
                  Update: {
                    "completed_at"?: string,"date"?: string,"household_id"?: string,"id"?: string,"member_id"?: string,"points"?: number,"routine_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "routine_completions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routine_completions_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routine_completions_routine_id_fkey"
      columns: ["routine_id"]
isOneToOne: false
      referencedRelation: "routines"
      referencedColumns: ["id"]
    }
                  ]
                },"routine_step_checks": {
                  Row: {
                    "checked_at": string,"date": string,"household_id": string,"id": string,"marked_by_device": string | null,"marked_by_member": string | null,"routine_id": string,"step_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_at"?: string,"date": string,"household_id": string,"id"?: string,"marked_by_device"?: string | null,"marked_by_member"?: string | null,"routine_id": string,"step_id": string
                  }
                  Update: {
                    "checked_at"?: string,"date"?: string,"household_id"?: string,"id"?: string,"marked_by_device"?: string | null,"marked_by_member"?: string | null,"routine_id"?: string,"step_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "routine_step_checks_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routine_step_checks_marked_by_device_fkey"
      columns: ["marked_by_device"]
isOneToOne: false
      referencedRelation: "devices"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routine_step_checks_marked_by_member_fkey"
      columns: ["marked_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routine_step_checks_routine_id_fkey"
      columns: ["routine_id"]
isOneToOne: false
      referencedRelation: "routines"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routine_step_checks_step_id_fkey"
      columns: ["step_id"]
isOneToOne: false
      referencedRelation: "routine_steps"
      referencedColumns: ["id"]
    }
                  ]
                },"routine_steps": {
                  Row: {
                    "emoji": string | null,"household_id": string,"id": string,"position": number,"routine_id": string,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "emoji"?: string | null,"household_id": string,"id"?: string,"position"?: number,"routine_id": string,"title": string
                  }
                  Update: {
                    "emoji"?: string | null,"household_id"?: string,"id"?: string,"position"?: number,"routine_id"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "routine_steps_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routine_steps_routine_id_fkey"
      columns: ["routine_id"]
isOneToOne: false
      referencedRelation: "routines"
      referencedColumns: ["id"]
    }
                  ]
                },"routines": {
                  Row: {
                    "active": boolean,"bonus_points": number,"created_at": string,"created_by_member": string | null,"emoji": string | null,"household_id": string,"id": string,"member_id": string,"position": number,"time_of_day": string,"title": string,"updated_at": string,"weekdays": (number)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"bonus_points"?: number,"created_at"?: string,"created_by_member"?: string | null,"emoji"?: string | null,"household_id": string,"id"?: string,"member_id": string,"position"?: number,"time_of_day"?: string,"title": string,"updated_at"?: string,"weekdays"?: (number)[]
                  }
                  Update: {
                    "active"?: boolean,"bonus_points"?: number,"created_at"?: string,"created_by_member"?: string | null,"emoji"?: string | null,"household_id"?: string,"id"?: string,"member_id"?: string,"position"?: number,"time_of_day"?: string,"title"?: string,"updated_at"?: string,"weekdays"?: (number)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "routines_created_by_member_fkey"
      columns: ["created_by_member"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routines_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "routines_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"smart_entities": {
                  Row: {
                    "adults_only": boolean,"created_at": string,"domain": string | null,"entity_id": string,"household_id": string,"id": string,"integration_id": string,"last_attributes": NonNullable<Json>,"last_state": string | null,"name": string,"position": number,"room": string | null,"state_updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "adults_only"?: boolean,"created_at"?: string,"domain"?: never,"entity_id": string,"household_id": string,"id"?: string,"integration_id": string,"last_attributes"?: NonNullable<Json>,"last_state"?: string | null,"name": string,"position"?: number,"room"?: string | null,"state_updated_at"?: string | null
                  }
                  Update: {
                    "adults_only"?: boolean,"created_at"?: string,"domain"?: never,"entity_id"?: string,"household_id"?: string,"id"?: string,"integration_id"?: string,"last_attributes"?: NonNullable<Json>,"last_state"?: string | null,"name"?: string,"position"?: number,"room"?: string | null,"state_updated_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "smart_entities_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "smart_entities_integration_id_fkey"
      columns: ["integration_id"]
isOneToOne: false
      referencedRelation: "integrations"
      referencedColumns: ["id"]
    }
                  ]
                },"weather_cache": {
                  Row: {
                    "fetched_at": string,"household_id": string,"latitude": number,"longitude": number,"payload": NonNullable<Json>,"provider": string
                  }
                  ComputedFields: never
                  Insert: {
                    "fetched_at"?: string,"household_id": string,"latitude": number,"longitude": number,"payload": NonNullable<Json>,"provider": string
                  }
                  Update: {
                    "fetched_at"?: string,"household_id"?: string,"latitude"?: number,"longitude"?: number,"payload"?: NonNullable<Json>,"provider"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "weather_cache_household_id_fkey"
      columns: ["household_id"]
isOneToOne: true
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_display_name"?: string,"p_token": string }; Returns: string
                           },
"ack_announcement":
{ Args: { "p_delivery_id": string,"p_detail"?: string,"p_status": string }; Returns: undefined
                           },
"ack_device_command":
{ Args: { "p_command_id": string,"p_result"?: Json,"p_status": string }; Returns: undefined
                           },
"add_meal_plan_to_list":
{ Args: { "p_from": string,"p_household_id": string,"p_list_id": string,"p_to": string }; Returns: number
                           },
"add_to_grocery_list":
{ Args: { "p_household_id": string,"p_list_id": string,"p_mark_low"?: boolean,"p_names": (string)[] }; Returns: number
                           },
"adjust_points":
{ Args: { "p_member_id": string,"p_points": number,"p_reason": string }; Returns: undefined
                           },
"alexa_add_list_item":
{ Args: { "p_item": string,"p_list_name": string,"p_member_id": string }; Returns: string
                           },
"alexa_announce":
{ Args: { "p_member_id": string,"p_room": string,"p_text": string }; Returns: number
                           },
"alexa_chores":
{ Args: { "p_member_id": string }; Returns: {
              "chore_id": string,"done": boolean,"title": string
            }[]
                           },
"alexa_complete_chore":
{ Args: { "p_member_id": string,"p_name": string }; Returns: {
              "status": string,"title": string
            }[]
                           },
"alexa_list_items":
{ Args: { "p_list_name": string,"p_member_id": string }; Returns: {
              "items": (string)[],"list_name": string
            }[]
                           },
"alexa_meals":
{ Args: { "p_date": string,"p_member_id": string }; Returns: {
              "slot": string,"title": string
            }[]
                           },
"answer_intercom_call":
{ Args: { "p_answer": string,"p_call_id": string }; Returns: undefined
                           },
"assistant_add_tokens":
{ Args: { "p_day": string,"p_household_id": string,"p_in": number,"p_out": number }; Returns: undefined
                           },
"assistant_take_request":
{ Args: { "p_day": string,"p_household_id": string,"p_limit": number }; Returns: boolean
                           },
"busy_blocks":
{ Args: { "p_from": string,"p_household_id": string,"p_to": string }; Returns: {
              "all_day": boolean,"cancelled_starts": (string)[],"end_date": string,"ends_at": string,"event_id": string,"member_ids": (string)[],"rrule": string,"start_date": string,"starts_at": string,"timezone": string
            }[]
                           },
"cancel_announcement":
{ Args: { "p_id": string }; Returns: undefined
                           },
"check_routine_step":
{ Args: { "p_checked"?: boolean,"p_step_id": string }; Returns: boolean
                           },
"chore_points":
{ Args: { "p_household_id": string }; Returns: {
              "balance": number,"earned": number,"member_id": string,"spent": number
            }[]
                           },
"chore_streaks":
{ Args: { "p_household_id": string }; Returns: {
              "best_streak": number,"current_streak": number,"member_id": string
            }[]
                           },
"claim_device_pairing":
{ Args: { "p_auth_user_id": string,"p_code": string,"p_user_agent"?: string }; Returns: string
                           },
"claim_jobs":
{ Args: { "p_kinds"?: (string)[],"p_lease_seconds"?: number,"p_limit"?: number,"p_worker": string }; Returns: {
              "attempts": number,
"created_at": string,
"finished_at": string | null,
"household_id": string | null,
"id": number,
"idempotency_key": string | null,
"kind": string,
"last_error": string | null,
"locked_by": string | null,
"locked_until": string | null,
"max_attempts": number,
"payload": NonNullable<Json>,
"run_at": string,
"status": string,
"updated_at": string
            }[]
                          SetofOptions: {
        from: "*"
        to: "jobs"
        isOneToOne: false
        isSetofReturn: true
      } },
"claim_sync_action":
{ Args: { "p_client_action_id": string,"p_kind": string }; Returns: boolean
                           },
"complete_chore":
{ Args: { "p_chore_id": string,"p_date"?: string,"p_member_id"?: string }; Returns: string
                           },
"complete_job":
{ Args: { "p_job_id": number,"p_worker": string }; Returns: boolean
                           },
"complete_maintenance":
{ Args: { "p_cost_cents"?: number,"p_done_on"?: string,"p_notes"?: string,"p_task_id": string }; Returns: string
                           },
"complete_onboarding":
{ Args: { "p_household_id": string }; Returns: undefined
                           },
"convert_points":
{ Args: { "p_kind": string,"p_member_id": string,"p_points": number }; Returns: number
                           },
"create_device_pairing":
{ Args: { "p_device_name": string,"p_household_id": string,"p_layout_id"?: string }; Returns: {
              "code": string,"expires_at": string
            }[]
                           },
"create_guest_pass":
{ Args: { "p_hours": number,"p_household_id": string,"p_include": Json,"p_label": string,"p_token_hash": string }; Returns: string
                           },
"create_household":
{ Args: { "p_name": string,"p_owner_color"?: string,"p_owner_name": string,"p_timezone": string }; Returns: string
                           },
"create_invitation":
{ Args: { "p_email"?: string,"p_household_id": string,"p_member_id"?: string,"p_role": Database["public"]['Enums']["member_role"] }; Returns: {
              "expires_at": string,"token": string
            }[]
                           },
"device_heartbeat":
{ Args: { "p_app_version": string,"p_user_agent": string }; Returns: {
              "device_id": string,"refresh_requested_at": string,"revoked": boolean
            }[]
                           },
"device_report":
{ Args: { "p_state": Json }; Returns: {
              "device_id": string,"household_id": string,"policy": Json,"refresh_requested_at": string,"revoked": boolean
            }[]
                           },
"device_report_audio":
{ Args: { "p_mismatch": boolean }; Returns: undefined
                           },
"dispatch_announcement":
{ Args: { "p_id": string }; Returns: number
                           },
"end_intercom_call":
{ Args: { "p_call_id": string,"p_status"?: string }; Returns: undefined
                           },
"end_profile_session":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"enqueue_due_schedules":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"fail_job":
{ Args: { "p_error": string,"p_job_id": number,"p_retryable"?: boolean,"p_worker": string }; Returns: string
                           },
"finish_sync_action":
{ Args: { "p_client_action_id": string,"p_result": string }; Returns: undefined
                           },
"guest_pass_view":
{ Args: { "p_token_hash": string }; Returns: Json
                           },
"intercom_rooms":
{ Args: { "p_household_id": string }; Returns: {
              "allow_dropin": boolean,"id": string,"last_seen_at": string,"name": string,"online": boolean,"room": string
            }[]
                           },
"invitation_preview":
{ Args: { "p_token": string }; Returns: {
              "expires_at": string,"household_name": string,"profile_name": string,"role": Database["public"]['Enums']["member_role"]
            }[]
                           },
"members_with_pin":
{ Args: { "p_household_id": string }; Returns: string[]
                           },
"my_context":
{ Args: Record<PropertyKey, never>; Returns: {
              "device_id": string,"household_id": string,"household_name": string,"member_id": string,"onboarding_completed": boolean,"role": Database["public"]['Enums']["member_role"]
            }[]
                           },
"my_permissions":
{ Args: { "p_household_id": string }; Returns: {
              "action": string,"allowed": boolean,"module": string
            }[]
                           },
"pairing_code_valid":
{ Args: { "p_code": string }; Returns: boolean
                           },
"record_allowance":
{ Args: { "p_amount": number,"p_kind": string,"p_member_id": string,"p_note": string }; Returns: undefined
                           },
"reply_intercom_message":
{ Args: { "p_message_id": string,"p_reply": string }; Returns: undefined
                           },
"request_reward":
{ Args: { "p_member_id"?: string,"p_reward_id": string }; Returns: string
                           },
"requeue_dead_job":
{ Args: { "p_job_id": number }; Returns: undefined
                           },
"review_chore_completion":
{ Args: { "p_approve": boolean,"p_completion_id": string }; Returns: undefined
                           },
"review_reward_redemption":
{ Args: { "p_approve": boolean,"p_redemption_id": string }; Returns: undefined
                           },
"revoke_alexa_link":
{ Args: { "p_link_id": string }; Returns: undefined
                           },
"revoke_device":
{ Args: { "p_device_id": string }; Returns: string
                           },
"revoke_guest_pass":
{ Args: { "p_id": string }; Returns: undefined
                           },
"revoke_invitation":
{ Args: { "p_invitation_id": string }; Returns: undefined
                           },
"run_audio_watch":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"run_document_reminders":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"run_maintenance_reminders":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"save_push_subscription":
{ Args: { "p_auth": string,"p_endpoint": string,"p_household_id": string,"p_p256dh": string,"p_user_agent": string }; Returns: string
                           },
"send_device_command":
{ Args: { "p_device_ids": (string)[],"p_kind": string,"p_payload"?: Json }; Returns: number
                           },
"send_intercom_message":
{ Args: { "p_body": string,"p_device_ids": (string)[],"p_household_id": string,"p_member_ids": (string)[],"p_priority"?: string,"p_speak"?: boolean,"p_target_all": boolean }; Returns: string
                           },
"send_spoken_announcement":
{ Args: { "p_chime"?: boolean,"p_dedupe_key"?: string,"p_device_ids"?: (string)[],"p_household_id": string,"p_priority"?: string,"p_rate"?: number,"p_rooms"?: (string)[],"p_scheduled_for"?: string,"p_target_all"?: boolean,"p_text": string,"p_voice"?: string,"p_volume"?: number }; Returns: string
                           },
"send_test_notification":
{ Args: { "p_household_id": string }; Returns: string
                           },
"set_event_members":
{ Args: { "p_event_id": string,"p_member_ids": (string)[] }; Returns: undefined
                           },
"set_member_pin":
{ Args: { "p_member_id": string,"p_pin": string }; Returns: undefined
                           },
"start_intercom_call":
{ Args: { "p_device_id": string,"p_mode": string,"p_offer": string }; Returns: string
                           },
"start_profile_session":
{ Args: { "p_member_id": string,"p_pin"?: string }; Returns: {
              "expires_at": string,"member_role": Database["public"]['Enums']["member_role"],"token": string
            }[]
                           },
"touch_profile_session":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"transfer_ownership":
{ Args: { "p_household_id": string,"p_new_owner_member_id": string }; Returns: undefined
                           },
"undo_chore_completion":
{ Args: { "p_completion_id": string }; Returns: undefined
                           }
          }
          Enums: {
            "member_kind": "person"|"pet","member_role": "owner"|"admin"|"adult"|"teen"|"child"|"guest"|"display"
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
            "member_kind": ["person", "pet"],"member_role": ["owner", "admin", "adult", "teen", "child", "guest", "display"]
          }
        }
} as const
