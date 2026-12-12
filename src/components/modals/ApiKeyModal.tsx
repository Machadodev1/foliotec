"use client";

import * as React from "react";
import {
  Sparkles,
  ExternalLink,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  Trash2,
  ShieldCheck,
  Loader2,
  Cpu,
  Globe,
  SlidersHorizontal,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/components/ui/cn";
import { validateAiProviderConfig } from "@/lib/gemini";
import {
  AI_PROVIDERS,
  CUSTOM_PROVIDER_PRESETS,
  DEFAULT_GEMINI_MODEL,
  getProviderDefinition,
  inferPresetFromProviderName,
  normalizeAiProviderConfig,
  resolveEffectiveProviderMeta,
  type CustomProviderPreset,
} from "@/lib/ai/providers";
import type { AiProtocol, AiProviderConfig, AiProviderId } from "@/types";

export interface ApiKeyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  aiConfig?: AiProviderConfig;
  onSaveAiConfig?: (config: AiProviderConfig | null) => Promise<unknown>;
  /** Props opcionales de retrocompatibilidad */
  currentApiKey?: string | null;
  onSaveApiKey?: (apiKey: string | null) => Promise<unknown>;
}

const CUSTOM_MODEL_SENTINEL = "__custom_model__";

function ApiKeyModalBody({
  onOpenChange,
  initialConfig,
  onPersistConfig,
}: {
  onOpenChange: (open: boolean) => void;
  initialConfig: AiProviderConfig;
  onPersistConfig: (config: AiProviderConfig | null) => Promise<unknown>;
}) {
  const activeMeta = React.useMemo(
    () => resolveEffectiveProviderMeta(initialConfig),
    [initialConfig]
  );

  const [modeTab, setModeTab] = React.useState<"google-free" | "other-providers">(
    () => (initialConfig.providerId === "google" ? "google-free" : "other-providers")
  );

  const [providerId, setProviderId] = React.useState<AiProviderId>(
    () => initialConfig.providerId
  );

  const currentProviderDef = React.useMemo(
    () => getProviderDefinition(providerId),
    [providerId]
  );

  const resolveInitialModelForProvider = React.useCallback(
    (targetProvider: AiProviderId): string => {
      const def = getProviderDefinition(targetProvider);
      if (targetProvider === initialConfig.providerId && initialConfig.model.trim()) {
        return initialConfig.model.trim();
      }
      const saved = initialConfig.savedModels?.[targetProvider]?.trim();
      if (saved) return saved;
      return def.defaultModel;
    },
    [initialConfig]
  );

  const [selectedModel, setSelectedModel] = React.useState<string>(() =>
    resolveInitialModelForProvider(initialConfig.providerId)
  );

  const isModelInCatalog = React.useMemo(
    () => currentProviderDef.models.some((m) => m.id === selectedModel),
    [currentProviderDef.models, selectedModel]
  );

  const [useManualModelInput, setUseManualModelInput] = React.useState<boolean>(
    () =>
      initialConfig.providerId === "custom" ||
      !getProviderDefinition(initialConfig.providerId).models.some(
        (m) => m.id === resolveInitialModelForProvider(initialConfig.providerId)
      )
  );

  const [draftKey, setDraftKey] = React.useState<string>(
    () =>
      initialConfig.savedKeys?.[initialConfig.providerId] ??
      initialConfig.apiKey ??
      ""
  );

  const [customProviderName, setCustomProviderName] = React.useState<string>(
    () => initialConfig.customProviderName ?? ""
  );
  const [customBaseUrl, setCustomBaseUrl] = React.useState<string>(
    () =>
      (initialConfig.providerId === "custom" ? initialConfig.baseUrl : "") ||
      "https://api.x.ai/v1"
  );
  const [customProtocol, setCustomProtocol] = React.useState<AiProtocol>(
    () =>
      initialConfig.providerId === "custom" && initialConfig.protocol
        ? initialConfig.protocol
        : "openai-compatible"
  );
  const [hasManuallyEditedUrl, setHasManuallyEditedUrl] = React.useState<boolean>(
    () => Boolean(initialConfig.providerId === "custom" && initialConfig.baseUrl)
  );

  const [showKey, setShowKey] = React.useState(false);
  const [isValidating, setIsValidating] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  const switchProvider = (nextProvider: AiProviderId) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setProviderId(nextProvider);

    const def = getProviderDefinition(nextProvider);
    const rememberedKey = initialConfig.savedKeys?.[nextProvider] ?? "";
    setDraftKey(rememberedKey);

    const nextModel = resolveInitialModelForProvider(nextProvider);
    setSelectedModel(nextModel);

    if (nextProvider === "custom") {
      setUseManualModelInput(true);
    } else {
      const inList = def.models.some((m) => m.id === nextModel);
      setUseManualModelInput(!inList);
    }
  };

  const handleTabSwitch = (nextTab: "google-free" | "other-providers") => {
    setModeTab(nextTab);
    if (nextTab === "google-free") {
      switchProvider("google");
    } else if (providerId === "google") {
      // Seleccionar por defecto OpenAI o el primer proveedor externo que ya tenga llave guardada
      const externalWithSavedKey = (
        ["openai", "anthropic", "groq", "deepseek", "openrouter", "mistral", "custom"] as AiProviderId[]
      ).find((id) => Boolean(initialConfig.savedKeys?.[id]));
      switchProvider(externalWithSavedKey ?? "openai");
    }
  };

  const handleApplyCustomPreset = (preset: CustomProviderPreset) => {
    setErrorMsg(null);
    setCustomProviderName(preset.name);
    setCustomBaseUrl(preset.baseUrl);
    setCustomProtocol(preset.protocol);
    setSelectedModel(preset.defaultModel);
    setHasManuallyEditedUrl(true);
  };

  const handleCustomProviderNameChange = (value: string) => {
    setCustomProviderName(value);
    if (!hasManuallyEditedUrl) {
      const inferred = inferPresetFromProviderName(value);
      if (inferred) {
        setCustomBaseUrl(inferred.baseUrl);
        setCustomProtocol(inferred.protocol);
        setSelectedModel(inferred.defaultModel);
      }
    }
  };

  const buildCandidateConfig = (): AiProviderConfig => {
    const trimmedKey = draftKey.trim();
    const trimmedModel = selectedModel.trim() || currentProviderDef.defaultModel;
    const isCustom = providerId === "custom";

    const nextSavedKeys: Partial<Record<AiProviderId, string>> = {
      ...(initialConfig.savedKeys ?? {}),
    };
    if (trimmedKey) {
      nextSavedKeys[providerId] = trimmedKey;
    }

    const nextSavedModels: Partial<Record<AiProviderId, string>> = {
      ...(initialConfig.savedModels ?? {}),
      [providerId]: trimmedModel,
    };

    return {
      providerId,
      model: trimmedModel,
      apiKey: trimmedKey || null,
      customProviderName: isCustom ? customProviderName.trim() : undefined,
      baseUrl: isCustom
        ? customProtocol === "google"
          ? undefined
          : customBaseUrl.trim()
        : currentProviderDef.baseUrl,
      protocol: isCustom ? customProtocol : currentProviderDef.protocol,
      savedKeys: nextSavedKeys,
      savedModels: nextSavedModels,
    };
  };

  const handleValidateAndSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const candidate = buildCandidateConfig();
    if (!candidate.apiKey) {
      setErrorMsg(
        providerId === "google"
          ? "Pega tu API Key gratuita de Google AI Studio o continúa en modo manual."
          : "Pega la API Key del proveedor seleccionado para validarla y activarla."
      );
      return;
    }

    if (providerId === "custom" && !candidate.customProviderName) {
      setErrorMsg(
        "Escribe el nombre del proveedor (ej. xAI Grok, Together AI, Servidor Institucional)."
      );
      return;
    }

    if (!candidate.model.trim()) {
      setErrorMsg("Selecciona o escribe el ID del modelo que deseas utilizar.");
      return;
    }

    setIsValidating(true);
    try {
      const check = await validateAiProviderConfig(candidate);
      if (!check.valid) {
        setErrorMsg(
          check.error ||
            "No se pudo verificar la conexión con el proveedor seleccionado."
        );
        return;
      }

      await onPersistConfig(candidate);
      const savedMeta = resolveEffectiveProviderMeta(candidate);
      setSuccessMsg(
        `Conectado con ${savedMeta.providerName} (${savedMeta.modelLabel}). Configuración guardada en tu navegador.`
      );
      setTimeout(() => {
        onOpenChange(false);
      }, 700);
    } finally {
      setIsValidating(false);
    }
  };

  const handleRemoveProviderKey = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    const nextSavedKeys = { ...(initialConfig.savedKeys ?? {}) };
    delete nextSavedKeys[providerId];

    // Si queda otra llave guardada (por ejemplo Google AI Studio), conmutar o dejar limpio el proveedor actual
    const clearedConfig: AiProviderConfig = {
      ...buildCandidateConfig(),
      apiKey: null,
      savedKeys: nextSavedKeys,
    };

    await onPersistConfig(clearedConfig);
    setDraftKey("");
    setSuccessMsg(
      `API Key de ${
        providerId === "custom"
          ? customProviderName.trim() || "proveedor personalizado"
          : currentProviderDef.name
      } eliminada de IndexedDB local.`
    );
  };

  const externalProviders = React.useMemo(
    () => AI_PROVIDERS.filter((p) => p.id !== "google"),
    []
  );

  const selectedModelMeta = React.useMemo(
    () => currentProviderDef.models.find((m) => m.id === selectedModel),
    [currentProviderDef.models, selectedModel]
  );

  const hasSavedKeyForCurrentProvider = Boolean(
    initialConfig.savedKeys?.[providerId] ||
      (initialConfig.providerId === providerId && initialConfig.apiKey)
  );

  return (
    <>
      <DialogHeader>
        <div className="flex flex-wrap items-center gap-2 pr-6">
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-[#7C3AED]" />
            Motor de Inteligencia Artificial (BYOK)
          </DialogTitle>
          <Badge
            variant={activeMeta.hasApiKey ? "sena" : "outline"}
            className="font-mono text-[10px]"
          >
            {activeMeta.hasApiKey
              ? `${activeMeta.capsuleLabel} Activo`
              : "Opcional · Modo Manual"}
          </Badge>
        </div>
        <DialogDescription>
          Usa la opción gratuita de Google AI Studio o conecta tu propia API Key
          de OpenAI, Claude, Groq, DeepSeek, OpenRouter, Mistral o cualquier
          proveedor compatible para redactar acciones, describir evidencias y
          auditar tu informe.
        </DialogDescription>
      </DialogHeader>

      {/* Selector de pestaña principal: Google AI Studio (Gratis) vs Otros Proveedores y Modelos */}
      <div
        role="tablist"
        aria-label="Modo de proveedor de Inteligencia Artificial"
        className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-200/90 bg-slate-100/80 p-1.5 sm:grid-cols-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={modeTab === "google-free"}
          onClick={() => handleTabSwitch("google-free")}
          className={cn(
            "flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition cursor-pointer",
            modeTab === "google-free"
              ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80"
              : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
          )}
        >
          <span className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[#39A900]" />
            <span>Google AI Studio</span>
          </span>
          <span className="rounded-full bg-[#EAF7E6] px-2 py-0.5 font-mono text-[10px] font-bold text-[#1F6E00]">
            Gratis
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={modeTab === "other-providers"}
          onClick={() => handleTabSwitch("other-providers")}
          className={cn(
            "flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition cursor-pointer",
            modeTab === "other-providers"
              ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200/80"
              : "text-slate-600 hover:bg-white/60 hover:text-slate-900"
          )}
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 shrink-0 text-[#7C3AED]" />
            <span>Otros Proveedores y Modelos</span>
          </span>
          <span className="rounded-full bg-violet-100 px-2 py-0.5 font-mono text-[10px] font-bold text-violet-700">
            Multi-IA
          </span>
        </button>
      </div>

      {modeTab === "google-free" ? (
        /* PESTAÑA 1: GOOGLE AI STUDIO GRATUITO */
        <ol className="space-y-2 rounded-2xl border border-slate-200/90 bg-slate-50/80 p-3.5 text-xs text-slate-700">
          <li className="flex items-start gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-[11px] font-bold text-[#1F6E00]">
              1
            </span>
            <div className="flex-1">
              <span className="font-semibold text-slate-900">
                Abre Google AI Studio con tu cuenta de Google:{" "}
              </span>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-[#7C3AED] hover:underline"
              >
                aistudio.google.com/apikey
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </li>

          <li className="flex items-start gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-[11px] font-bold text-[#1F6E00]">
              2
            </span>
            <p className="text-slate-600">
              Pulsa <strong className="text-slate-900">&ldquo;Create API Key&rdquo;</strong>{" "}
              (sin tarjeta de crédito para el nivel gratuito de{" "}
              <code className="font-mono text-[11px] text-slate-800">
                {DEFAULT_GEMINI_MODEL}
              </code>
              ).
            </p>
          </li>

          <li className="flex items-start gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-mono text-[11px] font-bold text-[#1F6E00]">
              3
            </span>
            <p className="text-slate-600">
              Elige el modelo Gemini que prefieras y pega tu llave abajo para
              guardarla únicamente en tu navegador.
            </p>
          </li>
        </ol>
      ) : (
        /* PESTAÑA 2: SELECTOR DE PROVEEDORES FAMOSOS + PROVEEDOR PERSONALIZADO */
        <div className="space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-700">
              Selecciona un proveedor reconocido o escribe uno personalizado
            </label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {externalProviders.map((prov) => {
                const isSelected = providerId === prov.id;
                const hasKeySaved = Boolean(initialConfig.savedKeys?.[prov.id]);
                return (
                  <button
                    key={prov.id}
                    type="button"
                    onClick={() => switchProvider(prov.id)}
                    className={cn(
                      "flex flex-col items-start justify-between rounded-xl border px-3 py-2 text-left transition cursor-pointer",
                      prov.id === "custom" && "col-span-2 sm:col-span-2",
                      isSelected
                        ? "border-[#7C3AED] bg-violet-50/90 text-slate-900 ring-1 ring-[#7C3AED]/30"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    )}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="truncate text-xs font-bold">
                        {prov.id === "custom"
                          ? "Otro / Escribir proveedor"
                          : prov.shortName}
                      </span>
                      {hasKeySaved ? (
                        <span
                          title="Llave guardada en este navegador"
                          className="h-2 w-2 shrink-0 rounded-full bg-[#39A900]"
                        />
                      ) : prov.badge ? (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-slate-600">
                          {prov.badge}
                        </span>
                      ) : null}
                    </div>
                    <span className="mt-0.5 line-clamp-1 text-[10px] text-slate-500">
                      {prov.id === "custom"
                        ? "Nombre libre + Endpoint + API Key"
                        : prov.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {providerId !== "custom" && currentProviderDef.apiKeyUrl && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 py-2 text-xs text-slate-600">
              <span>{currentProviderDef.description}</span>
              <a
                href={currentProviderDef.apiKeyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#7C3AED] hover:underline"
              >
                Obtener API Key en {currentProviderDef.apiKeyHostLabel}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          {providerId === "custom" && (
            <div className="space-y-3 rounded-2xl border border-violet-200/80 bg-violet-50/35 p-3.5">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold text-slate-700">
                  Plantillas rápidas opcionales (o escribe cualquier proveedor abajo):
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {CUSTOM_PROVIDER_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyCustomPreset(preset)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer",
                        customProviderName.toLowerCase() ===
                          preset.name.toLowerCase()
                          ? "border-[#7C3AED] bg-violet-100 text-violet-900"
                          : "border-slate-200 bg-white text-slate-700 hover:border-violet-300 hover:bg-violet-50"
                      )}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label
                    htmlFor="custom-provider-name"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Nombre del proveedor
                  </label>
                  <Input
                    id="custom-provider-name"
                    value={customProviderName}
                    onChange={(e) =>
                      handleCustomProviderNameChange(e.target.value)
                    }
                    placeholder="Ej. xAI Grok, Together AI, Azure, Servidor IA..."
                    className="h-9 bg-white text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="custom-provider-protocol"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Formato de API
                  </label>
                  <select
                    id="custom-provider-protocol"
                    value={customProtocol}
                    onChange={(e) =>
                      setCustomProtocol(e.target.value as AiProtocol)
                    }
                    className="flex h-9 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39A900]"
                  >
                    <option value="openai-compatible">
                      OpenAI Compatible (/chat/completions)
                    </option>
                    <option value="anthropic">
                      Anthropic Messages (/v1/messages)
                    </option>
                    <option value="google">Google Gemini API</option>
                  </select>
                </div>
              </div>

              {customProtocol !== "google" && (
                <div className="space-y-1">
                  <label
                    htmlFor="custom-provider-url"
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
                  >
                    <Globe className="h-3.5 w-3.5 text-slate-500" />
                    URL Base del Endpoint API
                  </label>
                  <Input
                    id="custom-provider-url"
                    value={customBaseUrl}
                    onChange={(e) => {
                      setHasManuallyEditedUrl(true);
                      setCustomBaseUrl(e.target.value);
                    }}
                    placeholder="https://api.x.ai/v1"
                    className="h-9 bg-white font-mono text-xs"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Formulario común: Selector de Modelo + API Key + Validación */}
      <form onSubmit={handleValidateAndSave} className="space-y-3.5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
          {/* Selector de modelo */}
          <div className="space-y-1.5 sm:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="ai-model-selector"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <Cpu className="h-3.5 w-3.5 text-slate-500" />
                Modelo de IA
              </label>
              {providerId !== "custom" && (
                <button
                  type="button"
                  onClick={() => {
                    setUseManualModelInput((prev) => {
                      const next = !prev;
                      if (!next && !isModelInCatalog) {
                        setSelectedModel(currentProviderDef.defaultModel);
                      }
                      return next;
                    });
                  }}
                  className="text-[11px] font-semibold text-[#7C3AED] hover:underline cursor-pointer"
                >
                  {useManualModelInput ? "Elegir de la lista" : "Escribir ID"}
                </button>
              )}
            </div>

            {providerId === "custom" || useManualModelInput ? (
              <Input
                id="ai-model-selector"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                placeholder={
                  providerId === "custom"
                    ? "Ej. grok-2-latest, llama-3.3-70b..."
                    : `Ej. ${currentProviderDef.defaultModel}`
                }
                className="h-10 font-mono text-xs"
              />
            ) : (
              <select
                id="ai-model-selector"
                value={
                  isModelInCatalog ? selectedModel : CUSTOM_MODEL_SENTINEL
                }
                onChange={(e) => {
                  if (e.target.value === CUSTOM_MODEL_SENTINEL) {
                    setUseManualModelInput(true);
                  } else {
                    setSelectedModel(e.target.value);
                  }
                }}
                className="flex h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39A900]"
              >
                {currentProviderDef.models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                    {m.recommended ? " ★" : ""}
                  </option>
                ))}
                <option value={CUSTOM_MODEL_SENTINEL}>
                  Escribir otro ID de modelo...
                </option>
              </select>
            )}

            {selectedModelMeta && !useManualModelInput && (
              <p className="text-[11px] text-slate-500">
                {selectedModelMeta.hint}
              </p>
            )}
          </div>

          {/* Input de API Key */}
          <div className="space-y-1.5 sm:col-span-7">
            <label
              htmlFor="provider-api-key-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <KeyRound className="h-3.5 w-3.5 text-slate-500" />
              API Key de{" "}
              {providerId === "custom"
                ? customProviderName.trim() || "tu proveedor"
                : currentProviderDef.name}
            </label>
            <div className="relative flex items-center">
              <Input
                id="provider-api-key-input"
                type={showKey ? "text" : "password"}
                value={draftKey}
                onChange={(e) => setDraftKey(e.target.value)}
                placeholder={currentProviderDef.apiKeyPlaceholder}
                autoComplete="off"
                className="h-10 pr-10 font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? "Ocultar API Key" : "Mostrar API Key"}
                className="absolute right-2.5 rounded p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showKey ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Guardada localmente en IndexedDB de este navegador.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#39A900]" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="flex items-center gap-2 rounded-xl border border-emerald-200/70 bg-emerald-50/50 px-3 py-2 text-[11px] text-emerald-900">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#39A900]" />
          <span>
            <strong>Ley 1581 de 2012:</strong> La auditoría IA excluye tu cédula,
            nombre y firma; tu API Key nunca se guarda en bases de datos
            externas.
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            {hasSavedKeyForCurrentProvider && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => void handleRemoveProviderKey()}
                disabled={isValidating}
                className="text-xs text-red-600 hover:bg-red-50 hover:text-red-700"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Eliminar llave
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isValidating}
            >
              Continuar sin IA
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isValidating}
              className="bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
            >
              {isValidating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              {isValidating ? "Verificando conexión..." : "Validar y Activar IA"}
            </Button>
          </div>
        </div>
      </form>
    </>
  );
}

export function ApiKeyModal({
  open,
  onOpenChange,
  aiConfig,
  onSaveAiConfig,
  currentApiKey,
  onSaveApiKey,
}: ApiKeyModalProps) {
  const resolvedConfig = React.useMemo(
    () => normalizeAiProviderConfig(aiConfig, currentApiKey),
    [aiConfig, currentApiKey]
  );

  const handlePersist = React.useCallback(
    async (next: AiProviderConfig | null) => {
      if (onSaveAiConfig) {
        return onSaveAiConfig(next);
      }
      if (onSaveApiKey) {
        return onSaveApiKey(next?.apiKey ?? null);
      }
      return undefined;
    },
    [onSaveAiConfig, onSaveApiKey]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        {open && (
          <ApiKeyModalBody
            key={`${resolvedConfig.providerId}:${resolvedConfig.model}:${resolvedConfig.apiKey ?? "empty"}`}
            onOpenChange={onOpenChange}
            initialConfig={resolvedConfig}
            onPersistConfig={handlePersist}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
