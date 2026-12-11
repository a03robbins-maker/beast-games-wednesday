import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Every table the Commissioner can read. Private columns stay protected by
 *  RLS and column grants: this reads with the admin's own session, never a
 *  service key. */
const BACKUP_TABLES = [
  "profiles", "events", "event_private", "attendance", "host_volunteers", "episodes",
  "feedback", "announcements", "season_settings", "contestants", "contestant_results",
  "champion_picks", "jackpot_tiers", "jackpot_tickets", "questions", "predictions",
  "betting_rounds", "round_entries", "survival_bets", "ledger", "transfers", "activity",
  "balance_snapshots", "journal_editions", "spoiler_reveals",
] as const;

const PAGE = 1000;

function csvCell(v: unknown) {
  if (v === null || v === undefined) return "";
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return "";
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n") + "\n";
}

export async function GET(request: Request) {
  const { supabase, profile } = await getCurrentUser();
  if (!profile?.is_admin) return new NextResponse("Admins only", { status: 403 });

  const url = new URL(request.url);
  const one = url.searchParams.get("table");
  const tables = one ? BACKUP_TABLES.filter((t) => t === one) : [...BACKUP_TABLES];
  if (!tables.length) return new NextResponse("Unknown table", { status: 400 });

  const data: Record<string, Record<string, unknown>[]> = {};
  const errors: Record<string, string> = {};
  for (const t of tables) {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data: page, error } = await supabase.from(t).select("*").range(from, from + PAGE - 1);
      if (error) { errors[t] = error.message; break; }
      rows.push(...((page ?? []) as Record<string, unknown>[]));
      if (!page || page.length < PAGE) break;
    }
    data[t] = rows;
  }

  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  if (one && url.searchParams.get("format") === "csv") {
    return new NextResponse(toCsv(data[one] ?? []), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="beast-games-${one}-${stamp}.csv"`,
        "cache-control": "no-store",
      },
    });
  }
  const body = JSON.stringify({ exported_at: new Date().toISOString(), tables: data, errors }, null, 2);
  return new NextResponse(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="beast-games-backup-${stamp}.json"`,
      "cache-control": "no-store",
    },
  });
}
