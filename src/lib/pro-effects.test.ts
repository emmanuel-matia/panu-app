import { expect, it } from "vitest";
import { FX_BY_ID, FX_LIBRARY } from "./fx-library";
import { PRO_FX, PRO_FX_FAMILIES } from "./pro-effects";
import { PRO_FX_RENDER_IDS } from "./pro-effects-render";
import { FX_RENDER_IDS } from "./fx-render";
it("couvre les quinze familles avec des rendus réels sans remplacer les effets existants", () => {
  expect(PRO_FX_FAMILIES).toHaveLength(15);
  const rendered = new Set([...FX_RENDER_IDS, ...PRO_FX_RENDER_IDS]);
  for (const f of PRO_FX_FAMILIES) for (const id of f.ids) { expect(FX_BY_ID.has(id), id).toBe(true); expect(rendered.has(id), id).toBe(true); }
  expect(PRO_FX_RENDER_IDS.sort()).toEqual(PRO_FX.map((f) => f.id).sort());
  expect(FX_LIBRARY).toHaveLength(102);
});
