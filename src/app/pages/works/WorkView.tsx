import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Check, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { BackButton } from "@/components/BackButton";
import { ErrorText, Spinner } from "@/components/common";
import { WorkStatusBadge } from "@/components/StatusBadge";
import { FileReviewList } from "@/components/works/FileReviewList";
import { FileStage } from "@/components/works/FileStage";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { fileName, isImage } from "@/lib/files";
import { canReviewVersion, fileReviewOutcome } from "@/lib/works";
import { formatDate, relativeDay } from "@/lib/utils";
import { useWork, type FileReviewNavigation, type FileReviewPosition } from "./useWork";

/** Dettaglio del lavoro (mockup C4): anteprima, nota del team, Approvo / Chiedo modifiche. */
export function WorkView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useAuth();
  const q = useWork(id);
  const restored = (location.state as { fileReview?: FileReviewNavigation } | null)?.fileReview;
  const [selection, setSelection] = useState<FileReviewPosition | undefined>(() => restored?.outcome ? undefined : restored);
  const [saved, setSaved] = useState<FileReviewNavigation | undefined>(() => restored?.outcome ? restored : undefined);
  const [showOld, setShowOld] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (q.loading) return <div className="p-6"><Spinner /></div>;
  if (!q.data) return <div className="p-6"><BackButton to="/lavori" /><ErrorText>{q.error}</ErrorText></div>;
  const { work, versions, feedback, urls, people } = q.data;
  const current = versions[0];
  const author = current?.uploaded_by ? people[current.uploaded_by] : undefined;
  const note = current?.team_note ?? work.client_note;

  const files = current?.files ?? [];
  const reviews = feedback.filter((item) => item.version_id === current?.id);
  const reviewOpen = !!current && canReviewVersion(work, reviews);
  const perFile = files.length > 1;
  const imageSeries = perFile && files.every(isImage);
  const decisions = files.map((file) => fileReviewOutcome(reviews, file));
  const approvedCount = decisions.filter((outcome) => outcome === "approvato").length;
  const changesCount = decisions.filter((outcome) => outcome === "modifiche").length;
  const pins = reviews.flatMap((f) => f.pins ?? []);
  const pending = files.filter((_, i) => !decisions[i]);
  const reviewedCount = files.length - pending.length;
  const completed = perFile && !pending.length;
  const recent = saved?.versionId === current?.id && saved && files.includes(saved.file) ? saved : undefined;
  const recentIndex = recent ? files.indexOf(recent.file) : -1;
  const nextFile = pending.find((file) => files.indexOf(file) > recentIndex) ?? pending[0];
  const activeFile = selection && selection.versionId === current?.id && files.includes(selection.file)
    ? selection.file
    : (reviewOpen ? nextFile : undefined) ?? recent?.file ?? files[0];
  const activeOutcome = activeFile && fileReviewOutcome(reviews, activeFile);
  const selectFile = (file: string) => { if (!busy) setSelection({ versionId: current.id, file }); };
  const visibleReviews = completed ? reviews : reviews.filter((f) => !f.file_path || f.file_path === activeFile);
  const scope = (item: (typeof feedback)[number]) =>
    item.file_path ? fileName(item.file_path) : item.reviewed_from_project ? "Intero lavoro · revisione dal progetto" : "Intero lavoro";

  const changesUrl = (file?: string) => {
    const params = new URLSearchParams({ versione: current.id });
    if (file) params.set("file", String(files.indexOf(file) + 1));
    return `/lavori/${work.id}/modifiche?${params}`;
  };

  async function approve(file?: string) {
    if (!current || !profile || busy) return;
    if (!file && reviews.some((review) => review.outcome === "modifiche") &&
      !window.confirm("Vuoi approvare tutto, inclusi i file su cui hai chiesto modifiche?")) return;
    setBusy(true);
    setError("");
    setSaved(undefined);
    const { error } = await supabase.from("feedback").insert({
      version_id: current.id, work_id: work.id, company_id: work.company_id, author_id: profile.id,
      outcome: "approvato", ...(file ? { file_path: file } : {}),
    });
    setBusy(false);
    if (error) {
      setError("Non siamo riusciti a registrare l’approvazione. Controlla se è disponibile una nuova versione.");
      q.reload();
      return;
    }
    if (file) {
      setSelection(undefined);
      setSaved({ versionId: current.id, file, outcome: "approvato" });
      q.reload();
    } else {
      navigate(`/lavori/${work.id}/approvato`, { replace: true });
    }
  }

  return (
    <div className="mx-auto min-h-dvh max-w-md px-5 pb-10 pt-[max(env(safe-area-inset-top),1.5rem)]">
      <div className="mb-5 flex items-center justify-between">
        <BackButton to="/lavori" />
        <WorkStatusBadge status={work.status} className="px-4 py-1.5 text-sm" />
      </div>

      <h1 className="text-2xl leading-tight">{work.title}</h1>
      <p className="mt-1 text-violetto">
        {[work.projects?.title ?? work.kind, current && `Versione ${current.number}`, current?.sent_at && `inviato ${relativeDay(current.sent_at)}`].filter(Boolean).join(" · ")}
      </p>

      {perFile && (reviewOpen || completed) && (
        <Card className="mt-4 space-y-2 p-4">
          <h2 className="font-sans font-semibold text-viola">{completed ? "Revisione completata" : imageSeries ? "Rivedi le immagini" : "Rivedi i file"}</h2>
          <p aria-live="polite" className="text-sm text-violetto">{reviewedCount} di {files.length} {imageSeries ? "immagini riviste" : "file rivisti"}</p>
          {completed ? (
            <p className="text-sm text-viola">
              {approvedCount} {imageSeries ? (approvedCount === 1 ? "approvata" : "approvate") : (approvedCount === 1 ? "approvato" : "approvati")} · {changesCount} da modificare
            </p>
          ) : <progress className="block h-2 w-full accent-viola" value={reviewedCount} max={files.length} aria-label="Avanzamento della revisione" />}
        </Card>
      )}

      <FileStage files={files} urls={urls} pins={pins} selectedFile={activeFile} onSelect={selectFile}
        itemLabel={imageSeries ? "Immagine" : "File"} className="mt-4" />

      {perFile && reviewOpen && !activeOutcome && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button variant="accent" onClick={() => approve(activeFile)} disabled={busy}><Check /> {busy ? "Salvataggio…" : imageSeries ? "Approva immagine" : "Approva file"}</Button>
          <Button variant="outline" onClick={() => navigate(changesUrl(activeFile))} disabled={busy}>Chiedi modifiche</Button>
        </div>
      )}
      {perFile && activeOutcome && reviewOpen && nextFile && (
        <Button type="button" className="mt-3 w-full" variant="accent" onClick={() => selectFile(nextFile)}>
          {imageSeries ? "Vai alla prossima immagine da rivedere" : "Vai al prossimo file da rivedere"}
        </Button>
      )}

      {note && (
        <Card className="mt-5 flex gap-3 p-4">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-viola font-semibold text-white">{(author?.full_name ?? "G").charAt(0)}</span>
          <div>
            <p className="text-sm font-semibold text-viola">{author?.full_name ?? "Team"} · Gl<span className="text-arancione">0</span>w-up</p>
            <p className="text-prugna">{note}</p>
          </div>
        </Card>
      )}

      <ErrorText>{error}</ErrorText>
      {recent?.outcome && <p role="status" className="mt-4 text-sm text-viola">
        {recent.outcome === "approvato" ? "Approvazione salvata" : "Richiesta di modifiche salvata"} · {fileName(recent.file)}
      </p>}

      {perFile && (
        <Card className="mt-5 space-y-2 p-4">
          <h2 className="font-sans text-lg font-semibold">Riscontro per {imageSeries ? "immagine" : "file"}</h2>
          <FileReviewList files={files} feedback={reviews} active={activeFile} onSelect={selectFile} reviewing={reviewOpen} />
        </Card>
      )}

      {reviewOpen && (
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button variant={perFile ? "outline" : "accent"} size="lg" className="rounded-3xl" onClick={() => approve()} disabled={busy}><Check /> {perFile ? "Approva tutto" : "Approvo"}</Button>
          <Button variant="outline" size="lg" className="rounded-3xl border-viola px-3" onClick={() => navigate(changesUrl())} disabled={busy}>
            {perFile ? "Modifiche al lavoro" : "Chiedo modifiche"}
          </Button>
        </div>
      )}
      {work.status === "in_modifica" && (
        <p className="mt-5 rounded-3xl bg-secondary p-4 text-viola">
          {reviewOpen && pending.length ? "Il team ha ricevuto le modifiche. Puoi continuare la revisione." : "Il team ha ricevuto le modifiche e potrà inviarti una nuova versione."}
        </p>
      )}
      {visibleReviews.length > 0 && (
        <div className="mt-4 space-y-2" aria-label="Riscontri inviati">
          {visibleReviews.map((f) => (
            <p key={f.id} className="rounded-2xl bg-secondary p-3 text-sm text-prugna">
              <b className="text-viola">{scope(f)} · {f.outcome === "approvato" ? "Approvato" : "Modifiche richieste"}</b>
              {f.comment && <span className="block">{f.comment}</span>}
              {(f.pins ?? []).map((p, i) => <span key={i} className="block">{pins.indexOf(p) + 1}. {fileName(p.file)} · {p.text}</span>)}
            </p>
          ))}
        </div>
      )}
      {work.status === "approvato" && (
        <p className="mt-5 rounded-3xl bg-secondary p-4 text-viola">Lavoro approvato. Lo trovi anche nell'archivio di Il mio spazio.</p>
      )}

      <div className="mt-6 flex flex-col items-center gap-3">
        {versions.length > 1 && (
          <button onClick={() => setShowOld((s) => !s)} className="font-semibold text-viola underline underline-offset-4">
            {showOld ? "Nascondi le versioni precedenti" : "Vedi le versioni precedenti"}
          </button>
        )}
        <Link to={`/messaggi?lavoro=${work.id}`} className="flex items-center gap-2 text-sm font-semibold text-viola">
          <MessageSquareText className="h-4 w-4" /> Scrivici su questo lavoro
        </Link>
      </div>

      {showOld && (
        <div className="mt-6 space-y-6">
          {versions.slice(1).map((v) => {
            const fbs = feedback.filter((f) => f.version_id === v.id);
            return (
              <div key={v.id}>
                <p className="mb-2 font-semibold text-viola">Versione {v.number} <span className="font-normal text-violetto">· {v.sent_at && formatDate(v.sent_at, { day: "numeric", month: "long" })}</span></p>
                <FileStage files={v.files} urls={urls} pins={fbs.flatMap((f) => f.pins ?? [])} />
                {fbs.map((f) => (
                  <p key={f.id} className="mt-2 text-sm text-prugna">
                    <b className="text-viola">{scope(f)} · {f.outcome === "approvato" ? "Approvato" : "Modifiche richieste"}:</b>{" "}
                    {[...(f.pins ?? []).map((p, i) => `${i + 1}. ${p.text}`), f.comment].filter(Boolean).join(" · ") || "—"}
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
