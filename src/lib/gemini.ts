import { Type, type Schema } from "@google/genai";
import { buildAnnexMappings } from "@/features/report/docx-generator";
import {
  executeUnifiedAiRequest,
  VisionUnsupportedError,
} from "@/lib/ai/gateway";
import {
  DEFAULT_GEMINI_MODEL,
  normalizeAiProviderConfig,
  resolveEffectiveProviderMeta,
} from "@/lib/ai/providers";
import type {
  AiProviderConfig,
  AuditHallazgo,
  GeminiActionResult,
  GeminiAuditResult,
  GeminiEvidenceResult,
  MonthlyReport,
  Obligation,
  ParsedPreviousReport,
  UserProfile,
} from "@/types";

export const GEMINI_MODEL = DEFAULT_GEMINI_MODEL;

function resolveInputAiConfig(input: {
  aiConfig?: AiProviderConfig | null;
  apiKey?: string | null;
}): AiProviderConfig {
  if (input.aiConfig) {
    const normalized = normalizeAiProviderConfig(
      input.aiConfig,
      input.apiKey ?? undefined
    );
    if (!normalized.apiKey?.trim()) {
      throw new Error(
        "Debes configurar una API Key activa para el proveedor de IA seleccionado."
      );
    }
    return normalized;
  }

  const cleanKey = input.apiKey?.trim();
  if (!cleanKey) {
    throw new Error("Debes configurar una API Key de IA.");
  }

  return normalizeAiProviderConfig({
    providerId: "google",
    model: GEMINI_MODEL,
    apiKey: cleanKey,
  });
}

function extractBalancedJsonObject(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === "{") {
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0) {
        return text.slice(start, i + 1);
      }
    }
  }
  return null;
}

function parseJsonResponse<T>(
  rawText: string | undefined,
  fallbackMsg: string
): T {
  if (!rawText) {
    throw new Error(fallbackMsg);
  }

  const withoutThink = rawText
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();

  const cleaned = withoutThink
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const extracted = extractBalancedJsonObject(cleaned);
    if (extracted) {
      try {
        return JSON.parse(extracted) as T;
      } catch {
        // Fall through to fallback error
      }
    }
    throw new Error(fallbackMsg);
  }
}

/**
 * Valida cualquier proveedor, modelo y API Key con un ping real de inferencia.
 */
export async function validateAiProviderConfig(
  config: AiProviderConfig
): Promise<{ valid: boolean; error?: string }> {
  const normalized = normalizeAiProviderConfig(config);
  const cleanKey = normalized.apiKey?.trim() ?? "";
  const isLocalEndpoint = Boolean(
    normalized.baseUrl &&
      /^http:\/\/(localhost|127\.0\.0\.1)\b/i.test(normalized.baseUrl.trim())
  );

  if (!cleanKey || (!isLocalEndpoint && cleanKey.length < 8)) {
    return {
      valid: false,
      error:
        "La API Key parece incompleta. Verifica que la copiaste completa.",
    };
  }

  if (!normalized.model.trim()) {
    return {
      valid: false,
      error: "Debes seleccionar o escribir el identificador del modelo.",
    };
  }

  if (normalized.providerId === "custom") {
    if (!normalized.customProviderName?.trim()) {
      return {
        valid: false,
        error: "Escribe el nombre del proveedor personalizado (ej. xAI, Together, Azure).",
      };
    }
    if (
      normalized.protocol !== "google" &&
      !normalized.baseUrl?.trim()
    ) {
      return {
        valid: false,
        error:
          "Ingresa la URL base del API del proveedor (ej. https://api.x.ai/v1).",
      };
    }
  }

  const meta = resolveEffectiveProviderMeta(normalized);

  try {
    const text = await executeUnifiedAiRequest({
      config: normalized,
      userText: "Responde únicamente con la palabra OK.",
      temperature: 0,
      maxOutputTokens: 32,
      expectJson: false,
    });

    if (!text.trim()) {
      return {
        valid: false,
        error: `${meta.providerName} no devolvió respuesta durante la verificación.`,
      };
    }

    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error:
        err instanceof Error
          ? err.message
          : `No se pudo verificar la conexión con ${meta.providerName}.`,
    };
  }
}

/**
 * Retrocompatibilidad para validación directa de llave Google AI Studio.
 */
export async function validateGeminiApiKey(
  apiKey: string,
  model: string = GEMINI_MODEL
): Promise<{ valid: boolean; error?: string }> {
  return validateAiProviderConfig({
    providerId: "google",
    model,
    apiKey,
  });
}

export async function blobToBase64(
  blob: Blob
): Promise<{ data: string; mimeType: string }> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return {
    data: btoa(binary),
    mimeType: blob.type || "image/jpeg",
  };
}

const REDACTAR_ACCION_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    accion_redactada: {
      type: Type.STRING,
      description:
        "Texto final en estilo técnico institucional SENA ('Se desarrolló...', 'Se ejecutó...'), conservando y complementando lo escrito por el contratista sin borrar sus ideas ni métricas.",
    },
    verbo_principal: {
      type: Type.STRING,
      description:
        "Verbo principal en pretérito (ej. 'desarrolló', 'actualizó', 'ejecutó', 'atendió', 'participó', 'aplicó').",
    },
  },
  required: ["accion_redactada", "verbo_principal"],
};

const REDACTAR_ACCION_JSON_HINT = `{
  "accion_redactada": "Texto final redactado en estilo técnico institucional SENA ('Se desarrolló...', 'Se ejecutó...')",
  "verbo_principal": "Verbo principal en pretérito (ej. 'desarrolló', 'ejecutó')"
}`;

export interface RedactarAccionInput {
  apiKey?: string;
  aiConfig?: AiProviderConfig | null;
  obligacionLiteral: string;
  notasCrudas: string;
  modo?: "complementar" | "generar";
  referenciaMesAnterior?: string;
}

/**
 * Agente 1 (temperature: 0.3): Si el usuario ya empezó a escribir en Acciones
 * Realizadas, conserva su borrador y lo complementa técnicamente según la
 * obligación; si está vacío, genera una base institucional SENA.
 */
export async function redactarAccionContractual(
  input: RedactarAccionInput
): Promise<GeminiActionResult> {
  const config = resolveInputAiConfig(input);
  const cleanDraft = input.notasCrudas.trim();
  const modo: "complementar" | "generar" =
    input.modo ?? (cleanDraft.length > 0 ? "complementar" : "generar");

  const promptParts = [
    `MODO DE OPERACIÓN: ${modo.toUpperCase()}`,
    `OBLIGACIÓN CONTRACTUAL LITERAL (CONTEXTO TÉCNICO):\n"${input.obligacionLiteral}"`,
  ];

  if (modo === "complementar") {
    promptParts.push(
      `TEXTO QUE EL CONTRATISTA YA EMPEZÓ A ESCRIBIR (BASE OBLIGATORIA A CONSERVAR Y COMPLEMENTAR, NO REEMPLAZAR AL 100%):\n"${cleanDraft}"`
    );
  } else {
    promptParts.push(
      "CAMPO DE ACCIONES VACÍO: Genera una redacción base técnica y concreta alineada con la obligación contractual."
    );
  }

  if (input.referenciaMesAnterior?.trim()) {
    promptParts.push(
      `REFERENCIA DE ESTILO DEL MES ANTERIOR (SOLO TONO, NO COPIAR DATOS QUE CONTRADIGAN EL BORRADOR ACTUAL):\n"${input.referenciaMesAnterior.trim()}"`
    );
  }

  const systemRules =
    modo === "complementar"
      ? [
          "Eres un co-redactor técnico senior de informes de ejecución contractual del SENA (formato GCCON-F-087 V3).",
          "El contratista YA empezó a escribir en 'Acciones Realizadas'. Tu tarea es COMPLEMENTAR su texto, NUNCA reemplazarlo al 100% ni descartar lo que escribió.",
          "Reglas estrictas para COMPLEMENTAR:",
          "1. CONSERVA la estructura, frases, ideas, repositorios, herramientas, tickets y cifras exactas que el contratista ya escribió.",
          "2. Si dejó una oración inconclusa o una idea corta, continúala desde donde quedó y complétala conectándola con el alcance técnico o resultado esperado en la obligación contractual.",
          "3. Si escribió varias líneas o viñetas, respeta cada punto existente y complétalos o añade el cierre técnico faltante según la obligación, sin borrar sus aportes.",
          "4. Solo pule ortografía mínima o ajusta verbos informales (ej. 'hice X' -> 'Se desarrolló X' / 'Se ejecutó X') manteniendo intacto el contenido que escribió el usuario.",
          "5. Usa voz impersonal institucional en pasado ('Se desarrolló...', 'Se actualizó...', 'Se ejecutó...', 'Se atendieron...', 'Se participó...', 'Se aplicaron...').",
          "6. NO inventes porcentajes, números de commits ni métricas que el usuario no haya escrito. Sé directo, técnico y sin relleno.",
        ]
      : [
          "Eres un redactor técnico senior de informes de ejecución contractual del SENA (formato GCCON-F-087 V3).",
          "El campo de acciones está vacío. Genera una redacción ejecutiva, precisa y técnica siguiendo este estilo:",
          "- 'Se desarrolló la arquitectura base de servicios del módulo asignado, logrando la integración de los endpoints principales y validación de pruebas unitarias.'",
          "- 'Se actualizó la especificación OpenAPI y documentación técnica de los servicios REST implementados, validando esquemas de petición y respuesta en ambiente de pruebas.'",
          "Reglas estrictas para GENERAR:",
          "1. Usa voz impersonal institucional en tiempo pasado ('Se desarrolló...', 'Se actualizó...', 'Se ejecutó...', 'Se atendieron...', 'Se participó...', 'Se aplicaron...').",
          "2. Sé directo, técnico y concreto (1 a 2 oraciones densas). Cero relleno y PROHIBIDO inventar métricas numéricas específicas.",
        ];

  const rawText = await executeUnifiedAiRequest({
    config,
    userText: promptParts.join("\n\n"),
    systemInstruction: systemRules.join("\n"),
    temperature: 0.3,
    expectJson: true,
    geminiSchema: REDACTAR_ACCION_SCHEMA,
    jsonSchemaInstruction: REDACTAR_ACCION_JSON_HINT,
  });

  const parsed = parseJsonResponse<GeminiActionResult>(
    rawText,
    "No se pudo interpretar la respuesta JSON del Agente de Redacción."
  );
  return {
    accion_redactada: parsed.accion_redactada?.trim() || cleanDraft,
    verbo_principal: parsed.verbo_principal?.trim() || "ejecutó",
  };
}

const ANALIZAR_EVIDENCIA_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    etiqueta_tabla: {
      type: Type.STRING,
      description:
        "Etiqueta corta (máximo 75 caracteres) para la columna 'Evidencias' de la tabla de 4 columnas.",
    },
    pie_de_foto: {
      type: Type.STRING,
      description:
        "Pie de foto descriptivo e institucional (1 a 2 oraciones) para la sección ANEXOS del documento.",
    },
  },
  required: ["etiqueta_tabla", "pie_de_foto"],
};

const ANALIZAR_EVIDENCIA_JSON_HINT = `{
  "etiqueta_tabla": "Etiqueta corta terminada en punto (máximo 75 caracteres)",
  "pie_de_foto": "Pie de foto descriptivo e institucional (1 a 2 oraciones)"
}`;

export interface AnalizarEvidenciaInput {
  apiKey?: string;
  aiConfig?: AiProviderConfig | null;
  imageBase64: string;
  mimeType: string;
  obligacionLiteral: string;
  accionRealizada: string;
  codigoAnexo: string;
}

/**
 * Agente 2 (temperature: 0.2): Analiza una imagen ya anonimizada/difuminada
 * y genera la etiqueta corta para tabla y el pie de foto del Anexo X.Y.
 * Si el proveedor/modelo elegido es solo de texto (ej. DeepSeek V3 o Llama 3.3 70B),
 * degrada con elegancia generando los metadatos formales a partir del contexto contractual.
 */
export async function analizarEvidenciaVisual(
  input: AnalizarEvidenciaInput
): Promise<GeminiEvidenceResult> {
  const config = resolveInputAiConfig(input);
  const meta = resolveEffectiveProviderMeta(config);

  const userPrompt = [
    `Código del anexo: ${input.codigoAnexo}`,
    `Obligación contractual literal: "${input.obligacionLiteral}"`,
    `Acción realizada reportada: "${input.accionRealizada || "Sin descripción aún"}"`,
    "Genera una etiqueta corta para la tabla de evidencias y un pie de foto formal para la sección de anexos.",
  ].join("\n");

  const systemInstruction = [
    "Eres un asistente documental del SENA para el formato GCCON-F-087 V3.",
    "Analiza el soporte documental (ya anonimizado por el contratista) en relación con la obligación y la acción descrita.",
    "Reglas estrictas:",
    "1. No transcribas ni menciones cédulas, teléfonos, correos ni nombres personales visibles.",
    "2. `etiqueta_tabla` debe ser breve, clara y terminar en punto (máximo 75 caracteres), ej: 'Captura de pantalla del módulo de reportes implementado.'",
    "3. `pie_de_foto` debe describir objetivamente lo que evidencia el soporte respecto al cumplimiento de la obligación.",
  ].join("\n");

  let rawText: string;

  if (meta.supportsVisionHint) {
    try {
      rawText = await executeUnifiedAiRequest({
        config,
        userText: userPrompt,
        attachments: [
          {
            dataBase64: input.imageBase64,
            mimeType: input.mimeType,
          },
        ],
        systemInstruction,
        temperature: 0.2,
        expectJson: true,
        geminiSchema: ANALIZAR_EVIDENCIA_SCHEMA,
        jsonSchemaInstruction: ANALIZAR_EVIDENCIA_JSON_HINT,
      });
    } catch (err) {
      if (err instanceof VisionUnsupportedError) {
        rawText = await executeUnifiedAiRequest({
          config,
          userText: userPrompt,
          systemInstruction,
          temperature: 0.2,
          expectJson: true,
          geminiSchema: ANALIZAR_EVIDENCIA_SCHEMA,
          jsonSchemaInstruction: ANALIZAR_EVIDENCIA_JSON_HINT,
        });
      } else {
        throw err;
      }
    }
  } else {
    rawText = await executeUnifiedAiRequest({
      config,
      userText: userPrompt,
      systemInstruction,
      temperature: 0.2,
      expectJson: true,
      geminiSchema: ANALIZAR_EVIDENCIA_SCHEMA,
      jsonSchemaInstruction: ANALIZAR_EVIDENCIA_JSON_HINT,
    });
  }

  const parsed = parseJsonResponse<GeminiEvidenceResult>(
    rawText,
    "No se pudo interpretar la respuesta JSON del Agente de Evidencias."
  );
  return {
    etiqueta_tabla:
      parsed.etiqueta_tabla?.trim() || `Soporte ${input.codigoAnexo}.`,
    pie_de_foto:
      parsed.pie_de_foto?.trim() ||
      `Evidencia documental correspondiente al ${input.codigoAnexo}.`,
  };
}

const AUDITAR_INFORME_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    aprobado: {
      type: Type.BOOLEAN,
      description:
        "true si no existen hallazgos con severidad 'error' y el informe es coherente para radicar.",
    },
    hallazgos: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          obligacion_id: {
            type: Type.STRING,
            description:
              "ID exacto de la obligación afectada o 'GENERAL' si aplica al encabezado/periodo/anexos globales.",
          },
          severidad: {
            type: Type.STRING,
            format: "enum",
            enum: ["error", "warning", "info"],
            description: "Nivel de severidad del hallazgo.",
          },
          mensaje: {
            type: Type.STRING,
            description:
              "Explicación breve y accionable en español para el contratista.",
          },
        },
        required: ["obligacion_id", "severidad", "mensaje"],
      },
    },
  },
  required: ["aprobado", "hallazgos"],
};

const AUDITAR_INFORME_JSON_HINT = `{
  "aprobado": true,
  "hallazgos": [
    {
      "obligacion_id": "ID exacto de la obligación o 'GENERAL'",
      "severidad": "error | warning | info",
      "mensaje": "Explicación breve y accionable en español"
    }
  ]
}`;

function scrubPiiText(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[CORREO_PROTEGIDO]")
    .replace(/\b\d{1,3}(?:[.\s]?\d{3}){2,3}\b/g, "[NUMERO_PROTEGIDO]")
    .replace(/\b3\d{9}\b/g, "[TELEFONO_PROTEGIDO]");
}

export interface SanitizedAuditReportPayload {
  periodo: {
    mes: number;
    anio: number;
    fecha_inicio: string;
    fecha_fin: string;
    tiene_planilla_pila: boolean;
    tiene_desplazamientos: boolean;
    cantidad_desplazamientos: number;
    tiene_firma_digital: boolean;
  };
  obligaciones: Array<{
    obligacion_id: string;
    orden: number;
    obligacion_literal: string;
    ejecutada: boolean;
    acciones_redactadas: string;
    cantidad_anexos: number;
    codigos_anexos: string[];
    etiquetas_anexos: string[];
    anexos_con_difuminado_privacidad: number;
  }>;
}

/**
 * Sanea el informe antes de enviarlo al proveedor IA cumpliendo la Ley 1581 de 2012:
 * excluye cédula, lugar de expedición, nombre completo, firma, API key e imágenes binarias.
 */
export function sanitizeReportForAudit(
  profile: UserProfile,
  report: MonthlyReport
): SanitizedAuditReportPayload {
  const mappings = buildAnnexMappings(profile.obligations, report.responses);

  return {
    periodo: {
      mes: report.month,
      anio: report.year,
      fecha_inicio: report.periodStart,
      fecha_fin: report.periodEnd,
      tiene_planilla_pila: Boolean(report.socialSecurityNumber?.trim()),
      tiene_desplazamientos: report.hasTravels,
      cantidad_desplazamientos: report.hasTravels ? report.travels.length : 0,
      tiene_firma_digital: Boolean(profile.signatureBlob),
    },
    obligaciones: profile.obligations.map((ob) => {
      const resp = report.responses[ob.id];
      const executed = resp?.executed ?? true;
      const obAnnexes = mappings.filter((m) => m.obligationId === ob.id);

      return {
        obligacion_id: ob.id,
        orden: ob.order,
        obligacion_literal: scrubPiiText(ob.literal),
        ejecutada: executed,
        acciones_redactadas: executed
          ? scrubPiiText(resp?.actionsText ?? "")
          : "- Durante este periodo objeto de pago no se realizó esta actividad.",
        cantidad_anexos: executed ? obAnnexes.length : 0,
        codigos_anexos: executed ? obAnnexes.map((a) => a.annexCode) : [],
        etiquetas_anexos: executed
          ? obAnnexes.map((a) => scrubPiiText(a.evidence.label || ""))
          : [],
        anexos_con_difuminado_privacidad: executed
          ? obAnnexes.filter((a) => a.evidence.hasPrivacyBlur).length
          : 0,
      };
    }),
  };
}

/**
 * Agente 3 (temperature: 0.1): Audita coherencia semántica, tiempos verbales,
 * anexos faltantes y privacidad antes de exportar.
 */
export async function auditarInformeAntesDeExportar(input: {
  apiKey?: string;
  aiConfig?: AiProviderConfig | null;
  profile: UserProfile;
  report: MonthlyReport;
}): Promise<GeminiAuditResult> {
  const config = resolveInputAiConfig(input);
  const sanitized = sanitizeReportForAudit(input.profile, input.report);

  const rawText = await executeUnifiedAiRequest({
    config,
    userText: [
      "Audita el siguiente informe contractual saneado (formato SENA GCCON-F-087 V3):",
      JSON.stringify(sanitized, null, 2),
    ].join("\n\n"),
    systemInstruction: [
      "Eres un auditor contractual del SENA especializado en el formato GCCON-F-087 V3.",
      "Revisa únicamente el JSON saneado (sin datos personales por Ley 1581 de 2012) y evalúa:",
      "1. Coherencia semántica entre cada `obligacion_literal` y `acciones_redactadas`.",
      "2. Tiempo verbal: las acciones ejecutadas deben estar redactadas en tiempo pasado institucional (ej. 'Se desarrolló...', 'Se ejecutó...', 'Se actualizó...' o pasado formal), evitando infinitivos sueltos como 'Realizar', 'Apoyar'.",
      "3. Obligaciones ejecutadas sin acciones suficientes (<15 chars) o sin anexos de evidencia (marcar falta de anexos como 'warning' si la acción es clara, o 'error' si falta acción).",
      "4. Obligaciones marcadas como `ejecutada: false` deben tener 0 anexos.",
      "5. Si `tiene_firma_digital` es false o `tiene_planilla_pila` es false, reporta 'error' en `obligacion_id: 'GENERAL'`.",
      "6. Si todo es coherente y no hay errores críticos, devuelve `aprobado: true` y un resumen 'info' si aplica.",
    ].join("\n"),
    temperature: 0.1,
    expectJson: true,
    geminiSchema: AUDITAR_INFORME_SCHEMA,
    jsonSchemaInstruction: AUDITAR_INFORME_JSON_HINT,
  });

  const parsed = parseJsonResponse<GeminiAuditResult>(
    rawText,
    "No se pudo interpretar la respuesta JSON del Agente Auditor."
  );

  const normalizedHallazgos: AuditHallazgo[] = Array.isArray(parsed.hallazgos)
    ? parsed.hallazgos.map((h) => ({
        obligacion_id: h.obligacion_id || "GENERAL",
        severidad:
          h.severidad === "error" ||
          h.severidad === "warning" ||
          h.severidad === "info"
            ? h.severidad
            : "info",
        mensaje: h.mensaje || "",
      }))
    : [];

  const hasErrors = normalizedHallazgos.some((h) => h.severidad === "error");

  return {
    aprobado: Boolean(parsed.aprobado) && !hasErrors,
    hallazgos: normalizedHallazgos,
  };
}

const EXTRAER_DOCUMENTO_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    fullName: {
      type: Type.STRING,
      description:
        "Nombre completo del contratista (ej. 'Julián Darío Londoño Raigosa'). Cadena vacía si no aparece.",
    },
    documentId: {
      type: Type.STRING,
      description:
        "Número de cédula de ciudadanía del contratista sin texto adicional (ej. '1027890334').",
    },
    documentIssuePlace: {
      type: Type.STRING,
      description:
        "Municipio/departamento de expedición de la cédula (ej. 'Andes (Antioquia)').",
    },
    city: {
      type: Type.STRING,
      description:
        "Ciudad de emisión del informe o ejecución del contrato (ej. 'Medellín').",
    },
    contractNumber: {
      type: Type.STRING,
      description:
        "Número del contrato SECOP / SENA (ej. 'CO1.PCCNTR.9176625').",
    },
    contractYear: {
      type: Type.INTEGER,
      description: "Año del contrato (ej. 2026). Usa 0 si no aparece.",
    },
    supervisorName: {
      type: Type.STRING,
      description:
        "Nombre completo del supervisor designado del contrato (ej. 'Juan Carlos Daza Rico').",
    },
    supervisorRole: {
      type: Type.STRING,
      description:
        "Cargo o rol institucional del supervisor (ej. 'Profesional G10 – Dinamizador Tecnoparque').",
    },
    trainingCenter: {
      type: Type.STRING,
      description:
        "Centro de Formación o dependencia SENA (ej. 'Centro de Servicios y Gestión Empresarial').",
    },
    regional: {
      type: Type.STRING,
      description: "Regional del SENA si se menciona explícitamente.",
    },
    paymentTermsText: {
      type: Type.STRING,
      description:
        "Texto literal completo de la cláusula 'Valor y forma de Pago' si aparece.",
    },
    monthlyValue: {
      type: Type.STRING,
      description:
        "Valor de la mensualidad o pago mensual si se menciona (ej. '$ 4.700.000 COP').",
    },
    contractTermText: {
      type: Type.STRING,
      description:
        "Texto literal del 'Plazo' del contrato (ej. 'hasta el 30 de diciembre de 2026.').",
    },
    contractObject: {
      type: Type.STRING,
      description: "Texto literal completo del 'Objeto' del contrato.",
    },
    socialSecurityNumber: {
      type: Type.STRING,
      description:
        "Número de planilla de seguridad social / PILA si aparece (ej. '1085504899').",
    },
    socialSecurityOperator: {
      type: Type.STRING,
      description:
        "Operador de pago de planilla PILA si aparece (ej. 'Pago Simple', 'SOI', 'Aportes en Línea').",
    },
    obligaciones: {
      type: Type.ARRAY,
      description:
        "Lista completa y ordenada de TODAS las obligaciones / responsabilidades contractuales del contratista.",
      items: {
        type: Type.OBJECT,
        properties: {
          orden: {
            type: Type.INTEGER,
            description: "Número secuencial de la obligación (1, 2, 3...).",
          },
          literal: {
            type: Type.STRING,
            description:
              "Texto LITERAL e ÍNTEGRO de la obligación o responsabilidad contractual (sin resumir, sin recortar y sin mezclar con acciones realizadas ni anexos).",
          },
          accion_realizada: {
            type: Type.STRING,
            description:
              "Texto de la columna 'Acciones realizadas' para esta obligación si el documento es un informe previo; cadena vacía si no tiene acciones o si está marcada como no realizada / no aplica.",
          },
          inactiva: {
            type: Type.BOOLEAN,
            description:
              "true únicamente si en el informe se indica que durante el periodo no se realizó esta actividad o no aplica.",
          },
        },
        required: ["orden", "literal", "accion_realizada", "inactiva"],
      },
    },
  },
  required: [
    "fullName",
    "documentId",
    "documentIssuePlace",
    "city",
    "contractNumber",
    "contractYear",
    "supervisorName",
    "supervisorRole",
    "trainingCenter",
    "regional",
    "paymentTermsText",
    "monthlyValue",
    "contractTermText",
    "contractObject",
    "socialSecurityNumber",
    "socialSecurityOperator",
    "obligaciones",
  ],
};

const EXTRAER_DOCUMENTO_JSON_HINT = `{
  "fullName": "",
  "documentId": "",
  "documentIssuePlace": "",
  "city": "",
  "contractNumber": "",
  "contractYear": 2026,
  "supervisorName": "",
  "supervisorRole": "",
  "trainingCenter": "",
  "regional": "",
  "paymentTermsText": "",
  "monthlyValue": "",
  "contractTermText": "",
  "contractObject": "",
  "socialSecurityNumber": "",
  "socialSecurityOperator": "",
  "obligaciones": [
    { "orden": 1, "literal": "", "accion_realizada": "", "inactiva": false }
  ]
}`;

interface RawExtractedDocumentJson {
  fullName: string;
  documentId: string;
  documentIssuePlace: string;
  city: string;
  contractNumber: string;
  contractYear: number;
  supervisorName: string;
  supervisorRole: string;
  trainingCenter: string;
  regional: string;
  paymentTermsText: string;
  monthlyValue: string;
  contractTermText: string;
  contractObject: string;
  socialSecurityNumber: string;
  socialSecurityOperator: string;
  obligaciones: Array<{
    orden: number;
    literal: string;
    accion_realizada: string;
    inactiva: boolean;
  }>;
}

export interface ExtraerDocumentoInput {
  apiKey?: string;
  aiConfig?: AiProviderConfig | null;
  extractedText?: string;
  pdfBase64?: string;
  fileName?: string;
}

function trimTextBeforeAnnexGallery(rawText: string): string {
  const clean = rawText.trim();
  if (clean.length <= 36000) return clean;
  const anexosMatch = clean.search(/\nANEXOS\s*\nAnexo\s+1(?:\.1)?\b/i);
  if (anexosMatch > 1500) {
    return clean.slice(0, Math.min(anexosMatch, 42000));
  }
  return clean.slice(0, 42000);
}

/**
 * Agente 4 (temperature: 0.1): Extrae con IA todas las responsabilidades / obligaciones
 * contractuales literales, acciones de referencia y metadatos del contrato/informe
 * a partir de un archivo .docx, .pdf (digital o escaneado) o texto.
 */
export async function extraerResponsabilidadesDocumento(
  input: ExtraerDocumentoInput
): Promise<ParsedPreviousReport> {
  const config = resolveInputAiConfig(input);
  const trimmedText = input.extractedText
    ? trimTextBeforeAnnexGallery(input.extractedText)
    : "";

  const promptHeader = [
    `Archivo fuente: ${input.fileName || "documento_contractual"}`,
    "Extrae TODAS las responsabilidades / obligaciones contractuales del contratista y los datos del encabezado/contrato.",
  ];

  if (trimmedText.length > 0) {
    promptHeader.push("CONTENIDO EXTRAÍDO DEL DOCUMENTO:\n" + trimmedText);
  }

  const rawText = await executeUnifiedAiRequest({
    config,
    userText: promptHeader.join("\n\n"),
    attachments: input.pdfBase64
      ? [
          {
            dataBase64: input.pdfBase64,
            mimeType: "application/pdf",
          },
        ]
      : undefined,
    systemInstruction: [
      "Eres un extractor documental jurídico-técnico especializado en informes de ejecución contractual SENA (formato GCCON-F-087 V3) y contratos SECOP.",
      "Tu objetivo principal es extraer el 100% de las RESPONSABILIDADES / OBLIGACIONES CONTRACTUALES del contratista junto con los metadatos del oficio.",
      "Reglas estrictas e innegociables:",
      "1. En informes GCCON-F-087 V3 existe una tabla 'Ejecución mensual de actividades' con columnas: 'Nro. | Obligaciones | Acciones realizadas | Evidencias'.",
      "   - `literal` DEBE contener ÚNICAMENTE el texto íntegro y exacto de la columna 'Obligaciones' (o 'Responsabilidades' / 'Obligaciones específicas' si es un contrato). PROHIBIDO resumir, parafrasear o truncar palabras.",
      "   - `accion_realizada` DEBE contener el texto de la columna 'Acciones realizadas' de esa fila (vacío si dice 'Durante este periodo objeto de pago no se realizó esta actividad' o 'No aplica').",
      "   - `inactiva` es true SOLO cuando la fila indica que no se realizó la actividad en el periodo o 'No aplica'.",
      "2. NO incluyas filas de la tabla de desplazamientos/viajes ni los pies de foto de la galería final 'ANEXOS' como obligaciones.",
      "3. Extrae TODAS las obligaciones numeradas (ej. de la 1 a la 15 o las que tenga el documento) sin omitir ninguna.",
      "4. Para `documentId` extrae la cédula del CONTRATISTA (no la de asistentes en listas de asistencia de los anexos).",
    ].join("\n"),
    temperature: 0.1,
    expectJson: true,
    geminiSchema: EXTRAER_DOCUMENTO_SCHEMA,
    jsonSchemaInstruction: EXTRAER_DOCUMENTO_JSON_HINT,
  });

  const raw = parseJsonResponse<RawExtractedDocumentJson>(
    rawText,
    "No se pudo interpretar el JSON de extracción documental con IA."
  );

  const obligations: Obligation[] = [];
  const referenceActions: Record<number, string> = {};
  const inactivityOrders: number[] = [];

  const sortedItems = Array.isArray(raw.obligaciones)
    ? [...raw.obligaciones]
        .filter(
          (item) =>
            item &&
            typeof item.literal === "string" &&
            item.literal.trim().length >= 10
        )
        .sort((a, b) => (a.orden || 0) - (b.orden || 0))
    : [];

  sortedItems.forEach((item, idx) => {
    const literal = item.literal.replace(/\s+/g, " ").trim();
    if (obligations.some((existing) => existing.literal === literal)) {
      return;
    }
    const order = obligations.length + 1;
    obligations.push({
      id: `ob-parsed-${idx + 1}`,
      order,
      literal,
    });

    const actionClean = (item.accion_realizada || "").trim();
    if (item.inactiva) {
      inactivityOrders.push(order);
    } else if (actionClean.length >= 10) {
      referenceActions[order] = actionClean;
    }
  });

  const cleanOpt = (val?: string): string | undefined => {
    const t = val?.trim();
    return t && t.length > 0 ? t : undefined;
  };

  return {
    fullName: cleanOpt(raw.fullName),
    documentId: cleanOpt(raw.documentId),
    documentIssuePlace: cleanOpt(raw.documentIssuePlace),
    city: cleanOpt(raw.city),
    contractNumber: cleanOpt(raw.contractNumber),
    contractYear:
      typeof raw.contractYear === "number" &&
      raw.contractYear >= 2020 &&
      raw.contractYear <= 2035
        ? raw.contractYear
        : undefined,
    supervisorName: cleanOpt(raw.supervisorName),
    supervisorRole: cleanOpt(raw.supervisorRole),
    trainingCenter: cleanOpt(raw.trainingCenter),
    regional: cleanOpt(raw.regional),
    paymentTermsText: cleanOpt(raw.paymentTermsText),
    monthlyValue: cleanOpt(raw.monthlyValue),
    contractTermText: cleanOpt(raw.contractTermText),
    contractObject: cleanOpt(raw.contractObject),
    socialSecurityNumber: cleanOpt(raw.socialSecurityNumber),
    socialSecurityOperator: cleanOpt(raw.socialSecurityOperator),
    obligations,
    referenceActions,
    inactivityOrders,
  };
}

/**
 * Combina la extracción determinística (XML/PDF) con la extracción neuronal (IA),
 * priorizando la lista de responsabilidades más completa y preservando campos como signatureBase64.
 */
export function mergeParsedReports(
  deterministic: ParsedPreviousReport,
  aiParsed: ParsedPreviousReport
): ParsedPreviousReport {
  const preferAiObligations =
    aiParsed.obligations.length >= deterministic.obligations.length &&
    aiParsed.obligations.length > 0;

  const chosenObligations = preferAiObligations
    ? aiParsed.obligations
    : deterministic.obligations;

  const mergedRefActions: Record<number, string> = {
    ...(deterministic.referenceActions ?? {}),
    ...(aiParsed.referenceActions ?? {}),
  };

  const mergedInactivity = Array.from(
    new Set([
      ...(deterministic.inactivityOrders ?? []),
      ...(aiParsed.inactivityOrders ?? []),
    ])
  ).sort((a, b) => a - b);

  return {
    fullName: aiParsed.fullName || deterministic.fullName,
    documentId: aiParsed.documentId || deterministic.documentId,
    documentIssuePlace:
      aiParsed.documentIssuePlace || deterministic.documentIssuePlace,
    city: aiParsed.city || deterministic.city,
    contractNumber: aiParsed.contractNumber || deterministic.contractNumber,
    contractYear: aiParsed.contractYear || deterministic.contractYear,
    contractObject: aiParsed.contractObject || deterministic.contractObject,
    paymentTermsText:
      aiParsed.paymentTermsText || deterministic.paymentTermsText,
    monthlyValue: aiParsed.monthlyValue || deterministic.monthlyValue,
    contractTermText:
      aiParsed.contractTermText || deterministic.contractTermText,
    regional: aiParsed.regional || deterministic.regional,
    trainingCenter: aiParsed.trainingCenter || deterministic.trainingCenter,
    supervisorName: aiParsed.supervisorName || deterministic.supervisorName,
    supervisorRole: aiParsed.supervisorRole || deterministic.supervisorRole,
    socialSecurityNumber:
      aiParsed.socialSecurityNumber || deterministic.socialSecurityNumber,
    socialSecurityOperator:
      aiParsed.socialSecurityOperator || deterministic.socialSecurityOperator,
    obligations: chosenObligations,
    referenceActions: mergedRefActions,
    inactivityOrders: mergedInactivity,
    signatureBase64: deterministic.signatureBase64 || aiParsed.signatureBase64,
  };
}
