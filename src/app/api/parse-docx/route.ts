import { NextResponse } from "next/server";
import { parseImportedDocument } from "@/lib/docx/parseImportDocument";
import {
  ALLOWED_IMPORT_DOCUMENT_EXTENSIONS,
  ALLOWED_IMPORT_DOCUMENT_MIME_TYPES,
  MAX_DOCX_SIZE_BYTES,
  validateUploadedFile,
} from "@/lib/validators/informeSchema";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Adjunta un archivo .docx, .pdf, .txt o .md válido." },
        { status: 400 }
      );
    }

    const fileCheck = validateUploadedFile(file, {
      allowedMimes: ALLOWED_IMPORT_DOCUMENT_MIME_TYPES,
      allowedExtensions: ALLOWED_IMPORT_DOCUMENT_EXTENSIONS,
      maxBytes: MAX_DOCX_SIZE_BYTES,
      label: "documento contractual",
    });

    if (!fileCheck.valid) {
      return NextResponse.json({ error: fileCheck.error }, { status: 400 });
    }

    const result = await parseImportedDocument(file);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[/api/parse-docx] Error procesando documento:", error);
    return NextResponse.json(
      {
        error:
          "No se pudo leer el documento. Verifica que no esté corrupto o protegido con contraseña.",
      },
      { status: 422 }
    );
  }
}
