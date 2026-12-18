// Accès direct à l'API Google Gemini (remplace la passerelle IA Lovable).
// Secrets : GEMINI_API_KEY (obligatoire), GEMINI_TEXT_MODEL / GEMINI_IMAGE_MODEL (facultatifs).
// Mêmes modèles que l'ancienne configuration Lovable par défaut.

const API = "https://generativelanguage.googleapis.com/v1beta/models";
export const TEXT_MODEL = Deno.env.get("GEMINI_TEXT_MODEL") ?? "gemini-3-flash-preview";
export const IMAGE_MODEL = Deno.env.get("GEMINI_IMAGE_MODEL") ?? "gemini-3-pro-image-preview";
/** Modèle de secours pour le texte, utilisé si le modèle principal ne répond pas après les nouvelles tentatives. */
export const TEXT_FALLBACK_MODEL = Deno.env.get("GEMINI_TEXT_FALLBACK_MODEL") ?? "gemini-3.5-flash-lite";

/** Erreur portant un statut HTTP à renvoyer au client (429 quota, 402 facturation). */
export class GeminiError extends Error {
  constructor(message: string, public status: number, public retryable = false) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Part = { text?: string; inlineData?: { mimeType: string; data: string } };

async function generate(model: string, body: Record<string, unknown>): Promise<Part[]> {
  const key = Deno.env.get("GEMINI_API_KEY");
  if (!key) throw new GeminiError("GEMINI_API_KEY non configurée", 500);
  let res: Response;
  try {
    res = await fetch(`${API}/${model}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (e) {
    // Coupure réseau ou délai dépassé : passager, on peut réessayer.
    console.error("Gemini réseau :", model, e?.message ?? e);
    throw new GeminiError("Service IA injoignable", 503, true);
  }
  if (!res.ok) {
    const detail = await res.text();
    console.error("Gemini error:", res.status, detail);
    // Formule gratuite de Google sans droit à ce modèle (« limit: 0 ») : ce n'est pas une limite
    // passagère, il faut activer la facturation du compte Google (Google AI Studio).
    if (res.status === 429 && /limit:\s*0|free_tier/i.test(detail)) {
      throw new GeminiError("La création d'images par IA nécessite d'activer la facturation du compte Google (Google AI Studio).", 402);
    }
    if (res.status === 429) throw new GeminiError("Limite de requêtes atteinte, réessayez plus tard.", 429, true);
    if (res.status === 403 || /billing|quota/i.test(detail)) throw new GeminiError("Crédits ou quota IA insuffisants.", 402);
    // 500 / 503 (Google surchargé) / 504 : passager. 404 : modèle retiré, le modèle de secours peut répondre.
    throw new GeminiError("Erreur du service IA", 502, res.status >= 500 || res.status === 404);
  }
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts ?? [];
}

/**
 * Texte : jusqu'à 3 essais sur le modèle principal (attente 2 s puis 5 s) quand l'erreur est passagère,
 * puis un essai sur le modèle de secours. Les erreurs définitives (facturation, quota nul) remontent aussitôt.
 */
async function generateTextModel(body: Record<string, unknown>, parse?: (parts: Part[]) => unknown): Promise<any> {
  const plan: [string, number][] = [[TEXT_MODEL, 0], [TEXT_MODEL, 2000], [TEXT_MODEL, 5000]];
  if (TEXT_FALLBACK_MODEL && TEXT_FALLBACK_MODEL !== TEXT_MODEL) plan.push([TEXT_FALLBACK_MODEL, 1000]);
  let last: unknown = null;
  for (const [model, wait] of plan) {
    if (wait) await sleep(wait);
    try {
      const parts = await generate(model, body);
      return parse ? parse(parts) : parts;
    } catch (e) {
      last = e;
      if (!(e instanceof GeminiError) || !e.retryable) throw e;
      console.error("Gemini nouvel essai :", model, e.status, e.message);
    }
  }
  throw last;
}

export async function generateText(system: string, prompt: string): Promise<string> {
  const parts: Part[] = await generateTextModel({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts: [{ text: prompt }] }],
  });
  return parts.map((p) => p.text ?? "").join("").trim();
}

/**
 * Réponse JSON structurée. `parts` peut contenir un document (PDF en base64) en plus du texte.
 * Renvoie l'objet décodé ; lève GeminiError si la réponse n'est pas du JSON.
 */
export async function generateJson<T = unknown>(
  system: string,
  parts: Part[],
  schema?: Record<string, unknown>,
): Promise<T> {
  return await generateTextModel({
    systemInstruction: { parts: [{ text: system }] },
    contents: [{ role: "user", parts }],
    generationConfig: {
      responseMimeType: "application/json",
      ...(schema ? { responseSchema: schema } : {}),
      temperature: 0.2,
    },
  }, (out) => {
    const text = out.map((p) => p.text ?? "").join("").trim();
    try {
      return JSON.parse(text) as T;
    } catch {
      // Réponse coupée ou vide : on retente (même modèle puis secours).
      throw new GeminiError("Réponse de l'IA illisible", 502, true);
    }
  });
}

export async function generateImage(prompt: string): Promise<{ bytes: Uint8Array; mimeType: string }> {
  const parts = await generate(IMAGE_MODEL, {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseModalities: ["TEXT", "IMAGE"] },
  });
  const img = parts.find((p) => p.inlineData?.data);
  if (!img?.inlineData) throw new GeminiError("Aucune image générée par l'IA", 502);
  const bytes = Uint8Array.from(atob(img.inlineData.data), (c) => c.charCodeAt(0));
  return { bytes, mimeType: img.inlineData.mimeType || "image/png" };
}
