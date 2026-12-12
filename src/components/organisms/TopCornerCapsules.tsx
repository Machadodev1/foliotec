"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Sparkles } from "lucide-react";
import { SignaturePreviewBadge } from "@/components/molecules";
import { cn } from "@/components/ui/cn";

export interface TopCornerCapsulesProps {
  brandHref?: string;
  contractorName: string;
  contractLabel: string;
  signatureUrl: string | null;
  showHomeButton?: boolean;
  hasGeminiKey?: boolean;
  activeAiLabel?: string;
  onOpenAiConfig?: () => void;
}

export function TopCornerCapsules({
  brandHref = "/app/paso-1",
  contractorName,
  contractLabel,
  signatureUrl,
  showHomeButton,
  hasGeminiKey = false,
  activeAiLabel,
  onOpenAiConfig,
}: TopCornerCapsulesProps) {
  const pathname = usePathname();
  const shouldShowHome =
    showHomeButton !== undefined ? showHomeButton : pathname !== "/";
  return (
    <header className="no-print pointer-events-none fixed top-5 left-1/2 z-50 flex w-[95%] max-w-[1720px] -translate-x-1/2 items-center justify-between gap-4">
      {/* Cápsula Esquina Superior Izquierda: Identidad FolioTec */}
      <Link
        href={brandHref}
        className="pointer-events-auto inline-flex h-[52px] items-center gap-2.5 rounded-full border border-white bg-white/95 py-2 pl-3.5 pr-5 ring-1 ring-slate-200/90 shadow-[0_8px_24px_rgba(15,23,42,0.06)] backdrop-blur-xl transition-all hover:shadow-[0_10px_28px_rgba(15,23,42,0.09)] focus:outline-none"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo-foliotec.png"
          alt="Logo FolioTec"
          className="h-8 w-8 object-contain"
        />
        <span className="text-sm font-bold tracking-tight text-slate-900">
          FolioTec
        </span>
      </Link>

      {/* Cápsula Esquina Superior Derecha: IA BYOK, Contratista, Firma y Botón Hogar */}
      <div className="pointer-events-auto flex items-center gap-2.5">
        {onOpenAiConfig && (
          <button
            type="button"
            onClick={onOpenAiConfig}
            title="Configurar motor de Inteligencia Artificial (Google AI Studio gratis u otros proveedores)"
            className={cn(
              "inline-flex h-[42px] items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold shadow-[0_6px_18px_rgba(15,23,42,0.06)] backdrop-blur-xl transition-all hover:shadow-[0_8px_22px_rgba(124,58,237,0.16)] cursor-pointer",
              hasGeminiKey
                ? "border-violet-200 bg-violet-50/95 text-violet-700"
                : "border-white bg-white/95 text-slate-600 ring-1 ring-slate-200/90 hover:text-violet-700"
            )}
          >
            <Sparkles className="h-3.5 w-3.5 text-[#7C3AED]" />
            <span className="hidden md:inline">
              {hasGeminiKey ? activeAiLabel || "IA Activa" : "IA Gratis"}
            </span>
          </button>
        )}

        <div
          className={cn(
            "inline-flex h-[52px] items-center gap-3.5 rounded-full border border-white bg-white/95 py-2 pl-5 ring-1 ring-slate-200/90 shadow-[0_8px_24px_rgba(15,23,42,0.06)] backdrop-blur-xl transition-all hover:shadow-[0_10px_28px_rgba(15,23,42,0.09)]",
            shouldShowHome ? "pr-2.5" : "pr-3.5"
          )}
        >
          <div className="hidden text-right sm:block">
            <p className="text-xs font-bold leading-tight text-slate-900">
              {contractorName}
            </p>
            <p className="mt-0.5 font-mono text-[10px] leading-tight text-slate-500">
              {contractLabel}
            </p>
          </div>

          <SignaturePreviewBadge signatureUrl={signatureUrl} />

          {shouldShowHome && (
            <Link
              href="/"
              aria-label="Ir al Inicio"
              title="Ir al Inicio"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#39A900] text-white shadow-xs transition-all hover:bg-[#2E8700] active:scale-95"
            >
              <Home className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
