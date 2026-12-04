import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const accept = "image/*,video/*,application/pdf,.doc,.docx,.odt,.ppt,.pptx,.xls,.xlsx";

function Thumbnail({ file }: { file: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src ? <img src={src} alt="" className="size-12 rounded-lg object-cover" /> : <span className="size-12 rounded-lg bg-secondary" />;
}

export function FilePicker({ files, onChange, disabled = false }: { files: File[]; onChange: (files: File[]) => void; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null);

  function move(index: number, offset: number) {
    const ordered = [...files];
    [ordered[index], ordered[index + offset]] = [ordered[index + offset], ordered[index]];
    onChange(ordered);
  }

  return (
    <div className="rounded-3xl border-2 border-dashed border-violetto/50 p-4"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); if (!disabled) onChange([...files, ...Array.from(e.dataTransfer.files)]); }}>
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
      <Button type="button" variant="outline" disabled={disabled} onClick={() => input.current?.click()}><Upload /> Aggiungi file</Button>
      <p className="mt-3 text-xs text-violetto">Seleziona o trascina più file insieme. Le frecce cambiano l’ordine in cui il cliente li vedrà.</p>
      <p className="mt-1 text-xs text-violetto">Immagini, video, PDF e documenti Office · fino a 100 MB per file.</p>
      <input ref={input} type="file" multiple hidden disabled={disabled} accept={accept} onChange={(e) => {
        onChange([...files, ...Array.from(e.target.files ?? [])]);
        e.target.value = "";
      }} />
    </div>
  );
}
