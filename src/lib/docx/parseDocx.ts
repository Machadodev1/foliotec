import PizZip from "pizzip";
import { XMLParser } from "fast-xml-parser";
import { INACTIVITY_STANDARD_TEXT } from "@/lib/validators/informeSchema";
import { normalizeSignatureBuffer } from "@/lib/docx/imageProcessor";
import type { Obligation, ParsedPreviousReport } from "@/types";

type XmlNode = Record<string, unknown>;

const xmlParser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  trimValues: false,
  parseTagValue: false,
});

const TRANSPARENT_WRAPPER_TAGS = new Set([
  "w:sdt",
  "w:sdtContent",
  "w:ins",
  "w:smartTag",
  "w:hyperlink",
  "w:customXml",
]);

function extractTextFromNodes(nodes: unknown): string {
  if (!Array.isArray(nodes)) return "";
  let out = "";

  for (const item of nodes) {
    if (!item || typeof item !== "object") continue;
    const node = item as XmlNode;

    if ("#text" in node && typeof node["#text"] === "string") {
      out += node["#text"];
      continue;
    }

    for (const [tag, children] of Object.entries(node)) {
      if (tag === ":@" || tag === "w:del") continue;
      if (tag === "w:tab") {
        out += " ";
      } else if (tag === "w:br" || tag === "w:cr") {
        out += "\n";
      } else if (tag === "w:p") {
        const inner = extractTextFromNodes(children);
        if (inner.trim().length > 0) {
          out += `${inner}\n`;
        }
      } else {
        out += extractTextFromNodes(children);
      }
    }
  }

  return out;
}

function normalizeWhitespace(input: string): string {
  return input
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function collectTables(nodes: unknown, acc: XmlNode[][] = []): XmlNode[][] {
  if (!Array.isArray(nodes)) return acc;
  for (const item of nodes) {
    if (!item || typeof item !== "object") continue;
    const node = item as XmlNode;
    if ("w:tbl" in node && Array.isArray(node["w:tbl"])) {
      acc.push(node["w:tbl"] as XmlNode[]);
    }
    for (const [tag, children] of Object.entries(node)) {
      if (tag !== ":@" && tag !== "w:tbl" && Array.isArray(children)) {
        collectTables(children, acc);
      }
    }
  }
  return acc;
}

/**
 * Recolecta hijos directos de `tagName` atravesando envoltorios transparentes de Word
 * como `w:sdt`, `w:sdtContent`, `w:ins`, `w:smartTag` y `w:customXml`.
 */
function getDirectOrWrappedChildren(
  nodes: XmlNode[],
  tagName: string
): XmlNode[][] {
  const result: XmlNode[][] = [];

  const visit = (list: XmlNode[]) => {
    for (const node of list) {
      if (tagName in node && Array.isArray(node[tagName])) {
        result.push(node[tagName] as XmlNode[]);
        continue;
      }
      for (const [tag, children] of Object.entries(node)) {
        if (TRANSPARENT_WRAPPER_TAGS.has(tag) && Array.isArray(children)) {
          visit(children as XmlNode[]);
        }
      }
    }
  };

  visit(nodes);
  return result;
}

function extractField(text: string, patterns: RegExp[]): string | undefined {
  for (const regex of patterns) {
    const match = text.match(regex);
    if (match?.[1]) {
      return match[1].trim();
    }
  }
  return undefined;
}

function isInactivityAction(text: string): boolean {
  const lower = text.toLowerCase().trim();
  if (!lower) return false;
  if (lower === INACTIVITY_STANDARD_TEXT.toLowerCase()) return true;
  return (
    lower.includes("no se realizó esta actividad") ||
    lower.includes("no se realizo esta actividad") ||
    lower.includes("no aplica en este periodo") ||
    /^[-•*]?\s*no\s+aplica\.?$/i.test(lower)
  );
}

function isObligationHeaderText(text: string): boolean {
  return /^(?:obligaciones(?:\s+espec[ií]ficas|\s+contractuales)?|responsabilidades(?:\s+del\s+contratista)?|ejecuci[oó]n\s+mensual\s+de\s+actividades|actividades\s+contractuales)$/i.test(
    text.trim()
  );
}

function isTravelOrClassificationTable(headerText: string): boolean {
  return (
    /CLASIFICACI[OÓ]N\s+DE\s+LA\s+INFORMACI[OÓ]N/i.test(headerText) ||
    /ORDEN\s+DE\s+VIAJE/i.test(headerText) ||
    /LUGAR\s+DE\s+DESPLAZAMIENTO/i.test(headerText)
  );
}

function detectTableColumns(headerCells: string[]): {
  isObligationTable: boolean;
  numColIdx: number;
  obColIdx: number;
  actColIdx: number;
} {
  const joined = headerCells.join(" | ");
  if (isTravelOrClassificationTable(joined)) {
    return {
      isObligationTable: false,
      numColIdx: -1,
      obColIdx: -1,
      actColIdx: -1,
    };
  }

  let numColIdx = -1;
  let obColIdx = -1;
  let actColIdx = -1;

  headerCells.forEach((raw, idx) => {
    const h = raw.toLowerCase().trim();
    if (numColIdx === -1 && /^(?:nro\.?|n[°º]\.?|#|item|[ií]tem|no\.?)$/.test(h)) {
      numColIdx = idx;
    } else if (
      obColIdx === -1 &&
      /(?:obligaci[oó]n|obligaciones|responsabilidad|responsabilidades|ejecuci[oó]n\s+mensual\s+de\s+actividades)/i.test(
        h
      )
    ) {
      obColIdx = idx;
    } else if (
      actColIdx === -1 &&
      /(?:acciones\s+realizadas|actividades\s+realizadas|gesti[oó]n\s+realizada|ejecuci[oó]n)/i.test(
        h
      )
    ) {
      actColIdx = idx;
    }
  });

  if (obColIdx !== -1) {
    return { isObligationTable: true, numColIdx, obColIdx, actColIdx };
  }

  // Fallback para tablas de 4 columnas estándar GCCON-F-087 V3 sin encabezado exacto
  if (
    headerCells.length === 4 &&
    /evidencias?/i.test(joined) &&
    /acciones?/i.test(joined)
  ) {
    return {
      isObligationTable: true,
      numColIdx: 0,
      obColIdx: 1,
      actColIdx: 2,
    };
  }

  return {
    isObligationTable: false,
    numColIdx: -1,
    obColIdx: -1,
    actColIdx: -1,
  };
}

function extractObligationsAndActionsFromAst(ast: XmlNode[]): {
  obligations: Obligation[];
  referenceActions: Record<number, string>;
  inactivityOrders: number[];
} {
  const tables = collectTables(ast);

  for (const tbl of tables) {
    const rows = getDirectOrWrappedChildren(tbl, "w:tr");
    if (rows.length < 2) continue;

    // Buscar fila de encabezado dentro de las primeras 2 filas de la tabla
    let headerRowIdx = -1;
    let cols = {
      isObligationTable: false,
      numColIdx: -1,
      obColIdx: -1,
      actColIdx: -1,
    };

    for (let r = 0; r < Math.min(2, rows.length); r++) {
      const cells = getDirectOrWrappedChildren(rows[r], "w:tc");
      if (cells.length < 2 || cells.length > 5) continue;
      const cellTexts = cells.map((c) =>
        normalizeWhitespace(extractTextFromNodes(c)).replace(/\n+/g, " ")
      );
      const detected = detectTableColumns(cellTexts);
      if (detected.isObligationTable) {
        headerRowIdx = r;
        cols = detected;
        break;
      }
    }

    if (!cols.isObligationTable || cols.obColIdx === -1) continue;

    const obligations: Obligation[] = [];
    const referenceActions: Record<number, string> = {};
    const inactivityOrders: number[] = [];

    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const cells = getDirectOrWrappedChildren(rows[r], "w:tc");
      if (cells.length <= cols.obColIdx) continue;

      const obText = normalizeWhitespace(
        extractTextFromNodes(cells[cols.obColIdx])
      ).replace(/\n+/g, " ");

      if (obText.length < 15 || isObligationHeaderText(obText)) {
        continue;
      }

      if (obligations.some((o) => o.literal === obText)) {
        continue;
      }

      // Soporta numeración explícita y numeración automática de Word (<w:numPr>) donde cells[0] viene vacío
      const numRaw =
        cols.numColIdx >= 0 && cells[cols.numColIdx]
          ? normalizeWhitespace(
              extractTextFromNodes(cells[cols.numColIdx])
            ).replace(/[^\d]/g, "")
          : "";

      const parsedNum = numRaw ? Number(numRaw) : NaN;
      const order =
        Number.isInteger(parsedNum) &&
        parsedNum > 0 &&
        parsedNum <= 60 &&
        !obligations.some((o) => o.order === parsedNum)
          ? parsedNum
          : obligations.length + 1;

      obligations.push({
        id: `ob-parsed-${obligations.length + 1}`,
        order,
        literal: obText,
      });

      if (cols.actColIdx >= 0 && cells[cols.actColIdx]) {
        const actionsRaw = normalizeWhitespace(
          extractTextFromNodes(cells[cols.actColIdx])
        );
        if (actionsRaw) {
          if (isInactivityAction(actionsRaw)) {
            inactivityOrders.push(order);
          } else if (actionsRaw.length >= 10) {
            referenceActions[order] = actionsRaw;
          }
        }
      }
    }

    if (obligations.length > 0) {
      return {
        obligations: obligations.slice(0, 40),
        referenceActions,
        inactivityOrders,
      };
    }
  }

  return { obligations: [], referenceActions: {}, inactivityOrders: [] };
}

function extractObligationsFromText(text: string): Obligation[] {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 20);

  const found: Obligation[] = [];
  const numberedRegex = /^(\d{1,2})[.)\-]\s+(.{20,})$/;

  for (const line of lines) {
    const match = line.match(numberedRegex);
    if (match) {
      const literal = match[2].trim();
      if (
        !found.some((o) => o.literal === literal) &&
        !/^anexo\s+\d/i.test(literal)
      ) {
        found.push({
          id: `ob-parsed-${found.length + 1}`,
          order: found.length + 1,
          literal,
        });
      }
    }
  }

  return found.slice(0, 35);
}

function extractMonthlyValue(
  plainText: string,
  paymentTermsText?: string
): string | undefined {
  const source = paymentTermsText || plainText;
  const rawAmount = extractField(source, [
    /mensualidad(?:es)?[^$\n]{0,100}(\$\s?[0-9][0-9.,]{4,20})/i,
    /pagos?\s+mensual(?:es)?[^$\n]{0,80}(\$\s?[0-9][0-9.,]{4,20})/i,
    /valor\s+mensual[^$\n]{0,60}(\$\s?[0-9][0-9.,]{4,20})/i,
  ]);

  if (!rawAmount) return undefined;
  const cleaned = rawAmount.replace(/\s+/g, " ").trim();
  return /cop$/i.test(cleaned) ? cleaned : `${cleaned} COP`;
}

function findBodyNodes(ast: XmlNode[]): XmlNode[] {
  for (const root of ast) {
    if ("w:document" in root && Array.isArray(root["w:document"])) {
      for (const child of root["w:document"] as XmlNode[]) {
        if ("w:body" in child && Array.isArray(child["w:body"])) {
          return child["w:body"] as XmlNode[];
        }
      }
    }
  }
  return ast;
}

function formatMarkdownCell(raw: string): string {
  return raw.replace(/\r/g, "").replace(/\n+/g, " ").replace(/\|/g, "/").trim();
}

/**
 * Serializa el documento .docx a texto limpio + tablas en formato Markdown (`| col1 | col2 | ... |`)
 * cortando antes de la galería pesada de imágenes `ANEXOS` para enviar a Gemini ligero y preciso.
 */
export function serializeDocxAstForAi(ast: XmlNode[]): string {
  const bodyNodes = findBodyNodes(ast);
  const chunks: string[] = [];

  const appendNodes = (list: XmlNode[]): boolean => {
    for (const node of list) {
      if ("w:p" in node && Array.isArray(node["w:p"])) {
        const pText = normalizeWhitespace(extractTextFromNodes(node["w:p"]));
        if (!pText) continue;
        if (/^ANEXOS$/i.test(pText)) {
          return true; // Detener antes de la galería pesada de ANEXOS
        }
        chunks.push(pText);
      } else if ("w:tbl" in node && Array.isArray(node["w:tbl"])) {
        const rows = getDirectOrWrappedChildren(node["w:tbl"] as XmlNode[], "w:tr");
        const mdRows: string[] = [];
        rows.forEach((row, rIdx) => {
          const cells = getDirectOrWrappedChildren(row, "w:tc");
          if (cells.length === 0) return;
          const values = cells.map((c) =>
            formatMarkdownCell(extractTextFromNodes(c))
          );
          if (values.every((v) => !v)) return;
          mdRows.push(`| ${values.join(" | ")} |`);
          if (rIdx === 0) {
            mdRows.push(`| ${values.map(() => "---").join(" | ")} |`);
          }
        });
        if (mdRows.length > 0) {
          chunks.push(mdRows.join("\n"));
        }
      } else {
        for (const [tag, children] of Object.entries(node)) {
          if (TRANSPARENT_WRAPPER_TAGS.has(tag) && Array.isArray(children)) {
            const stopped = appendNodes(children as XmlNode[]);
            if (stopped) return true;
          }
        }
      }
    }
    return false;
  };

  appendNodes(bodyNodes);
  return chunks.join("\n\n").trim();
}

async function extractNormalizedSignatureBase64(
  zip: PizZip,
  documentXml: string
): Promise<string | undefined> {
  const relsXml = zip.file("word/_rels/document.xml.rels")?.asText();
  if (!relsXml) return undefined;

  const cordIdx = documentXml.search(/Cordialmente/i);
  const startIdx =
    cordIdx >= 0
      ? cordIdx
      : Math.max(0, documentXml.search(/Contratista/i) - 3500);
  if (startIdx < 0) return undefined;

  const afterStart = documentXml.slice(startIdx);
  const stopMatch = afterStart.match(/>ANEXOS</i);
  const signatureSlice =
    stopMatch && stopMatch.index !== undefined
      ? afterStart.slice(0, stopMatch.index)
      : afterStart.slice(0, 12000);

  const blipMatch = signatureSlice.match(/r:embed="(rId\d+)"/);
  if (!blipMatch?.[1]) return undefined;

  const relId = blipMatch[1];
  const relRegex = new RegExp(
    `Id="${relId}"[^>]*Target="([^"]+)"|Target="([^"]+)"[^>]*Id="${relId}"`,
    "i"
  );
  const relMatch = relsXml.match(relRegex);
  const rawTarget = relMatch?.[1] ?? relMatch?.[2];
  if (!rawTarget) return undefined;

  const normalizedPath = rawTarget.startsWith("word/")
    ? rawTarget
    : `word/${rawTarget.replace(/^\/+/, "")}`;
  const mediaFile = zip.file(normalizedPath);
  if (!mediaFile) return undefined;

  try {
    const rawBuffer = mediaFile.asNodeBuffer();
    const normalized = await normalizeSignatureBuffer(rawBuffer, 150);
    return normalized.buffer.toString("base64");
  } catch {
    return undefined;
  }
}

/**
 * Extrae metadatos contractuales y obligaciones numeradas desde texto plano
 * (usado para .pdf digitales, .txt y .md).
 */
export function parsePlainTextReport(plainText: string): ParsedPreviousReport {
  const cleanText = normalizeWhitespace(plainText);
  const lines = cleanText
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  let supervisorNameFromLetter: string | undefined;
  let supervisorRoleFromLetter: string | undefined;
  let trainingCenterFromLetter: string | undefined;
  let cityFromLetter: string | undefined;

  const senorIdx = lines.findIndex((l) => /^Se[ñn]or(?:\(a\))?$/i.test(l));
  if (senorIdx >= 0) {
    supervisorNameFromLetter = lines[senorIdx + 1];
    const supLineIdx = lines.findIndex(
      (l, idx) => idx > senorIdx && idx <= senorIdx + 4 && /Supervisor/i.test(l)
    );
    if (supLineIdx >= 0) {
      supervisorRoleFromLetter = lines[supLineIdx + 1];
      trainingCenterFromLetter = lines[supLineIdx + 2];
      cityFromLetter = lines[supLineIdx + 3];
    }
  }

  const cityFromDate = extractField(cleanText, [
    /(?:^|\n)([A-ZÁÉÍÓÚÑ][a-záéíóúñ\s]{2,35}),\s+\d{1,2}\s+de\s+[a-záéíóúñ]+\s+de\s+\d{4}/,
  ]);

  const presentationMatch = cleanText.match(
    /([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ\s]{5,75}),\s+identificad[oa]\s+con\s+la\s+c[ée]dula\s+de\s+ciudadan[íi]a\s+(?:nro\.?|n[°o.]?)\s*([0-9.\-]+)\s+de\s+([^,\n]{3,50})/i
  );

  const contractYearMatch = extractField(cleanText, [
    /del\s+a[ñn]o\s+(20\d{2})/i,
    /Referencia:[^\n]+(20\d{2})/i,
  ]);

  const pilaMatch = cleanText.match(
    /planilla\s+de\s+seguridad\s+social\s+y\s+parafiscal\s+(?:nro\.?|n[°o.]?)\s*([A-Z0-9.\-_]{3,30})\s+de\s+([^\n]+?)\s+referente\s+al\s+mes/i
  );

  const paymentTermsText = extractField(cleanText, [
    /Valor\s+y\s+forma\s+de\s+Pago:\s*([^\n]+)/i,
  ]);

  return {
    fullName:
      presentationMatch?.[1]?.trim() ||
      extractField(cleanText, [
        /CONTRATISTA[:\s]+([A-ZÁÉÍÓÚÑa-záéíóúñ\s]{5,80})/i,
        /NOMBRE(?:S)?\s+Y\s+APELLIDO(?:S)?[:\s]+([A-ZÁÉÍÓÚÑa-záéíóúñ\s]{5,80})/i,
      ]),
    documentId:
      presentationMatch?.[2]?.trim() ||
      extractField(cleanText, [
        /(?:C\.?C\.?|C[EÉ]DULA|IDENTIFICACI[OÓ]N)[:\s#No.]+([0-9.\-]{5,20})/i,
      ]),
    documentIssuePlace: presentationMatch?.[3]?.trim(),
    city: cityFromDate || cityFromLetter,
    contractNumber: extractField(cleanText, [
      /contrato\s+(?:nro\.?|n[°o.]*|n[uú]mero)?\s*[:\s]*([A-Z0-9.\-/]{4,35})/i,
      /Referencia:\s*([A-Z0-9.\-/]{4,35})/i,
    ]),
    contractYear: contractYearMatch ? Number(contractYearMatch) : undefined,
    supervisorName:
      supervisorNameFromLetter ||
      extractField(cleanText, [
        /SUPERVISOR[:\s]+([A-ZÁÉÍÓÚÑa-záéíóúñ\s]{5,80})/i,
      ]),
    supervisorRole: supervisorRoleFromLetter,
    trainingCenter:
      trainingCenterFromLetter ||
      extractField(cleanText, [
        /CENTRO\s+DE\s+FORMACI[OÓ]N[:\s]+([A-ZÁÉÍÓÚÑa-záéíóúñ\s\-]{3,90})/i,
        /(Centro\s+de\s+[^\n]{5,90})/i,
      ]),
    regional: extractField(cleanText, [
      /REGIONAL[:\s]+([A-ZÁÉÍÓÚÑa-záéíóúñ\s\-]{3,60})/i,
    ]),
    paymentTermsText,
    monthlyValue: extractMonthlyValue(cleanText, paymentTermsText),
    contractTermText: extractField(cleanText, [/Plazo:\s*([^\n]+)/i]),
    contractObject: extractField(cleanText, [/Objeto:\s*([^\n]+)/i]),
    socialSecurityNumber: pilaMatch?.[1]?.trim(),
    socialSecurityOperator: pilaMatch?.[2]?.trim(),
    obligations: extractObligationsFromText(cleanText),
    referenceActions: {},
    inactivityOrders: [],
  };
}

/**
 * Versión síncrona retrocompatible del parser .docx (sin normalización async de firma).
 */
export function parseDocxBuffer(buffer: Buffer): ParsedPreviousReport {
  const zip = new PizZip(buffer);
  const documentXml = zip.file("word/document.xml")?.asText();

  if (!documentXml) {
    throw new Error("El archivo .docx no contiene word/document.xml.");
  }

  const ast = xmlParser.parse(documentXml) as XmlNode[];
  const plainText = normalizeWhitespace(extractTextFromNodes(ast));
  const baseParsed = parsePlainTextReport(plainText);

  const { obligations: tableObligations, referenceActions, inactivityOrders } =
    extractObligationsAndActionsFromAst(ast);

  return {
    ...baseParsed,
    obligations:
      tableObligations.length > 0 ? tableObligations : baseParsed.obligations,
    referenceActions,
    inactivityOrders,
  };
}

/**
 * Parser completo async para .docx:
 * - Extrae metadatos, obligaciones (incluyendo listas con <w:numPr> y w:sdt/w:ins),
 *   acciones de referencia, inactivityOrders y monthlyValue.
 * - Serializa texto estructurado + tablas Markdown (`extractedText`) cortando antes de ANEXOS.
 * - Extrae y normaliza la firma digital incrustada en `word/media/` como PNG base64.
 */
export async function parseDocxBufferAsync(buffer: Buffer): Promise<{
  parsed: ParsedPreviousReport;
  extractedText: string;
}> {
  const zip = new PizZip(buffer);
  const documentXml = zip.file("word/document.xml")?.asText();

  if (!documentXml) {
    throw new Error("El archivo .docx no contiene word/document.xml.");
  }

  const ast = xmlParser.parse(documentXml) as XmlNode[];
  const plainText = normalizeWhitespace(extractTextFromNodes(ast));
  const baseParsed = parsePlainTextReport(plainText);

  const { obligations: tableObligations, referenceActions, inactivityOrders } =
    extractObligationsAndActionsFromAst(ast);

  const extractedText = serializeDocxAstForAi(ast) || plainText;
  const signatureBase64 = await extractNormalizedSignatureBase64(
    zip,
    documentXml
  );

  return {
    parsed: {
      ...baseParsed,
      obligations:
        tableObligations.length > 0 ? tableObligations : baseParsed.obligations,
      referenceActions,
      inactivityOrders,
      signatureBase64,
    },
    extractedText,
  };
}
