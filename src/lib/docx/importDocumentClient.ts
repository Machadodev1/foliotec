"use client";

import {
  extraerResponsabilidadesDocumento,
  mergeParsedReports,
} from "@/lib/gemini";
import type { ParsedPreviousReport } from "@/types";

export interface HybridImportResult {
  parsed: ParsedPreviousReport;
  extractedText: string;
  isScannedPdf: boolean;
  usedAi: boolean;
  needsApiKeyForPdf: boolean;
  aiWarning?: string;
}

export async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function base64ToPngBlob(base64: string): Blob {
  const clean = base64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: "image/png" });
}

/**
 * Pipeline híbrido de importación documental:
 * 1. Envía el archivo (.docx, .pdf, .txt, .md) a `/api/parse-docx` para extracción determinística y texto limpio.
 * 2. Si el usuario tiene `geminiApiKey` activa y no está offline, ejecuta el Agente 4
 *    (`extraerResponsabilidadesDocumento` con `gemini-3.5-flash-lite`) y fusiona ambos resultados.
 * 3. Si es un PDF escaneado o sin texto suficiente y no hay API key, señala `needsApiKeyForPdf`.
 */
export async function importDocumentHybrid(input: {
  file: File;
  geminiApiKey?: string | null;
  isOffline: boolean;
}): Promise<HybridImportResult> {
  const { file, geminiApiKey, isOffline } = input;
  const isPdf = file.name.toLowerCase().endsWith(".pdf");

  const fd = new FormData();
  fd.append("file", file);

  const res = await fetch("/api/parse-docx", { method: "POST", body: fd });
  const data = (await res.json()) as {
    parsed?: ParsedPreviousReport;
    extractedText?: string;
    isScannedPdf?: boolean;
    error?: string;
  };

  if (!res.ok || !data.parsed) {
    throw new Error(
      data.error || "No se pudo analizar el documento contractual."
    );
  }

  const serverParsed = data.parsed;
  const extractedText = data.extractedText ?? "";
  const isScannedPdf = Boolean(data.isScannedPdf);

  if (geminiApiKey && !isOffline) {
    try {
      const shouldSendMultimodalPdf =
        isPdf && (isScannedPdf || extractedText.trim().length < 250);
      const pdfBase64 = shouldSendMultimodalPdf
        ? await fileToBase64(file)
        : undefined;

      const aiParsed = await extraerResponsabilidadesDocumento({
        apiKey: geminiApiKey,
        extractedText: extractedText || undefined,
        pdfBase64,
        fileName: file.name,
      });

      const merged = mergeParsedReports(serverParsed, aiParsed);
      return {
        parsed: merged,
        extractedText,
        isScannedPdf,
        usedAi: true,
        needsApiKeyForPdf: false,
      };
    } catch (err) {
      return {
        parsed: serverParsed,
        extractedText,
        isScannedPdf,
        usedAi: false,
        needsApiKeyForPdf: false,
        aiWarning:
          err instanceof Error
            ? err.message
            : "La extracción neuronal falló; se conservaron los datos determinísticos.",
      };
    }
  }

  const needsApiKeyForPdf =
    isPdf && (isScannedPdf || serverParsed.obligations.length === 0);

  return {
    parsed: serverParsed,
    extractedText,
    isScannedPdf,
    usedAi: false,
    needsApiKeyForPdf,
  };
}
