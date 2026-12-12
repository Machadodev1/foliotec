"use client";

import * as React from "react";
import {
  TopCornerCapsules,
  BottomStationDock,
} from "@/components/organisms";
import type { WizardStep } from "@/types";

export interface SpatialAppTemplateProps {
  brandHref?: string;
  contractorName: string;
  contractLabel: string;
  signatureUrl: string | null;
  currentStep?: WizardStep | null;
  centerContent?: boolean;
  hasGeminiKey?: boolean;
  activeAiLabel?: string;
  onOpenAiConfig?: () => void;
  children: React.ReactNode;
}

export function SpatialAppTemplate({
  brandHref = "/app/paso-1",
  contractorName,
  contractLabel,
  signatureUrl,
  currentStep = null,
  centerContent = false,
  hasGeminiKey = false,
  activeAiLabel,
  onOpenAiConfig,
  children,
}: SpatialAppTemplateProps) {
  return (
    <div className="relative min-h-screen flex flex-col overflow-x-clip bg-[#F5F7F8] text-slate-900">
      {/* Fondo espacial luminoso: verde SENA arriba-izquierda + lavanda suave derecha */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#F5F7F8]"
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 46% 58% at 8% 22%, rgba(57, 169, 0, 0.14) 0%, rgba(57, 169, 0, 0.05) 45%, transparent 78%)",
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 44% 56% at 94% 68%, rgba(139, 92, 246, 0.12) 0%, rgba(139, 92, 246, 0.04) 45%, transparent 78%)",
          }}
        />
      </div>

      {/* Cápsulas Flotantes Fijas en las Esquinas Superiores */}
      <TopCornerCapsules
        brandHref={brandHref}
        contractorName={contractorName}
        contractLabel={contractLabel}
        signatureUrl={signatureUrl}
        hasGeminiKey={hasGeminiKey}
        activeAiLabel={activeAiLabel}
        onOpenAiConfig={onOpenAiConfig}
      />

      {/* Contenedor Principal Central (w-[86%] max-w-[1460px]) */}
      <div
        className={`mx-auto flex w-[86%] max-w-[1460px] flex-1 flex-col pt-24 pb-28 print:w-full print:max-w-none print:pt-0 print:pb-0 ${
          centerContent ? "justify-center" : ""
        }`}
      >
        <main className={centerContent ? "" : "flex-1"}>{children}</main>
      </div>

      {/* Dock de Navegación Inferior Flotante (4 Estaciones) */}
      <BottomStationDock currentStep={currentStep} />
    </div>
  );
}
