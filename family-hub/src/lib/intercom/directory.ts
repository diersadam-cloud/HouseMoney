import "server-only";
import type { AppContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import type { IntercomDirectory } from "@/components/intercom/intercom-provider";

export interface Room { id: string; name: string; online: boolean; allow_dropin: boolean; last_seen_at: string | null; room: string | null }

/** Rooms (paired displays with the intercom on) plus names for labelling senders. */
export async function loadIntercom(ctx: AppContext): Promise<{ rooms: Room[]; directory: IntercomDirectory }> {
  const supabase = await createUserClient();
  const { data } = await supabase.rpc("intercom_rooms", { p_household_id: ctx.household.id });
  const rooms = (data ?? []) as Room[];
  return {
    rooms,
    directory: {
      members: Object.fromEntries(ctx.members.map((m) => [m.id, m.display_name])),
      devices: Object.fromEntries(rooms.map((r) => [r.id, r.name])),
    },
  };
}
