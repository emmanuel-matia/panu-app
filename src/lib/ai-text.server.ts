/** Adaptateurs de texte du moteur IA PANU : un adaptateur par fournisseur, même entrée pour tous (serveur uniquement). */
import { cloudflareRun, optionalKey, providerError } from "./ai-providers.server";
import type { RoutedAttempt } from "./ai-router.server";
import type { AiCapability } from "./ai-routing-rules";

/** Gemini rapide d'abord (réponse en 1 à 3 s), puis le modèle plus complet en secours. */
const GEMINI_MODELS = ["gemini-flash-lite-latest", "gemini-flash-latest"];
const CLOUDFLARE_TEXT_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const OPENROUTER_MODEL = "openrouter/free";
const OPENAI_MODEL = "gpt-4o-mini";
const TIMEOUT_MS = 45_000;

export type ChatTurn = { role: "user" | "assistant"; content: string };
/** Pièce jointe (image ou PDF) encodée en base64, jamais enregistrée par PANU. */
export type ChatAttachment = { mime: string; data: string };
export type Chat = { system: string; user: string; history?: ChatTurn[]; attachment?: ChatAttachment };

async function gemini(key: string, model: string, chat: Chat): Promise<string> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: chat.system }] },
      contents: [
        ...(chat.history ?? []).map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] })),
        {
          role: "user",
          parts: [
            { text: chat.user },
            ...(chat.attachment ? [{ inlineData: { mimeType: chat.attachment.mime, data: chat.attachment.data } }] : []),
          ],
        },
      ],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw await providerError("Gemini", response);
  const body = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    promptFeedback?: { blockReason?: string };
  };
  if (body.promptFeedback?.blockReason) throw new Error("Gemini a bloqué cette demande.");
  return body.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
}

async function openAiCompatible(provider: string, url: string, key: string, model: string, chat: Chat): Promise<string> {
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: chat.system },
        ...(chat.history ?? []),
        {
          role: "user",
          content: chat.attachment
            ? [
                { type: "text", text: chat.user },
                { type: "image_url", image_url: { url: `data:${chat.attachment.mime};base64,${chat.attachment.data}` } },
              ]
            : chat.user,
        },
      ],
    }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw await providerError(provider, response);
  const body = (await response.json()) as { choices?: { message?: { content?: string | null } }[] };
  return body.choices?.[0]?.message?.content ?? "";
}

async function cloudflareText(token: string, chat: Chat): Promise<string> {
  const response = await cloudflareRun(token, CLOUDFLARE_TEXT_MODEL, {
    messages: [{ role: "system", content: chat.system }, ...(chat.history ?? []), { role: "user", content: chat.user }],
    max_tokens: 1500,
  });
  if (!response.ok) throw await providerError("Cloudflare", response);
  const body = (await response.json()) as { result?: { response?: string } };
  return body.result?.response ?? "";
}

function nonEmpty(id: RoutedAttempt<string>["id"], provider: string, run: () => Promise<string>): RoutedAttempt<string> {
  return {
    id,
    provider,
    run: async () => {
      const text = (await run()).trim();
      if (!text) throw new Error(`${provider} n'a renvoyé aucun texte.`);
      return text;
    },
  };
}

/** Type de demande : une pièce jointe demande un modèle capable d'analyser. */
export function textCapability(chat: Chat): AiCapability {
  return chat.attachment ? "vision" : "text";
}

/**
 * Adaptateurs de texte configurés pour cette demande. L'ordre réel est décidé par le moteur central.
 * Avec une pièce jointe : Gemini (images et PDF) et OpenAI (images) seulement.
 */
export function textAttempts(chat: Chat, options?: { geminiFirst?: "rapide" | "complet" }): RoutedAttempt<string>[] {
  // « complet » : le modèle Gemini le plus complet passe avant le plus rapide (réglage de PANU Assistant IA).
  const geminiModels = options?.geminiFirst === "complet" ? [...GEMINI_MODELS].reverse() : GEMINI_MODELS;
  const geminiKey = optionalKey("GEMINI_API_KEY");
  const cloudflareKey = optionalKey("CLOUDFLARE_API_TOKEN");
  const openrouterKey = optionalKey("OPENROUTER_API_KEY");
  const openaiKey = optionalKey("OPENAI_API_KEY");
  const attachment = chat.attachment;
  const image = attachment?.mime.startsWith("image/") ?? false;

  return [
    ...(geminiKey ? geminiModels.map((m) => nonEmpty("gemini", "Gemini", () => gemini(geminiKey, m, chat))) : []),
    ...(openaiKey && (!attachment || image)
      ? [nonEmpty("openai", "OpenAI", () => openAiCompatible("OpenAI", "https://api.openai.com/v1/chat/completions", openaiKey, OPENAI_MODEL, chat))]
      : []),
    ...(openrouterKey && !attachment
      ? [
          nonEmpty("openrouter", "OpenRouter", () =>
            openAiCompatible("OpenRouter", "https://openrouter.ai/api/v1/chat/completions", openrouterKey, OPENROUTER_MODEL, chat),
          ),
        ]
      : []),
    ...(cloudflareKey && !attachment ? [nonEmpty("cloudflare", "Cloudflare", () => cloudflareText(cloudflareKey, chat))] : []),
  ];
}
