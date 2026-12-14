"use client";

import * as React from "react";
import Link from "next/link";
import {
  Lock,
  Sparkles,
  History,
  Plus,
  Trash2,
  Upload,
  ArrowRight,
  PanelRight,
  Loader2,
  ImagePlus,
  Ban,
  AlertCircle,
  Check,
  Undo2,
} from "lucide-react";
import { useWizard } from "@/hooks/use-wizard";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { useOffline } from "@/hooks/use-offline";
import { buildAnnexMappings, INACTIVITY_STANDARD_TEXT } from "@/features/report";
import {
  analizarEvidenciaVisual,
  blobToBase64,
  redactarAccionContractual,
} from "@/lib/gemini";
import {
  base64ToPngBlob,
  importDocumentHybrid,
} from "@/lib/docx/importDocumentClient";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_SIZE_BYTES,
  validateUploadedFile,
} from "@/lib/validators/informeSchema";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { OrbitStepButton, EvidenceToolbar } from "@/components/molecules";
import {
  ImageEditor,
  type EditedImageResult,
} from "@/components/organisms";
import { cn } from "@/components/ui/cn";
import type {
  Evidence,
  EvidenceCapture,
  Obligation,
  ObligationResponse,
} from "@/types";

function getCaptures(ev: Evidence): EvidenceCapture[] {
  if (ev.captures && ev.captures.length > 0) {
    return ev.captures;
  }
  return [
    {
      id: `${ev.id}-cap-0`,
      imageBlob: ev.imageBlob,
      mimeType: ev.mimeType,
      width: ev.width,
      height: ev.height,
      hasPrivacyBlur: ev.hasPrivacyBlur,
    },
  ];
}

const MONTHS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function makeLocalId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function CapturePreviewCanvas({
  blob,
  label,
  framed,
}: {
  blob: Blob;
  label: string;
  framed: boolean;
}) {
  const url = useBlobUrl(blob);

  if (!url) return null;

  return (
    <div
      className={cn(
        "mx-auto overflow-hidden transition-all",
        framed
          ? "max-w-md rounded-xl border border-emerald-500/40 bg-white shadow-[0_10px_28px_rgba(15,23,42,0.10)]"
          : "max-w-md rounded-lg border border-slate-200 bg-white"
      )}
    >
      {framed && (
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-1.5">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-slate-300" />
            <span className="h-2 w-2 rounded-full bg-slate-300" />
            <span className="h-2 w-2 rounded-full bg-slate-300" />
          </div>
          <span className="truncate font-mono text-[10px] text-slate-400">
            {label}
          </span>
          <span className="w-6" />
        </div>
      )}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={label}
        className="max-h-56 w-full object-contain bg-white"
      />
    </div>
  );
}

function LivePeekThumbnail({ blob, alt }: { blob: Blob; alt: string }) {
  const url = useBlobUrl(blob);
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt}
      className="max-h-28 w-full rounded border border-slate-200 object-contain bg-white"
    />
  );
}

export default function Estacion03TarjetasPage() {
  const {
    profile,
    activeReport,
    previousReport,
    aiConfig,
    aiMeta,
    openAiKeyModal,
    upsertProfile,
    updateActiveReport,
    goToStep,
    isLoading,
  } = useWizard();
  const { isOffline } = useOffline();

  const [activeIndex, setActiveIndex] = React.useState(() => {
    if (typeof window === "undefined") return 0;
    const obParam = Number(
      new URLSearchParams(window.location.search).get("ob")
    );
    return Number.isInteger(obParam) && obParam >= 1 ? obParam - 1 : 0;
  });
  const [isAiWriting, setIsAiWriting] = React.useState(false);
  const [describingEvId, setDescribingEvId] = React.useState<string | null>(
    null
  );
  const [aiFeedback, setAiFeedback] = React.useState<{
    type: "error" | "info";
    message: string;
  } | null>(null);
  const [editableNewObIds, setEditableNewObIds] = React.useState<
    Record<string, boolean>
  >({});
  const [preAiDrafts, setPreAiDrafts] = React.useState<Record<string, string>>(
    {}
  );
  const [isImportingDoc, setIsImportingDoc] = React.useState(false);
  const [importDocFeedback, setImportDocFeedback] = React.useState<
    string | null
  >(null);
  const docImportInputRef = React.useRef<HTMLInputElement | null>(null);

  // Estado del editor Crop + Blur
  const [editorOpen, setEditorOpen] = React.useState(false);
  const [editorInitialMode, setEditorInitialMode] = React.useState<
    "crop" | "blur"
  >("crop");
  const [editorSourceUrl, setEditorSourceUrl] = React.useState<string | null>(
    null
  );
  const [editingTarget, setEditingTarget] = React.useState<{
    evidenceId: string | null;
    captureId: string | null;
    appendToEvidenceId: string | null;
  }>({ evidenceId: null, captureId: null, appendToEvidenceId: null });

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const uploadTargetRef = React.useRef<{
    evidenceId: string | null;
    captureId: string | null;
    appendToEvidenceId: string | null;
  }>({ evidenceId: null, captureId: null, appendToEvidenceId: null });

  React.useEffect(() => {
    return () => {
      if (editorSourceUrl) URL.revokeObjectURL(editorSourceUrl);
    };
  }, [editorSourceUrl]);

  const obligations = profile?.obligations ?? [];
  const safeActiveIndex = Math.min(
    activeIndex,
    Math.max(0, obligations.length - 1)
  );
  const currentObligation = obligations[safeActiveIndex] ?? obligations[0];

  const persistObligations = React.useCallback(
    async (nextObligations: Obligation[]) => {
      if (!profile) {
        await upsertProfile({
          fullName: "",
          documentId: "",
          documentIssuePlace: "",
          city: "",
          contractNumber: "",
          contractYear: new Date().getFullYear(),
          contractObject: "",
          paymentTermsText: "",
          contractTermText: "",
          regional: "",
          trainingCenter: "",
          supervisorName: "",
          supervisorRole: "",
          obligations: nextObligations,
          obligationsLocked: false,
          sourceFileName: null,
          signatureBlob: null,
          signatureUpdatedAt: null,
        });
        return;
      }
      const { id: _id, updatedAt: _updatedAt, ...rest } = profile;
      void _id;
      void _updatedAt;
      await upsertProfile({
        ...rest,
        obligations: nextObligations,
      });
    },
    [profile, upsertProfile]
  );

  const handleUpdateObligationLiteral = async (
    obId: string,
    nextLiteral: string
  ) => {
    const updated = obligations.map((ob) =>
      ob.id === obId ? { ...ob, literal: nextLiteral } : ob
    );
    await persistObligations(updated);
  };

  const handleAddObligation = async () => {
    const newId =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? `ob-${crypto.randomUUID().slice(0, 8)}`
        : `ob-${Date.now()}`;
    const nextOrder = obligations.length + 1;
    const nextObligations: Obligation[] = [
      ...obligations,
      {
        id: newId,
        order: nextOrder,
        literal: "",
      },
    ];
    await persistObligations(nextObligations);
    setEditableNewObIds((prev) => ({ ...prev, [newId]: true }));
    setActiveIndex(nextObligations.length - 1);
  };

  const handleDeleteObligation = async (obId: string) => {
    if (!profile || obligations.length <= 1) return;
    const remaining: Obligation[] = obligations
      .filter((ob) => ob.id !== obId)
      .map((ob, idx) => ({
        ...ob,
        order: idx + 1,
      }));
    await persistObligations(remaining);
    await updateActiveReport((prev) => {
      const nextResponses = { ...prev.responses };
      delete nextResponses[obId];
      return {
        ...prev,
        responses: nextResponses,
      };
    });
    setActiveIndex((prev) => Math.min(prev, remaining.length - 1));
  };

  const getResponse = React.useCallback(
    (obId: string): ObligationResponse => {
      return (
        activeReport?.responses[obId] ?? {
          obligationId: obId,
          executed: true,
          actionsText: "",
          aiNormalized: false,
          evidences: [],
        }
      );
    },
    [activeReport]
  );

  const saveResponse = React.useCallback(
    async (next: ObligationResponse) => {
      await updateActiveReport((prev) => ({
        ...prev,
        responses: {
          ...prev.responses,
          [next.obligationId]: next,
        },
      }));
    },
    [updateActiveReport]
  );

  const annexMappings = React.useMemo(() => {
    if (!profile || !activeReport) return [];
    return buildAnnexMappings(profile.obligations, activeReport.responses);
  }, [profile, activeReport]);

  const handleQuickImportDocument = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (docImportInputRef.current) docImportInputRef.current.value = "";
    if (!file) return;

    setIsImportingDoc(true);
    setImportDocFeedback(null);
    try {
      const result = await importDocumentHybrid({
        file,
        geminiApiKey: aiConfig.apiKey,
        isOffline,
      });

      if (result.needsApiKeyForPdf) {
        setImportDocFeedback(
          "Este PDF requiere tu API Key gratuita de Google Gemini para extraer las responsabilidades. Conéctala y vuelve a subirlo."
        );
        openAiKeyModal();
        return;
      }

      const parsed = result.parsed;
      if (parsed.obligations.length === 0) {
        setImportDocFeedback(
          "No se detectaron obligaciones en el archivo. Intenta conectar tu API Key de Gemini o crear tu primera obligación manualmente."
        );
        return;
      }

      const nextSigBlob =
        parsed.signatureBase64 && !profile?.signatureBlob
          ? base64ToPngBlob(parsed.signatureBase64)
          : profile?.signatureBlob ?? null;

      await upsertProfile({
        fullName: parsed.fullName || profile?.fullName || "",
        documentId: parsed.documentId || profile?.documentId || "",
        documentIssuePlace:
          parsed.documentIssuePlace || profile?.documentIssuePlace || "",
        city: parsed.city || profile?.city || "",
        contractNumber: parsed.contractNumber || profile?.contractNumber || "",
        contractYear:
          parsed.contractYear ||
          profile?.contractYear ||
          new Date().getFullYear(),
        contractObject: parsed.contractObject || profile?.contractObject || "",
        paymentTermsText:
          parsed.paymentTermsText || profile?.paymentTermsText || "",
        contractTermText:
          parsed.contractTermText || profile?.contractTermText || "",
        regional: parsed.regional || profile?.regional || "",
        trainingCenter: parsed.trainingCenter || profile?.trainingCenter || "",
        supervisorName: parsed.supervisorName || profile?.supervisorName || "",
        supervisorRole: parsed.supervisorRole || profile?.supervisorRole || "",
        obligations: parsed.obligations,
        obligationsLocked: true,
        referenceActions: parsed.referenceActions ?? profile?.referenceActions,
        geminiApiKey: profile?.geminiApiKey,
        sourceFileName: file.name,
        signatureBlob: nextSigBlob,
        signatureUpdatedAt: nextSigBlob
          ? profile?.signatureUpdatedAt ?? new Date().toISOString()
          : null,
      });

      await updateActiveReport((prev) => {
        const nextResponses = { ...prev.responses };
        for (const ob of parsed.obligations) {
          if (!nextResponses[ob.id]) {
            nextResponses[ob.id] = {
              obligationId: ob.id,
              executed: true,
              actionsText: "",
              aiNormalized: false,
              evidences: [],
            };
          }
        }
        return {
          ...prev,
          monthlyValue:
            !prev.monthlyValue?.trim() && parsed.monthlyValue
              ? parsed.monthlyValue
              : prev.monthlyValue,
          socialSecurityNumber:
            !prev.socialSecurityNumber?.trim() && parsed.socialSecurityNumber
              ? parsed.socialSecurityNumber
              : prev.socialSecurityNumber,
          socialSecurityOperator:
            !prev.socialSecurityOperator?.trim() &&
            parsed.socialSecurityOperator
              ? parsed.socialSecurityOperator
              : prev.socialSecurityOperator,
          responses: nextResponses,
        };
      });

      setActiveIndex(0);
    } catch (err) {
      setImportDocFeedback(
        err instanceof Error
          ? err.message
          : "No se pudo importar el documento seleccionado."
      );
    } finally {
      setIsImportingDoc(false);
    }
  };

  if (isLoading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Cargando estudio de tarjetas...
      </div>
    );
  }

  if (!profile || obligations.length === 0 || !currentObligation || !activeReport) {
    return (
      <div className="spatial-card mx-auto max-w-lg p-8 text-center">
        <input
          ref={docImportInputRef}
          type="file"
          accept=".docx,.pdf,.txt,.md"
          onChange={(e) => void handleQuickImportDocument(e)}
          className="hidden"
        />
        <p className="text-sm font-bold text-[#0F172A]">
          Aún no hay obligaciones cargadas en tu perfil
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Importa directamente un informe previo o contrato (.docx o .pdf), o
          crea tu primera obligación manualmente.
        </p>

        {importDocFeedback && (
          <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {importDocFeedback}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            type="button"
            disabled={isImportingDoc}
            onClick={() => docImportInputRef.current?.click()}
            className="rounded-xl bg-violet-600 text-xs text-white hover:bg-violet-700"
          >
            {isImportingDoc ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Upload className="h-3.5 w-3.5" />
            )}
            {isImportingDoc
              ? "Analizando documento..."
              : "Subir .docx o .pdf aquí"}
          </Button>
          <Button
            type="button"
            onClick={() => void handleAddObligation()}
            className="rounded-xl bg-[#39A900] text-xs text-white hover:bg-[#2E8700]"
          >
            <Plus className="h-3.5 w-3.5" />
            Crear primera obligación
          </Button>
          <Button
            asChild
            variant="outline"
            className="rounded-xl border-slate-200 text-xs"
          >
            <Link href="/app/paso-1">Ir a Estación 01</Link>
          </Button>
        </div>
      </div>
    );
  }

  const currentResponse = getResponse(currentObligation.id);
  const prevResponse = previousReport?.responses[currentObligation.id];
  const referenceActionText =
    prevResponse?.actionsText?.trim() ||
    profile.referenceActions?.[currentObligation.order]?.trim() ||
    "";
  const isLiteralEditable = Boolean(editableNewObIds[currentObligation.id]);

  const completedCount = obligations.filter((ob) => {
    const r = getResponse(ob.id);
    return !r.executed || r.actionsText.trim().length >= 15;
  }).length;

  const hasUserDraft = currentResponse.actionsText.trim().length > 0;
  const previousUserDraft = preAiDrafts[currentObligation.id];

  const handleUndoAi = async () => {
    if (previousUserDraft === undefined) return;
    await saveResponse({
      ...currentResponse,
      actionsText: previousUserDraft,
      aiNormalized: false,
    });
    setPreAiDrafts((prev) => {
      const next = { ...prev };
      delete next[currentObligation.id];
      return next;
    });
    setAiFeedback(null);
  };

  const handleRedactarIA = async () => {
    setIsAiWriting(true);
    setAiFeedback(null);
    const existingText = currentResponse.actionsText.trim();
    const modo: "complementar" | "generar" =
      existingText.length > 0 ? "complementar" : "generar";

    if (existingText.length > 0) {
      setPreAiDrafts((prev) => ({
        ...prev,
        [currentObligation.id]: currentResponse.actionsText,
      }));
    }

    try {
      if (aiMeta.hasApiKey && !isOffline) {
        try {
          const result = await redactarAccionContractual({
            aiConfig,
            obligacionLiteral: currentObligation.literal,
            notasCrudas: existingText,
            modo,
            referenciaMesAnterior: referenceActionText || undefined,
          });
          await saveResponse({
            ...currentResponse,
            actionsText: result.accion_redactada,
            aiNormalized: true,
          });
          setAiFeedback({
            type: "info",
            message:
              modo === "complementar"
                ? `Tu borrador fue complementado con ${aiMeta.capsuleLabel} respetando el texto que escribiste.`
                : `Redacción base generada con ${aiMeta.capsuleLabel} (verbo principal: ${result.verbo_principal}).`,
          });
          return;
        } catch (err) {
          setAiFeedback({
            type: "error",
            message:
              err instanceof Error
                ? err.message
                : `No se pudo consultar ${aiMeta.providerName} (${aiMeta.modelLabel}).`,
          });
          return;
        }
      }

      if (isOffline) {
        const cleanOb = currentObligation.literal.trim().replace(/\.$/, "");
        const loweredOb = cleanOb.charAt(0).toLowerCase() + cleanOb.slice(1);
        const out = existingText
          ? `${existingText.replace(/[.]+$/, "")}, en cumplimiento de ${loweredOb}.`
          : `Se ejecutaron las actividades técnicas orientadas a ${loweredOb}.`;
        await saveResponse({
          ...currentResponse,
          actionsText: out,
          aiNormalized: true,
        });
        return;
      }

      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "normalize",
          draftText: existingText,
          obligationLiteral: currentObligation.literal,
          obligationOrder: currentObligation.order,
        }),
      });
      const data = (await res.json()) as { normalizedText?: string };
      if (data.normalizedText) {
        await saveResponse({
          ...currentResponse,
          actionsText: data.normalizedText,
          aiNormalized: true,
        });
        setAiFeedback({
          type: "info",
          message:
            modo === "complementar"
              ? "Se complementó tu texto manteniendo lo que ya habías escrito."
              : "Se generó una redacción base a partir de la obligación.",
        });
      }
    } finally {
      setIsAiWriting(false);
    }
  };

  const handleReusePrevious = async () => {
    if (!referenceActionText) return;
    setAiFeedback(null);
    await saveResponse({
      ...currentResponse,
      executed: prevResponse?.executed ?? true,
      actionsText: referenceActionText,
      aiNormalized: prevResponse?.aiNormalized ?? false,
    });
  };

  const triggerFilePicker = (target: {
    evidenceId: string | null;
    captureId: string | null;
    appendToEvidenceId: string | null;
  }) => {
    uploadTargetRef.current = target;
    fileInputRef.current?.click();
  };

  const openEditorWithBlob = (
    blob: Blob,
    target: {
      evidenceId: string | null;
      captureId: string | null;
      appendToEvidenceId: string | null;
    },
    mode: "crop" | "blur"
  ) => {
    if (editorSourceUrl) URL.revokeObjectURL(editorSourceUrl);
    const url = URL.createObjectURL(blob);
    setEditorSourceUrl(url);
    setEditingTarget(target);
    setEditorInitialMode(mode);
    setEditorOpen(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateUploadedFile(file, {
      allowedMimes: ALLOWED_IMAGE_MIME_TYPES,
      allowedExtensions: [".png", ".jpg", ".jpeg", ".webp"],
      maxBytes: MAX_IMAGE_SIZE_BYTES,
      label: "imagen de evidencia",
    });
    if (!check.valid) {
      setAiFeedback({
        type: "error",
        message: check.error || "Formato o tamaño de imagen no permitido.",
      });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    setAiFeedback(null);
    openEditorWithBlob(file, uploadTargetRef.current, "crop");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleEditorSave = async (result: EditedImageResult) => {
    // Caso 1: Agregar una nueva captura adicional al mismo Anexo (ej. Anexo 1.2)
    if (editingTarget.appendToEvidenceId) {
      const targetEvId = editingTarget.appendToEvidenceId;
      const newCap: EvidenceCapture = {
        id: makeLocalId("cap"),
        imageBlob: result.blob,
        mimeType: result.mimeType,
        width: result.width,
        height: result.height,
        hasPrivacyBlur: result.hasPrivacyBlur,
      };
      const nextEvs = currentResponse.evidences.map((ev) => {
        if (ev.id !== targetEvId) return ev;
        const caps = [...getCaptures(ev), newCap];
        return {
          ...ev,
          captures: caps,
          hasPrivacyBlur: caps.some((c) => c.hasPrivacyBlur),
        };
      });
      await saveResponse({ ...currentResponse, evidences: nextEvs });
      setEditingTarget({
        evidenceId: null,
        captureId: null,
        appendToEvidenceId: null,
      });
      return;
    }

    // Caso 2: Reemplazar/editar una captura existente dentro de un Anexo
    if (editingTarget.evidenceId) {
      const targetEvId = editingTarget.evidenceId;
      const targetCapId = editingTarget.captureId;
      const nextEvs = currentResponse.evidences.map((ev) => {
        if (ev.id !== targetEvId) return ev;
        const existingCaps = getCaptures(ev);
        const updatedCaps = existingCaps.map((cap, i) =>
          cap.id === targetCapId || (!targetCapId && i === 0)
            ? {
                ...cap,
                imageBlob: result.blob,
                mimeType: result.mimeType,
                width: result.width,
                height: result.height,
                hasPrivacyBlur: cap.hasPrivacyBlur || result.hasPrivacyBlur,
              }
            : cap
        );
        const primary = updatedCaps[0];
        return {
          ...ev,
          imageBlob: primary.imageBlob,
          mimeType: primary.mimeType,
          width: primary.width,
          height: primary.height,
          captures: updatedCaps,
          hasPrivacyBlur: updatedCaps.some((c) => c.hasPrivacyBlur),
        };
      });
      await saveResponse({ ...currentResponse, evidences: nextEvs });
      setEditingTarget({
        evidenceId: null,
        captureId: null,
        appendToEvidenceId: null,
      });
      return;
    }

    // Caso 3: Crear un nuevo Anexo con su primera captura
    const nextIdx = currentResponse.evidences.length + 1;
    const initialCap: EvidenceCapture = {
      id: makeLocalId("cap"),
      imageBlob: result.blob,
      mimeType: result.mimeType,
      width: result.width,
      height: result.height,
      hasPrivacyBlur: result.hasPrivacyBlur,
    };
    const newEv: Evidence = {
      id: makeLocalId("ev"),
      obligationId: currentObligation.id,
      label: `Evidencia ${currentObligation.order}.${nextIdx}`,
      description: `Soporte visual de la obligación #${currentObligation.order}`,
      imageBlob: result.blob,
      mimeType: result.mimeType,
      width: result.width,
      height: result.height,
      captures: [initialCap],
      hasPrivacyBlur: result.hasPrivacyBlur,
      frameStyle: true,
      createdAt: new Date().toISOString(),
    };
    await saveResponse({
      ...currentResponse,
      evidences: [...currentResponse.evidences, newEv],
    });
  };

  const handleDeleteCapture = async (evId: string, captureId: string) => {
    const nextEvs: Evidence[] = [];
    for (const ev of currentResponse.evidences) {
      if (ev.id !== evId) {
        nextEvs.push(ev);
        continue;
      }
      const remaining = getCaptures(ev).filter((c) => c.id !== captureId);
      if (remaining.length === 0) {
        continue;
      }
      const primary = remaining[0];
      nextEvs.push({
        ...ev,
        imageBlob: primary.imageBlob,
        mimeType: primary.mimeType,
        width: primary.width,
        height: primary.height,
        captures: remaining,
        hasPrivacyBlur: remaining.some((c) => c.hasPrivacyBlur),
      });
    }
    await saveResponse({ ...currentResponse, evidences: nextEvs });
  };

  const handleUpdateEvidenceMeta = async (
    evId: string,
    patch: Partial<Evidence>
  ) => {
    const nextEvs = currentResponse.evidences.map((ev) =>
      ev.id === evId ? { ...ev, ...patch } : ev
    );
    await saveResponse({ ...currentResponse, evidences: nextEvs });
  };

  const handleAutoDescribeEvidence = async (ev: Evidence, idx: number) => {
    const annexCode =
      currentResponse.evidences.length === 1
        ? `Anexo ${currentObligation.order}`
        : `Anexo ${currentObligation.order}.${idx + 1}`;

    if (aiMeta.hasApiKey && !isOffline) {
      setDescribingEvId(ev.id);
      setAiFeedback(null);
      try {
        const { data, mimeType } = await blobToBase64(ev.imageBlob);
        const result = await analizarEvidenciaVisual({
          aiConfig,
          imageBase64: data,
          mimeType,
          obligacionLiteral: currentObligation.literal,
          accionRealizada: currentResponse.actionsText,
          codigoAnexo: annexCode,
        });
        await handleUpdateEvidenceMeta(ev.id, {
          label: result.etiqueta_tabla,
          description: result.pie_de_foto,
        });
        return;
      } catch (err) {
        setAiFeedback({
          type: "error",
          message:
            err instanceof Error
              ? err.message
              : `Error analizando evidencia con ${aiMeta.providerName}.`,
        });
        return;
      } finally {
        setDescribingEvId(null);
      }
    }

    const snippet = currentObligation.literal.slice(0, 75).trim();
    await handleUpdateEvidenceMeta(ev.id, {
      label:
        ev.label && !ev.label.startsWith("Evidencia ")
          ? ev.label
          : `Soporte Obligación ${currentObligation.order}.${idx + 1}`,
      description: `Registro documental verificado correspondiente a: ${snippet}...`,
    });
  };

  const handleDeleteEvidence = async (evId: string) => {
    await saveResponse({
      ...currentResponse,
      evidences: currentResponse.evidences.filter((e) => e.id !== evId),
    });
  };

  const monthLabel = `${MONTHS[(activeReport.month - 1) % 12] ?? "Mes"} ${
    activeReport.year
  }`;
  const currentAnnexes = annexMappings.filter(
    (a) => a.obligationId === currentObligation.id
  );

  return (
    <div className="flex flex-col gap-4 overflow-hidden lg:h-[calc(100vh-208px)]">
      {/* Barra de Navegación Rápida de Obligaciones (ÓRBITA fija arriba) */}
      <div className="flex shrink-0 items-center justify-between gap-4 rounded-full border border-slate-200/90 bg-white/95 px-6 py-3 shadow-[0_4px_20px_rgba(15,23,42,0.05)] backdrop-blur-md">
        <div className="flex min-w-0 items-center gap-2.5 overflow-x-auto py-0.5">
          <span className="shrink-0 font-mono text-xs font-bold uppercase tracking-widest text-slate-400">
            ÓRBITA:
          </span>
          {obligations.map((ob, idx) => {
            const r = getResponse(ob.id);
            const isActive = idx === safeActiveIndex;
            const isReady = !r.executed || r.actionsText.trim().length >= 15;
            return (
              <OrbitStepButton
                key={ob.id}
                order={ob.order}
                isActive={isActive}
                isReady={isReady}
                onClick={() => setActiveIndex(idx)}
              />
            );
          })}

          <button
            type="button"
            onClick={() => void handleAddObligation()}
            title="Agregar nueva obligación"
            aria-label="Agregar nueva obligación"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-300 text-xs font-bold text-slate-500 transition hover:border-[#39A900] hover:bg-emerald-50 hover:text-[#39A900] cursor-pointer"
          >
            +
          </button>
        </div>

        <span className="shrink-0 font-mono text-xs font-semibold text-slate-600">
          {completedCount} / {obligations.length} Listas
        </span>
      </div>

      {/* Layout Principal de 2 Columnas con misma altura: Izquierda con scroll interno + Derecha fija */}
      <div className="grid min-h-0 flex-1 grid-cols-1 items-stretch gap-6 overflow-hidden lg:grid-cols-12">
        {/* Columna Izquierda (7 cols): Visor con scroll interno ÚNICO para las Obligaciones y Evidencias */}
        <div className="min-h-0 h-full overflow-y-auto rounded-3xl border border-white bg-slate-200/45 p-4 ring-1 ring-slate-200/80 shadow-inner scroll-smooth sm:p-5 lg:col-span-7 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/90 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400">
          <section className="spatial-card space-y-6 p-6 lg:p-7">
            {/* Cabecera */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-full border border-emerald-200/80 bg-emerald-50 px-3.5 py-1 text-sm font-bold text-emerald-700">
                  Obligación {String(currentObligation.order).padStart(2, "0")}
                </span>
                {isLiteralEditable ? (
                  <button
                    type="button"
                    onClick={() =>
                      setEditableNewObIds((prev) => ({
                        ...prev,
                        [currentObligation.id]: false,
                      }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                  >
                    <Check className="h-3 w-3 text-[#39A900]" />
                    Bloquear cláusula
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setEditableNewObIds((prev) => ({
                        ...prev,
                        [currentObligation.id]: true,
                      }))
                    }
                    title="Clic para desbloquear y modificar esta obligación"
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer"
                  >
                    <Lock className="h-3 w-3 text-[#39A900]" />
                    Cláusula literal (Editar)
                  </button>
                )}
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="text-sm font-medium text-slate-600">
                    Aplica este mes
                  </span>
                  <Switch
                    checked={currentResponse.executed}
                    onCheckedChange={(checked) =>
                      void saveResponse({ ...currentResponse, executed: checked })
                    }
                    aria-label="Aplica este mes"
                  />
                </div>

                {obligations.length > 1 && (
                  <button
                    type="button"
                    onClick={() =>
                      void handleDeleteObligation(currentObligation.id)
                    }
                    title="Eliminar esta obligación"
                    aria-label="Eliminar esta obligación"
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Texto literal de la obligación contractual (solo lectura tras configuración) */}
            <textarea
              rows={3}
              readOnly={!isLiteralEditable}
              value={currentObligation.literal}
              onChange={(e) => {
                if (!isLiteralEditable) return;
                void handleUpdateObligationLiteral(
                  currentObligation.id,
                  e.target.value
                );
              }}
              placeholder="Escribe o pega aquí el texto literal de esta obligación contractual..."
              className={cn(
                "w-full resize-y rounded-2xl border p-3.5 text-sm leading-relaxed outline-none transition-all",
                isLiteralEditable
                  ? "border-emerald-300 bg-white text-slate-900 focus:border-[#39A900] focus:ring-2 focus:ring-[#39A900]/15"
                  : "cursor-default border-slate-200/90 bg-slate-50/90 text-slate-700"
              )}
            />

          {currentResponse.executed ? (
            <>
              {/* Sección Acciones Realizadas */}
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900">
                    Acciones Realizadas
                  </h2>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Button
                      type="button"
                      size="sm"
                      disabled={isAiWriting}
                      onClick={handleRedactarIA}
                      title={
                        hasUserDraft
                          ? "Conserva lo que ya escribiste y lo complementa técnicamente según la obligación"
                          : "Genera una redacción base técnica a partir de la obligación"
                      }
                      className="h-9 rounded-xl bg-violet-600 px-4 text-xs font-semibold text-white shadow-sm shadow-violet-600/25 hover:bg-violet-700"
                    >
                      {isAiWriting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {hasUserDraft ? "Complementar con IA" : "Redactar con IA"}
                    </Button>

                    {previousUserDraft !== undefined &&
                      previousUserDraft !== currentResponse.actionsText && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => void handleUndoAi()}
                          title="Restaurar exactamente el texto que habías escrito antes de complementar con IA"
                          className="h-9 rounded-xl border-violet-200 px-3 text-xs text-violet-700 hover:bg-violet-50"
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                          Revertir a mi texto
                        </Button>
                      )}

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!referenceActionText}
                      onClick={handleReusePrevious}
                      className="h-9 rounded-xl border-slate-200 px-3.5 text-xs text-slate-700"
                    >
                      <History className="h-3.5 w-3.5" />
                      Traer del mes anterior
                    </Button>
                  </div>
                </div>

                {!aiMeta.hasApiKey && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-200/70 bg-violet-50/60 px-3 py-2 text-[11px] text-violet-900">
                    <span>
                      Modo manual activo. Conecta Google AI Studio (gratis) o la
                      API Key de tu proveedor favorito (OpenAI, Claude, Groq,
                      DeepSeek...).
                    </span>
                    <button
                      type="button"
                      onClick={openAiKeyModal}
                      className="font-semibold text-[#7C3AED] hover:underline cursor-pointer"
                    >
                      Configurar IA
                    </button>
                  </div>
                )}

                {aiFeedback && (
                  <div
                    className={cn(
                      "flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px]",
                      aiFeedback.type === "error"
                        ? "border-red-200 bg-red-50 text-red-700"
                        : "border-violet-200 bg-violet-50 text-violet-900"
                    )}
                  >
                    {aiFeedback.type === "error" ? (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7C3AED]" />
                    )}
                    <span>{aiFeedback.message}</span>
                  </div>
                )}

                <Textarea
                  rows={5}
                  value={currentResponse.actionsText}
                  onChange={(e) =>
                    void saveResponse({
                      ...currentResponse,
                      actionsText: e.target.value,
                      aiNormalized: false,
                    })
                  }
                  placeholder="Describe en primera persona y tiempo pasado las actividades concretas realizadas durante este periodo..."
                  className="min-h-[130px] rounded-xl border-slate-200 bg-white text-base leading-relaxed text-slate-900"
                />
              </div>

              {/* Submódulo Cuadro de Evidencias y Estudio Visual */}
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                    <ImagePlus className="h-4 w-4 text-[#39A900]" />
                    Cuadro de Evidencias y Estudio Visual
                  </h3>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      triggerFilePicker({
                        evidenceId: null,
                        captureId: null,
                        appendToEvidenceId: null,
                      })
                    }
                    className="h-7 rounded-lg border-slate-200 px-3 text-[11px] font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5 text-[#39A900]" />
                    Agregar Anexo
                  </Button>
                </div>

                {currentResponse.evidences.length === 0 ? (
                  <div className="checkerboard-bg flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center">
                    <ImagePlus className="h-7 w-7 text-slate-400" />
                    <p className="mt-2 text-xs font-semibold text-slate-700">
                      Sin capturas adjuntas para Obligación{" "}
                      {String(currentObligation.order).padStart(2, "0")}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Sube una captura para recortarla y difuminar datos
                      sensibles (Ley 1581).
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        triggerFilePicker({
                          evidenceId: null,
                          captureId: null,
                          appendToEvidenceId: null,
                        })
                      }
                      className="mt-3 rounded-xl bg-white text-xs"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#39A900]" />
                      Cargar primera captura
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {currentResponse.evidences.map((ev, idx) => {
                      const annexCode =
                        currentResponse.evidences.length === 1
                          ? `Anexo ${currentObligation.order}`
                          : `Anexo ${currentObligation.order}.${idx + 1}`;
                      const framed = ev.frameStyle !== false;
                      const captures = getCaptures(ev);

                      return (
                        <div
                          key={ev.id}
                          className="space-y-3 rounded-2xl border border-slate-200/90 bg-slate-50/50 p-4"
                        >
                          {/* Cabecera del bloque Anexo X.Y */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BBE3AE] bg-[#EAF7E6] px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#1F6E00]">
                                <span className="h-1.5 w-1.5 rounded-full bg-[#39A900]" />
                                {annexCode}
                              </span>
                              <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-500">
                                {captures.length}{" "}
                                {captures.length === 1 ? "captura" : "capturas"}
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  triggerFilePicker({
                                    evidenceId: null,
                                    captureId: null,
                                    appendToEvidenceId: ev.id,
                                  })
                                }
                                className="h-7 rounded-lg border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700"
                              >
                                <Plus className="h-3 w-3 text-[#39A900]" />
                                Añadir captura
                              </Button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteEvidence(ev.id)}
                                className="rounded-lg p-1 text-slate-400 transition hover:bg-red-50 hover:text-red-600 cursor-pointer"
                                title="Eliminar anexo completo"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* 2 Inputs en fila + varita mágica IA */}
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="space-y-1">
                              <label className="text-[10px] font-semibold text-slate-500">
                                Etiqueta corta para tabla
                              </label>
                              <Input
                                value={ev.label}
                                onChange={(e) =>
                                  void handleUpdateEvidenceMeta(ev.id, {
                                    label: e.target.value,
                                  })
                                }
                                placeholder="Ej. Captura de pantalla repositorios código fuente."
                                className="h-9 rounded-xl border-slate-200 bg-white text-xs"
                              />
                            </div>

                            <div className="space-y-1">
                              <label className="text-[10px] font-semibold text-slate-500">
                                Pie de foto del Anexo (sección ANEXOS)
                              </label>
                              <div className="flex items-center gap-1.5">
                                <Input
                                  value={ev.description}
                                  onChange={(e) =>
                                    void handleUpdateEvidenceMeta(ev.id, {
                                      description: e.target.value,
                                    })
                                  }
                                  placeholder="Ej. Seguimiento continuo a las actividades desarrolladas..."
                                  className="h-9 rounded-xl border-slate-200 bg-white text-xs"
                                />
                                <Button
                                  type="button"
                                  size="icon"
                                  disabled={describingEvId === ev.id}
                                  onClick={() =>
                                    void handleAutoDescribeEvidence(ev, idx)
                                  }
                                  className="h-9 w-9 shrink-0 rounded-xl bg-[#7C3AED] text-white hover:bg-[#6D28D9]"
                                  title={
                                    aiMeta.hasApiKey
                                      ? `Analizar soporte con ${aiMeta.providerName} (${aiMeta.modelLabel})`
                                      : "Autocompletar metadatos"
                                  }
                                >
                                  {describingEvId === ev.id ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Sparkles className="h-3.5 w-3.5" />
                                  )}
                                </Button>
                              </div>
                            </div>
                          </div>

                          {/* Capturas apiladas dentro del mismo Anexo */}
                          <div className="space-y-3">
                            {captures.map((cap, capIdx) => (
                              <div
                                key={cap.id}
                                className="overflow-hidden rounded-xl border border-slate-200 bg-white"
                              >
                                {captures.length > 1 && (
                                  <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3 py-1.5 text-[10px] font-semibold text-slate-500">
                                    <span>
                                      Captura {capIdx + 1} de {captures.length}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleDeleteCapture(ev.id, cap.id)
                                      }
                                      className="inline-flex items-center gap-1 text-red-500 hover:text-red-700 cursor-pointer"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                      Quitar
                                    </button>
                                  </div>
                                )}

                                <EvidenceToolbar
                                  framed={framed}
                                  width={cap.width}
                                  height={cap.height}
                                  onUploadClick={() =>
                                    triggerFilePicker({
                                      evidenceId: ev.id,
                                      captureId: cap.id,
                                      appendToEvidenceId: null,
                                    })
                                  }
                                  onCropClick={() =>
                                    openEditorWithBlob(
                                      cap.imageBlob,
                                      {
                                        evidenceId: ev.id,
                                        captureId: cap.id,
                                        appendToEvidenceId: null,
                                      },
                                      "crop"
                                    )
                                  }
                                  onBlurClick={() =>
                                    openEditorWithBlob(
                                      cap.imageBlob,
                                      {
                                        evidenceId: ev.id,
                                        captureId: cap.id,
                                        appendToEvidenceId: null,
                                      },
                                      "blur"
                                    )
                                  }
                                  onToggleFrame={() =>
                                    void handleUpdateEvidenceMeta(ev.id, {
                                      frameStyle: !framed,
                                    })
                                  }
                                />

                                <div className="checkerboard-bg p-4">
                                  <CapturePreviewCanvas
                                    blob={cap.imageBlob}
                                    label={
                                      captures.length > 1
                                        ? `${ev.label} (${capIdx + 1}/${captures.length})`
                                        : ev.label
                                    }
                                    framed={framed}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 text-xs text-slate-600">
              <Ban className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              <div>
                <p className="font-bold text-slate-800">
                  Obligación marcada como N/A este mes
                </p>
                <p className="mt-1 leading-relaxed">
                  En el formato oficial se insertará:{" "}
                  <em>&ldquo;{INACTIVITY_STANDARD_TEXT}&rdquo;</em> y se
                  omitirán anexos sin romper la numeración.
                </p>
              </div>
            </div>
          )}
          </section>
        </div>

        {/* Columna Derecha (5 cols): Panel "Live Peek • Oficial" fijo y a la misma altura */}
        <aside className="flex h-full min-h-0 flex-col justify-between gap-4 overflow-hidden lg:col-span-5">
          <div className="spatial-card flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-6">
            <div className="flex shrink-0 items-center justify-between border-b border-slate-100 pb-3">
              <span className="inline-flex items-center gap-2 text-sm font-bold text-slate-900">
                <span className="h-2.5 w-2.5 rounded-full bg-[#39A900]" />
                Live Peek • Oficial
              </span>
              <PanelRight className="h-4 w-4 text-slate-400" />
            </div>

            {/* Mini hoja oficial GCCON-F-087 V3 */}
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-white p-4 shadow-2xs [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#39A900]" />
                  SENA • GCCON-F-087 V3
                </span>
                <span className="font-mono text-slate-400">{monthLabel}</span>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead>
                    <tr className="bg-[#39A900] text-white">
                      <th className="w-7 px-1.5 py-1 font-bold">N°</th>
                      <th className="px-1.5 py-1 font-bold">Obligación</th>
                      <th className="px-1.5 py-1 font-bold">Acciones</th>
                      <th className="w-12 px-1.5 py-1 text-right font-bold">
                        Anexo
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {obligations.map((ob) => {
                      const r = getResponse(ob.id);
                      const isCurrent = ob.id === currentObligation.id;
                      const obAnxs = annexMappings.filter(
                        (a) => a.obligationId === ob.id
                      );
                      const annexShort = !r.executed
                        ? "N/A"
                        : obAnxs.length > 0
                        ? obAnxs
                            .map((a) => a.annexCode.replace("Anexo ", ""))
                            .join(", ")
                        : "—";

                      return (
                        <tr
                          key={ob.id}
                          onClick={() => setActiveIndex(ob.order - 1)}
                          className={cn(
                            "cursor-pointer align-top transition-colors",
                            isCurrent
                              ? "bg-emerald-50/70"
                              : "hover:bg-slate-50"
                          )}
                        >
                          <td className="px-1.5 py-1.5 font-mono font-bold text-slate-700">
                            {String(ob.order).padStart(2, "0")}
                          </td>
                          <td className="px-1.5 py-1.5 text-slate-600">
                            <p className="line-clamp-2">
                              {ob.literal || "Sin texto de obligación..."}
                            </p>
                          </td>
                          <td className="px-1.5 py-1.5 text-slate-700">
                            <p className="line-clamp-2">
                              {r.executed
                                ? r.actionsText || "Sin registrar..."
                                : "No aplica en este periodo."}
                            </p>
                          </td>
                          <td className="px-1.5 py-1.5 text-right font-mono font-semibold text-[#2E8700]">
                            {annexShort}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mini bloque de Anexo activo */}
              {currentAnnexes.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2">
                  <p className="font-mono text-[9px] font-bold text-slate-700">
                    {currentAnnexes[0].annexCode} ·{" "}
                    {currentAnnexes[0].evidence.label}
                  </p>
                  <LivePeekThumbnail
                    blob={currentAnnexes[0].evidence.imageBlob}
                    alt={currentAnnexes[0].evidence.label}
                  />
                </div>
              )}
            </div>
          </div>

          <Button
            type="button"
            onClick={() => goToStep(4)}
            className="h-12 w-full shrink-0 rounded-xl bg-[#39A900] text-sm font-semibold text-white shadow-sm hover:bg-[#2E8700]"
          >
            Auditar y Abrir Visor SENA
            <ArrowRight className="h-4 w-4" />
          </Button>
        </aside>
      </div>

      <ImageEditor
        open={editorOpen}
        imageSource={editorSourceUrl}
        initialMode={editorInitialMode}
        onOpenChange={setEditorOpen}
        onSave={handleEditorSave}
      />
    </div>
  );
}
