import { extractText } from "unpdf";
import {
  parseDocxBufferAsync,
  parsePlainTextReport,
} from "@/lib/docx/parseDocx";
import type { ParsedPreviousReport } from "@/types";

export interface ParsedImportDocumentResult {
  parsed: ParsedPreviousReport;
  extractedText: string;
  isScannedPdf: boolean;
  extractedCount: number;
  referenceActionsCount: number;
}

const MIN_DIGITAL_PDF_CHARS = 220;

export async function parseImportedDocument(
  file: File
): Promise<ParsedImportDocumentResult> {
  const lowerName = file.name.toLowerCase();
  const buffer = Buffer.from(await file.arrayBuffer());

  if (lowerName.endsWith(".docx")) {
    const { parsed, extractedText } = await parseDocxBufferAsync(buffer);
    return {
      parsed,
      extractedText,
      isScannedPdf: false,
      extractedCount: parsed.obligations.length,
      referenceActionsCount: Object.keys(parsed.referenceActions ?? {}).length,
    };
  }

  if (lowerName.endsWith(".pdf")) {
    let pdfText = "";
    try {
      const result = await extractText(new Uint8Array(buffer), {
        mergePages: true,
      });
      pdfText = result.text.trim();
    } catch {
      pdfText = "";
    }

    const compactLen = pdfText.replace(/\s+/g, "").length;
    const isScannedPdf = compactLen < MIN_DIGITAL_PDF_CHARS;
    const parsed: ParsedPreviousReport = pdfText
      ? parsePlainTextReport(pdfText)
      : { obligations: [], referenceActions: {}, inactivityOrders: [] };

    return {
      parsed,
      extractedText: pdfText,
      isScannedPdf,
      extractedCount: parsed.obligations.length,
      referenceActionsCount: Object.keys(parsed.referenceActions ?? {}).length,
    };
  }

  // .txt o .md
  const rawText = buffer.toString("utf-8").trim();
  const parsed = parsePlainTextReport(rawText);
  return {
    parsed,
    extractedText: rawText,
    isScannedPdf: false,
    extractedCount: parsed.obligations.length,
    referenceActionsCount: Object.keys(parsed.referenceActions ?? {}).length,
  };
}
