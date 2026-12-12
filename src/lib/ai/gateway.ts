import { GoogleGenAI, type Schema } from "@google/genai";
import type { AiProtocol, AiProviderConfig } from "@/types";
import {
  normalizeAiProviderConfig,
  resolveEffectiveProviderMeta,
} from "@/lib/ai/providers";

export interface AiAttachment {
  mimeType: string;
  dataBase64: string;
}

export interface UnifiedAiRequest {
  config: AiProviderConfig;
  systemInstruction?: string;
  userText: string;
  attachments?: AiAttachment[];
  temperature?: number;
  maxOutputTokens?: number;
  expectJson?: boolean;
  /** Esquema nativo opcional para Google GenAI. */
  geminiSchema?: Schema;
  /** Descripción explícita del JSON esperado para OpenAI/Anthropic/Groq/DeepSeek/Custom. */
  jsonSchemaInstruction?: string;
}

export class VisionUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VisionUnsupportedError";
  }
}

export function humanizeAiProviderError(
  err: unknown,
  providerLabel: string
): string {
  const raw = err instanceof Error ? err.message : String(err);

  if (/API_KEY_INVALID|API key not valid|invalid_api_key|authentication_error|Unauthorized|401|403/i.test(raw)) {
    return `La API Key ingresada no es válida o no tiene permisos activos en ${providerLabel}.`;
  }
  if (/insufficient_quota|credit balance is too low|Insufficient Balance|402/i.test(raw)) {
    return `Tu cuenta en ${providerLabel} no tiene saldo o créditos disponibles. Verifica tu plan o usa Google AI Studio (Gratis).`;
  }
  if (/429|RESOURCE_EXHAUSTED|rate_limit|quota/i.test(raw)) {
    return `Se alcanzó temporalmente el límite de solicitudes en ${providerLabel}. Espera unos segundos e intenta de nuevo.`;
  }
  if (/model_not_found|does not exist|not found for API version|invalid model|unknown model|404/i.test(raw)) {
    return `El modelo seleccionado no existe o no está habilitado para tu llave en ${providerLabel}. Verifica el ID del modelo.`;
  }
  if (/fetch|network|Failed to fetch|ECONNREFUSED|ENOTFOUND|ETIMEDOUT/i.test(raw)) {
    return `No se pudo establecer conexión con ${providerLabel}. Verifica tu internet o la URL base del proveedor.`;
  }
  return raw || `Error al comunicarse con ${providerLabel}.`;
}

export function validateExternalBaseUrl(rawUrl: string): {
  valid: boolean;
  normalizedUrl?: string;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      error: "Debes ingresar la URL base del endpoint del proveedor.",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      error: "La URL base no tiene un formato válido (ej. https://api.openai.com/v1).",
    };
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return {
      valid: false,
      error: "La URL base debe iniciar con https:// (o http:// en entorno local).",
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isLocalHost =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "[::1]";

  const isPrivateNetwork =
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host === "0.0.0.0" ||
    host.endsWith(".internal");

  const isProd = process.env.NODE_ENV === "production";

  if (isPrivateNetwork || (isProd && (isLocalHost || parsed.protocol !== "https:"))) {
    return {
      valid: false,
      error:
        "Por seguridad, en producción solo se permiten endpoints públicos con HTTPS.",
    };
  }

  const cleaned = trimmed
    .replace(/\/+$/, "")
    .replace(/\/chat\/completions$/i, "")
    .replace(/\/messages$/i, "");

  return { valid: true, normalizedUrl: cleaned };
}

function buildSystemPromptWithJsonRule(
  systemInstruction?: string,
  expectJson?: boolean,
  jsonSchemaInstruction?: string
): string | undefined {
  const parts: string[] = [];
  if (systemInstruction?.trim()) {
    parts.push(systemInstruction.trim());
  }
  if (expectJson) {
    parts.push(
      "INSTRUCCIÓN DE FORMATO OBLIGATORIA: Responde ÚNICAMENTE con un objeto JSON válido (RFC 8259). NO incluyas bloques markdown ```json, explicaciones previas ni texto fuera de las llaves {}."
    );
    if (jsonSchemaInstruction?.trim()) {
      parts.push(`Estructura JSON exacta requerida:\n${jsonSchemaInstruction.trim()}`);
    }
  }
  return parts.length > 0 ? parts.join("\n\n") : undefined;
}

export async function executeGoogleProtocol(
  req: UnifiedAiRequest
): Promise<string> {
  const cleanKey = req.config.apiKey?.trim();
  if (!cleanKey) {
    throw new Error("Debes configurar una API Key válida.");
  }

  const ai = new GoogleGenAI({ apiKey: cleanKey });

  const parts: Array<
    { text: string } | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (req.attachments?.length) {
    for (const att of req.attachments) {
      parts.push({
        inlineData: {
          data: att.dataBase64,
          mimeType: att.mimeType,
        },
      });
    }
  }
  parts.push({ text: req.userText });

  const response = await ai.models.generateContent({
    model: req.config.model,
    contents: parts.length === 1 ? req.userText : parts,
    config: {
      temperature: req.temperature ?? 0.2,
      ...(req.maxOutputTokens ? { maxOutputTokens: req.maxOutputTokens } : {}),
      ...(req.expectJson ? { responseMimeType: "application/json" } : {}),
      ...(req.expectJson && req.geminiSchema
        ? { responseSchema: req.geminiSchema }
        : {}),
      ...(req.systemInstruction
        ? {
            systemInstruction: req.geminiSchema
              ? req.systemInstruction
              : buildSystemPromptWithJsonRule(
                  req.systemInstruction,
                  req.expectJson,
                  req.jsonSchemaInstruction
                ),
          }
        : {}),
    },
  });

  return response.text?.trim() ?? "";
}

function isReasoningStyleModel(modelId: string): boolean {
  return /^(o1|o3|o4|gpt-5|deepseek-reasoner)/i.test(modelId.trim());
}

async function extractProviderErrorDetail(res: Response): Promise<string> {
  const text = await res.text().catch(() => "");
  if (!text) return `HTTP ${res.status}`;
  try {
    const parsed = JSON.parse(text) as {
      error?: { message?: string; type?: string; code?: string } | string;
      message?: string;
    };
    if (typeof parsed.error === "string") return `${res.status}: ${parsed.error}`;
    if (parsed.error?.message) {
      return `${res.status} (${parsed.error.code || parsed.error.type || "error"}): ${parsed.error.message}`;
    }
    if (parsed.message) return `${res.status}: ${parsed.message}`;
  } catch {
    // Plain text error body
  }
  return `${res.status}: ${text.slice(0, 260)}`;
}

export async function executeOpenAiCompatibleProtocol(
  req: UnifiedAiRequest
): Promise<string> {
  const cleanKey = req.config.apiKey?.trim();
  if (!cleanKey) {
    throw new Error("Debes ingresar la API Key del proveedor seleccionado.");
  }

  const rawBaseUrl = req.config.baseUrl || "https://api.openai.com/v1";
  const urlCheck = validateExternalBaseUrl(rawBaseUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    throw new Error(urlCheck.error || "URL base inválida.");
  }

  const endpoint = `${urlCheck.normalizedUrl}/chat/completions`;
  const systemText = buildSystemPromptWithJsonRule(
    req.systemInstruction,
    req.expectJson,
    req.jsonSchemaInstruction
  );

  const messages: Array<{
    role: "system" | "user";
    content:
      | string
      | Array<
          | { type: "text"; text: string }
          | { type: "image_url"; image_url: { url: string } }
          | {
              type: "file";
              file: { filename: string; file_data: string };
            }
        >;
  }> = [];

  if (systemText) {
    messages.push({ role: "system", content: systemText });
  }

  const hasAttachments = Boolean(req.attachments && req.attachments.length > 0);
  if (!hasAttachments) {
    messages.push({ role: "user", content: req.userText });
  } else {
    const contentParts: Array<
      | { type: "text"; text: string }
      | { type: "image_url"; image_url: { url: string } }
      | { type: "file"; file: { filename: string; file_data: string } }
    > = [];

    for (const att of req.attachments ?? []) {
      if (att.mimeType.startsWith("image/")) {
        contentParts.push({
          type: "image_url",
          image_url: {
            url: `data:${att.mimeType};base64,${att.dataBase64}`,
          },
        });
      } else if (
        att.mimeType === "application/pdf" &&
        urlCheck.normalizedUrl.includes("api.openai.com")
      ) {
        contentParts.push({
          type: "file",
          file: {
            filename: "documento_contractual.pdf",
            file_data: `data:application/pdf;base64,${att.dataBase64}`,
          },
        });
      }
    }

    contentParts.push({ type: "text", text: req.userText });
    messages.push({ role: "user", content: contentParts });
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${cleanKey}`,
  };

  if (urlCheck.normalizedUrl.includes("openrouter.ai")) {
    headers["HTTP-Referer"] = "https://foliotec.sena.edu.co";
    headers["X-Title"] = "FolioTec SENA";
  }

  const reasoningModel = isReasoningStyleModel(req.config.model);
  const isOpenAiOfficial = urlCheck.normalizedUrl.includes("api.openai.com");

  const buildPayload = (compatFallback: boolean): Record<string, unknown> => {
    const payload: Record<string, unknown> = {
      model: req.config.model,
      messages,
    };

    if (!compatFallback && !reasoningModel && req.temperature !== undefined) {
      payload.temperature = req.temperature;
    }

    if (req.maxOutputTokens) {
      if (isOpenAiOfficial && (reasoningModel || compatFallback)) {
        payload.max_completion_tokens = Math.max(req.maxOutputTokens, 64);
      } else if (!compatFallback) {
        payload.max_tokens = req.maxOutputTokens;
      }
    }

    if (req.expectJson && !reasoningModel && !compatFallback) {
      payload.response_format = { type: "json_object" };
    }

    return payload;
  };

  let res = await fetch(endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(buildPayload(false)),
  });

  if (!res.ok && res.status === 400) {
    const firstErr = await extractProviderErrorDetail(res);
    if (
      hasAttachments &&
      /image_url|vision|multimodal|image input|content must be a string|does not support image/i.test(
        firstErr
      )
    ) {
      throw new VisionUnsupportedError(firstErr);
    }

    if (
      /response_format|json_object|temperature|max_tokens|max_completion_tokens|unsupported/i.test(
        firstErr
      )
    ) {
      res = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(buildPayload(true)),
      });
    } else {
      throw new Error(firstErr);
    }
  }

  if (!res.ok) {
    const errDetail = await extractProviderErrorDetail(res);
    if (
      hasAttachments &&
      /image_url|vision|multimodal|image input|does not support image/i.test(
        errDetail
      )
    ) {
      throw new VisionUnsupportedError(errDetail);
    }
    throw new Error(errDetail);
  }

  const data = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | Array<{ type?: string; text?: string }>;
      };
    }>;
  };

  const rawContent = data.choices?.[0]?.message?.content;
  if (typeof rawContent === "string") {
    return rawContent.trim();
  }
  if (Array.isArray(rawContent)) {
    return rawContent
      .map((part) => part.text ?? "")
      .join("")
      .trim();
  }
  return "";
}

export async function executeAnthropicProtocol(
  req: UnifiedAiRequest
): Promise<string> {
  const cleanKey = req.config.apiKey?.trim();
  if (!cleanKey) {
    throw new Error("Debes ingresar una API Key de Anthropic.");
  }

  const rawBaseUrl = req.config.baseUrl || "https://api.anthropic.com/v1";
  const urlCheck = validateExternalBaseUrl(rawBaseUrl);
  if (!urlCheck.valid || !urlCheck.normalizedUrl) {
    throw new Error(urlCheck.error || "URL base de Anthropic inválida.");
  }

  const endpoint = `${urlCheck.normalizedUrl}/messages`;
  const systemText = buildSystemPromptWithJsonRule(
    req.systemInstruction,
    req.expectJson,
    req.jsonSchemaInstruction
  );

  const contentBlocks: Array<
    | { type: "text"; text: string }
    | {
        type: "image";
        source: { type: "base64"; media_type: string; data: string };
      }
    | {
        type: "document";
        source: { type: "base64"; media_type: "application/pdf"; data: string };
      }
  > = [];

  for (const att of req.attachments ?? []) {
    if (att.mimeType.startsWith("image/")) {
      contentBlocks.push({
        type: "image",
        source: {
          type: "base64",
          media_type: att.mimeType,
          data: att.dataBase64,
        },
      });
    } else if (att.mimeType === "application/pdf") {
      contentBlocks.push({
        type: "document",
        source: {
          type: "base64",
          media_type: "application/pdf",
          data: att.dataBase64,
        },
      });
    }
  }

  contentBlocks.push({ type: "text", text: req.userText });

  const body: Record<string, unknown> = {
    model: req.config.model,
    max_tokens: req.maxOutputTokens ?? 4096,
    temperature: req.temperature ?? 0.2,
    messages: [
      {
        role: "user",
        content: contentBlocks,
      },
    ],
  };

  if (systemText) {
    body.system = systemText;
  }

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": cleanKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const detail = await extractProviderErrorDetail(res);
    if (
      req.attachments?.length &&
      /image|vision|does not support images/i.test(detail)
    ) {
      throw new VisionUnsupportedError(detail);
    }
    throw new Error(detail);
  }

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };

  return (data.content ?? [])
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n")
    .trim();
}

export async function executeProtocolOnServer(
  req: UnifiedAiRequest
): Promise<string> {
  const normalized = normalizeAiProviderConfig(req.config);
  const meta = resolveEffectiveProviderMeta(normalized);
  const effectiveReq: UnifiedAiRequest = {
    ...req,
    config: {
      ...normalized,
      protocol: meta.protocol,
      baseUrl: meta.baseUrl,
    },
  };

  const protocol: AiProtocol = meta.protocol;
  if (protocol === "google") {
    return executeGoogleProtocol(effectiveReq);
  }
  if (protocol === "anthropic") {
    return executeAnthropicProtocol(effectiveReq);
  }
  return executeOpenAiCompatibleProtocol(effectiveReq);
}

/**
 * Ejecuta una generación IA desde el cliente:
 * - Si el protocolo es Google AI Studio estándar, usa el SDK directo desde el navegador.
 * - Si es OpenAI, Anthropic, Groq, DeepSeek, OpenRouter, Mistral o Personalizado,
 *   enruta a través del Route Handler stateless `/api/ai` para evitar bloqueos CORS
 *   sin almacenar jamás la API Key ni datos personales en el servidor.
 */
export async function executeUnifiedAiRequest(
  req: UnifiedAiRequest
): Promise<string> {
  const normalized = normalizeAiProviderConfig(req.config);
  const meta = resolveEffectiveProviderMeta(normalized);

  try {
    if (typeof window === "undefined") {
      return await executeProtocolOnServer({ ...req, config: normalized });
    }

    if (meta.protocol === "google") {
      return await executeGoogleProtocol({ ...req, config: normalized });
    }

    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "provider-generate",
        payload: {
          config: {
            providerId: normalized.providerId,
            model: normalized.model,
            apiKey: normalized.apiKey,
            customProviderName: normalized.customProviderName,
            baseUrl: meta.baseUrl,
            protocol: meta.protocol,
          },
          systemInstruction: req.systemInstruction,
          userText: req.userText,
          attachments: req.attachments,
          temperature: req.temperature,
          maxOutputTokens: req.maxOutputTokens,
          expectJson: req.expectJson,
          jsonSchemaInstruction: req.jsonSchemaInstruction,
        },
      }),
    });

    const data = (await res.json()) as {
      text?: string;
      error?: string;
      visionUnsupported?: boolean;
    };

    if (!res.ok) {
      if (data.visionUnsupported) {
        throw new VisionUnsupportedError(
          data.error || "El modelo seleccionado no soporta análisis de imágenes."
        );
      }
      throw new Error(data.error || `Error del proveedor (${res.status}).`);
    }

    return data.text?.trim() ?? "";
  } catch (err) {
    if (err instanceof VisionUnsupportedError) {
      throw err;
    }
    throw new Error(
      humanizeAiProviderError(
        err,
        `${meta.providerName} (${meta.modelLabel})`
      )
    );
  }
}
