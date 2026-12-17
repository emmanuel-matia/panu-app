import { describe, expect, it } from "vitest";

import {
  detailSyncSeconds, fixtureSchema, fixtureToDetails, fixtureToRow, isActiveMatch, listSyncSeconds, localDayRange,
  boardRefetchMs, groupByLeague, rowToMatch, SPORT_DAILY_LIMIT, SPORT_DETAIL_CAP, SPORT_LIST_CAP, SPORT_TOTAL_CAP, sportMinute, sportPhase, sportStatusLabel, sportTab, statShare,
} from "./sport-rules";

const fixture = {
  fixture: { id: 7, referee: null, date: "2026-12-17T15:00:00+00:00", venue: { name: "Stade des Martyrs", city: "Kinshasa" }, status: { short: "2H", elapsed: 67, extra: null } },
  league: { id: 3, name: "Ligue 1", country: "RD Congo", logo: null, season: 2026, round: "Journée 12" },
  teams: { home: { id: 10, name: "A", logo: null }, away: { id: 20, name: "B", logo: null } },
  goals: { home: 2, away: 1 },
  score: { halftime: { home: 1, away: 1 }, extratime: { home: null, away: null }, penalty: { home: null, away: null } },
  events: [
    { time: { elapsed: 12, extra: null }, team: { id: 10 }, player: { name: "X" }, assist: { name: null }, type: "Goal", detail: "Penalty" },
    { time: { elapsed: 40, extra: 2 }, team: { id: 20 }, player: { name: "Y" }, assist: { name: null }, type: "Card", detail: "Red Card" },
  ],
  statistics: [
    { team: { id: 10 }, statistics: [{ type: "Fouls", value: 9 }, { type: "Ball Possession", value: "60%" }] },
    { team: { id: 20 }, statistics: [{ type: "Fouls", value: 11 }, { type: "Ball Possession", value: "40%" }, { type: "Offsides", value: null }] },
  ],
};

describe("PANU SPORT", () => {
  it("garde le quota quotidien sous la limite de 100 demandes", () => {
    expect(SPORT_LIST_CAP + SPORT_DETAIL_CAP).toBeLessThanOrEqual(SPORT_TOTAL_CAP);
    expect(SPORT_TOTAL_CAP).toBeLessThan(SPORT_DAILY_LIMIT);
  });

  it("actualise les matchs en cours toutes les 20 minutes, 10 sur demande", () => {
    const base = { dayOffset: 0, active: true, activeDays: 1, listUsed: 0, secondsLeft: 86_400 };
    expect(listSyncSeconds({ ...base, manual: false })).toBe(1200);
    expect(listSyncSeconds({ ...base, secondsLeft: 20_000, manual: true })).toBe(600);
  });

  it("espace les demandes quand le quota restant ne tient plus jusqu'à minuit", () => {
    const seconds = listSyncSeconds({ dayOffset: 0, active: true, activeDays: 1, listUsed: 62, secondsLeft: 36_000, manual: true });
    expect(seconds).toBe(3600);
  });

  it("ne dépense presque rien sans match en cours", () => {
    expect(listSyncSeconds({ dayOffset: 0, active: false, activeDays: 0, listUsed: 0, secondsLeft: 86_400, manual: false })).toBe(10_800);
    expect(listSyncSeconds({ dayOffset: 1, active: false, activeDays: 0, listUsed: 0, secondsLeft: 86_400, manual: false })).toBe(21_600);
  });

  it("reconnaît un match qui devrait être en cours", () => {
    const now = Date.parse("2026-12-17T16:00:00Z");
    expect(isActiveMatch("NS", now - 60_000, now)).toBe(true);
    expect(isActiveMatch("2H", now - 3_600_000, now)).toBe(true);
    expect(isActiveMatch("FT", now - 3_600_000, now)).toBe(false);
    expect(isActiveMatch("NS", now + 60_000, now)).toBe(false);
    expect(isActiveMatch("1H", now - 6 * 3_600_000, now)).toBe(false);
  });

  it("ne redemande pas la fiche d'un match terminé déjà complète", () => {
    const base = { kickoffMs: 0, now: 10_000_000, manual: false };
    expect(detailSyncSeconds({ ...base, phase: "finished", hasFinalDetails: true })).toBeNull();
    expect(detailSyncSeconds({ ...base, phase: "finished", hasFinalDetails: false })).toBe(3600);
    expect(detailSyncSeconds({ ...base, phase: "live", hasFinalDetails: false })).toBe(900);
    expect(detailSyncSeconds({ ...base, phase: "upcoming", kickoffMs: base.now + 7_200_000, hasFinalDetails: false })).toBeNull();
  });

  it("classe et nomme les statuts", () => {
    expect([sportPhase("HT"), sportPhase("PEN"), sportPhase("NS"), sportPhase("PST")]).toEqual(["live", "finished", "upcoming", "other"]);
    expect(sportStatusLabel("HT")).toBe("MI-TEMPS");
    expect(sportStatusLabel("FT")).toBe("TERMINÉ");
    expect(sportStatusLabel("2H")).toBe("EN DIRECT");
    expect(sportMinute("1H", 45, 3)).toBe("45+3'");
    expect(sportMinute("HT", 45, null)).toBeNull();
    expect(sportTab("inconnu")).toBe("aujourdhui");
  });

  it("lit une rencontre et sa fiche sans rien inventer", () => {
    const parsed = fixtureSchema.parse(fixture);
    const row = fixtureToRow(parsed, "2026-12-17");
    expect(row.venue).toBe("Stade des Martyrs, Kinshasa");
    const match = rowToMatch(row);
    expect([match.home.goals, match.away.goals, match.phase]).toEqual([2, 1, "live"]);
    expect(match.halftime).toEqual([1, 1]);
    expect(match.penalties).toBeNull();
    const details = fixtureToDetails(parsed);
    expect(details.events.map((e) => [e.side, e.kind, e.label])).toEqual([["home", "goal", "But sur penalty"], ["away", "card-red", "Carton rouge"]]);
    expect(details.stats).toEqual([{ label: "Possession", home: "60%", away: "40%" }, { label: "Fautes", home: "9", away: "11" }]);
    expect(details.lineups).toEqual([]);
    expect(details.final).toBe(false);
  });

  it("calcule la journée locale et la part d'une statistique", () => {
    const now = Date.parse("2026-12-17T23:30:00Z");
    expect(new Date(localDayRange(now, 60).start).toISOString()).toBe("2026-12-17T23:00:00.000Z");
    expect(statShare("60%", "40%")).toBe(60);
    expect(statShare("–", "3")).toBeNull();
  });
});

describe("affichage du tableau", () => {
  const match = (id: number, leagueId: number, status: string) => rowToMatch({
    id, kickoff: "2026-12-17T15:00:00.000Z", status_short: status, elapsed: null, extra: null,
    league_id: leagueId, league_name: `L${leagueId}`, league_country: null, league_logo: null, league_round: null,
    home_name: "A", home_logo: null, away_name: "B", away_logo: null, home_goals: null, away_goals: null, score: {},
  });
  it("regroupe par compétition sans changer l'ordre", () => {
    const groups = groupByLeague([match(1, 5, "NS"), match(2, 9, "NS"), match(3, 5, "NS")]);
    expect(groups.map((g) => [g.league.id, g.matches.map((m) => m.id)])).toEqual([[5, [1, 3]], [9, [2]]]);
  });
  it("relit l'écran chaque minute seulement quand un match est en cours", () => {
    expect(boardRefetchMs("aujourdhui", [match(1, 5, "NS")])).toBe(300_000);
    expect(boardRefetchMs("aujourdhui", [match(1, 5, "2H")])).toBe(60_000);
    expect(boardRefetchMs("direct", [])).toBe(60_000);
  });
});
