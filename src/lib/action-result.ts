import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";

/**
 * Server actions return results instead of throwing, because Next.js hides
 * thrown error messages from the client in production.
 */
export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string; code?: string };

export class ActionError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = "ActionError";
  }
}

export function errorMessage(e: unknown): string {
  if (e instanceof ZodError) return e.issues[0]?.message ?? "Invalid input";
  if (e instanceof Error) return e.message;
  return "Something went wrong";
}

export async function attempt<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    return { ok: true, data };
  } catch (e) {
    unstable_rethrow(e);
    return { ok: false, error: errorMessage(e), code: e instanceof ActionError ? e.code : undefined };
  }
}
