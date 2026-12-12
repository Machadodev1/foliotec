import type { AiProtocol, AiProviderConfig, AiProviderId } from "@/types";

export interface AiModelOption {
  id: string;
  label: string;
  hint: string;
  supportsVision: boolean;
  recommended?: boolean;
}

export interface AiProviderDefinition {
  id: AiProviderId;
  name: string;
  shortName: string;
  protocol: AiProtocol;
  baseUrl?: string;
  isFreeTier?: boolean;
  badge?: string;
  description: string;
  apiKeyUrl?: string;
  apiKeyHostLabel?: string;
  apiKeyPlaceholder: string;
  defaultModel: string;
  models: AiModelOption[];
}

export interface CustomProviderPreset {
  id: string;
  name: string;
  keywords: string[];
  protocol: AiProtocol;
  baseUrl: string;
  defaultModel: string;
  apiKeyPlaceholder: string;
  apiKeyUrl?: string;
}

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const AI_PROVIDERS: readonly AiProviderDefinition[] = [
  {
    id: "google",
    name: "Google AI Studio",
    shortName: "Gemini",
    protocol: "google",
    isFreeTier: true,
    badge: "Gratis",
    description:
      "Opción gratuita recomendada sin tarjeta de crédito desde tu cuenta de Google.",
    apiKeyUrl: "https://aistudio.google.com/apikey",
    apiKeyHostLabel: "aistudio.google.com/apikey",
    apiKeyPlaceholder: "AIzaSy...",
    defaultModel: DEFAULT_GEMINI_MODEL,
    models: [
      {
        id: "gemini-3.5-flash-lite",
        label: "Gemini 3.5 Flash Lite",
        hint: "Gratis · Ultra rápido y multimodal (Recomendado)",
        supportsVision: true,
        recommended: true,
      },
      {
        id: "gemini-3.5-flash",
        label: "Gemini 3.5 Flash",
        hint: "Alta precisión en redacción contractual y visión",
        supportsVision: true,
      },
      {
        id: "gemini-2.5-flash",
        label: "Gemini 2.5 Flash",
        hint: "Estable · Nivel gratuito con soporte multimodal",
        supportsVision: true,
      },
      {
        id: "gemini-2.5-flash-lite",
        label: "Gemini 2.5 Flash Lite",
        hint: "Ligero · Alta cuota de solicitudes gratuitas",
        supportsVision: true,
      },
      {
        id: "gemini-2.5-pro",
        label: "Gemini 2.5 Pro",
        hint: "Razonamiento profundo para auditorías extensas",
        supportsVision: true,
      },
    ],
  },
  {
    id: "openai",
    name: "OpenAI (ChatGPT)",
    shortName: "OpenAI",
    protocol: "openai-compatible",
    baseUrl: "https://api.openai.com/v1",
    badge: "Popular",
    description:
      "Modelos oficiales GPT de OpenAI con soporte para redacción técnica y análisis visual.",
    apiKeyUrl: "https://platform.openai.com/api-keys",
    apiKeyHostLabel: "platform.openai.com/api-keys",
    apiKeyPlaceholder: "sk-proj-...",
    defaultModel: "gpt-4.1-mini",
    models: [
      {
        id: "gpt-4.1-mini",
        label: "GPT-4.1 Mini",
        hint: "Rápido, económico y multimodal (Recomendado)",
        supportsVision: true,
        recommended: true,
      },
      {
        id: "gpt-4.1",
        label: "GPT-4.1",
        hint: "Alta precisión en instrucciones complejas y visión",
        supportsVision: true,
      },
      {
        id: "gpt-5-mini",
        label: "GPT-5 Mini",
        hint: "Nueva generación · Razonamiento ágil multimodal",
        supportsVision: true,
      },
      {
        id: "gpt-5",
        label: "GPT-5",
        hint: "Máxima capacidad analítica y documental",
        supportsVision: true,
      },
      {
        id: "gpt-4o-mini",
        label: "GPT-4o Mini",
        hint: "Clásico ligero multimodal",
        supportsVision: true,
      },
      {
        id: "gpt-4o",
        label: "GPT-4o",
        hint: "Multimodal completo de propósito general",
        supportsVision: true,
      },
    ],
  },
  {
    id: "anthropic",
    name: "Anthropic (Claude)",
    shortName: "Claude",
    protocol: "anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    badge: "Redacción",
    description:
      "Modelos Claude reconocidos por su calidad de redacción formal en español y visión.",
    apiKeyUrl: "https://console.anthropic.com/settings/keys",
    apiKeyHostLabel: "console.anthropic.com/settings/keys",
    apiKeyPlaceholder: "sk-ant-api03-...",
    defaultModel: "claude-sonnet-4-5",
    models: [
      {
        id: "claude-sonnet-4-5",
        label: "Claude Sonnet 4.5",
        hint: "Excelente redacción institucional y visión (Recomendado)",
        supportsVision: true,
        recommended: true,
      },
      {
        id: "claude-haiku-4-5",
        label: "Claude Haiku 4.5",
        hint: "Alta velocidad y bajo costo con soporte visual",
        supportsVision: true,
      },
      {
        id: "claude-sonnet-4-6",
        label: "Claude Sonnet 4.6",
        hint: "Última generación Sonnet para auditoría detallada",
        supportsVision: true,
      },
      {
        id: "claude-opus-4-6",
        label: "Claude Opus 4.6",
        hint: "Máxima profundidad jurídica y técnica",
        supportsVision: true,
      },
    ],
  },
  {
    id: "groq",
    name: "Groq Cloud",
    shortName: "Groq",
    protocol: "openai-compatible",
    baseUrl: "https://api.groq.com/openai/v1",
    isFreeTier: true,
    badge: "Ultra rápido",
    description:
      "Inferencia instantánea con nivel gratuito para modelos abiertos Llama y GPT-OSS.",
    apiKeyUrl: "https://console.groq.com/keys",
    apiKeyHostLabel: "console.groq.com/keys",
    apiKeyPlaceholder: "gsk_...",
    defaultModel: "llama-3.3-70b-versatile",
    models: [
      {
        id: "llama-3.3-70b-versatile",
        label: "Llama 3.3 70B Versatile",
        hint: "Excelente redacción técnica · Nivel gratuito (Recomendado)",
        supportsVision: false,
        recommended: true,
      },
      {
        id: "meta-llama/llama-4-scout-17b-16e-instruct",
        label: "Llama 4 Scout 17B",
        hint: "Multimodal con análisis de evidencias visuales",
        supportsVision: true,
      },
      {
        id: "openai/gpt-oss-120b",
        label: "GPT-OSS 120B",
        hint: "Modelo abierto de gran escala en LPU Groq",
        supportsVision: false,
      },
      {
        id: "llama-3.1-8b-instant",
        label: "Llama 3.1 8B Instant",
        hint: "Respuesta instantánea para borradores rápidos",
        supportsVision: false,
      },
    ],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    shortName: "DeepSeek",
    protocol: "openai-compatible",
    baseUrl: "https://api.deepseek.com/v1",
    badge: "Económico",
    description:
      "Modelos DeepSeek V3 y R1 con altísima relación calidad/costo para texto y auditoría.",
    apiKeyUrl: "https://platform.deepseek.com/api_keys",
    apiKeyHostLabel: "platform.deepseek.com/api_keys",
    apiKeyPlaceholder: "sk-...",
    defaultModel: "deepseek-chat",
    models: [
      {
        id: "deepseek-chat",
        label: "DeepSeek V3 (Chat)",
        hint: "Rápido, preciso en español y muy económico (Recomendado)",
        supportsVision: false,
        recommended: true,
      },
      {
        id: "deepseek-reasoner",
        label: "DeepSeek R1 (Reasoner)",
        hint: "Razonamiento profundo para auditar informes",
        supportsVision: false,
      },
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    shortName: "OpenRouter",
    protocol: "openai-compatible",
    baseUrl: "https://openrouter.ai/api/v1",
    badge: "Universal",
    description:
      "Conecta cientos de modelos (OpenAI, Claude, Gemini, Llama, Qwen) con una sola llave.",
    apiKeyUrl: "https://openrouter.ai/keys",
    apiKeyHostLabel: "openrouter.ai/keys",
    apiKeyPlaceholder: "sk-or-v1-...",
    defaultModel: "google/gemini-2.5-flash",
    models: [
      {
        id: "google/gemini-2.5-flash",
        label: "Google: Gemini 2.5 Flash",
        hint: "Multimodal rápido vía OpenRouter (Recomendado)",
        supportsVision: true,
        recommended: true,
      },
      {
        id: "openai/gpt-4.1-mini",
        label: "OpenAI: GPT-4.1 Mini",
        hint: "Equilibrio costo/calidad con visión",
        supportsVision: true,
      },
      {
        id: "anthropic/claude-sonnet-4.5",
        label: "Anthropic: Claude Sonnet 4.5",
        hint: "Redacción contractual superior con visión",
        supportsVision: true,
      },
      {
        id: "deepseek/deepseek-chat",
        label: "DeepSeek: V3 Chat",
        hint: "Redacción y auditoría económica",
        supportsVision: false,
      },
      {
        id: "meta-llama/llama-3.3-70b-instruct:free",
        label: "Meta: Llama 3.3 70B (Free)",
        hint: "Modelo gratuito comunitario en OpenRouter",
        supportsVision: false,
      },
    ],
  },
  {
    id: "mistral",
    name: "Mistral AI",
    shortName: "Mistral",
    protocol: "openai-compatible",
    baseUrl: "https://api.mistral.ai/v1",
    description:
      "Modelos europeos Mistral y Pixtral para redacción ejecutiva y visión documental.",
    apiKeyUrl: "https://console.mistral.ai/api-keys",
    apiKeyHostLabel: "console.mistral.ai/api-keys",
    apiKeyPlaceholder: "Pega tu Mistral API Key...",
    defaultModel: "mistral-small-latest",
    models: [
      {
        id: "mistral-small-latest",
        label: "Mistral Small",
        hint: "Ágil, multimodal y multilingüe (Recomendado)",
        supportsVision: true,
        recommended: true,
      },
      {
        id: "mistral-large-latest",
        label: "Mistral Large",
        hint: "Máxima precisión de Mistral AI",
        supportsVision: false,
      },
      {
        id: "pixtral-large-latest",
        label: "Pixtral Large",
        hint: "Especializado en análisis de capturas y documentos",
        supportsVision: true,
      },
    ],
  },
  {
    id: "custom",
    name: "Otro Proveedor (Personalizado)",
    shortName: "Personalizado",
    protocol: "openai-compatible",
    baseUrl: "https://api.x.ai/v1",
    badge: "Flexible",
    description:
      "Escribe el nombre de cualquier proveedor compatible (xAI Grok, Together, Fireworks, Perplexity, Azure, Ollama, etc.), su endpoint, modelo y API Key.",
    apiKeyPlaceholder: "sk-...",
    defaultModel: "grok-2-latest",
    models: [],
  },
];

export const CUSTOM_PROVIDER_PRESETS: readonly CustomProviderPreset[] = [
  {
    id: "xai",
    name: "xAI (Grok)",
    keywords: ["xai", "grok", "x.ai"],
    protocol: "openai-compatible",
    baseUrl: "https://api.x.ai/v1",
    defaultModel: "grok-2-latest",
    apiKeyPlaceholder: "xai-...",
    apiKeyUrl: "https://console.x.ai/",
  },
  {
    id: "together",
    name: "Together AI",
    keywords: ["together"],
    protocol: "openai-compatible",
    baseUrl: "https://api.together.xyz/v1",
    defaultModel: "meta-llama/Llama-3.3-70B-Instruct-Turbo",
    apiKeyPlaceholder: "tgp_v1_...",
    apiKeyUrl: "https://api.together.ai/settings/api-keys",
  },
  {
    id: "fireworks",
    name: "Fireworks AI",
    keywords: ["fireworks"],
    protocol: "openai-compatible",
    baseUrl: "https://api.fireworks.ai/inference/v1",
    defaultModel: "accounts/fireworks/models/llama-v3p3-70b-instruct",
    apiKeyPlaceholder: "fw_...",
    apiKeyUrl: "https://fireworks.ai/account/api-keys",
  },
  {
    id: "cerebras",
    name: "Cerebras",
    keywords: ["cerebras"],
    protocol: "openai-compatible",
    baseUrl: "https://api.cerebras.ai/v1",
    defaultModel: "llama-3.3-70b",
    apiKeyPlaceholder: "csk-...",
    apiKeyUrl: "https://cloud.cerebras.ai/",
  },
  {
    id: "perplexity",
    name: "Perplexity",
    keywords: ["perplexity", "pplx", "sonar"],
    protocol: "openai-compatible",
    baseUrl: "https://api.perplexity.ai",
    defaultModel: "sonar-pro",
    apiKeyPlaceholder: "pplx-...",
    apiKeyUrl: "https://www.perplexity.ai/settings/api",
  },
  {
    id: "cohere",
    name: "Cohere",
    keywords: ["cohere", "command"],
    protocol: "openai-compatible",
    baseUrl: "https://api.cohere.ai/compatibility/v1",
    defaultModel: "command-a-03-2025",
    apiKeyPlaceholder: "Pega tu Cohere API Key...",
    apiKeyUrl: "https://dashboard.cohere.com/api-keys",
  },
  {
    id: "ollama",
    name: "Ollama (Local)",
    keywords: ["ollama", "local"],
    protocol: "openai-compatible",
    baseUrl: "http://localhost:11434/v1",
    defaultModel: "llama3.2",
    apiKeyPlaceholder: "ollama (cualquier texto en entorno local)",
  },
];

export const DEFAULT_AI_PROVIDER_CONFIG: AiProviderConfig = {
  providerId: "google",
  model: DEFAULT_GEMINI_MODEL,
  apiKey: null,
  savedKeys: {},
  savedModels: {
    google: DEFAULT_GEMINI_MODEL,
  },
};

export function getProviderDefinition(
  providerId: AiProviderId
): AiProviderDefinition {
  return (
    AI_PROVIDERS.find((p) => p.id === providerId) ?? AI_PROVIDERS[0]
  );
}

export function inferPresetFromProviderName(
  rawName: string
): CustomProviderPreset | null {
  const lowered = rawName.trim().toLowerCase();
  if (!lowered) return null;
  return (
    CUSTOM_PROVIDER_PRESETS.find((preset) =>
      preset.keywords.some((kw) => lowered.includes(kw))
    ) ?? null
  );
}

export function isValidProviderId(val: unknown): val is AiProviderId {
  return (
    typeof val === "string" &&
    AI_PROVIDERS.some((provider) => provider.id === val)
  );
}

export function normalizeAiProviderConfig(
  raw: Partial<AiProviderConfig> | null | undefined,
  legacyGeminiKey?: string | null
): AiProviderConfig {
  const cleanLegacy = legacyGeminiKey?.trim() || null;

  if (!raw) {
    return {
      providerId: "google",
      model: DEFAULT_GEMINI_MODEL,
      apiKey: cleanLegacy,
      savedKeys: cleanLegacy ? { google: cleanLegacy } : {},
      savedModels: { google: DEFAULT_GEMINI_MODEL },
    };
  }

  const providerId: AiProviderId = isValidProviderId(raw.providerId)
    ? raw.providerId
    : "google";
  const def = getProviderDefinition(providerId);

  const savedKeys: Partial<Record<AiProviderId, string>> = {};
  if (raw.savedKeys && typeof raw.savedKeys === "object") {
    for (const [k, v] of Object.entries(raw.savedKeys)) {
      if (isValidProviderId(k) && typeof v === "string" && v.trim()) {
        savedKeys[k] = v.trim();
      }
    }
  }
  if (cleanLegacy && !savedKeys.google) {
    savedKeys.google = cleanLegacy;
  }

  const savedModels: Partial<Record<AiProviderId, string>> = {};
  if (raw.savedModels && typeof raw.savedModels === "object") {
    for (const [k, v] of Object.entries(raw.savedModels)) {
      if (isValidProviderId(k) && typeof v === "string" && v.trim()) {
        savedModels[k] = v.trim();
      }
    }
  }

  const directKey = typeof raw.apiKey === "string" && raw.apiKey.trim()
    ? raw.apiKey.trim()
    : null;

  const resolvedApiKey =
    directKey ??
    savedKeys[providerId] ??
    (providerId === "google" ? cleanLegacy : null) ??
    null;

  if (resolvedApiKey) {
    savedKeys[providerId] = resolvedApiKey;
  }

  const resolvedModel =
    (typeof raw.model === "string" && raw.model.trim()) ||
    savedModels[providerId] ||
    def.defaultModel;

  savedModels[providerId] = resolvedModel;

  const protocol: AiProtocol =
    raw.protocol === "google" ||
    raw.protocol === "anthropic" ||
    raw.protocol === "openai-compatible"
      ? raw.protocol
      : def.protocol;

  return {
    providerId,
    model: resolvedModel,
    apiKey: resolvedApiKey,
    customProviderName: raw.customProviderName?.trim() || undefined,
    baseUrl: raw.baseUrl?.trim() || def.baseUrl,
    protocol,
    savedKeys,
    savedModels,
  };
}

export interface EffectiveAiProviderMeta {
  providerId: AiProviderId;
  providerName: string;
  shortProviderName: string;
  protocol: AiProtocol;
  baseUrl?: string;
  modelId: string;
  modelLabel: string;
  capsuleLabel: string;
  hasApiKey: boolean;
  supportsVisionHint: boolean;
}

export function resolveEffectiveProviderMeta(
  config: AiProviderConfig | null | undefined
): EffectiveAiProviderMeta {
  const normalized = normalizeAiProviderConfig(config);
  const def = getProviderDefinition(normalized.providerId);

  const isCustom = normalized.providerId === "custom";
  const providerName = isCustom
    ? normalized.customProviderName?.trim() || "Proveedor Personalizado"
    : def.name;
  const shortProviderName = isCustom
    ? (normalized.customProviderName?.trim() || "IA Custom").slice(0, 16)
    : def.shortName;

  const knownModel = def.models.find((m) => m.id === normalized.model);
  const modelLabel = knownModel ? knownModel.label : normalized.model;

  const hasApiKey = Boolean(normalized.apiKey?.trim());

  let capsuleLabel = "IA Gratis / BYOK";
  if (hasApiKey) {
    if (normalized.providerId === "google") {
      capsuleLabel = modelLabel.replace(/^Gemini\s+/i, "Gemini ");
    } else {
      const compactModel = modelLabel
        .replace(/^(Google|OpenAI|Anthropic|DeepSeek|Meta):\s*/i, "")
        .split(/\s+/)
        .slice(0, 2)
        .join(" ");
      capsuleLabel = `${shortProviderName} · ${compactModel}`;
    }
  }

  return {
    providerId: normalized.providerId,
    providerName,
    shortProviderName,
    protocol: normalized.protocol ?? def.protocol,
    baseUrl: normalized.baseUrl || def.baseUrl,
    modelId: normalized.model,
    modelLabel,
    capsuleLabel,
    hasApiKey,
    supportsVisionHint: knownModel ? knownModel.supportsVision : true,
  };
}
