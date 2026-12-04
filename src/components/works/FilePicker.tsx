import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Images, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MAX_MB } from "@/lib/files";
import { cn } from "@/lib/utils";
import { isWorkImage, workFileError, WORK_IMAGE_MAX_MB } from "@/lib/works";

const accept = "image/*,video/*,application/pdf,.doc,.docx,.odt,.ppt,.pptx,.xls,.xlsx";

function Thumbnail({ file }: { file: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!isWorkImage(file)) return;
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? <img src={src} alt="" className="size-12 rounded-lg object-cover" /> : <span className="size-12 rounded-lg bg-secondary" />;
}

export function FilePicker({ files, onChange, disabled = false }: { files: File[]; onChange: (files: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const dragDepth = useRef(0);
  const [dragging, setDragging] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  function add(incoming: FileList | null) {
    if (disabled || !incoming?.length) return;
    const valid: File[] = [];
    const rejected: string[] = [];
    for (const file of Array.from(incoming)) {
      const error = workFileError(file);
      if (error) rejected.push(error);
      else valid.push(file);
    }
    setErrors(rejected);
    if (valid.length) onChange([...files, ...valid]);
  }

  function endDrag() {
    dragDepth.current = 0;
    setDragging(false);
  }

  function move(index: number, offset: number) {
    const ordered = [...files];
    [ordered[index], ordered[index + offset]] = [ordered[index + offset], ordered[index]];
    onChange(ordered);
  }

  return (
    <div role="group" aria-label="Caricamento dei file del lavoro"
      className={cn("rounded-3xl border-2 border-dashed border-violetto/50 p-4 transition-colors", dragging && !disabled && "border-viola bg-secondary")}
      onDragEnter={(e) => {
        if (disabled || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        dragDepth.current += 1;
        setDragging(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = disabled ? "none" : "copy";
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) endDrag();
      }}
      onDrop={(e) => {
        e.preventDefault();
        endDrag();
        add(e.dataTransfer.files);
      }}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Images aria-hidden="true" className="size-6 shrink-0 text-viola" />
          <div>
            <p className="font-semibold text-viola">{dragging && !disabled ? "Rilascia qui i file" : "Trascina qui una o più immagini"}</p>
            <p className="text-xs text-violetto">Foto fino a {WORK_IMAGE_MAX_MB} MB ciascuna. Video e documenti fino a {MAX_MB} MB per file.</p>
          </div>
        </div>
        <Button type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}><Upload /> Aggiungi file</Button>
      </div>
      {errors.length > 0 && (
        <ul role="alert" className="mb-3 space-y-1 text-sm text-destructive">
          {errors.map((error, i) => <li key={i}>{error}</li>)}
        </ul>
      )}
      {files.length > 0 && (
        <ol className="mb-3 divide-y divide-border" aria-label="Ordine dei file">
          {files.map((file, i) => (
            <li key={i} className="flex items-center gap-2 py-2">
              <Thumbnail key={`${file.name}-${file.lastModified}`} file={file} />
              <span className="min-w-0 flex-1 truncate text-sm" title={file.name}>{i + 1}. {file.name}</span>
              <Button type="button" size="icon" variant="ghost" disabled={disabled || i === 0} onClick={() => move(i, -1)} aria-label={`Sposta su ${file.name}`}><ArrowUp /></Button>
              <Button type="button" size="icon" variant="ghost" disabled={disabled || i === files.length - 1} onClick={() => move(i, 1)} aria-label={`Sposta giù ${file.name}`}><ArrowDown /></Button>
              <Button type="button" size="icon" variant="ghost" disabled={disabled} onClick={() => onChange(files.filter((_, n) => n !== i))} aria-label={`Togli ${file.name}`}><X /></Button>
            </li>
          ))}
        </ol>
      )}
      {files.length > 1 && <p className="text-xs text-violetto">Usa le frecce per cambiare l’ordine in cui il cliente vedrà i file.</p>}
      <input ref={input} type="file" multiple hidden disabled={disabled} accept={accept} onChange={(e) => {
        add(e.target.files);
        e.target.value = "";
      }} />
    </div>
  );
}
