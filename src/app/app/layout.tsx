"use client";

import * as React from "react";
import { WizardProvider, useWizard } from "@/hooks/use-wizard";
import { useBlobUrl } from "@/hooks/use-blob-url";
import { SpatialAppTemplate } from "@/components/templates";
import { ApiKeyModal } from "@/components/modals/ApiKeyModal";

function SpatialAppShell({ children }: { children: React.ReactNode }) {
  const {
    currentStep,
    profile,
    aiConfig,
    aiMeta,
    aiModalOpen,
    setAiModalOpen,
    saveAiConfig,
  } = useWizard();
  const signatureUrl = useBlobUrl(profile?.signatureBlob);

  const displayName = profile?.fullName?.trim()
    ? profile.fullName.trim().split(/\s+/).slice(0, 2).join(" ")
    : "Sin perfil";

  const displayContract = profile?.contractNumber?.trim()
    ? `Contrato ${profile.contractNumber.trim()}`
    : "Sin contrato";

  return (
    <>
      <SpatialAppTemplate
        brandHref="/app/paso-1"
        contractorName={displayName}
        contractLabel={displayContract}
        signatureUrl={signatureUrl}
        currentStep={currentStep}
        hasGeminiKey={aiMeta.hasApiKey}
        activeAiLabel={aiMeta.capsuleLabel}
        onOpenAiConfig={() => setAiModalOpen(true)}
      >
        {children}
      </SpatialAppTemplate>

      <ApiKeyModal
        open={aiModalOpen}
        onOpenChange={setAiModalOpen}
        aiConfig={aiConfig}
        onSaveAiConfig={saveAiConfig}
      />
    </>
  );
}

export default function AppShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <WizardProvider>
      <SpatialAppShell>{children}</SpatialAppShell>
    </WizardProvider>
  );
}
