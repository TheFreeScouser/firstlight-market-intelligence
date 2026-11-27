"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";

export async function switchOrganisation(orgId: string) {
  const id = z.uuid().parse(orgId);
  const s = await getSession();
  if (!s || !s.memberships.some((m) => m.org.id === id)) throw new Error("Not a member of that organisation");
  const supabase = await createUserClient();
  await supabase.from("mi_profiles").update({ active_org_id: id }).eq("user_id", s.userId);
  revalidatePath("/", "layout");
}
