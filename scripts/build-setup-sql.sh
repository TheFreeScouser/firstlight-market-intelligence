#!/usr/bin/env bash
# Regenerates supabase/setup/01-database.sql from the migrations.
set -euo pipefail
cd "$(dirname "$0")/.."
{
  echo "-- FirstLight Market Intelligence — complete database setup"
  echo "-- Generated from supabase/migrations (do not edit by hand). Paste into Supabase → SQL Editor → Run, once, on a NEW project."
  for f in supabase/migrations/*.sql; do
    echo; echo "-- ======================================================================"; echo "-- $(basename "$f")"; echo "-- ======================================================================"
    cat "$f"
  done
} > supabase/setup/01-database.sql
