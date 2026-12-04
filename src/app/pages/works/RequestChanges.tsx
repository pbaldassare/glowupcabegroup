import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BackButton } from "@/components/BackButton";
import { ErrorText, Spinner } from "@/components/common";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { fileName, isImage } from "@/lib/files";
import { cn } from "@/lib/utils";
import { FileStage } from "@/components/works/FileStage";
import { canReviewVersion, fileReviewOutcome, type Pin } from "@/lib/works";
import { useWork, type FileReviewNavigation } from "./useWork";

/** Chiedo modifiche (mockup C5): tocchi l'immagine, scrivi la nota per ogni punto, più un commento generale. */
export function RequestChanges() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { profile } = useAuth();
  const q = useWork(id);
  const [pins, setPins] = useState<Pin[]>([]);
  const [comment, setComment] = useState("");
  const [fileIdx, setFileIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputs = useRef<(HTMLInputElement | null)[]>([]);
  // Dopo ogni tocco sull'immagine il cursore va sulla nuova nota
  const count = pins.length;
  const prev = useRef(0);
  useEffect(() => {
    if (count > prev.current) inputs.current[count - 1]?.focus();
    prev.current = count;
  }, [count]);

  if (q.loading) return <div className="p-6"><Spinner /></div>;
  if (!q.data) return <div className="p-6"><ErrorText>{q.error}</ErrorText></div>;
  const { work, versions, urls, feedback } = q.data;
  const current = versions[0];
  const files = current?.files ?? [];
  const requestedIndex = params.get("file");
  const targetFile = requestedIndex ? files[Number(requestedIndex) - 1] : undefined;
  const reviews = feedback.filter((item) => item.version_id === current?.id);
  if (!current || !canReviewVersion(work, reviews) || (params.has("versione") && params.get("versione") !== current.id) ||
    (requestedIndex && (!targetFile || fileReviewOutcome(reviews, targetFile)))) {
    return <Navigate to={`/lavori/${work.id}`} replace />;
  }
  const images = (targetFile ? [targetFile] : files).filter(isImage).filter((path) => urls[path]);
  const file = images[Math.min(fileIdx, images.length - 1)];

  function addPin(e: React.MouseEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1);
    const y = Math.min(Math.max((e.clientY - r.top) / r.height, 0), 1);
    setPins((p) => [...p, { file, x: Number(x.toFixed(4)), y: Number(y.toFixed(4)), text: "" }]);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (!profile) return setError("Accedi di nuovo per salvare le modifiche.");
    const clean = pins.filter((p) => p.text.trim()).map((p) => ({ ...p, text: p.text.trim() }));
    if (!clean.length && !comment.trim()) {
      setError("Scrivi una nota sul punto selezionato oppure aggiungi un commento.");
      if (pins.length) inputs.current[0]?.focus();
      return;
    }

    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.from("feedback").insert({
        version_id: current.id, work_id: work.id, company_id: work.company_id, author_id: profile.id,
        outcome: "modifiche", comment: comment.trim() || null, pins: clean,
        ...(targetFile ? { file_path: targetFile } : {}),
      });
      if (error?.code === "23505") return setError("Per questo file è già stato registrato un riscontro. Torna al lavoro per vederlo.");
      if (error?.code === "P0001") return setError(error.message);
      if (error) return setError("Salvataggio non riuscito. Le note sono ancora qui, puoi riprovare.");

      const fileReview: FileReviewNavigation | undefined = targetFile
        ? { file: targetFile, versionId: current.id, outcome: "modifiche" }
        : undefined;
      navigate(`/lavori/${work.id}`, { replace: true, state: { fileReview } });
    } catch {
      setError("Salvataggio non riuscito. Le note sono ancora qui, puoi riprovare.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 pt-[max(env(safe-area-inset-top),1.5rem)]">
      <div className="mb-4 flex items-center gap-4">
        <BackButton onClickOverride={() => {
          if (busy) return;
          const fileReview: FileReviewNavigation | undefined = targetFile ? { file: targetFile, versionId: current.id } : undefined;
          navigate(`/lavori/${work.id}`, { replace: true, state: { fileReview } });
        }} />
        <h1 className="font-sans text-2xl font-semibold">Chiedo modifiche</h1>
      </div>

      <form className="flex flex-1 flex-col" onSubmit={submit}>
        {targetFile && (
          <p className="mb-3 break-all text-sm text-violetto">
            {isImage(targetFile) ? "Immagine" : "File"} {requestedIndex} di {files.length} · <b className="text-viola">{fileName(targetFile)}</b>
          </p>
        )}
        {file ? (
          <>
            <p className="mb-3 text-violetto">Tocca l'immagine nel punto da cambiare.</p>
            <div className="relative cursor-crosshair overflow-hidden rounded-[2rem] bg-prugna" onClick={addPin}>
              <img src={urls[file]} alt={fileName(file)} className="w-full select-none" draggable={false} />
              {pins.map((p, i) => p.file === file && (
                <span key={i} className="pointer-events-none absolute flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-arancione bg-avorio text-lg font-bold text-viola shadow-lg" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}>
                  {i + 1}
                </span>
              ))}
            </div>
            {images.length > 1 && (
              <div className="mt-3 flex gap-2 overflow-x-auto">
                {images.map((f, i) => (
                  <button key={f} type="button" onClick={() => setFileIdx(i)} className={cn("h-14 w-14 shrink-0 overflow-hidden rounded-xl border-2", i === fileIdx ? "border-arancione" : "border-transparent")}>
                    <img src={urls[f]} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            {targetFile && <FileStage files={[targetFile]} urls={urls} />}
            <p className="my-3 text-violetto">Scrivi nel commento cosa vuoi modificare.</p>
          </>
        )}

        <div className="mt-4 space-y-3">
          {pins.map((p, i) => (
            <div key={i} className="flex items-center gap-3 rounded-3xl border border-border bg-card px-4 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-arancione font-bold text-viola">{i + 1}</span>
              <input
                ref={(el) => { inputs.current[i] = el; }}
                value={p.text}
                onChange={(e) => setPins(pins.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                placeholder="Cosa cambieresti qui?"
                aria-label={`Nota ${i + 1}`}
                className="min-w-0 flex-1 bg-transparent text-prugna placeholder:text-violetto/70 focus:outline-none"
              />
              <Button type="button" variant="accent" size="icon" className="shrink-0 rounded-full"
                disabled={busy || !p.text.trim()} onClick={(event) => event.currentTarget.form?.requestSubmit()}
                aria-label={`Salva le modifiche dalla nota ${i + 1}`} title={targetFile ? "Salva e continua" : "Invia le modifiche"}>
                <Check />
              </Button>
              <Button type="button" variant="ghost" size="icon" className="shrink-0 text-violetto" disabled={busy}
                onClick={() => setPins(pins.filter((_, j) => j !== i))} aria-label={`Togli la nota ${i + 1}`}>
                <X />
              </Button>
            </div>
          ))}
        </div>

        <div className="mt-5 space-y-2">
          <Label htmlFor="commento" className="font-semibold text-viola">{targetFile ? "Commento sul file" : "Commento sul lavoro"}</Label>
          <Textarea id="commento" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Scrivi qui se vuoi aggiungere altro" />
        </div>

        <div className="sticky bottom-0 z-10 mt-auto space-y-2 bg-avorio pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3">
          <ErrorText>{error}</ErrorText>
          <Button type="submit" variant="accent" size="lg" className="w-full rounded-3xl text-lg" disabled={busy}>
            <Send className="!size-5" /> {busy ? "Salvataggio…" : targetFile ? "Salva e continua" : "Invia le modifiche"}
          </Button>
        </div>
      </form>
    </div>
  );
}
