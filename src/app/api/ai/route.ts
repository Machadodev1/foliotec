import { NextResponse } from "next/server";
import {
  executeProtocolOnServer,
  humanizeAiProviderError,
  VisionUnsupportedError,
  type UnifiedAiRequest,
} from "@/lib/ai/gateway";
import { resolveEffectiveProviderMeta } from "@/lib/ai/providers";

export const runtime = "nodejs";

interface NormalizePayload {
  action: "normalize";
  draftText: string;
  obligationLiteral?: string;
  obligationOrder?: number;
}

interface AuditPayload {
  action: "audit";
  summary: {
    hasProfile: boolean;
    hasSignature: boolean;
    hasSocialSecurity: boolean;
    executedCount: number;
    notApplicableCount: number;
    emptyExecutedCount: number;
    totalEvidences: number;
    blurredEvidences: number;
  };
}

interface ProviderGeneratePayload {
  action: "provider-generate";
  payload: UnifiedAiRequest;
}

type AiRequestBody = NormalizePayload | AuditPayload | ProviderGeneratePayload;

function buildObligationComplement(obligationLiteral?: string): string {
  const cleanOb = (obligationLiteral ?? "").trim().replace(/\.$/, "");
  if (!cleanOb) {
    return "dando cumplimiento a los lineamientos técnicos establecidos para el periodo.";
  }
  const lowered = cleanOb.charAt(0).toLowerCase() + cleanOb.slice(1);
  return `en cumplimiento de las actividades orientadas a ${lowered}.`;
}

/**
 * Conserva lo que el contratista ya empezó a escribir y lo complementa/pule
 * en estilo técnico institucional SENA (pasado impersonal "Se ...") sin borrar su texto.
 */
function normalizeContractualText(
  raw: string,
  obligationLiteral?: string
): string {
  const cleaned = raw.trim().replace(/[ \t]+/g, " ");
  if (!cleaned) {
    const baseOb = (obligationLiteral ?? "").trim().replace(/\.$/, "");
    if (!baseOb) {
      return "Se ejecutaron las actividades técnicas programadas para el periodo conforme a los lineamientos del contrato.";
    }
    const lowered = baseOb.charAt(0).toLowerCase() + baseOb.slice(1);
    return `Se ejecutaron y validaron las actividades técnicas orientadas a ${lowered}, cumpliendo los estándares establecidos por la entidad.`;
  }

  const informalStarts: Array<[RegExp, string]> = [
    [/^hice\b/i, "Se ejecutó"],
    [/^hicimos\b/i, "Se desarrolló en articulación con el equipo"],
    [/^realic[eé]\b/i, "Se realizó"],
    [/^desarroll[eé]\b/i, "Se desarrolló"],
    [/^implement[eé]\b/i, "Se implementó"],
    [/^actualic[eé]\b/i, "Se actualizó"],
    [/^elabor[eé]\b/i, "Se elaboró"],
    [/^revis[eé]\b/i, "Se revisó"],
    [/^apoy[eé]\b/i, "Se brindó apoyo en"],
    [/^particip[eé]\b/i, "Se participó"],
    [/^atend[ií]\b/i, "Se atendió"],
    [/^apliqu[eé]\b/i, "Se aplicó"],
  ];

  const infinitiveMap: Record<string, string> = {
    Apoyar: "Se apoyó",
    Realizar: "Se realizó",
    Elaborar: "Se elaboró",
    Revisar: "Se revisó",
    Gestionar: "Se gestionó",
    Participar: "Se participó",
    Coordinar: "Se coordinó",
    Entregar: "Se entregó",
    Ejecutar: "Se ejecutó",
    Asistir: "Se asistió a",
    Presentar: "Se presentó",
    Actualizar: "Se actualizó",
    Acompañar: "Se acompañó",
    Documentar: "Se documentó",
    Desarrollar: "Se desarrolló",
    Diseñar: "Se diseñó",
    Implementar: "Se implementó",
  };

  let normalized = cleaned;
  for (const [pattern, replacement] of informalStarts) {
    if (pattern.test(normalized)) {
      normalized = normalized.replace(pattern, replacement);
      break;
    }
  }

  normalized = normalized.charAt(0).toUpperCase() + normalized.slice(1);
  const firstWord = normalized.split(/\s+/)[0];
  if (firstWord && infinitiveMap[firstWord]) {
    normalized = infinitiveMap[firstWord] + normalized.slice(firstWord.length);
  }

  // Complementar el borrador del usuario sin reemplazar lo que ya escribió
  const strippedEnd = normalized.replace(/[,;:\s]+$/, "");
  const hasClosingPunct = /[.!?]$/.test(strippedEnd);
  const complement = buildObligationComplement(obligationLiteral);

  if (strippedEnd.length < 160 && obligationLiteral?.trim()) {
    const baseWithoutDot = strippedEnd.replace(/\.$/, "");
    return `${baseWithoutDot}, ${complement}`;
  }

  return hasClosingPunct ? strippedEnd : `${strippedEnd}.`;
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as AiRequestBody;

    if (body.action === "normalize") {
      const normalizedText = normalizeContractualText(
        body.draftText ?? "",
        body.obligationLiteral
      );
      return NextResponse.json({
        normalizedText,
        mode: body.draftText?.trim() ? "complemented" : "generated",
      });
    }

    if (body.action === "audit") {
      const s = body.summary;
      const observations: string[] = [];

      if (!s.hasProfile) {
        observations.push(
          "Falta completar los datos del perfil contractual en el Paso 1."
        );
      }
      if (!s.hasSignature) {
        observations.push(
          "El informe no cuenta con firma digital del contratista."
        );
      }
      if (!s.hasSocialSecurity) {
        observations.push(
          "Verifica el número de planilla PILA y los datos de seguridad social en el Paso 2."
        );
      }
      if (s.emptyExecutedCount > 0) {
        observations.push(
          `Hay ${s.emptyExecutedCount} obligación(es) marcada(s) como ejecutada(s) sin descripción suficiente de acciones.`
        );
      }
      if (s.totalEvidences > 0 && s.blurredEvidences === 0) {
        observations.push(
          "Recomendación Ley 1581: revisa si alguna evidencia fotográfica o captura contiene cédulas, teléfonos o correos que deban difuminarse."
        );
      }
      if (observations.length === 0) {
        observations.push(
          "Coherencia documental verificada: el informe GCCON-F-087 V3 está listo para exportación oficial."
        );
      }

      return NextResponse.json({
        passed:
          s.hasProfile &&
          s.hasSignature &&
          s.hasSocialSecurity &&
          s.emptyExecutedCount === 0,
        observations,
      });
    }

    if (body.action === "provider-generate") {
      if (!body.payload?.config?.apiKey?.trim()) {
        return NextResponse.json(
          { error: "Falta la API Key del proveedor seleccionado." },
          { status: 400 }
        );
      }
      if (!body.payload?.config?.model?.trim()) {
        return NextResponse.json(
          { error: "Debes seleccionar o escribir un modelo de IA válido." },
          { status: 400 }
        );
      }

      const meta = resolveEffectiveProviderMeta(body.payload.config);
      try {
        const text = await executeProtocolOnServer(body.payload);
        return NextResponse.json({ text });
      } catch (err) {
        if (err instanceof VisionUnsupportedError) {
          return NextResponse.json(
            {
              error: `El modelo ${meta.modelLabel} no soporta análisis directo de imágenes.`,
              visionUnsupported: true,
            },
            { status: 422 }
          );
        }
        return NextResponse.json(
          {
            error: humanizeAiProviderError(
              err,
              `${meta.providerName} (${meta.modelLabel})`
            ),
          },
          { status: 502 }
        );
      }
    }

    return NextResponse.json(
      { error: "Acción no soportada." },
      { status: 400 }
    );
  } catch (error) {
    console.error("[/api/ai] Error procesando solicitud:", error);
    return NextResponse.json(
      { error: "No se pudo procesar la solicitud de asistencia." },
      { status: 500 }
    );
  }
}
