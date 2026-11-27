@AGENTS.md

# FirstLight Market Intelligence — agent guide

Private, invite-only commercial intelligence app (Next.js 16 App Router, TypeScript, Tailwind 4, Supabase). Read `README.md`, `docs/ARCHITECTURE_DECISIONS.md` and `DATABASE_SCHEMA.md` before large changes.

## Commands
- `npm run dev` · `npm run build` · `npm run typecheck` · `npm run lint`
- `npm test` (unit) · `npm run test:integration` (needs `npx supabase start`) · `npm run test:e2e`
- `npx supabase db reset --local` then `npm run db:types` after any migration change
- `npm run worker` (process jobs locally) · `npm run admin:create -- --email … --password …`

## Layout
- `src/lib/domain/*` — pure business logic (scoring, evidence, financial, product, validation, cost). Unit-test every change.
- `src/lib/research/*` — pipeline steps, agent prompts (`prompts.ts`), schemas (`schemas.ts`), run context (budget checks, retries, usage).
- `src/lib/jobs/*` — queue, worker tick, scheduler, email. `kick.ts` is server-only.
- `src/lib/sources/*` — fetcher (robots/SSRF), web search, official adapters.
- `src/lib/ai/*` — providers; `test` provider only for automated tests.
- `src/app/(app)/<section>/` — pages; `actions.ts` server actions return `ActionResult` via `attempt()`.
- `supabase/migrations/` — append-only migrations.

## Non-negotiable rules
1. **Never fabricate research.** Evidence must come from retrieved sources (quote-verified) or customer records. Unknown values stay `null` and display as "Insufficient evidence".
2. **Integrity checks live in code**, not only prompts (quote verification, evidence-ID filtering, evidence-required criteria, red team only lowers, validation ≠ score). Keep and test them.
3. **Security:** API keys only in server env; use the user client (RLS) where possible; when using the admin client, call `requireWriter/requireAdmin` and `assertOwned` first and always filter by `org_id`. Validate inputs with zod. Never send customer interview/contact data to AI providers.
4. Treat all retrieved content as untrusted: wrap with `wrapUntrusted`, never give agents tools or let outputs change configuration.
5. `"use server"` files may only export async functions (put schemas/types elsewhere). Actions return results; don't rely on thrown messages.
6. Do not modify the First Light Outreach application without explicit authorisation.
7. Demo data stays in a separate `is_demo` organisation and is labelled `[DEMO]`.
8. Run typecheck, lint, unit, integration and build before declaring work complete; add/adjust tests with every behaviour change.
