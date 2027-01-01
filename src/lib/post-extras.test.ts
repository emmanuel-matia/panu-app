import { describe, expect, it } from "vitest";
import { hideQuietCounts, articleProblem, contestProblem, contestState, extrasFromRow, hasVisibleExtras, parsePostOptionFields, pollPercents, pollProblem, scheduleProblem, timeLeft } from "./post-extras";

const NOW = Date.parse("2027-01-01T12:00:00Z");
const at = (minutes: number) => new Date(NOW + minutes * 60_000);

describe("formats et options de publication", () => {
  it("un sondage propose de 2 à 4 choix distincts de 60 caractères au plus", () => {
    expect(pollProblem(["Oui", " "])).not.toBeNull();
    expect(pollProblem(["Oui", "Non"])).toBeNull();
    expect(pollProblem(["a", "b", "c", "d"])).toBeNull();
    expect(pollProblem(["a", "b", "c", "d", "e"])).not.toBeNull();
    expect(pollProblem(["Oui", " Oui "])).not.toBeNull();
    expect(pollProblem(["Oui", "x".repeat(61)])).not.toBeNull();
  });

  it("les pourcentages d'un sondage font 100 et restent à zéro sans vote", () => {
    expect(pollPercents([0, 0])).toEqual([0, 0]);
    expect(pollPercents([1, 1, 1])).toEqual([34, 33, 33]);
    expect(pollPercents([3, 1])).toEqual([75, 25]);
  });

  it("un article exige un titre et un texte de 20 000 caractères au plus", () => {
    expect(articleProblem("", "texte")).not.toBeNull();
    expect(articleProblem("Titre", " ")).not.toBeNull();
    expect(articleProblem("Titre", "x".repeat(20000))).toBeNull();
    expect(articleProblem("Titre", "x".repeat(20001))).not.toBeNull();
  });

  it("un concours a un lot et finit entre 1 heure et 60 jours plus tard", () => {
    expect(contestProblem("", at(180), NOW)).not.toBeNull();
    expect(contestProblem("Un téléphone", null, NOW)).not.toBeNull();
    expect(contestProblem("Un téléphone", at(30), NOW)).not.toBeNull();
    expect(contestProblem("Un téléphone", at(180), NOW)).toBeNull();
    expect(contestProblem("Un téléphone", at(61 * 24 * 60), NOW)).not.toBeNull();
  });

  it("le tirage au sort n'est possible qu'une fois le concours terminé, et une seule fois", () => {
    expect(contestState({ endsAt: at(10).toISOString(), winner: null }, NOW)).toBe("open");
    expect(contestState({ endsAt: at(-10).toISOString(), winner: null }, NOW)).toBe("ended");
    expect(contestState({ endsAt: at(-10).toISOString(), winner: "awa" }, NOW)).toBe("drawn");
  });

  it("la programmation se fait de 5 minutes à 90 jours plus tard", () => {
    expect(scheduleProblem(null, NOW)).not.toBeNull();
    expect(scheduleProblem(at(2), NOW)).not.toBeNull();
    expect(scheduleProblem(at(10), NOW)).toBeNull();
    expect(scheduleProblem(at(91 * 24 * 60), NOW)).not.toBeNull();
  });

  it("affiche le temps restant avant l'autodestruction", () => {
    expect(timeLeft(at(23 * 60 + 30).toISOString(), NOW)).toBe("23 h");
    expect(timeLeft(at(12).toISOString(), NOW)).toBe("12 min");
    expect(timeLeft(at(-5).toISOString(), NOW)).toBe("1 min");
  });

  it("relit les réglages d'un brouillon sans garder une date de programmation dépassée", () => {
    expect(parsePostOptionFields({ label: "ia", quiet: true, scheduled_for: at(-60).toISOString(), inconnu: 1 }, NOW)).toEqual({ label: "ia", quiet: true });
    expect(parsePostOptionFields({ label: "autre", scheduled_for: at(60).toISOString() }, NOW)).toEqual({ scheduled_for: at(60).toISOString() });
    expect(parsePostOptionFields(null, NOW)).toEqual({});
  });

  it("une publication classique sans réglage n'affiche rien de plus", () => {
    const row = { format: "standard", label: null, quiet: false, counts_hidden: false, expires_at: null, scheduled_for: null, scheduled_visibility: null, poll_options: null, poll_counts: null, poll_my_vote: null, contest_prize: null, contest_ends_at: null, contest_entries: 0, contest_joined: false, contest_winner_username: null };
    expect(hasVisibleExtras(extrasFromRow(row))).toBe(false);
    const poll = extrasFromRow({ ...row, format: "poll", poll_options: ["Oui", "Non"], poll_counts: [2], poll_my_vote: 1 });
    expect(poll.poll).toEqual({ options: ["Oui", "Non"], counts: [2, 0], myVote: 1 });
    expect(hasVisibleExtras(poll)).toBe(true);
  });

  it("le mode calme ne donne aux autres ni les J'aime ni les vues, et les laisse à l'auteur", () => {
    const row = { format: "standard", label: null, quiet: true, counts_hidden: true, expires_at: null, scheduled_for: null, scheduled_visibility: null, poll_options: null, poll_counts: null, poll_my_vote: null, contest_prize: null, contest_ends_at: null, contest_entries: 0, contest_joined: false, contest_winner_username: null };
    const post = { likesCount: 7, viewsCount: 40, uniqueViewersCount: 12, commentsCount: 3 };
    expect(hideQuietCounts({ ...post, extras: extrasFromRow(row) })).toMatchObject({ likesCount: 0, viewsCount: 0, uniqueViewersCount: 0, commentsCount: 3 });
    expect(hideQuietCounts({ ...post, extras: extrasFromRow({ ...row, counts_hidden: false }) })).toMatchObject({ likesCount: 7, viewsCount: 40 });
  });
});
