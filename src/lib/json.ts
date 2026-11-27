import type { Json } from "@/lib/supabase/database.types";

/** Cast a structured value for a NOT NULL jsonb column. */
export function toJson(value: unknown): NonNullable<Json> {
  return (value ?? {}) as NonNullable<Json>;
}
