"use client";

import * as React from "react";
import { FileText, Sparkles, Check, Loader2 } from "lucide-react";
import { ActionButton, StatusPill } from "@/components/atoms";
import { cn } from "@/components/ui/cn";

export interface ImportReportCardProps {
  contractNumber: string;
  obligationsCount: number;
  supervisorShortName: string;
  sourceFileName: string | null;
  isParsing: boolean;
  onSelectFile: (file: File) => void;
}

export function ImportReportCard({
  contractNumber,
  obligationsCount,
  supervisorShortName,
  sourceFileName,
  isParsing,
  onSelectFile,
}: ImportReportCardProps) {
  const [isDragging, setIsDragging] = React.useState(false);
  const [isHovering, setIsHovering] = React.useState(false);
  const cardRef = React.useRef<HTMLElement | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const normX = (x / Math.max(rect.width, 1) - 0.5) * 2;
    const normY = (y / Math.max(rect.height, 1) - 0.5) * 2;

    el.style.setProperty("--mx", `${x}px`);
    el.style.setProperty("--my", `${y}px`);
    el.style.setProperty("--sx", `${(-normX * 18).toFixed(1)}px`);
    el.style.setProperty("--sy", `${(14 - normY * 6).toFixed(1)}px`);
    el.style.setProperty("--tx", `${(normX * 3).toFixed(1)}px`);
  };

  const handleMouseLeave = () => {
    setIsHovering(false);
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty("--sx", "0px");
    el.style.setProperty("--sy", "10px");
    el.style.setProperty("--tx", "0px");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onSelectFile(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onSelectFile(file);
  };

  return (
    <section
      ref={cardRef}
      onClick={() => fileInputRef.current?.click()}
      onMouseEnter={() => setIsHovering(true)}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
      style={
        {
          "--mx": "50%",
          "--my": "50%",
          "--sx": "0px",
          "--sy": "10px",
          "--tx": "0px",
          transform: isHovering
            ? "translate3d(var(--tx), -3px, 0)"
            : "translate3d(0, 0, 0)",
          boxShadow: isHovering
            ? "var(--sx) var(--sy) 38px -6px rgba(57, 169, 0, 0.24), var(--sx) 8px 20px -4px rgba(15, 23, 42, 0.08), inset 0 1px 1px rgba(255, 255, 255, 1)"
            : "0 10px 30px rgba(57, 169, 0, 0.09), inset 0 1px 1px rgba(255, 255, 255, 0.95)",
        } as React.CSSProperties
      }
      className={cn(
        "group relative mb-6 cursor-pointer overflow-hidden rounded-2xl p-5 backdrop-blur-xl transition-[transform,box-shadow,border-color,background-color] duration-200 ease-out",
        isDragging
          ? "border-2 border-dashed border-[#39A900] bg-[#EAF7E6]/90"
          : "border border-white/90 bg-gradient-to-br from-[#EAF7E6]/80 via-white/75 to-[#E6F6E0]/75 ring-1 ring-[#39A900]/25 hover:ring-[#39A900]/45"
      )}
    >
      {/* Sombra/brillo líquido verde-cristal que sigue el cursor */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-300"
        style={{
          opacity: isHovering ? 1 : 0,
          background:
            "radial-gradient(340px circle at var(--mx) var(--my), rgba(57, 169, 0, 0.22) 0%, rgba(255, 255, 255, 0.55) 38%, transparent 72%)",
        }}
      />

      <div className="relative z-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-violet-200/70 bg-violet-50 text-violet-600 transition-all duration-300 group-hover:scale-105 group-hover:bg-violet-100">
            <FileText className="h-5 w-5" />
          </div>

          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Importar último Informe (.docx o .pdf)
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Extracción neuronal automática de cláusulas, número de contrato y
              obligaciones.
            </p>

            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {contractNumber.trim() ? (
                <StatusPill variant="sena" dot mono>
                  {contractNumber.trim()}
                  <Check className="h-3 w-3" />
                </StatusPill>
              ) : (
                <StatusPill variant="neutral">
                  Sin contrato cargado aún
                </StatusPill>
              )}

              {obligationsCount > 0 && (
                <StatusPill variant="sena">
                  {obligationsCount} Obligaciones extraídas
                  <Check className="h-3 w-3" />
                </StatusPill>
              )}

              {supervisorShortName.trim() && (
                <StatusPill variant="violet">
                  <Sparkles className="h-3 w-3" />
                  Supervisor: {supervisorShortName.trim()}
                </StatusPill>
              )}
            </div>

            {sourceFileName && (
              <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                Fuente: {sourceFileName}
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.pdf,.txt,.md"
            onChange={handleFileChange}
            className="hidden"
          />
          <ActionButton
            type="button"
            variant="ai"
            disabled={isParsing}
            onClick={() => fileInputRef.current?.click()}
          >
            {isParsing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {isParsing ? "Analizando..." : "Analizar Documento"}
          </ActionButton>
        </div>
      </div>
    </section>
  );
}
