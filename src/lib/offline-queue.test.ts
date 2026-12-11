import { describe, expect, it } from "vitest";

import { enqueueAction, isNetworkFailure, parseQueue, pruneQueue, QUEUE_MAX, QUEUE_TTL_MS, type QueuedAction } from "./offline-queue";

const POST = "11111111-2222-4333-8444-555555555555";
const OTHER = "11111111-2222-4333-8444-555555555556";

describe("file d'attente hors ligne", () => {
  it("ne garde que le dernier état voulu d'un J'aime sur une publication", () => {
    let q: QueuedAction[] = [];
    q = enqueueAction(q, { kind: "like", postId: POST, on: true, at: 1 }, 1);
    q = enqueueAction(q, { kind: "save", postId: POST, on: true, at: 2 }, 2);
    q = enqueueAction(q, { kind: "like", postId: OTHER, on: true, at: 3 }, 3);
    q = enqueueAction(q, { kind: "like", postId: POST, on: false, at: 4 }, 4);
    expect(q).toEqual([
      { kind: "save", postId: POST, on: true, at: 2 },
      { kind: "like", postId: OTHER, on: true, at: 3 },
      { kind: "like", postId: POST, on: false, at: 4 },
    ]);
  });
  it("garde chaque commentaire, sans doublon du même envoi", () => {
    let q: QueuedAction[] = [];
    q = enqueueAction(q, { kind: "comment", id: "a", postId: POST, body: "Bravo", at: 1 }, 1);
    q = enqueueAction(q, { kind: "comment", id: "b", postId: POST, body: "Encore", at: 2 }, 2);
    q = enqueueAction(q, { kind: "comment", id: "a", postId: POST, body: "Bravo", at: 3 }, 3);
    expect(q.map((a) => (a.kind === "comment" ? a.id : ""))).toEqual(["b", "a"]);
  });
  it("oublie les actions de plus de 7 jours et plafonne la file", () => {
    const old: QueuedAction = { kind: "like", postId: POST, on: true, at: 0 };
    expect(pruneQueue([old], QUEUE_TTL_MS + 1)).toEqual([]);
    const many: QueuedAction[] = Array.from({ length: QUEUE_MAX + 5 }, (_, i) => ({ kind: "comment", id: String(i), postId: POST, body: "x", at: i }));
    const kept = pruneQueue(many, 100);
    expect(kept).toHaveLength(QUEUE_MAX);
    expect(kept[0]).toMatchObject({ id: "5" });
  });
  it("ignore un contenu de file illisible ou fabriqué", () => {
    expect(parseQueue("pas du json")).toEqual([]);
    expect(parseQueue(JSON.stringify([{ kind: "gift", postId: POST, on: true, at: 1 }, { kind: "like", postId: "x", on: true, at: 1 }]))).toEqual([]);
    expect(parseQueue(JSON.stringify([{ kind: "like", postId: POST, on: true, at: 1 }]))).toHaveLength(1);
  });
  it("une panne de réseau garde l'action, un refus du serveur la retire", () => {
    expect(isNetworkFailure("TypeError: Failed to fetch", true)).toBe(true);
    expect(isNetworkFailure("n'importe", false)).toBe(true);
    expect(isNetworkFailure("new row violates row-level security policy", true)).toBe(false);
  });
});
