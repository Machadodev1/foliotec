"use client";

import * as React from "react";
import Link from "next/link";
import {
  ChevronDown,
  ChevronUp,
  ArrowRight,
  ListChecks,
  History,
  Sparkles,
} from "lucide-react";
import { useWizard } from "@/hooks/use-wizard";
import { useOffline } from "@/hooks/use-offline";
import { useBlobUrl } from "@/hooks/use-blob-url";
import {
  base64ToPngBlob,
  importDocumentHybrid,
} from "@/lib/docx/importDocumentClient";
import { StationEyebrow, StatusPill, GlassCard } from "@/components/atoms";
import {
  ImportReportCard,
  ContractualDataCard,
  LiveSignatureCard,
} from "@/components/organisms";
import { Button } from "@/components/ui/button";
import type { MonthlyReport, Obligation, UserProfile } from "@/types";

export default function Estacion01PerfilPage() {
  const {
    profile,
    activeReport,
    geminiApiKey,
    openAiKeyModal,
    upsertProfile,
    updateActiveReport,
    isLoading,
  } = useWizard();

  if (isLoading) {
    return (
      <div className="py-16 text-center text-sm text-slate-500">
        Cargando perfil local desde IndexedDB...
      </div>
    );
  }

  return (
    <Estacion01PerfilForm
      key="perfil-form-mounted"
      profile={profile}
      activeReport={activeReport}
      geminiApiKey={geminiApiKey}
      openAiKeyModal={openAiKeyModal}
      upsertProfile={upsertProfile}
      updateActiveReport={updateActiveReport}
    />
  );
}

function Estacion01PerfilForm({
  profile,
  activeReport,
  geminiApiKey,
  openAiKeyModal,
  upsertProfile,
  updateActiveReport,
}: {
  profile: UserProfile | null;
  activeReport: MonthlyReport | null;
  geminiApiKey: string | null;
  openAiKeyModal: () => void;
  upsertProfile: (
    data: Omit<UserProfile, "id" | "updatedAt">
  ) => Promise<UserProfile>;
  updateActiveReport: (
    updater:
      | Partial<MonthlyReport>
      | ((prev: MonthlyReport) => MonthlyReport)
  ) => Promise<MonthlyReport>;
}) {
  const { isOffline } = useOffline();

  const [fullName, setFullName] = React.useState(
    () => profile?.fullName ?? ""
  );
  const [documentId, setDocumentId] = React.useState(
    () => profile?.documentId ?? ""
  );
  const [documentIssuePlace, setDocumentIssuePlace] = React.useState(
    () => profile?.documentIssuePlace ?? ""
  );
  const [city, setCity] = React.useState(() => profile?.city ?? "");
  const [contractNumber, setContractNumber] = React.useState(
    () => profile?.contractNumber ?? ""
  );
  const [contractYear, setContractYear] = React.useState<number>(
    () => profile?.contractYear || new Date().getFullYear()
  );
  const [trainingCenter, setTrainingCenter] = React.useState(
    () => profile?.trainingCenter ?? ""
  );
  const [supervisorName, setSupervisorName] = React.useState(
    () => profile?.supervisorName ?? ""
  );
  const [supervisorRole, setSupervisorRole] = React.useState(
    () => profile?.supervisorRole ?? ""
  );
  const [paymentTermsText, setPaymentTermsText] = React.useState(
    () => profile?.paymentTermsText ?? ""
  );
  const [contractTermText, setContractTermText] = React.useState(
    () => profile?.contractTermText ?? ""
  );
  const [contractObject, setContractObject] = React.useState(
    () => profile?.contractObject ?? ""
  );
  const [obligations, setObligations] = React.useState<Obligation[]>(() =>
    profile ? [...profile.obligations] : []
  );
  const [obligationsLocked, setObligationsLocked] = React.useState(() =>
    Boolean(profile?.obligationsLocked)
  );
  const [referenceActions, setReferenceActions] = React.useState<
    Record<number, string> | undefined
  >(() => profile?.referenceActions);
  const [inactivityOrders, setInactivityOrders] = React.useState<number[]>([]);
  const [sourceFileName, setSourceFileName] = React.useState<string | null>(
    () => profile?.sourceFileName ?? null
  );
  const [signatureBlob, setSignatureBlob] = React.useState<Blob | null>(
    () => profile?.signatureBlob ?? null
  );
  const signaturePreviewUrl = useBlobUrl(signatureBlob);
  const [isParsing, setIsParsing] = React.useState(false);
  const [savedFeedback, setSavedFeedback] = React.useState<string | null>(null);
  const [showObligationsList, setShowObligationsList] = React.useState(false);
  const [isLoadingActions, setIsLoadingActions] = React.useState(false);

  const hasUserEditedRef = React.useRef(false);
  const profileMetaRef = React.useRef(profile);

  React.useEffect(() => {
    profileMetaRef.current = profile;
  }, [profile]);

  const markEdited = <T,>(setter: React.Dispatch<React.SetStateAction<T>>) => {
    return (value: T) => {
      hasUserEditedRef.current = true;
      setter(value);
    };
  };

  const persistProfile = React.useCallback(
    async (overrides?: {
      fullName?: string;
      documentId?: string;
      documentIssuePlace?: string;
      city?: string;
      contractNumber?: string;
      contractYear?: number;
      regional?: string;
      trainingCenter?: string;
      supervisorName?: string;
      supervisorRole?: string;
      paymentTermsText?: string;
      contractTermText?: string;
      contractObject?: string;
      obligations?: Obligation[];
      obligationsLocked?: boolean;
      referenceActions?: Record<number, string>;
      sourceFileName?: string | null;
      signatureBlob?: Blob | null;
    }) => {
      const currentMeta = profileMetaRef.current;
      const nextFullName = overrides?.fullName ?? fullName;
      const nextDocId = overrides?.documentId ?? documentId;
      const nextIssuePlace =
        overrides?.documentIssuePlace ?? documentIssuePlace;
      const nextCity = overrides?.city ?? city;
      const nextContract = overrides?.contractNumber ?? contractNumber;
      const nextContractYear = overrides?.contractYear ?? contractYear;
      const nextCenter = overrides?.trainingCenter ?? trainingCenter;
      const nextSupervisor = overrides?.supervisorName ?? supervisorName;
      const nextSupRole = overrides?.supervisorRole ?? supervisorRole;
      const nextPaymentTerms =
        overrides?.paymentTermsText ?? paymentTermsText;
      const nextTerm = overrides?.contractTermText ?? contractTermText;
      const nextObject = overrides?.contractObject ?? contractObject;
      const nextObligations = overrides?.obligations ?? obligations;
      const nextLocked =
        overrides?.obligationsLocked ?? obligationsLocked;
      const nextRefActions =
        overrides?.referenceActions ?? referenceActions;
      const nextSource =
        overrides?.sourceFileName !== undefined
          ? overrides.sourceFileName
          : sourceFileName;
      const signatureChanged = overrides?.signatureBlob !== undefined;
      const nextSig = signatureChanged
        ? overrides.signatureBlob ?? null
        : signatureBlob;

      const nextSignatureUpdatedAt = signatureChanged
        ? nextSig
          ? new Date().toISOString()
          : null
        : currentMeta?.signatureUpdatedAt ??
          (nextSig ? new Date().toISOString() : null);

      await upsertProfile({
        fullName: nextFullName.trim(),
        documentId: nextDocId.trim(),
        documentIssuePlace: nextIssuePlace.trim(),
        city: nextCity.trim(),
        contractNumber: nextContract.trim(),
        contractYear: nextContractYear || new Date().getFullYear(),
        contractObject: nextObject.trim(),
        paymentTermsText: nextPaymentTerms.trim(),
        contractTermText: nextTerm.trim(),
        regional: overrides?.regional ?? currentMeta?.regional ?? "",
        trainingCenter: nextCenter.trim(),
        supervisorName: nextSupervisor.trim(),
        supervisorRole: nextSupRole.trim(),
        obligations: nextObligations,
        obligationsLocked: nextLocked,
        referenceActions: nextRefActions,
        geminiApiKey: currentMeta?.geminiApiKey,
        sourceFileName: nextSource,
        signatureBlob: nextSig,
        signatureUpdatedAt: nextSignatureUpdatedAt,
      });
    },
    [
      fullName,
      documentId,
      documentIssuePlace,
      city,
      contractNumber,
      contractYear,
      trainingCenter,
      supervisorName,
      supervisorRole,
      paymentTermsText,
      contractTermText,
      contractObject,
      obligations,
      obligationsLocked,
      referenceActions,
      sourceFileName,
      signatureBlob,
      upsertProfile,
    ]
  );

  React.useEffect(() => {
    if (!hasUserEditedRef.current) return;
    const timer = setTimeout(() => {
      void persistProfile();
    }, 300);
    return () => clearTimeout(timer);
  }, [
    fullName,
    documentId,
    documentIssuePlace,
    city,
    contractNumber,
    contractYear,
    trainingCenter,
    supervisorName,
    supervisorRole,
    paymentTermsText,
    contractTermText,
    contractObject,
    persistProfile,
  ]);

  const handleImportFile = async (file: File) => {
    setIsParsing(true);
    setSavedFeedback(null);
    try {
      const result = await importDocumentHybrid({
        file,
        geminiApiKey,
        isOffline,
      });

      if (result.needsApiKeyForPdf) {
        setSavedFeedback(
          "Este PDF requiere la IA de Google Gemini para extraer sus responsabilidades. Conecta tu API Key gratuita de Google AI Studio y vuelve a subirlo."
        );
        openAiKeyModal();
        return;
      }

      const finalParsed = result.parsed;
      const nextName = finalParsed.fullName || fullName;
      const nextDoc = finalParsed.documentId || documentId;
      const nextIssuePlace =
        finalParsed.documentIssuePlace || documentIssuePlace;
      const nextCity = finalParsed.city || city;
      const nextContract = finalParsed.contractNumber || contractNumber;
      const nextContractYear = finalParsed.contractYear || contractYear;
      const nextCenter = finalParsed.trainingCenter || trainingCenter;
      const nextSup = finalParsed.supervisorName || supervisorName;
      const nextSupRole = finalParsed.supervisorRole || supervisorRole;
      const nextPaymentTerms =
        finalParsed.paymentTermsText || paymentTermsText;
      const nextTerm = finalParsed.contractTermText || contractTermText;
      const nextObject = finalParsed.contractObject || contractObject;
      const extractedObs = finalParsed.obligations?.length
        ? finalParsed.obligations
        : null;
      const nextObs = extractedObs ?? obligations;
      const nextLocked = Boolean(extractedObs);
      const nextRefActions = finalParsed.referenceActions ?? referenceActions;
      const nextInactivity = finalParsed.inactivityOrders ?? [];

      let nextSigBlob: Blob | null | undefined = undefined;
      if (finalParsed.signatureBase64 && !signatureBlob) {
        try {
          nextSigBlob = base64ToPngBlob(finalParsed.signatureBase64);
          setSignatureBlob(nextSigBlob);
        } catch {
          nextSigBlob = undefined;
        }
      }

      hasUserEditedRef.current = false;
      setFullName(nextName);
      setDocumentId(nextDoc);
      setDocumentIssuePlace(nextIssuePlace);
      setCity(nextCity);
      setContractNumber(nextContract);
      setContractYear(nextContractYear);
      setTrainingCenter(nextCenter);
      setSupervisorName(nextSup);
      setSupervisorRole(nextSupRole);
      setPaymentTermsText(nextPaymentTerms);
      setContractTermText(nextTerm);
      setContractObject(nextObject);
      setObligations(nextObs);
      setObligationsLocked(nextLocked);
      setReferenceActions(nextRefActions);
      setInactivityOrders(nextInactivity);
      setSourceFileName(file.name);
      if (extractedObs && extractedObs.length > 0) {
        setShowObligationsList(true);
      }

      await persistProfile({
        fullName: nextName,
        documentId: nextDoc,
        documentIssuePlace: nextIssuePlace,
        city: nextCity,
        contractNumber: nextContract,
        contractYear: nextContractYear,
        regional: finalParsed.regional,
        trainingCenter: nextCenter,
        supervisorName: nextSup,
        supervisorRole: nextSupRole,
        paymentTermsText: nextPaymentTerms,
        contractTermText: nextTerm,
        contractObject: nextObject,
        obligations: nextObs,
        obligationsLocked: nextLocked,
        referenceActions: nextRefActions,
        sourceFileName: file.name,
        ...(nextSigBlob !== undefined ? { signatureBlob: nextSigBlob } : {}),
      });

      // Sincronizar activeReport: inicializar respuestas faltantes y valor mensual/planilla si están vacíos
      await updateActiveReport((prev) => {
        const nextResponses = { ...prev.responses };
        for (const ob of nextObs) {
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
            !prev.monthlyValue?.trim() && finalParsed.monthlyValue
              ? finalParsed.monthlyValue
              : prev.monthlyValue,
          socialSecurityNumber:
            !prev.socialSecurityNumber?.trim() &&
            finalParsed.socialSecurityNumber
              ? finalParsed.socialSecurityNumber
              : prev.socialSecurityNumber,
          socialSecurityOperator:
            !prev.socialSecurityOperator?.trim() &&
            finalParsed.socialSecurityOperator
              ? finalParsed.socialSecurityOperator
              : prev.socialSecurityOperator,
          responses: nextResponses,
        };
      });

      const sigMsg = nextSigBlob ? " y firma" : "";
      const aiMsg = result.usedAi ? " (con IA Gemini)" : "";
      const warnSuffix = result.aiWarning ? ` · Nota: ${result.aiWarning}` : "";
      setSavedFeedback(
        `${nextObs.length} responsabilidades${sigMsg} extraídas${aiMsg} y sincronizadas en IndexedDB.${warnSuffix}`
      );
    } catch (err) {
      setSavedFeedback(
        err instanceof Error
          ? err.message
          : "No se pudo analizar el documento seleccionado."
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleLoadActionsIntoReport = async () => {
    if (obligations.length === 0) return;
    setIsLoadingActions(true);
    try {
      const inactiveSet = new Set(inactivityOrders);
      await updateActiveReport((prev) => {
        const nextResponses = { ...prev.responses };
        for (const ob of obligations) {
          const existing = nextResponses[ob.id];
          const isInactive = inactiveSet.has(ob.order);
          const refAction = referenceActions?.[ob.order]?.trim() ?? "";

          nextResponses[ob.id] = {
            obligationId: ob.id,
            executed: !isInactive,
            actionsText: isInactive
              ? ""
              : refAction || existing?.actionsText || "",
            aiNormalized: existing?.aiNormalized ?? false,
            evidences: existing?.evidences ?? [],
          };
        }
        return {
          ...prev,
          responses: nextResponses,
        };
      });
      setSavedFeedback(
        "Acciones y estados del archivo cargados en el informe actual."
      );
    } finally {
      setIsLoadingActions(false);
    }
  };

  const handleSaveSignatureBlob = async (blob: Blob) => {
    hasUserEditedRef.current = false;
    setSignatureBlob(blob);
    await persistProfile({ signatureBlob: blob });
    setSavedFeedback("Firma guardada en Perfil Local.");
  };

  const handleClearSignature = () => {
    hasUserEditedRef.current = false;
    setSignatureBlob(null);
    void persistProfile({ signatureBlob: null });
    setSavedFeedback(null);
  };

  const handleSyncProfile = async () => {
    hasUserEditedRef.current = false;
    await persistProfile();
    setSavedFeedback("Perfil sincronizado en IndexedDB.");
  };

  const shortSupervisor = supervisorName.trim()
    ? supervisorName
        .trim()
        .replace(/^(Ing\.|Dr\.|Dra\.)\s*/i, "")
        .split(/\s+/)
        .slice(0, 2)
        .join(" ")
    : "";

  const hasImportedActionsOrInactivity =
    Boolean(referenceActions && Object.keys(referenceActions).length > 0) ||
    inactivityOrders.length > 0;

  return (
    <div>
      {/* Cabecera de Estación 01 */}
      <div className="mb-4 flex items-end justify-between gap-4">
        <div>
          <StationEyebrow accent="sena">
            ESTACIÓN 01 • IDENTIDAD CONTRACTUAL
          </StationEyebrow>
          <h1 className="mt-0.5 text-[22px] font-bold tracking-tight text-slate-900">
            Perfil Personal y Lienzo de Firma Vivo
          </h1>
        </div>
        <StatusPill variant="neutral" mono className="px-3 py-1">
          Formato GCCON-F-087 V3
        </StatusPill>
      </div>

      {/* Tarjeta Superior: Importador Inteligente */}
      <ImportReportCard
        contractNumber={contractNumber}
        obligationsCount={obligations.length}
        supervisorShortName={shortSupervisor}
        sourceFileName={sourceFileName}
        isParsing={isParsing}
        onSelectFile={handleImportFile}
      />

      {/* Panel colapsable/scrollable de Responsabilidades / Obligaciones Extraídas */}
      {obligations.length > 0 && (
        <GlassCard className="mb-6 p-4 lg:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setShowObligationsList((prev) => !prev)}
              className="flex items-center gap-2.5 text-left cursor-pointer"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-emerald-200/80 bg-emerald-50 text-[#2E8700]">
                <ListChecks className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Responsabilidades / Obligaciones Extraídas ({obligations.length})
                </h2>
                <p className="text-[11px] text-slate-500">
                  {obligationsLocked
                    ? "Cláusulas literales sincronizadas desde el documento contractual."
                    : "Revisa tus responsabilidades antes de redactar las acciones en Estación 03."}
                </p>
              </div>
              {showObligationsList ? (
                <ChevronUp className="ml-1 h-4 w-4 text-slate-400" />
              ) : (
                <ChevronDown className="ml-1 h-4 w-4 text-slate-400" />
              )}
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {hasImportedActionsOrInactivity && activeReport && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isLoadingActions}
                  onClick={() => void handleLoadActionsIntoReport()}
                  className="h-8 rounded-xl border-violet-200 bg-violet-50/70 px-3 text-xs font-semibold text-violet-800 hover:bg-violet-100"
                >
                  {isLoadingActions ? (
                    <Sparkles className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <History className="h-3.5 w-3.5" />
                  )}
                  Cargar acciones del archivo en este informe
                </Button>
              )}

              <Button
                asChild
                size="sm"
                className="h-8 rounded-xl bg-[#39A900] px-3.5 text-xs font-semibold text-white hover:bg-[#2E8700]"
              >
                <Link href="/app/paso-3">
                  Ir a Estación 03
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </div>
          </div>

          {showObligationsList && (
            <div className="mt-4 max-h-64 space-y-2 overflow-y-auto pr-1 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-200">
              {obligations.map((ob) => {
                const isInactive = inactivityOrders.includes(ob.order);
                const hasRef = Boolean(referenceActions?.[ob.order]);
                return (
                  <div
                    key={ob.id}
                    className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-xs"
                  >
                    <span className="mt-0.5 shrink-0 rounded-md bg-emerald-100/80 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-800">
                      #{String(ob.order).padStart(2, "0")}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="leading-relaxed text-slate-800">
                        {ob.literal}
                      </p>
                      {(hasRef || isInactive) && (
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {hasRef && (
                            <span className="rounded-full bg-violet-50 px-2 py-0.5 text-[10px] font-medium text-violet-700">
                              Con acción de referencia
                            </span>
                          )}
                          {isInactive && (
                            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                              Inactiva en el archivo
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </GlassCard>
      )}

      {/* Grid Inferior de 2 Columnas */}
      <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
        <ContractualDataCard
          fullName={fullName}
          documentId={documentId}
          documentIssuePlace={documentIssuePlace}
          city={city}
          contractNumber={contractNumber}
          trainingCenter={trainingCenter}
          supervisorName={supervisorName}
          supervisorRole={supervisorRole}
          paymentTermsText={paymentTermsText}
          contractTermText={contractTermText}
          contractObject={contractObject}
          savedFeedback={savedFeedback}
          onFullNameChange={markEdited(setFullName)}
          onDocumentIdChange={markEdited(setDocumentId)}
          onDocumentIssuePlaceChange={markEdited(setDocumentIssuePlace)}
          onCityChange={markEdited(setCity)}
          onContractNumberChange={markEdited(setContractNumber)}
          onTrainingCenterChange={markEdited(setTrainingCenter)}
          onSupervisorNameChange={markEdited(setSupervisorName)}
          onSupervisorRoleChange={markEdited(setSupervisorRole)}
          onPaymentTermsTextChange={markEdited(setPaymentTermsText)}
          onContractTermTextChange={markEdited(setContractTermText)}
          onContractObjectChange={markEdited(setContractObject)}
        />

        <LiveSignatureCard
          fullName={fullName}
          documentId={documentId}
          hasSavedSignature={Boolean(signatureBlob)}
          signaturePreviewUrl={signaturePreviewUrl}
          onSaveSignatureBlob={handleSaveSignatureBlob}
          onClearSignature={handleClearSignature}
          onSyncProfile={handleSyncProfile}
        />
      </div>
    </div>
  );
}
