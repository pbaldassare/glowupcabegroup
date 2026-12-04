import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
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
import { fileName } from "@/lib/files";
import { canReviewVersion, fileReviewOutcome } from "@/lib/works";
import { formatDate, relativeDay } from "@/lib/utils";
import { useWork } from "./useWork";

/** Dettaglio del lavoro (mockup C4): anteprima, nota del team, Approvo / Chiedo modifiche. */
export function WorkView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const q = useWork(id);
  const [selectedFile, setSelectedFile] = useState("");
  const [notice, setNotice] = useState("");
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
  const activeFile = files.includes(selectedFile) ? selectedFile : files[0];
  const reviews = feedback.filter((item) => item.version_id === current?.id);
  const reviewOpen = !!current && canReviewVersion(work, reviews);
  const perFile = files.length > 1;
  const fileDone = activeFile && fileReviewOutcome(reviews, activeFile);
  const scope = (item: (typeof feedback)[number]) =>
    item.file_path ? fileName(item.file_path) : item.reviewed_from_project ? "Intero lavoro · revisione dal progetto" : "Intero lavoro";

  const changesUrl = (file?: string) => {
    const params = new URLSearchParams({ versione: current.id });
    if (file) params.set("file", String(files.indexOf(file) + 1));
    return `/lavori/${work.id}/modifiche?${params}`;
  };

  async function approve(file?: string) {
    if (!current || !profile) return;
    if (!file && reviews.some((review) => review.outcome === "modifiche") &&
      !window.confirm("Vuoi approvare tutto, inclusi i file su cui hai chiesto modifiche?")) return;
    setBusy(true);
    setError("");
    setNotice("");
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
      setNotice(`${fileName(file)} approvato.`);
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

      <FileStage files={files} urls={urls} pins={reviews.flatMap((f) => f.pins ?? [])} selectedFile={activeFile} onSelect={setSelectedFile} />

      <h1 className="mt-5 text-2xl leading-tight">{work.title}</h1>
      <p className="mt-1 text-violetto">
        {[work.projects?.title ?? work.kind, current && `Versione ${current.number}`, current?.sent_at && `inviato ${relativeDay(current.sent_at)}`].filter(Boolean).join(" · ")}
      </p>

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
      {notice && <p role="status" className="mt-4 text-sm text-viola">{notice}</p>}

      {perFile && (
        <Card className="mt-5 space-y-3 p-4">
          <h2 className="font-sans text-lg font-semibold">Revisione per file</h2>
          <FileReviewList files={files} feedback={reviews} active={activeFile} onSelect={setSelectedFile} reviewing={reviewOpen} />
          {reviewOpen && !fileDone && (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="accent" onClick={() => approve(activeFile)} disabled={busy}><Check /> Approva file</Button>
              <Button variant="outline" asChild><Link to={changesUrl(activeFile)}>Modifiche al file</Link></Button>
            </div>
          )}
        </Card>
      )}

      {reviewOpen && (
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button variant="accent" size="lg" className="rounded-3xl" onClick={() => approve()} disabled={busy}><Check /> {perFile ? "Approva tutto" : "Approvo"}</Button>
          <Button variant="outline" size="lg" className="rounded-3xl border-viola px-3" asChild>
            <Link to={changesUrl()}> {perFile ? "Modifiche al lavoro" : "Chiedo modifiche"}</Link>
          </Button>
        </div>
      )}
      {work.status === "in_modifica" && (
        <p className="mt-5 rounded-3xl bg-secondary p-4 text-viola">
          {reviewOpen ? "Il team ha ricevuto le modifiche. Puoi continuare a rivedere gli altri file di questa versione." : "Il team ha ricevuto le modifiche e potrà inviarti una nuova versione."}
        </p>
      )}
      {reviews.length > 0 && (
        <div className="mt-4 space-y-2" aria-label="Riscontri inviati">
          {reviews.filter((f) => !f.file_path || f.file_path === activeFile).map((f) => (
            <p key={f.id} className="rounded-2xl bg-secondary p-3 text-sm text-prugna">
              <b className="text-viola">{scope(f)} · {f.outcome === "approvato" ? "Approvato" : "Modifiche richieste"}</b>
              {f.comment && <span className="block">{f.comment}</span>}
              {(f.pins ?? []).map((p, i) => <span key={i} className="block">{fileName(p.file)} · {p.text}</span>)}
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
