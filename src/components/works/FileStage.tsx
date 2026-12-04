import { useState } from "react";
import { ChevronLeft, ChevronRight, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fileName, isImage, isVideo } from "@/lib/files";
import type { Pin } from "@/lib/works";
import { cn } from "@/lib/utils";

export function FileStage({ files, urls, pins = [], className, selectedFile, onSelect, itemLabel = "File" }: {
  files: string[]; urls: Record<string, string>; pins?: Pin[]; className?: string;
  selectedFile?: string; onSelect?: (file: string) => void; itemLabel?: "File" | "Immagine";
}) {
  const [active, setActive] = useState<string>();
  if (!files.length) {
    return (
      <div className={cn("relative aspect-square overflow-hidden rounded-[2rem] bg-viola", className)}>
        <span className="absolute right-[6%] top-[6%] h-[44%] w-[44%] rounded-full bg-arancione" />
        <span className="absolute bottom-0 left-0 h-[37%] w-[58%] bg-lilla" />
        <span className="absolute -bottom-[20%] -right-[20%] h-[60%] w-[58%] rounded-full bg-avorio" />
      </div>
    );
  }
  const i = Math.max(0, files.indexOf(selectedFile ?? active ?? ""));
  const f = files[i];
  const url = urls[f];
  const filePins = pins.map((pin, n) => ({ ...pin, n: n + 1 })).filter((pin) => pin.file === f);
  const select = onSelect ?? setActive;
  return (
    <div className={className}>
      <div className="overflow-hidden rounded-[2rem] bg-prugna">
        {!url ? (
          <p className="p-8 text-center text-sm text-avorio">Anteprima non disponibile per {fileName(f)}.</p>
        ) : isImage(f) ? (
          <div className="relative mx-auto w-fit max-w-full">
            <img src={url} alt={fileName(f)} className="block max-h-[70dvh] max-w-full object-contain" />
            {filePins.map((pin) => (
              <span key={pin.n} className="pointer-events-none absolute flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-arancione bg-avorio font-semibold text-viola shadow-lg" style={{ left: `${pin.x * 100}%`, top: `${pin.y * 100}%` }}>
                {pin.n}
              </span>
            ))}
          </div>
        ) : isVideo(f) ? (
          <video key={f} src={url} controls playsInline className="max-h-[70dvh] w-full" />
        ) : (
          <a href={url} target="_blank" rel="noreferrer" className="flex aspect-[4/3] flex-col items-center justify-center gap-3 p-6 text-center text-avorio">
            <FileText className="h-12 w-12 text-arancione" />
            <span className="break-all font-semibold">{fileName(f)}</span>
            <span className="text-sm text-avorio/70">Apri il file</span>
          </a>
        )}
      </div>
      {files.length > 1 && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <Button type="button" size="icon" variant="outline" aria-label={`${itemLabel} precedente`} disabled={i === 0} onClick={() => select(files[i - 1])}><ChevronLeft /></Button>
          <p aria-live="polite" className="min-w-0 text-center text-sm text-violetto">
            <span className="block">{itemLabel} {i + 1} di {files.length}</span>
            <span className="block truncate font-medium text-viola" title={fileName(f)}>{fileName(f)}</span>
          </p>
          <Button type="button" size="icon" variant="outline" aria-label={`${itemLabel} ${itemLabel === "Immagine" ? "successiva" : "successivo"}`} disabled={i === files.length - 1} onClick={() => select(files[i + 1])}><ChevronRight /></Button>
        </div>
      )}
    </div>
  );
}
