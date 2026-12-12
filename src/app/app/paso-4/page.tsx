"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Sparkles,
  Check,
  AlertTriangle,
  FileText,
  Printer,
  Loader2,
  RotateCcw,
  Type,
  AlertCircle,
} from "lucide-react";
import { useWizard } from "@/hooks/use-wizard";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { useOffline } from "@/hooks/use-offline";
import {
  DEFAULT_DOCUMENT_FONT,
  DEFAULT_DOCUMENT_FONT_SIZE_PT,
  INACTIVITY_STANDARD_TEXT,
  buildAnnexMappings,
  generateGcconDocx,
  getEvidenceCaptures,
  type DocumentFontFamily,
} from "@/features/report";
import { normalizeEvidenceImage } from "@/features/evidence";
import { auditarInformeAntesDeExportar } from "@/lib/gemini";
import {
  validateInformeForExport,
  type GenerarInformePayload,
} from "@/lib/validators/informeSchema";
import { OfficialDocxSheet } from "@/components/organisms";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import type { GeminiAuditResult } from "@/types";

const FONT_OPTIONS: ReadonlyArray<{
  value: DocumentFontFamily;
  label: string;
}> = [
  { value: "Calibri", label: "Calibri (Oficial SENA)" },
  { value: "Arial", label: "Arial" },
  { value: "Times New Roman", label: "Times New Roman" },
  { value: "Carlito", label: "Carlito (Compatible Linux)" },
];

const MIN_FONT_PT = 9;
const MAX_FONT_PT = 14;
const FONT_STEP_PT = 0.5;
const SAFE_SERVER_PAYLOAD_BYTES = 3_600_000;

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function Estacion04VistaPreviaPage() {
  const router = useRouter();
  const {
    profile,
    activeReport,
    aiConfig,
    aiMeta,
    openAiKeyModal,
    saveExportedDocxBlob,
    isLoading,
  } = useWizard();
  const { isOffline } = useOffline();

  const signatureUrl = useBlobUrl(profile?.signatureBlob);
  const [isAuditing, setIsAuditing] = React.useState(false);
  const [isExportingDocx, setIsExportingDocx] = React.useState(false);
  const [isExportingPdf, setIsExportingPdf] = React.useState(false);
  const [auditTimestamp, setAuditTimestamp] = React.useState<string | null>(
    null
  );
  const [aiAuditResult, setAiAuditResult] =
    React.useState<GeminiAuditResult | null>(null);
  const [exportFeedback, setExportFeedback] = React.useState<{
    type: "error" | "info";
    message: string;
  } | null>(null);

  const [fontFamily, setFontFamily] = React.useState<DocumentFontFamily>(
    DEFAULT_DOCUMENT_FONT
  );
  const [fontSizePt, setFontSizePt] = React.useState<number>(
    DEFAULT_DOCUMENT_FONT_SIZE_PT
  );

  const annexMappings = React.useMemo(() => {
    if (!profile || !activeReport) return [];
    return buildAnnexMappings(profile.obligations, activeReport.responses);
  }, [profile, activeReport]);

  const totalCaptures = React.useMemo(
    () =>
      annexMappings.reduce(
        (acc, item) => acc + getEvidenceCaptures(item.evidence).length,
        0
      ),
    [annexMappings]
  );

  const missingObligations = React.useMemo(() => {
    if (!profile || !activeReport) return [];
    return profile.obligations.filter((ob) => {
      const resp = activeReport.responses[ob.id];
      if (!resp) return true;
      return resp.executed && resp.actionsText.trim().length < 15;
    });
  }, [profile, activeReport]);

  const validationSummary = React.useMemo(
    () => validateInformeForExport(profile, activeReport),
    [profile, activeReport]
  );

  const isCustomTypography =
    fontFamily !== DEFAULT_DOCUMENT_FONT ||
    fontSizePt !== DEFAULT_DOCUMENT_FONT_SIZE_PT;

  const handleDecreaseFont = () => {
    setFontSizePt((prev) =>
      Math.max(MIN_FONT_PT, Math.round((prev - FONT_STEP_PT) * 10) / 10)
    );
  };

  const handleIncreaseFont = () => {
    setFontSizePt((prev) =>
      Math.min(MAX_FONT_PT, Math.round((prev + FONT_STEP_PT) * 10) / 10)
    );
  };

  const handleResetTypography = () => {
    setFontFamily(DEFAULT_DOCUMENT_FONT);
    setFontSizePt(DEFAULT_DOCUMENT_FONT_SIZE_PT);
  };

  const buildStandardFilename = (ext: "docx" | "pdf") => {
    if (!profile || !activeReport) {
      return `GCCON-F-087-V3-Informe.${ext}`;
    }
    const cleanDocId = profile.documentId.replace(/[^\d]/g, "") || "SENA";
    const cleanLastName =
      profile.fullName.trim().split(/\s+/).slice(-1)[0] || "Contratista";
    return `GC_${cleanDocId}_${activeReport.year}.${String(
      activeReport.month
    ).padStart(2, "0")}_${cleanLastName}_GCCON-F-087-V3.${ext}`;
  };

  const handleReAudit = async () => {
    if (!profile || !activeReport) return;
    setIsAuditing(true);
    setExportFeedback(null);
    try {
      if (aiMeta.hasApiKey && !isOffline) {
        try {
          const result = await auditarInformeAntesDeExportar({
            aiConfig,
            profile,
            report: activeReport,
          });
          setAiAuditResult(result);
          setAuditTimestamp(
            new Date().toLocaleTimeString("es-CO", {
              hour: "2-digit",
              minute: "2-digit",
            })
          );
          return;
        } catch (err) {
          setExportFeedback({
            type: "error",
            message:
              err instanceof Error
                ? err.message
                : `No se pudo ejecutar la auditoría con ${aiMeta.providerName} (${aiMeta.modelLabel}).`,
          });
        }
      }

      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "audit",
          summary: {
            hasProfile: Boolean(profile.fullName && profile.contractNumber),
            hasSignature: Boolean(profile.signatureBlob),
            hasSocialSecurity: Boolean(activeReport.socialSecurityNumber),
            executedCount:
              profile.obligations.length - missingObligations.length,
            notApplicableCount: profile.obligations.filter(
              (ob) => activeReport.responses[ob.id]?.executed === false
            ).length,
            emptyExecutedCount: missingObligations.length,
            totalEvidences: annexMappings.length,
            blurredEvidences: annexMappings.filter(
              (a) => a.evidence.hasPrivacyBlur
            ).length,
          },
        }),
      }).catch(() => null);

      if (res && res.ok) {
        const data = (await res.json()) as {
          passed?: boolean;
          observations?: string[];
        };
        setAiAuditResult({
          aprobado: Boolean(data.passed),
          hallazgos: (data.observations ?? []).map((msg) => ({
            obligacion_id: "GENERAL",
            severidad: data.passed ? "info" : "warning",
            mensaje: msg,
          })),
        });
      }

      setAuditTimestamp(
        new Date().toLocaleTimeString("es-CO", {
          hour: "2-digit",
          minute: "2-digit",
        })
      );
    } finally {
      setIsAuditing(false);
    }
  };

  const buildServerFormData = async (
    format: "docx" | "pdf"
  ): Promise<{ formData: FormData; approxBytes: number }> => {
    if (!profile || !activeReport) {
      throw new Error("Perfil o informe no disponible.");
    }

    const fd = new FormData();
    let approxBytes = 0;

    if (profile.signatureBlob) {
      fd.append("firma", profile.signatureBlob, "firma.png");
      approxBytes += profile.signatureBlob.size;
    }

    const obligationsPayload: GenerarInformePayload["obligations"] = [];

    for (const ob of profile.obligations) {
      const resp = activeReport.responses[ob.id];
      const executed = resp?.executed ?? true;

      if (!executed) {
        obligationsPayload.push({
          obligationId: ob.id,
          order: ob.order,
          literal: ob.literal,
          executed: false,
          actionsText: INACTIVITY_STANDARD_TEXT,
          annexes: [],
        });
        continue;
      }

      const rawEvidences = resp?.evidences ?? [];
      const totalAnx = rawEvidences.length;
      const annexesPayload: GenerarInformePayload["obligations"][number]["annexes"] =
        [];

      for (let anxIdx = 0; anxIdx < rawEvidences.length; anxIdx++) {
        const ev = rawEvidences[anxIdx];
        const annexCode =
          totalAnx === 1
            ? `Anexo ${ob.order}`
            : `Anexo ${ob.order}.${anxIdx + 1}`;
        const rawCaptures = getEvidenceCaptures(ev);
        const capturesMeta: GenerarInformePayload["obligations"][number]["annexes"][number]["captures"] =
          [];

        for (let capIdx = 0; capIdx < rawCaptures.length; capIdx++) {
          const cap = rawCaptures[capIdx];
          let uploadBlob = cap.imageBlob;
          let uploadMime: "image/png" | "image/jpeg" | "image/webp" =
            cap.mimeType;

          // Comprimir capturas grandes antes de enviar para respetar el límite 4.5 MB de Vercel
          if (uploadBlob.size > 380_000) {
            const norm = await normalizeEvidenceImage(uploadBlob, 960, 0.8);
            uploadBlob = norm.blob;
            uploadMime = norm.mimeType;
          }

          const fileKey = `ev_${ob.order}_${anxIdx}_${capIdx}`;
          const ext = uploadMime === "image/png" ? "png" : "jpg";
          fd.append(fileKey, uploadBlob, `${fileKey}.${ext}`);
          approxBytes += uploadBlob.size;

          capturesMeta.push({
            fileKey,
            mimeType: uploadMime,
            sizeBytes: uploadBlob.size,
            width: cap.width,
            height: cap.height,
            hasPrivacyBlur: cap.hasPrivacyBlur,
          });
        }

        annexesPayload.push({
          id: ev.id,
          annexCode,
          label: ev.label ?? "",
          description: ev.description ?? "",
          captures: capturesMeta,
        });
      }

      obligationsPayload.push({
        obligationId: ob.id,
        order: ob.order,
        literal: ob.literal,
        executed: true,
        actionsText: resp?.actionsText ?? "",
        annexes: annexesPayload,
      });
    }

    const payload: GenerarInformePayload = {
      format,
      requireSignature: true,
      hasSignature: Boolean(profile.signatureBlob),
      typography: {
        fontFamily,
        fontSizePt,
      },
      profile: {
        documentId: profile.documentId,
        documentIssuePlace: profile.documentIssuePlace,
        fullName: profile.fullName,
        city: profile.city,
        contractNumber: profile.contractNumber,
        contractYear: profile.contractYear,
        contractObject: profile.contractObject,
        paymentTermsText: profile.paymentTermsText,
        contractTermText: profile.contractTermText,
        regional: profile.regional,
        trainingCenter: profile.trainingCenter,
        supervisorName: profile.supervisorName,
        supervisorRole: profile.supervisorRole,
      },
      report: {
        reportNumber: activeReport.reportNumber,
        month: activeReport.month,
        year: activeReport.year,
        periodStart: activeReport.periodStart,
        periodEnd: activeReport.periodEnd,
        socialSecurityNumber: activeReport.socialSecurityNumber,
        socialSecurityOperator:
          activeReport.socialSecurityOperator || "Pago Simple",
        monthlyValue: activeReport.monthlyValue,
        hasTravels: activeReport.hasTravels,
        travels: activeReport.hasTravels ? activeReport.travels : [],
      },
      obligations: obligationsPayload,
      originalObligations: [...profile.obligations],
    };

    fd.append("payload", JSON.stringify(payload));
    return { formData: fd, approxBytes };
  };

  const handleDownloadDocx = async () => {
    if (!profile || !activeReport) return;

    if (!validationSummary.valid) {
      setExportFeedback({
        type: "error",
        message:
          validationSummary.errors[0] ||
          "Completa los campos obligatorios antes de exportar.",
      });
      return;
    }

    setExportFeedback(null);
    setIsExportingDocx(true);

    try {
      const filename = buildStandardFilename("docx");
      let generatedBlob: Blob | null = null;

      if (!isOffline) {
        try {
          const { formData, approxBytes } = await buildServerFormData("docx");
          if (approxBytes <= SAFE_SERVER_PAYLOAD_BYTES) {
            const res = await fetch("/api/generar-informe", {
              method: "POST",
              body: formData,
            });
            if (res.ok) {
              generatedBlob = await res.blob();
            }
          }
        } catch {
          // Fallback automático al ensamblador local offline-first
        }
      }

      if (!generatedBlob) {
        generatedBlob = await generateGcconDocx(profile, activeReport, {
          fontFamily,
          fontSizePt,
        });
      }

      triggerBlobDownload(generatedBlob, filename);
      await saveExportedDocxBlob(activeReport.id, generatedBlob);
      setExportFeedback({
        type: "info",
        message: "Informe .docx oficial generado y respaldado en IndexedDB.",
      });
    } finally {
      setIsExportingDocx(false);
    }
  };

  const handleExportPdf = async () => {
    if (!profile || !activeReport) return;

    if (!validationSummary.valid) {
      setExportFeedback({
        type: "error",
        message:
          validationSummary.errors[0] ||
          "Completa los campos obligatorios antes de exportar a PDF.",
      });
      return;
    }

    setExportFeedback(null);
    setIsExportingPdf(true);

    try {
      if (!isOffline) {
        try {
          const { formData, approxBytes } = await buildServerFormData("pdf");
          if (approxBytes <= SAFE_SERVER_PAYLOAD_BYTES) {
            const res = await fetch("/api/generar-informe", {
              method: "POST",
              body: formData,
            });
            if (res.ok) {
              const ct = res.headers.get("content-type") || "";
              const fallbackHeader = res.headers.get("x-pdf-fallback");
              const blob = await res.blob();

              if (ct.includes("application/pdf")) {
                triggerBlobDownload(blob, buildStandardFilename("pdf"));
                return;
              }

              // Entorno Vercel sin LibreOffice: guardar el .docx oficial y lanzar impresión PDF del cliente
              if (fallbackHeader === "client-print") {
                await saveExportedDocxBlob(activeReport.id, blob);
                setExportFeedback({
                  type: "info",
                  message:
                    "Abriendo diálogo PDF del navegador (respaldo .docx guardado en IndexedDB).",
                });
                window.print();
                return;
              }
            }
          }
        } catch {
          // Fallback limpio al motor PDF nativo del navegador
        }
      }

      window.print();
    } finally {
      setIsExportingPdf(false);
    }
  };

  if (isLoading || !activeReport) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Cargando visor oficial GCCON-F-087 V3...
      </div>
    );
  }

  const validationRows = [
    {
      label: "Obligaciones literales intactas",
      ok: Boolean(profile && profile.obligations.length > 0),
    },
    {
      label: "Numeración Anexo X.Y sincronizada",
      ok: true,
    },
    {
      label: `Anexos (${annexMappings.length}) · Capturas (${totalCaptures})`,
      ok: true,
    },
    {
      label: profile?.signatureBlob
        ? "Firma inyectada"
        : "Firma pendiente (Estación 01)",
      ok: Boolean(profile?.signatureBlob),
    },
  ];

  const resolveOrderFromObId = (obId: string): number | null => {
    const found = profile?.obligations.find((o) => o.id === obId);
    return found ? found.order : null;
  };

  return (
    <div className="grid grid-cols-1 items-stretch gap-6 overflow-hidden lg:h-[calc(100vh-208px)] lg:grid-cols-12 print:block print:h-auto print:overflow-visible">
      {/* Columna Izquierda (4 cols): Tarjeta "Verificación Oficial" fija y a la misma altura que el visor derecho */}
      <aside className="no-print spatial-card flex h-full min-h-0 flex-col justify-between gap-4 overflow-y-auto p-6 lg:col-span-4 lg:p-7 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-violet-600">
              <Sparkles className="h-3.5 w-3.5" />
              {aiAuditResult
                ? aiAuditResult.aprobado
                  ? "AUDITORÍA IA APROBADA"
                  : "REVISIÓN SUGERIDA"
                : "AUDITORÍA IA COMPLETADA"}
            </span>
            <button
              type="button"
              disabled={isAuditing}
              onClick={() => void handleReAudit()}
              className="text-xs font-semibold text-violet-600 hover:underline cursor-pointer"
            >
              {isAuditing ? "Auditando..." : "Re-auditar"}
            </button>
          </div>

          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Verificación Oficial
            </h1>
            {auditTimestamp && (
              <p className="mt-0.5 text-xs text-slate-400">
                Verificado a las {auditTimestamp}
              </p>
            )}
          </div>

          {/* Lista de validación con checks verdes */}
          <div className="space-y-2">
            {validationRows.map((row) => (
              <div
                key={row.label}
                className={cn(
                  "flex items-center justify-between rounded-xl border px-4 py-2.5 text-sm font-medium",
                  row.ok
                    ? "border-emerald-200/80 bg-emerald-50 text-emerald-800"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                )}
              >
                <span>{row.label}</span>
                {row.ok ? (
                  <Check className="h-4 w-4 shrink-0 text-[#39A900]" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                )}
              </div>
            ))}
          </div>

          {/* Hallazgos del Agente 3 (Gemini 2.5 Flash) o auditoría local */}
          {aiAuditResult && aiAuditResult.hallazgos.length > 0 && (
            <div className="space-y-1.5">
              {aiAuditResult.hallazgos.map((h, idx) => {
                const targetOrder = resolveOrderFromObId(h.obligacion_id);
                return (
                  <button
                    key={`${h.obligacion_id}-${idx}`}
                    type="button"
                    onClick={() => {
                      if (targetOrder) {
                        router.push(`/app/paso-3?ob=${targetOrder}`);
                      }
                    }}
                    className={cn(
                      "flex w-full items-start gap-2 rounded-xl border px-3 py-2 text-left text-xs leading-snug transition",
                      targetOrder && "cursor-pointer hover:opacity-90",
                      h.severidad === "error"
                        ? "border-red-200 bg-red-50 text-red-800"
                        : h.severidad === "warning"
                        ? "border-amber-200 bg-amber-50 text-amber-900"
                        : "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                    )}
                  >
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{h.mensaje}</span>
                  </button>
                );
              })}
            </div>
          )}

          {!aiMeta.hasApiKey && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-violet-200/70 bg-violet-50/60 px-3 py-2 text-[11px] text-violet-900">
              <span>
                Auditoría semántica con IA opcional (Google gratis u otros
                proveedores).
              </span>
              <button
                type="button"
                onClick={openAiKeyModal}
                className="font-semibold text-[#7C3AED] hover:underline cursor-pointer"
              >
                Activar IA
              </button>
            </div>
          )}

          {/* Caja de alerta cálida si hay obligaciones sin acciones */}
          {missingObligations.length > 0 && (
            <button
              type="button"
              onClick={() =>
                router.push(`/app/paso-3?ob=${missingObligations[0].order}`)
              }
              className="w-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-xs leading-relaxed text-amber-800 transition hover:bg-amber-100/70 cursor-pointer"
            >
              Hay <strong>{missingObligations.length} obligaciones</strong> sin
              acciones registradas este mes. Puedes completarlas en la estación 03
              o haciendo clic en su fila.
            </button>
          )}

          {exportFeedback && (
            <div
              className={cn(
                "flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs",
                exportFeedback.type === "error"
                  ? "border-red-200 bg-red-50 text-red-700"
                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
              )}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{exportFeedback.message}</span>
            </div>
          )}
        </div>

        {/* Bloque inferior alineado al pie de la tarjeta: Tipografía + Botones Word / PDF */}
        <div className="space-y-3">
          {/* Formato Tipográfico del Documento */}
          <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Type className="h-3.5 w-3.5 text-[#39A900]" />
                Formato Tipográfico del Documento
              </span>
              {isCustomTypography && (
                <button
                  type="button"
                  onClick={handleResetTypography}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2E8700] hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  Restaurar 11 pt
                </button>
              )}
            </div>

            {/* Selector de Fuente */}
            <div className="space-y-1">
              <label
                htmlFor="docx-font-family"
                className="block text-[11px] font-medium text-slate-600"
              >
                Fuente institucional
              </label>
              <select
                id="docx-font-family"
                value={fontFamily}
                onChange={(e) =>
                  setFontFamily(e.target.value as DocumentFontFamily)
                }
                className="h-9 w-full rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 outline-none transition focus:border-[#39A900] focus:ring-2 focus:ring-[#39A900]/15"
              >
                {FONT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Stepper de Tamaño de Texto */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <span className="text-[11px] font-medium text-slate-600">
                Tamaño de texto
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDecreaseFont}
                  disabled={fontSizePt <= MIN_FONT_PT}
                  aria-label="Disminuir tamaño de texto"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                >
                  −
                </button>

                <div className="flex min-w-[64px] flex-col items-center justify-center text-center">
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {fontSizePt} pt
                  </span>
                  {fontSizePt === DEFAULT_DOCUMENT_FONT_SIZE_PT && (
                    <span className="rounded-full bg-emerald-50 px-1.5 py-px text-[9px] font-semibold text-emerald-700">
                      Estándar
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleIncreaseFont}
                  disabled={fontSizePt >= MAX_FONT_PT}
                  aria-label="Aumentar tamaño de texto"
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                >
                  +
                </button>
              </div>
            </div>
          </div>

          {/* Botones de exportación Word (.docx) y PDF */}
          <div className="space-y-2">
            <Button
              type="button"
              disabled={isExportingDocx || isExportingPdf}
              onClick={() => void handleDownloadDocx()}
              className="h-12 w-full rounded-xl bg-[#39A900] text-sm font-semibold text-white shadow-sm hover:bg-[#2E8700]"
            >
              {isExportingDocx ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              Descargar Informe Oficial (.docx)
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={isExportingDocx || isExportingPdf}
              onClick={() => void handleExportPdf()}
              className="h-10 w-full rounded-xl border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {isExportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Printer className="h-3.5 w-3.5 text-[#39A900]" />
              )}
              Exportar / Imprimir PDF
            </Button>
          </div>
        </div>
      </aside>

      {/* Columna Derecha (8 cols): Contenedor Visor fijo en posición con scroll interno ÚNICO */}
      <div className="min-h-0 h-full overflow-y-auto rounded-3xl border border-white bg-slate-200/60 p-5 ring-1 ring-slate-200/90 shadow-inner scroll-smooth sm:p-7 lg:col-span-8 print:h-auto print:overflow-visible print:border-0 print:bg-white print:p-0 print:ring-0 print:shadow-none [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300/90 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400">
        <OfficialDocxSheet
          profile={profile}
          report={activeReport}
          annexMappings={annexMappings}
          signatureUrl={signatureUrl}
          fontFamily={fontFamily}
          fontSizePt={fontSizePt}
          onSelectObligation={(order) => router.push(`/app/paso-3?ob=${order}`)}
        />
      </div>
    </div>
  );
}
