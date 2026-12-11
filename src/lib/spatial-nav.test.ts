import { describe, expect, it } from "vitest";

import { directionOfKey, pickNext, type Box } from "./spatial-nav";

const box = (left: number, top: number, w = 100, h = 40): Box => ({ left, top, right: left + w, bottom: top + h });

describe("navigation aux touches directionnelles", () => {
  it("reconnaît les flèches, y compris les anciens noms des téléphones à touches", () => {
    expect(directionOfKey("ArrowDown")).toBe("down");
    expect(directionOfKey("Left")).toBe("left");
    expect(directionOfKey("Enter")).toBeNull();
  });
  it("va à l'élément le plus proche dans la direction, en préférant celui qui est aligné", () => {
    const from = box(100, 100);
    const below = box(100, 200);
    const belowFar = box(100, 400);
    const diagonal = box(400, 160);
    const right = box(260, 100);
    const all = [below, belowFar, diagonal, right];
    expect(pickNext(from, all, "down")).toBe(0);
    expect(pickNext(from, all, "right")).toBe(3);
    expect(pickNext(from, all, "up")).toBe(-1);
    expect(pickNext(from, all, "left")).toBe(-1);
  });
  it("parcourt une rangée de boutons côte à côte (menu du bas)", () => {
    const nav = [box(0, 700, 60), box(60, 700, 60), box(120, 700, 60)];
    expect(pickNext(nav[0]!, nav, "right")).toBe(1);
    expect(pickNext(nav[1]!, nav, "right")).toBe(2);
    expect(pickNext(nav[2]!, nav, "left")).toBe(1);
    expect(pickNext(nav[1]!, nav, "down")).toBe(-1);
  });
  it("ignore un candidat trop éloigné quand une distance maximale est fixée", () => {
    expect(pickNext(box(0, 0), [box(0, 5000)], "down", 1800)).toBe(-1);
    expect(pickNext(box(0, 0), [box(0, 500)], "down", 1800)).toBe(0);
  });
});
