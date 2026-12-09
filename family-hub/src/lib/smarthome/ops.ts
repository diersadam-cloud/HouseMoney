/**
 * What Family Hub lets people do to each kind of Home Assistant entity, and the HA service each
 * operation calls. Anything not listed here is read-only. Kept pure so it can be unit-tested.
 */
export type SmartOp = "on" | "off" | "toggle" | "activate" | "lock" | "unlock" | "open" | "close" | "stop" | "set_temperature" | "play_pause";

const DOMAIN_OPS: Record<string, SmartOp[]> = {
  light: ["on", "off", "toggle"],
  switch: ["on", "off", "toggle"],
  fan: ["on", "off", "toggle"],
  input_boolean: ["on", "off", "toggle"],
  scene: ["activate"],
  script: ["activate"],
  lock: ["lock", "unlock"],
  cover: ["open", "close", "stop"],
  climate: ["set_temperature"],
  media_player: ["play_pause"],
};

/** Domains people commonly want on a family panel; the picker suggests these first. */
export const SUPPORTED_DOMAINS = [...Object.keys(DOMAIN_OPS), "sensor", "binary_sensor"];
/** Domains that default to adults only when added (security-sensitive). */
export const SENSITIVE_DOMAINS = ["lock", "cover", "alarm_control_panel"];
/** Operations only adults may run, whatever the entity's own setting. */
export const ADULT_OPS: SmartOp[] = ["unlock", "open"];

export const domainOf = (entityId: string) => entityId.split(".")[0] ?? "";
export const opsFor = (entityId: string): SmartOp[] => DOMAIN_OPS[domainOf(entityId)] ?? [];

/** Maps an operation to the Home Assistant service call, or an error message. */
export function serviceCall(entityId: string, op: SmartOp, value?: number): { domain: string; service: string; data: Record<string, unknown> } | { error: string } {
  const domain = domainOf(entityId);
  if (!opsFor(entityId).includes(op)) return { error: "That can't be done to this device." };
  const data: Record<string, unknown> = { entity_id: entityId };
  switch (op) {
    case "on": return { domain, service: "turn_on", data };
    case "off": return { domain, service: "turn_off", data };
    case "toggle": return { domain, service: "toggle", data };
    case "activate": return { domain, service: "turn_on", data };
    case "lock": return { domain, service: "lock", data };
    case "unlock": return { domain, service: "unlock", data };
    case "open": return { domain, service: "open_cover", data };
    case "close": return { domain, service: "close_cover", data };
    case "stop": return { domain, service: "stop_cover", data };
    case "play_pause": return { domain, service: "media_play_pause", data };
    case "set_temperature":
      if (value == null || !Number.isFinite(value) || value < 5 || value > 35) return { error: "Choose a temperature between 5 and 35 °C." };
      return { domain, service: "set_temperature", data: { ...data, temperature: Math.round(value * 2) / 2 } };
  }
}

/** A friendly one-line state ("On", "Locked", "21.5 °C"…). */
export function describeState(entityId: string, state: string | null, attrs: Record<string, unknown> = {}): string {
  if (state == null) return "Unknown";
  if (state === "unavailable") return "Unavailable";
  if (state === "unknown") return "Unknown";
  const d = domainOf(entityId);
  const unit = typeof attrs.unit_of_measurement === "string" ? ` ${attrs.unit_of_measurement}` : "";
  if (d === "sensor") return `${state}${unit}`;
  if (d === "climate") {
    const cur = attrs.current_temperature, target = attrs.temperature;
    return [cap(state), cur != null ? `now ${cur}°` : null, target != null ? `set to ${target}°` : null].filter(Boolean).join(" · ");
  }
  if (d === "scene" || d === "script") return d === "script" && state === "on" ? "Running" : "Ready";
  return cap(state.replace(/_/g, " "));
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Only attributes the panel needs are cached (keeps rows small and avoids storing e.g. camera tokens). */
export function pickAttributes(attrs: Record<string, unknown>): Record<string, string | number | boolean> {
  const keep = ["friendly_name", "unit_of_measurement", "current_temperature", "temperature", "min_temp", "max_temp", "brightness", "device_class", "hvac_action", "media_title"];
  return Object.fromEntries(Object.entries(attrs).filter(([k, v]) => keep.includes(k) && (typeof v === "string" || typeof v === "number" || typeof v === "boolean"))) as Record<string, string | number | boolean>;
}
