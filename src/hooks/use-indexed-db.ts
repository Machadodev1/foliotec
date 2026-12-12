"use client";

import { useCallback, useMemo } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  db,
  PRIMARY_PROFILE_ID,
  GEMINI_SETTING_ID,
  AI_PROVIDER_SETTING_ID,
  parseStoredAiConfigJson,
  savePrimaryProfile,
  updateGeminiApiKey,
  updateAiProviderConfig,
  saveReport as dbSaveReport,
  saveReportDocxBlob as dbSaveReportDocxBlob,
  deleteReport as dbDeleteReport,
  getPreviousMonthReport,
  buildClonedReportForNextPeriod,
} from "@/lib/db";
import { resolveEffectiveProviderMeta } from "@/lib/ai/providers";
import type {
  AiProviderConfig,
  MonthlyReport,
  ObligationResponse,
  UserProfile,
} from "@/types";

export function buildEmptyReport(
  profile?: UserProfile,
  overrides?: Partial<MonthlyReport>
): MonthlyReport {
  const now = new Date();
  const year = overrides?.year ?? now.getFullYear();
  const month = overrides?.month ?? now.getMonth() + 1;
  const firstDay = new Date(year, month - 1, 1);
  const lastDay = new Date(year, month, 0);

  const toISODate = (d: Date): string => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const responses: Record<string, ObligationResponse> = {};
  if (profile) {
    for (const ob of profile.obligations) {
      responses[ob.id] = {
        obligationId: ob.id,
        executed: true,
        actionsText: "",
        aiNormalized: false,
        evidences: [],
      };
    }
  }

  const nowIso = now.toISOString();
  return {
    id:
      overrides?.id ??
      (typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `rep-${Date.now()}`),
    profileId: PRIMARY_PROFILE_ID,
    reportNumber: overrides?.reportNumber ?? 1,
    month,
    year,
    periodStart: overrides?.periodStart ?? toISODate(firstDay),
    periodEnd: overrides?.periodEnd ?? toISODate(lastDay),
    socialSecurityNumber: overrides?.socialSecurityNumber ?? "",
    socialSecurityOperator: overrides?.socialSecurityOperator ?? "Pago Simple",
    socialSecurityPaymentDate: overrides?.socialSecurityPaymentDate ?? "",
    monthlyValue: overrides?.monthlyValue ?? "",
    epsName: overrides?.epsName ?? "",
    pensionFundName: overrides?.pensionFundName ?? "",
    arlName: overrides?.arlName ?? "",
    hasTravels: overrides?.hasTravels ?? false,
    travels: overrides?.travels ?? [],
    responses: overrides?.responses ?? responses,
    ultimoDocxBlob: overrides?.ultimoDocxBlob ?? null,
    lastExportedAt: overrides?.lastExportedAt ?? null,
    status: overrides?.status ?? "draft",
    createdAt: overrides?.createdAt ?? nowIso,
    updatedAt: nowIso,
  };
}

let cachedSignatureRef: { key: string; blob: Blob } | null = null;

function stabilizeProfileSignature(
  record: UserProfile | undefined
): UserProfile | null {
  if (!record) {
    cachedSignatureRef = null;
    return null;
  }
  if (!record.signatureBlob) {
    cachedSignatureRef = null;
    return record;
  }
  const key = `${record.signatureUpdatedAt ?? ""}:${record.signatureBlob.size}:${record.signatureBlob.type}`;
  if (cachedSignatureRef && cachedSignatureRef.key === key) {
    return {
      ...record,
      signatureBlob: cachedSignatureRef.blob,
    };
  }
  cachedSignatureRef = { key, blob: record.signatureBlob };
  return record;
}

export function useIndexedDB() {
  const profile = useLiveQuery(
    async () =>
      stabilizeProfileSignature(await db.profiles.get(PRIMARY_PROFILE_ID)),
    [],
    undefined
  );

  const reports = useLiveQuery(
    async () => db.reports.orderBy("updatedAt").reverse().toArray(),
    [],
    undefined
  );

  const geminiSetting = useLiveQuery(
    async () => {
      try {
        return (await db.settings.get(GEMINI_SETTING_ID)) ?? null;
      } catch {
        return null;
      }
    },
    [],
    undefined
  );

  const aiConfigSetting = useLiveQuery(
    async () => {
      try {
        return (await db.settings.get(AI_PROVIDER_SETTING_ID)) ?? null;
      } catch {
        return null;
      }
    },
    [],
    undefined
  );

  const isLoading =
    profile === undefined ||
    reports === undefined ||
    geminiSetting === undefined ||
    aiConfigSetting === undefined;

  const legacyGeminiKey =
    (geminiSetting?.value?.trim() || profile?.geminiApiKey?.trim()) ?? null;

  const aiConfig = useMemo(
    () => parseStoredAiConfigJson(aiConfigSetting?.value, legacyGeminiKey),
    [aiConfigSetting?.value, legacyGeminiKey]
  );

  const aiMeta = useMemo(
    () => resolveEffectiveProviderMeta(aiConfig),
    [aiConfig]
  );

  // Retrocompatibilidad: devuelve la API key activa del proveedor seleccionado
  const geminiApiKey = aiConfig.apiKey;

  const upsertProfile = useCallback(
    async (data: Omit<UserProfile, "id" | "updatedAt">) => {
      return savePrimaryProfile(data);
    },
    []
  );

  const saveGeminiKey = useCallback(async (apiKey: string | null) => {
    return updateGeminiApiKey(apiKey);
  }, []);

  const saveAiConfig = useCallback(
    async (nextConfig: AiProviderConfig | null) => {
      return updateAiProviderConfig(nextConfig);
    },
    []
  );

  const saveReport = useCallback(async (report: MonthlyReport) => {
    return dbSaveReport(report);
  }, []);

  const saveDocxBlob = useCallback(
    async (reportId: string, blob: Blob) => {
      return dbSaveReportDocxBlob(reportId, blob);
    },
    []
  );

  const removeReport = useCallback(async (id: string) => {
    await dbDeleteReport(id);
  }, []);

  const findPreviousReport = useCallback(
    async (year: number, month: number, excludeId?: string) => {
      return getPreviousMonthReport(year, month, excludeId);
    },
    []
  );

  const cloneReport = useCallback(
    async (source: MonthlyReport) => {
      const all = await db.reports.toArray();
      const maxNum = all.reduce((max, r) => Math.max(max, r.reportNumber), 0);
      const currentProfile = await db.profiles.get(PRIMARY_PROFILE_ID);
      const cloned = buildClonedReportForNextPeriod(
        source,
        currentProfile ?? null,
        maxNum + 1
      );
      return dbSaveReport(cloned);
    },
    []
  );

  return {
    profile: profile ?? null,
    reports: reports ?? [],
    aiConfig,
    aiMeta,
    geminiApiKey,
    isLoading,
    upsertProfile,
    saveAiConfig,
    saveGeminiKey,
    saveReport,
    saveDocxBlob,
    removeReport,
    findPreviousReport,
    cloneReport,
  };
}
