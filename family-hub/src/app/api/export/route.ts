import { NextResponse } from "next/server";
import { getContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";

/**
 * Full household export (JSON) for owners/administrators — portability and
 * migration to another host. Runs as the caller (RLS applies). Secrets (OAuth
 * tokens, feed URLs, PIN hashes, pairing codes, session tokens) are never included.
 * Private calendars/events of other members are excluded by RLS by design.
 */
export async function GET() {
  const ctx = await getContext();
  if (!ctx?.member || ctx.isDevice || !ctx.can("settings", "manage")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const supabase = await createUserClient();
  const hh = ctx.household.id;
  const q = async (table: string, select = "*") => {
    const { data, error } = await supabase.from(table as never).select(select).eq("household_id", hh).limit(100_000);
    if (error) throw new Error(`${table}: ${error.message}`);
    return data ?? [];
  };
  try {
    const [members, calendars, events, exceptions, eventMembers, reminders, layouts, widgets, devices, integrations, rolePermissions, memberPermissions, notifications, intercomMessages, intercomReplies, intercomCalls, lists, listItems, chores, choreCompletions, rewards, rewardRedemptions, recipes, recipeIngredients, mealPlan, routines, routineSteps, routineChecks, routineCompletions, maintenanceTasks, maintenanceLogs, pantryItems, houseInfo, pointAdjustments, allowanceSettings, allowanceLedger, smartEntities, documents, photos, assistantConversations, assistantMessages] = await Promise.all([
      q("members"), q("calendars", "id,name,color,kind,visibility,owner_member_id,source,read_only,show_on_dashboard,created_at"), q("calendar_events"), q("event_exceptions"),
      q("event_members"), q("event_reminders"), q("dashboard_layouts"), q("dashboard_widgets"),
      q("devices", "id,name,device_type,layout_id,settings,allow_profile_switching,max_profile_role,intercom_enabled,allow_dropin,last_seen_at,revoked_at,created_at"),
      q("integrations", "id,provider,display_name,account_label,status,member_id,created_at"), q("role_permissions"), q("member_permissions"), q("notifications"),
      // Call records without the SDP offer/answer (they contain device network addresses).
      q("intercom_messages"), q("intercom_replies"), q("intercom_calls", "id,caller_member_id,caller_device_id,callee_device_id,mode,status,created_at,answered_at,ended_at"),
      q("lists"), q("list_items"), q("chores"), q("chore_completions"), q("rewards"), q("reward_redemptions"), q("recipes"), q("recipe_ingredients"), q("meal_plan_entries"),
      q("routines"), q("routine_steps"), q("routine_step_checks"), q("routine_completions"),
      q("maintenance_tasks"), q("maintenance_logs"),
      q("pantry_items"), q("house_info"), q("point_adjustments"), q("allowance_settings"), q("allowance_ledger"),
      q("smart_entities", "id,entity_id,name,room,adults_only,position,last_state,state_updated_at,created_at"),
      q("documents", "id,title,category,visibility,item_name,purchased_on,expires_on,remind_days_before,notes,file_name,mime_type,size_bytes,created_by_member,created_at,updated_at"),
      q("photos", "id,mime_type,size_bytes,caption,on_frame,uploaded_by_member,created_at"),
      // Assistant chats are private: RLS returns only the exporting person's own.
      q("assistant_conversations", "id,member_id,title,created_at,updated_at"), q("assistant_messages", "id,conversation_id,role,content,created_at"),
    ]);
    const body = {
      format: "family-hub-export", version: 1, exported_at: new Date().toISOString(),
      note: "Secrets (OAuth tokens, feed URLs, PINs) are not exported; reconnect integrations after importing. Document files are in the separate files export (/api/export/files), named files/<document id>-<file name>, and photos as photos/<photo id>.<ext>.",
      household: ctx.household, members, calendars, calendar_events: events, event_exceptions: exceptions, event_members: eventMembers, event_reminders: reminders,
      dashboard_layouts: layouts, dashboard_widgets: widgets, devices, integrations, role_permissions: rolePermissions, member_permissions: memberPermissions, notifications,
      intercom_messages: intercomMessages, intercom_replies: intercomReplies, intercom_calls: intercomCalls, lists, list_items: listItems, chores, chore_completions: choreCompletions, rewards, reward_redemptions: rewardRedemptions, recipes, recipe_ingredients: recipeIngredients, meal_plan_entries: mealPlan,
      routines, routine_steps: routineSteps, routine_step_checks: routineChecks, routine_completions: routineCompletions, maintenance_tasks: maintenanceTasks, maintenance_logs: maintenanceLogs,
      pantry_items: pantryItems, house_info: houseInfo, point_adjustments: pointAdjustments, allowance_settings: allowanceSettings, allowance_ledger: allowanceLedger, smart_entities: smartEntities, documents, photos, assistant_conversations: assistantConversations, assistant_messages: assistantMessages,
    };
    const name = `family-hub-export-${new Date().toISOString().slice(0, 10)}.json`;
    return new NextResponse(JSON.stringify(body, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
