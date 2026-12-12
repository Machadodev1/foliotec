"use client";

import * as React from "react";
import { SpatialAppTemplate } from "./SpatialAppTemplate";

export interface LandingTemplateProps {
  contractorName: string;
  contractLabel: string;
  signatureUrl: string | null;
  hasGeminiKey?: boolean;
  activeAiLabel?: string;
  onOpenAiConfig?: () => void;
  children: React.ReactNode;
}

export function LandingTemplate({
  contractorName,
  contractLabel,
  signatureUrl,
  hasGeminiKey = false,
  activeAiLabel,
  onOpenAiConfig,
  children,
}: LandingTemplateProps) {
  return (
    <SpatialAppTemplate
      brandHref="/"
      contractorName={contractorName}
      contractLabel={contractLabel}
      signatureUrl={signatureUrl}
      currentStep={null}
      hasGeminiKey={hasGeminiKey}
      activeAiLabel={activeAiLabel}
      onOpenAiConfig={onOpenAiConfig}
      centerContent
    >
      {children}
    </SpatialAppTemplate>
  );
}
