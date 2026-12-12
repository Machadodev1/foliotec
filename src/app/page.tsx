"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  WifiOff,
  Lock,
  ArrowRight,
  History,
  CheckCircle2,
  CopyPlus,
  Play,
} from "lucide-react";
import { useIndexedDB } from "@/hooks/use-indexed-db";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { LandingTemplate } from "@/components/templates";
import { GlassCard } from "@/components/atoms";
import { ApiKeyModal } from "@/components/modals/ApiKeyModal";

const ACTIVE_REPORT_STORAGE_KEY = "foliotec_active_report_id";
const MONTH_NAMES = [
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

export default function HomePage() {
  const router = useRouter();
  const {
    profile,
    reports,
    aiConfig,
    aiMeta,
    isLoading,
    saveAiConfig,
    cloneReport,
  } = useIndexedDB();
  const signatureUrl = useBlobUrl(profile?.signatureBlob);
  const [aiModalOpen, setAiModalOpen] = React.useState(false);
  const [isCloning, setIsCloning] = React.useState(false);

  const hasSavedProfile = Boolean(
    profile &&
      (profile.fullName.trim() ||
        profile.documentId.trim() ||
        profile.contractNumber.trim() ||
        profile.supervisorName.trim() ||
        profile.obligations.length > 0 ||
        profile.signatureBlob)
  );

  const displayName = profile?.fullName?.trim()
    ? profile.fullName.trim().split(/\s+/).slice(0, 2).join(" ")
    : "Sin perfil";

  const displayContract = profile?.contractNumber?.trim()
    ? `Contrato ${profile.contractNumber.trim()}`
    : "Sin contrato";

  const latestReport = reports[0] ?? null;
  const hasSavedReportContent = Boolean(
    latestReport &&
      (latestReport.socialSecurityNumber.trim() ||
        (latestReport.monthlyValue ?? "").trim() ||
        latestReport.travels.length > 0 ||
        Object.values(latestReport.responses).some(
          (r) => r.actionsText.trim().length > 0 || r.evidences.length > 0
        ) ||
        latestReport.status === "exported")
  );

  const latestLabel = latestReport
    ? `Informe #${latestReport.reportNumber} · ${
        MONTH_NAMES[(latestReport.month - 1) % 12] ?? "Mes"
      } ${latestReport.year}`
    : null;

  const handleContinueLatest = () => {
    if (!latestReport) {
      router.push("/app/paso-1");
      return;
    }
    if (typeof window !== "undefined") {
      window.sessionStorage.setItem(ACTIVE_REPORT_STORAGE_KEY, latestReport.id);
    }
    router.push(hasSavedProfile ? "/app/paso-3" : "/app/paso-1");
  };

  const handleCloneLatest = async () => {
    if (!latestReport) return;
    setIsCloning(true);
    try {
      const cloned = await cloneReport(latestReport);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(ACTIVE_REPORT_STORAGE_KEY, cloned.id);
      }
      router.push("/app/paso-2");
    } finally {
      setIsCloning(false);
    }
  };

  return (
    <>
      <LandingTemplate
        contractorName={displayName}
        contractLabel={displayContract}
        signatureUrl={signatureUrl}
        hasGeminiKey={aiMeta.hasApiKey}
        activeAiLabel={aiMeta.capsuleLabel}
        onOpenAiConfig={() => setAiModalOpen(true)}
      >
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200/90 bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#2E8700] shadow-2xs backdrop-blur-sm">
              <ShieldCheck className="h-4 w-4 text-[#39A900]" />
              100% Local en tu Navegador · Cumplimiento Ley 1581 de 2012
            </div>

            <h1 className="text-3xl font-extrabold tracking-tight text-emerald-600 sm:text-5xl sm:leading-tight">
              Genera tu informe contractual sin pelear con tablas en Word
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
              Diligencia tus obligaciones por tarjetas, redacta acciones con
              ayuda de IA, adjunta evidencias visuales y exporta el formato
              oficial del SENA listo para entregar sin desconfigurar márgenes ni
              tablas.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/app/paso-1"
                className="inline-flex items-center gap-2 rounded-xl bg-[#39A900] px-6 py-3.5 text-sm font-semibold text-white shadow-[0_6px_20px_rgba(57,169,0,0.3)] transition hover:bg-[#2E8700]"
              >
                {hasSavedProfile
                  ? "Ir al Perfil Contractual"
                  : "Iniciar Informe Mensual"}
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/historial"
                className="inline-flex items-center gap-2 rounded-xl border border-white bg-white/90 px-5 py-3.5 text-sm font-medium text-slate-700 ring-1 ring-slate-200/90 shadow-xs backdrop-blur-md transition hover:bg-white"
              >
                <History className="h-4 w-4 text-slate-500" />
                Ver Borradores Guardados
              </Link>
            </div>

            {/* Acceso rápido automático solo si el usuario ya guardó datos reales en IndexedDB */}
            {!isLoading && (hasSavedProfile || hasSavedReportContent) && (
              <div className="rounded-2xl border border-emerald-200/80 bg-white/85 p-4 shadow-xs backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Sesión local detectada en IndexedDB (sin registro)
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {profile?.fullName?.trim()
                        ? `${profile.fullName.trim()} · `
                        : ""}
                      {latestLabel || "Perfil listo para iniciar nuevo periodo"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleContinueLatest}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs font-semibold text-[#2E8700] border border-emerald-200 transition hover:bg-emerald-100 cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Continuar último periodo
                    </button>
                    {latestReport && hasSavedReportContent && (
                      <button
                        type="button"
                        disabled={isCloning}
                        onClick={() => void handleCloneLatest()}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                      >
                        <CopyPlus className="h-3.5 w-3.5 text-[#39A900]" />
                        {isCloning ? "Clonando..." : "Clonar mes siguiente"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-5">
            <GlassCard as="div" className="p-7">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Garantías del Formato Oficial
              </h2>
              <ul className="mt-5 space-y-5">
                <li className="flex items-start gap-3.5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-[#2E8700]">
                    <Lock className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      Obligaciones Inmutables
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      El texto contractual cargado en tu perfil se protege para
                      evitar alteraciones accidentales y puedes editarlo cuando
                      lo necesites.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3.5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-[#2E8700]">
                    <WifiOff className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      PWA Offline-First con IndexedDB
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Trabaja sin conexión a internet. Tu cédula, firma y
                      evidencias nunca se almacenan en servidores externos.
                    </p>
                  </div>
                </li>
                <li className="flex items-start gap-3.5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-[#2E8700]">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      Numeración Cruzada Automática
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                      Anexos 1.1, 1.2, 2.1… sincronizados con la tabla de 4
                      columnas y difuminado local de datos sensibles.
                    </p>
                  </div>
                </li>
              </ul>
            </GlassCard>
          </div>
        </div>
      </LandingTemplate>

      <ApiKeyModal
        open={aiModalOpen}
        onOpenChange={setAiModalOpen}
        aiConfig={aiConfig}
        onSaveAiConfig={saveAiConfig}
      />
    </>
  );
}
