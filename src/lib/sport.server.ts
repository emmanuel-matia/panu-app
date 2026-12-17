import { supabaseAdmin } from "@/integrations/supabase/client.server";

import {
  detailsSchema, detailSyncSeconds, FINISHED_CODES, fixtureSchema, fixtureToDetails, fixtureToRow, isActiveMatch, listSyncSeconds,
  LIVE_CODES, localDayRange, rowToMatch, secondsLeftInUtcDay, SPORT_DAILY_LIMIT, SPORT_DETAIL_CAP, SPORT_LIST_CAP, SPORT_TOTAL_CAP,
  sportPhase, UPCOMING_CODES, utcDay,
  type ProviderFixture, type SportBoard, type SportFreshness, type SportLeague, type SportMatchPage, type SportTab,
} from "./sport-rules";

/** PANU SPORT côté serveur : mémoire des matchs, demandes au fournisseur sous quota. */

const API = "https://v3.football.api-sports.io";
const COLUMNS = "id,kickoff,status_short,elapsed,extra,league_id,league_name,league_country,league_logo,league_round,home_name,home_logo,away_name,away_logo,home_goals,away_goals,score" as const;
const ACTIVE_WINDOW_MS = 5 * 3600_000;
const iso = (ms: number) => new Date(ms).toISOString();

async function callProvider(path: string): Promise<ProviderFixture[]> {
  const key = process.env["FOOTBALL_API_KEY"];
  if (!key) throw new Error("Clé du fournisseur absente");
  const res = await fetch(`${API}/${path}`, { headers: { "x-apisports-key": key }, signal: AbortSignal.timeout(20_000) });
  const remaining = res.headers.get("x-ratelimit-requests-remaining");
  if (remaining != null && Number.isFinite(Number(remaining))) {
    await supabaseAdmin.from("sport_api_usage").update({ provider_used: Math.max(0, SPORT_DAILY_LIMIT - Number(remaining)) }).eq("day", utcDay(Date.now()));
  }
  if (!res.ok) throw new Error(`Réponse ${res.status}`);
  const body = (await res.json()) as { errors?: unknown; response?: unknown };
  const errors = body.errors;
  if (errors && typeof errors === "object" && Object.keys(errors).length > 0) throw new Error(JSON.stringify(errors).slice(0, 300));
  if (!Array.isArray(body.response)) throw new Error("Réponse inattendue");
  return body.response.flatMap((item) => {
    const parsed = fixtureSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

async function syncDay(day: string, key: string): Promise<void> {
  try {
    const fixtures = await callProvider(`fixtures?date=${day}`);
    const updatedAt = iso(Date.now());
    const rows = fixtures.map((f) => ({ ...fixtureToRow(f, day), updated_at: updatedAt }));
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabaseAdmin.from("sport_matches").upsert(rows.slice(i, i + 500));
      if (error) throw new Error(error.message);
    }
    await supabaseAdmin.from("sport_sync_state").update({ synced_at: updatedAt, ok: true, error: null, results: rows.length }).eq("key", key);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Erreur inconnue";
    console.error("[sport] synchronisation de la journée échouée", day, message);
    await supabaseAdmin.from("sport_sync_state").update({ ok: false, error: message.slice(0, 300) }).eq("key", key);
  }
}

/** Redemande au fournisseur les journées (hier, aujourd'hui, demain) dont le délai est écoulé. */
async function ensureLists(now: number, manual: boolean): Promise<void> {
  const days = [-1, 0, 1].map((offset) => ({ offset, day: utcDay(now, offset), key: `day:${utcDay(now, offset)}` }));
  const [states, usage, recent] = await Promise.all([
    supabaseAdmin.from("sport_sync_state").select("key,attempted_at").in("key", days.map((d) => d.key)),
    supabaseAdmin.from("sport_api_usage").select("list_requests").eq("day", utcDay(now)).maybeSingle(),
    supabaseAdmin.from("sport_matches").select("match_date,status_short,kickoff").lte("kickoff", iso(now)).gt("kickoff", iso(now - ACTIVE_WINDOW_MS)).limit(1000),
  ]);
  const attempted = new Map((states.data ?? []).map((s) => [s.key, Date.parse(s.attempted_at)]));
  const activeDays = new Set((recent.data ?? []).filter((r) => isActiveMatch(r.status_short, Date.parse(r.kickoff), now)).map((r) => r.match_date));
  const secondsLeft = secondsLeftInUtcDay(now);
  await Promise.all(days.map(async ({ offset, day, key }) => {
    const seconds = listSyncSeconds({
      dayOffset: offset, active: activeDays.has(day), activeDays: activeDays.size,
      listUsed: usage.data?.list_requests ?? 0, secondsLeft, manual,
    });
    const last = attempted.get(key);
    if (last != null && last > now - seconds * 1000) return;
    const { data: claimed } = await supabaseAdmin.rpc("sport_claim_sync", {
      p_key: key, p_kind: "list", p_min_seconds: seconds, p_kind_cap: SPORT_LIST_CAP, p_total_cap: SPORT_TOTAL_CAP,
    });
    if (claimed === true) await syncDay(day, key);
  }));
}

async function readFreshness(now: number): Promise<SportFreshness> {
  const [state, usage] = await Promise.all([
    supabaseAdmin.from("sport_sync_state").select("synced_at,ok").eq("key", `day:${utcDay(now)}`).maybeSingle(),
    supabaseAdmin.from("sport_api_usage").select("list_requests,detail_requests,provider_used").eq("day", utcDay(now)).maybeSingle(),
  ]);
  const u = usage.data;
  return {
    syncedAt: state.data?.synced_at ?? null,
    providerError: state.data?.ok === false,
    quotaReached: u ? Math.max(u.list_requests + u.detail_requests, u.provider_used) >= SPORT_TOTAL_CAP : false,
  };
}

const base = () => supabaseAdmin.from("sport_matches").select(COLUMNS);
type MatchQuery = ReturnType<typeof base>;

async function readMatches(filter: (q: MatchQuery) => MatchQuery, ascending = true, max = 3000) {
  const out = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await filter(base()).order("kickoff", { ascending }).order("id").range(from, Math.min(from + 999, max - 1));
    if (error) throw new Error("Lecture des matchs impossible.");
    out.push(...data);
    if (data.length < 1000) break;
  }
  return out.map((row) => rowToMatch(row));
}

async function readLeagues(now: number): Promise<SportLeague[]> {
  const leagues = new Map<number, SportLeague>();
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await supabaseAdmin.from("sport_matches")
      .select("id,league_id,league_name,league_country,league_logo,status_short,kickoff")
      .gte("match_date", utcDay(now, -1)).lte("match_date", utcDay(now, 1)).order("id").range(from, from + 999);
    if (error) throw new Error("Lecture des compétitions impossible.");
    for (const row of data) {
      const league = leagues.get(row.league_id) ?? { id: row.league_id, name: row.league_name, country: row.league_country, logo: row.league_logo, total: 0, live: 0 };
      league.total += 1;
      if (LIVE_CODES.includes(row.status_short) && Date.parse(row.kickoff) > now - ACTIVE_WINDOW_MS) league.live += 1;
      leagues.set(row.league_id, league);
    }
    if (data.length < 1000) break;
  }
  return [...leagues.values()].sort((a, b) => b.live - a.live || (a.country ?? "").localeCompare(b.country ?? "", "fr") || a.name.localeCompare(b.name, "fr"));
}

export async function loadSportBoard(input: { tab: SportTab; tz: number; league?: number | undefined; manual: boolean }): Promise<SportBoard> {
  const now = Date.now();
  await ensureLists(now, input.manual);
  const freshness = await readFreshness(now);
  if (input.tab === "competitions" && input.league == null) return { matches: [], leagues: await readLeagues(now), freshness };
  let matches;
  if (input.tab === "direct") {
    matches = await readMatches((q) => q.in("status_short", LIVE_CODES).gt("kickoff", iso(now - ACTIVE_WINDOW_MS)));
  } else if (input.tab === "aujourdhui") {
    const { start, end } = localDayRange(now, input.tz);
    matches = await readMatches((q) => q.gte("kickoff", iso(start)).lt("kickoff", iso(end)));
  } else if (input.tab === "resultats") {
    matches = await readMatches((q) => q.in("status_short", FINISHED_CODES).gte("match_date", utcDay(now, -7)), false, 400);
  } else if (input.tab === "avenir") {
    matches = await readMatches((q) => q.in("status_short", UPCOMING_CODES).gt("kickoff", iso(now - 900_000)), true, 1000);
  } else {
    const league = input.league ?? 0;
    matches = await readMatches((q) => q.eq("league_id", league).gte("match_date", utcDay(now, -1)));
  }
  return { matches, leagues: [], freshness };
}

const DETAIL_COLUMNS = `${COLUMNS},match_date,venue,referee,details,details_synced_at` as const;

export async function loadSportMatch(input: { id: number; manual: boolean }): Promise<SportMatchPage | null> {
  const now = Date.now();
  await ensureLists(now, false);
  const read = () => supabaseAdmin.from("sport_matches").select(DETAIL_COLUMNS).eq("id", input.id).maybeSingle();
  let { data: row } = await read();
  if (!row) return null;
  const cached = detailsSchema.safeParse(row.details);
  const seconds = detailSyncSeconds({
    phase: sportPhase(row.status_short), kickoffMs: Date.parse(row.kickoff), now,
    hasFinalDetails: cached.success && cached.data.final, manual: input.manual,
  });
  const last = row.details_synced_at ? Date.parse(row.details_synced_at) : null;
  if (seconds != null && (last == null || last <= now - seconds * 1000)) {
    const { data: claimed } = await supabaseAdmin.rpc("sport_claim_sync", {
      p_key: `match:${input.id}`, p_kind: "detail", p_min_seconds: seconds, p_kind_cap: SPORT_DETAIL_CAP, p_total_cap: SPORT_TOTAL_CAP,
    });
    if (claimed === true) {
      try {
        const fixture = (await callProvider(`fixtures?id=${input.id}`))[0];
        if (!fixture) throw new Error("Match absent de la réponse");
        const { id: _id, ...fields } = fixtureToRow(fixture, row.match_date);
        const syncedAt = iso(Date.now());
        const { error } = await supabaseAdmin.from("sport_matches")
          .update({ ...fields, details: fixtureToDetails(fixture), details_synced_at: syncedAt, updated_at: syncedAt }).eq("id", input.id);
        if (error) throw new Error(error.message);
        row = (await read()).data ?? row;
      } catch (error) {
        console.error("[sport] fiche du match indisponible", input.id, error instanceof Error ? error.message : error);
      }
    }
  }
  const details = detailsSchema.safeParse(row.details);
  return {
    match: rowToMatch(row), venue: row.venue, referee: row.referee,
    details: details.success ? details.data : null, detailsSyncedAt: row.details_synced_at,
    freshness: await readFreshness(now),
  };
}
