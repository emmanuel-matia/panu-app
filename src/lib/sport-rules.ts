import { z } from "zod";

/** Règles de PANU SPORT : statuts, onglets, quota du fournisseur et lecture des réponses. */

export const SPORT_TABS = ["direct", "aujourdhui", "resultats", "avenir", "competitions"] as const;
export type SportTab = (typeof SPORT_TABS)[number];
export const SPORT_TAB_LABELS: Record<SportTab, string> = {
  direct: "En direct",
  aujourdhui: "Aujourd'hui",
  resultats: "Résultats",
  avenir: "À venir",
  competitions: "Compétitions",
};
export function sportTab(value: unknown): SportTab {
  return SPORT_TABS.find((tab) => tab === value) ?? "aujourdhui";
}

export const LIVE_CODES = ["1H", "HT", "2H", "ET", "BT", "P", "LIVE", "INT"];
export const FINISHED_CODES = ["FT", "AET", "PEN"];
export const UPCOMING_CODES = ["NS", "TBD"];
const CLOSED_CODES = [...FINISHED_CODES, "PST", "CANC", "ABD", "AWD", "WO"];

export type SportPhase = "live" | "finished" | "upcoming" | "other";
export function sportPhase(status: string): SportPhase {
  if (LIVE_CODES.includes(status)) return "live";
  if (FINISHED_CODES.includes(status)) return "finished";
  if (UPCOMING_CODES.includes(status)) return "upcoming";
  return "other";
}

const STATUS_LABELS: Record<string, string> = {
  HT: "MI-TEMPS", BT: "PAUSE", P: "TIRS AU BUT", INT: "INTERROMPU",
  FT: "TERMINÉ", AET: "TERMINÉ (a.p.)", PEN: "TERMINÉ (t.a.b.)",
  NS: "À VENIR", TBD: "HEURE À CONFIRMER",
  PST: "REPORTÉ", CANC: "ANNULÉ", ABD: "ABANDONNÉ", AWD: "FORFAIT", WO: "FORFAIT", SUSP: "SUSPENDU",
};
export function sportStatusLabel(status: string): string {
  return STATUS_LABELS[status] ?? (sportPhase(status) === "live" ? "EN DIRECT" : status);
}
/** Minute affichée pendant le jeu, seulement quand le fournisseur la donne. */
export function sportMinute(status: string, elapsed: number | null, extra: number | null): string | null {
  if (!["1H", "2H", "ET", "LIVE"].includes(status) || elapsed == null) return null;
  return extra ? `${elapsed}+${extra}'` : `${elapsed}'`;
}

/* ---------- Quota : 100 demandes par jour chez le fournisseur ---------- */
export const SPORT_DAILY_LIMIT = 100;
/** Marge de sécurité : PANU s'arrête avant la limite du fournisseur. */
export const SPORT_TOTAL_CAP = 96;
export const SPORT_LIST_CAP = 76;
export const SPORT_DETAIL_CAP = 20;
const LIST_RESERVE = 4;
const ACTIVE_WINDOW_MS = 5 * 3600_000;

/** Un match qui devrait être en cours : commencé depuis moins de 5 h et pas clos. */
export function isActiveMatch(status: string, kickoffMs: number, now: number): boolean {
  return !CLOSED_CODES.includes(status) && kickoffMs <= now && kickoffMs > now - ACTIVE_WINDOW_MS;
}

/**
 * Délai minimal (secondes) entre deux demandes pour une journée.
 * Avec des matchs en cours : 20 min (10 min sur demande manuelle), allongé si le quota restant
 * ne permet pas de tenir jusqu'à minuit UTC. Sans match en cours : rarement.
 */
export function listSyncSeconds(input: {
  dayOffset: number; active: boolean; activeDays: number; listUsed: number; secondsLeft: number; manual: boolean;
}): number {
  if (!input.active) {
    if (input.dayOffset === 0) return input.manual ? 1800 : 3 * 3600;
    return input.dayOffset > 0 ? 6 * 3600 : 12 * 3600;
  }
  const remaining = Math.max(1, SPORT_LIST_CAP - input.listUsed - LIST_RESERVE);
  const spread = Math.ceil((input.secondsLeft * Math.max(1, input.activeDays)) / remaining);
  return Math.max(input.manual ? 600 : 1200, spread);
}

/** Délai minimal (secondes) avant de redemander la fiche d'un match ; null = ne rien demander. */
export function detailSyncSeconds(input: {
  phase: SportPhase; kickoffMs: number; now: number; hasFinalDetails: boolean; manual: boolean;
}): number | null {
  if (input.phase === "live") return input.manual ? 300 : 900;
  if (input.phase === "finished") return input.hasFinalDetails ? null : 3600;
  if (input.phase === "upcoming") return input.kickoffMs - input.now <= 3600_000 && input.kickoffMs > input.now - 3600_000 ? 1800 : null;
  return null;
}

export function utcDay(now: number, offsetDays = 0): string {
  return new Date(now + offsetDays * 86_400_000).toISOString().slice(0, 10);
}
export function secondsLeftInUtcDay(now: number): number {
  return Math.max(1, Math.ceil((Math.floor(now / 86_400_000) * 86_400_000 + 86_400_000 - now) / 1000));
}
/** Bornes UTC de la journée locale du visiteur (tz = minutes à l'est de UTC). */
export function localDayRange(now: number, tzMinutes: number): { start: number; end: number } {
  const shift = tzMinutes * 60_000;
  const start = Math.floor((now + shift) / 86_400_000) * 86_400_000 - shift;
  return { start, end: start + 86_400_000 };
}

/* ---------- Réponses du fournisseur ---------- */
const pair = z.object({ home: z.number().nullish(), away: z.number().nullish() }).nullish();
const team = z.object({ id: z.number().nullish(), name: z.string().nullish(), logo: z.string().nullish() });
const lineupPlayer = z.object({ player: z.object({ name: z.string().nullish(), number: z.number().nullish(), pos: z.string().nullish() }) });
export const fixtureSchema = z.object({
  fixture: z.object({
    id: z.number(),
    referee: z.string().nullish(),
    date: z.string(),
    venue: z.object({ name: z.string().nullish(), city: z.string().nullish() }).nullish(),
    status: z.object({ short: z.string(), elapsed: z.number().nullish(), extra: z.number().nullish() }),
  }),
  league: z.object({ id: z.number(), name: z.string(), country: z.string().nullish(), logo: z.string().nullish(), season: z.number().nullish(), round: z.string().nullish() }),
  teams: z.object({ home: team, away: team }),
  goals: pair,
  score: z.object({ halftime: pair, extratime: pair, penalty: pair }).nullish(),
  events: z.array(z.object({
    time: z.object({ elapsed: z.number().nullish(), extra: z.number().nullish() }).nullish(),
    team: z.object({ id: z.number().nullish() }).nullish(),
    player: z.object({ name: z.string().nullish() }).nullish(),
    assist: z.object({ name: z.string().nullish() }).nullish(),
    type: z.string().nullish(),
    detail: z.string().nullish(),
  })).nullish(),
  statistics: z.array(z.object({
    team: z.object({ id: z.number().nullish() }).nullish(),
    statistics: z.array(z.object({ type: z.string(), value: z.union([z.string(), z.number()]).nullish() })).nullish(),
  })).nullish(),
  lineups: z.array(z.object({
    team: z.object({ id: z.number().nullish() }).nullish(),
    formation: z.string().nullish(),
    coach: z.object({ name: z.string().nullish() }).nullish(),
    startXI: z.array(lineupPlayer).nullish(),
    substitutes: z.array(lineupPlayer).nullish(),
  })).nullish(),
});
export type ProviderFixture = z.infer<typeof fixtureSchema>;

export type SportMatchRow = {
  id: number; match_date: string; kickoff: string; status_short: string; elapsed: number | null; extra: number | null;
  league_id: number; league_name: string; league_country: string | null; league_logo: string | null; league_round: string | null; season: number | null;
  home_id: number | null; home_name: string; home_logo: string | null; away_id: number | null; away_name: string; away_logo: string | null;
  home_goals: number | null; away_goals: number | null;
  score: { halftime: [number, number] | null; penalty: [number, number] | null };
  venue: string | null; referee: string | null;
};

function both(value: z.infer<typeof pair>): [number, number] | null {
  return value?.home != null && value.away != null ? [value.home, value.away] : null;
}

/** Une rencontre du fournisseur → ligne en mémoire. `matchDate` = journée UTC demandée. */
export function fixtureToRow(f: ProviderFixture, matchDate: string): SportMatchRow {
  const venue = [f.fixture.venue?.name, f.fixture.venue?.city].filter(Boolean).join(", ");
  return {
    id: f.fixture.id, match_date: matchDate, kickoff: new Date(f.fixture.date).toISOString(),
    status_short: f.fixture.status.short, elapsed: f.fixture.status.elapsed ?? null, extra: f.fixture.status.extra ?? null,
    league_id: f.league.id, league_name: f.league.name, league_country: f.league.country ?? null, league_logo: f.league.logo ?? null,
    league_round: f.league.round ?? null, season: f.league.season ?? null,
    home_id: f.teams.home.id ?? null, home_name: f.teams.home.name ?? "Équipe à confirmer", home_logo: f.teams.home.logo ?? null,
    away_id: f.teams.away.id ?? null, away_name: f.teams.away.name ?? "Équipe à confirmer", away_logo: f.teams.away.logo ?? null,
    home_goals: f.goals?.home ?? null, away_goals: f.goals?.away ?? null,
    score: { halftime: both(f.score?.halftime), penalty: both(f.score?.penalty) },
    venue: venue || null, referee: f.fixture.referee ?? null,
  };
}

/* ---------- Ce que voit l'application ---------- */
export type SportMatch = {
  id: number; kickoff: string; status: string; phase: SportPhase; elapsed: number | null; extra: number | null;
  league: { id: number; name: string; country: string | null; logo: string | null; round: string | null };
  home: { name: string; logo: string | null; goals: number | null };
  away: { name: string; logo: string | null; goals: number | null };
  halftime: [number, number] | null;
  penalties: [number, number] | null;
};

const scoreSchema = z.object({
  halftime: z.tuple([z.number(), z.number()]).nullish(),
  penalty: z.tuple([z.number(), z.number()]).nullish(),
});

export function rowToMatch(row: Omit<SportMatchRow, "match_date" | "season" | "home_id" | "away_id" | "venue" | "referee" | "score"> & { score: unknown }): SportMatch {
  const score = scoreSchema.safeParse(row.score);
  return {
    id: row.id, kickoff: row.kickoff, status: row.status_short, phase: sportPhase(row.status_short), elapsed: row.elapsed, extra: row.extra,
    league: { id: row.league_id, name: row.league_name, country: row.league_country, logo: row.league_logo, round: row.league_round },
    home: { name: row.home_name, logo: row.home_logo, goals: row.home_goals },
    away: { name: row.away_name, logo: row.away_logo, goals: row.away_goals },
    halftime: score.success ? score.data.halftime ?? null : null,
    penalties: score.success ? score.data.penalty ?? null : null,
  };
}

const sideSchema = z.enum(["home", "away"]);
const playerSchema = z.object({ name: z.string(), number: z.number().nullable(), pos: z.string().nullable() });
export const detailsSchema = z.object({
  final: z.boolean(),
  events: z.array(z.object({
    minute: z.number().nullable(), extra: z.number().nullable(), side: sideSchema,
    kind: z.enum(["goal", "card-yellow", "card-red", "subst", "var", "other"]),
    label: z.string(), player: z.string().nullable(), assist: z.string().nullable(),
  })),
  stats: z.array(z.object({ label: z.string(), home: z.string(), away: z.string() })),
  lineups: z.array(z.object({ side: sideSchema, formation: z.string().nullable(), coach: z.string().nullable(), start: z.array(playerSchema), subs: z.array(playerSchema) })),
});
export type SportDetails = z.infer<typeof detailsSchema>;

const STAT_LABELS: Record<string, string> = {
  "Ball Possession": "Possession", "Total Shots": "Tirs", "Shots on Goal": "Tirs cadrés", "Shots off Goal": "Tirs non cadrés",
  "Blocked Shots": "Tirs contrés", "Shots insidebox": "Tirs dans la surface", "Shots outsidebox": "Tirs hors de la surface",
  "Corner Kicks": "Corners", Fouls: "Fautes", Offsides: "Hors-jeu", "Yellow Cards": "Cartons jaunes", "Red Cards": "Cartons rouges",
  "Goalkeeper Saves": "Arrêts du gardien", "Total passes": "Passes", "Passes accurate": "Passes réussies", "Passes %": "Précision des passes",
  expected_goals: "Buts attendus (xG)", goals_prevented: "Buts évités",
};
const STAT_ORDER = Object.keys(STAT_LABELS);

function eventKind(type: string, detail: string): SportDetails["events"][number]["kind"] {
  const t = type.toLowerCase();
  if (t === "goal") return "goal";
  if (t === "card") return /red/i.test(detail) ? "card-red" : "card-yellow";
  if (t === "subst") return "subst";
  if (t === "var") return "var";
  return "other";
}
function eventLabel(kind: SportDetails["events"][number]["kind"], detail: string): string {
  if (kind === "goal") return /own/i.test(detail) ? "But contre son camp" : /missed/i.test(detail) ? "Penalty manqué" : /penalty/i.test(detail) ? "But sur penalty" : "But";
  if (kind === "card-yellow") return "Carton jaune";
  if (kind === "card-red") return /second/i.test(detail) ? "Second carton jaune, expulsion" : "Carton rouge";
  if (kind === "subst") return "Remplacement";
  if (kind === "var") return `Arbitrage vidéo${detail ? ` : ${detail}` : ""}`;
  return detail || "Événement";
}

/** Fiche détaillée du fournisseur → déroulement, statistiques et compositions réellement fournis. */
export function fixtureToDetails(f: ProviderFixture): SportDetails {
  const homeId = f.teams.home.id ?? null;
  const side = (id: number | null | undefined) => (id != null && id === homeId ? "home" : "away") as "home" | "away";
  const events = (f.events ?? []).map((e) => {
    const kind = eventKind(e.type ?? "", e.detail ?? "");
    return { minute: e.time?.elapsed ?? null, extra: e.time?.extra ?? null, side: side(e.team?.id), kind, label: eventLabel(kind, e.detail ?? ""), player: e.player?.name ?? null, assist: e.assist?.name ?? null };
  });
  const values = new Map<string, { home?: string; away?: string }>();
  for (const block of f.statistics ?? []) {
    const s = side(block.team?.id);
    for (const item of block.statistics ?? []) {
      if (item.value == null) continue;
      values.set(item.type, { ...values.get(item.type), [s]: String(item.value) });
    }
  }
  const rank = (type: string) => { const i = STAT_ORDER.indexOf(type); return i < 0 ? STAT_ORDER.length : i; };
  const stats = [...values.entries()].sort((a, b) => rank(a[0]) - rank(b[0]))
    .map(([type, v]) => ({ label: STAT_LABELS[type] ?? type, home: v.home ?? "–", away: v.away ?? "–" }));
  const players = (list: z.infer<typeof lineupPlayer>[] | null | undefined) =>
    (list ?? []).flatMap((p) => (p.player.name ? [{ name: p.player.name, number: p.player.number ?? null, pos: p.player.pos ?? null }] : []));
  const lineups = (f.lineups ?? []).map((l) => ({ side: side(l.team?.id), formation: l.formation ?? null, coach: l.coach?.name ?? null, start: players(l.startXI), subs: players(l.substitutes) }));
  return { final: FINISHED_CODES.includes(f.fixture.status.short), events, stats, lineups };
}

/** Part de l'équipe à domicile (0-100) pour la barre d'une statistique ; null si non chiffrable. */
export function statShare(home: string, away: string): number | null {
  const h = Number.parseFloat(home), a = Number.parseFloat(away);
  if (!Number.isFinite(h) || !Number.isFinite(a) || h + a <= 0) return null;
  return Math.round((h / (h + a)) * 100);
}

export type SportFreshness = { syncedAt: string | null; providerError: boolean; quotaReached: boolean };
export type SportLeague = { id: number; name: string; country: string | null; logo: string | null; total: number; live: number };
export type SportBoard = { matches: SportMatch[]; leagues: SportLeague[]; freshness: SportFreshness };
export type SportMatchPage = {
  match: SportMatch; venue: string | null; referee: string | null;
  details: SportDetails | null; detailsSyncedAt: string | null; freshness: SportFreshness;
};

/** Regroupe les matchs par compétition en gardant l'ordre d'apparition. */
export function groupByLeague(matches: SportMatch[]): { league: SportMatch["league"]; matches: SportMatch[] }[] {
  const groups = new Map<number, { league: SportMatch["league"]; matches: SportMatch[] }>();
  for (const match of matches) {
    const group = groups.get(match.league.id);
    if (group) group.matches.push(match);
    else groups.set(match.league.id, { league: match.league, matches: [match] });
  }
  return [...groups.values()];
}

/** Rythme de relecture de l'écran (ms) : rapide seulement quand un match est en cours. */
export function boardRefetchMs(tab: SportTab, matches: SportMatch[]): number {
  return tab === "direct" || matches.some((m) => m.phase === "live") ? 60_000 : 300_000;
}
