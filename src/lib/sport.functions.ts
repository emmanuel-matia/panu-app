import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { SPORT_TABS } from "./sport-rules";
import { loadSportBoard, loadSportMatch } from "./sport.server";

const boardInput = z.object({
  tab: z.enum(SPORT_TABS),
  tz: z.number().int().min(-840).max(840),
  league: z.number().int().positive().optional(),
  manual: z.boolean().default(false),
});

/** Matchs d'un onglet de PANU SPORT, lus dans la mémoire du serveur (clé du fournisseur jamais envoyée au navigateur). */
export const getSportBoard = createServerFn({ method: "POST" })
  .inputValidator((d) => boardInput.parse(d))
  .handler(async ({ data }) => loadSportBoard(data));

/** Fiche d'un match ; null si PANU ne connaît pas ce match. */
export const getSportMatch = createServerFn({ method: "POST" })
  .inputValidator((d) => z.object({ id: z.number().int().positive(), manual: z.boolean().default(false) }).parse(d))
  .handler(async ({ data }) => loadSportMatch(data));
