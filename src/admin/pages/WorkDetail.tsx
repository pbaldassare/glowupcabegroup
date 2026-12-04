import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { CheckCircle2, MessageSquareText, PencilLine, Send, Trash2, Upload } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Modal } from "@/components/ui/modal";
import { ErrorText, Spinner } from "@/components/common";
import { WorkStatusBadge } from "@/components/StatusBadge";
import { FileStage } from "@/components/works/FileStage";
import { WorkDraftForm } from "@/admin/WorkDraftForm";
import { FileReviewList } from "@/components/works/FileReviewList";
import { FilePicker } from "@/components/works/FilePicker";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { fileName, signedUrls } from "@/lib/files";
import { useQuery } from "@/lib/useQuery";
import { formatDate, formatTime } from "@/lib/utils";
import { canReviewVersion, companyName, latestVersion, sendToClient, uploadWorkFiles, type Feedback, type Version, type WorkRow } from "@/lib/works";

type Person = { id: string; full_name: string | null; job_title: string | null };

export function WorkDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useAuth();
  const canWrite = profile?.team_role === "amministratore" || profile?.team_role === "operativo";
  const [editingDraft, setEditingDraft] = useState(false);
  const [notice, setNotice] = useState(() => (location.state as { savedDraft?: boolean } | null)?.savedDraft ? "Bozza salvata." : "");
  const [newVersion, setNewVersion] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const [confirm, setConfirm] = useState<null | string>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(() => (location.state as { uploadError?: string } | null)?.uploadError ?? "");
  const [selected, setSelected] = useState<Record<string, string>>({});

  const q = useQuery(async () => {
    const [w, v, fb] = await Promise.all([
      supabase.from("works").select("*, companies(legal_name, trade_name), projects(title)").eq("id", id!).single(),
      supabase.from("work_versions").select("*").eq("work_id", id!).order("number", { ascending: false }),
      supabase.from("feedback").select("*").eq("work_id", id!).order("created_at", { ascending: false }),
    ]);
    if (w.error) throw new Error("Lavoro non trovato");
    if (v.error || fb.error) throw new Error("Non riusciamo a caricare le versioni e i riscontri.");
    const versions = (v.data as Version[]) ?? [];
    const feedback = (fb.data as Feedback[]) ?? [];
    const ids = [...new Set([...versions.map((x) => x.uploaded_by), ...feedback.map((x) => x.author_id)].filter(Boolean))] as string[];
    const { data: people } = ids.length ? await supabase.from("profiles").select("id, full_name, job_title").in("id", ids) : { data: [] };
    const urls = await signedUrls("glowup-lavori", versions.flatMap((x) => x.files));
    return { work: w.data as WorkRow, versions, feedback, urls, people: Object.fromEntries(((people as Person[]) ?? []).map((p) => [p.id, p])) };
  }, [id]);

  if (q.loading) return <Spinner />;
  if (!q.data) return <ErrorText>{q.error || "Lavoro non trovato"}</ErrorText>;
  const { work, versions, feedback, urls, people } = q.data;
  const latest = versions[0];
  const latestSent = latestVersion(versions, true);
  const unsent = latest && !latest.sent_at;
  const canEditDraft = canWrite && (work.status === "bozza" || (unsent && work.status !== "approvato"));

  async function send(versionId: string) {
    setBusy(true);
    setError("");
    try {
      await sendToClient(work.id, versionId);
      setConfirm(null);
      setNotice("Lavoro inviato al cliente.");
      q.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invio non riuscito");
    } finally {
      setBusy(false);
    }
  }

  async function uploadVersion() {
    if (!files.length) return setError("Aggiungi almeno un file.");
    setBusy(true);
    setError("");
    try {
      const paths = await uploadWorkFiles(work.company_id, work.id, files);
      const { data, error } = await supabase.from("work_versions").insert({ work_id: work.id, company_id: work.company_id, number: 1, files: paths, team_note: note.trim() || null }).select("id").single();
      if (error) throw new Error("Caricamento della versione non riuscito");
      setNewVersion(false);
      setFiles([]);
      setNote("");
      setNotice("Versione salvata come bozza.");
      await q.reload();
      if (profile?.team_role === "amministratore") setConfirm(data.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Caricamento non riuscito");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm("Eliminare questa bozza? Non si può annullare.")) return;
    const { error } = await supabase.from("works").delete().eq("id", work.id);
    if (error) return setError("Eliminazione non riuscita");
    navigate("/admin/lavori", { replace: true });
  }

  async function writeToClient() {
    const { data } = await supabase.from("conversations").select("id").eq("company_id", work.company_id).maybeSingle();
    if (data) navigate(`/admin/messaggi/${data.id}?lavoro=${work.id}`);
  }

  return (
    <>
      <p className="eyebrow mb-1"><Link to="/admin/lavori">Lavori</Link> › {companyName(work.companies)}</p>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-4xl">{work.title}</h1>
          <p className="mt-1 text-violetto">{[work.kind, work.projects?.title, latest && `Versione ${latest.number}`].filter(Boolean).join(" · ")}</p>
        </div>
        <WorkStatusBadge status={work.status} className="text-sm" />
      </header>

      <div className="mb-8 flex flex-wrap gap-3">
        {canEditDraft && <Button variant="outline" onClick={() => { setNotice(""); setEditingDraft(true); }}><PencilLine /> Modifica bozza</Button>}
        {canWrite && unsent && <Button variant="accent" disabled={!latest.files.length} onClick={() => setConfirm(latest.id)}><Send /> Invia all’azienda</Button>}
        {canWrite && !unsent && work.status !== "approvato" && work.status !== "bozza" && (
          <Button variant={work.status === "in_modifica" ? "accent" : "outline"} onClick={() => setNewVersion(true)}><Upload /> Carica una nuova versione</Button>
        )}
        {work.status !== "bozza" && <Button variant="outline" onClick={writeToClient}><MessageSquareText /> Scrivi al cliente su questo lavoro</Button>}
        {canWrite && work.status === "bozza" && <Button variant="ghost" className="text-destructive" onClick={remove}><Trash2 /> Elimina bozza</Button>}
      </div>
      <ErrorText>{error}</ErrorText>
      {notice && <p role="status" className="mb-4 text-sm text-viola">{notice}</p>}
      {canEditDraft && !latest?.files.length && <p className="mb-4 text-sm text-violetto">Aggiungi almeno un file alla bozza per poterla inviare.</p>}

      <div className="space-y-6">
        {versions.map((v) => {
          const fbs = feedback.filter((f) => f.version_id === v.id);
          const pins = fbs.flatMap((f) => f.pins ?? []);
          const activeFile = selected[v.id] ?? v.files[0] ?? "";
          const selectFile = (file: string) => setSelected((previous) => ({ ...previous, [v.id]: file }));
          const by = v.uploaded_by ? people[v.uploaded_by] : undefined;
          return (
            <Card key={v.id} className="grid gap-6 p-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
              <div className="min-w-0">
                <FileStage files={v.files} urls={urls} pins={pins} selectedFile={activeFile} onSelect={selectFile} />
                {v.sent_at && v.files.length > 1 && <div className="mt-3"><FileReviewList files={v.files} feedback={fbs} active={activeFile} onSelect={selectFile}
                  reviewing={v.id === latestSent?.id && canReviewVersion(work, fbs)} /></div>}
              </div>
              <div className="space-y-4">
                <div>
                  <p className="font-display text-xl text-viola">Versione {v.number}</p>
                  <p className="text-sm text-violetto">
                    Caricata {formatDate(v.created_at, { day: "numeric", month: "long" })}{by?.full_name ? ` da ${by.full_name}` : ""} ·{" "}
                    {v.sent_at ? `inviata ${formatDate(v.sent_at, { day: "numeric", month: "long" })} alle ${formatTime(v.sent_at)}` : <b className="text-arancione">non ancora inviata</b>}
                  </p>
                </div>
                {v.team_note && <p className="rounded-2xl bg-secondary p-4 text-sm"><b className="text-viola">Nota per il cliente:</b> {v.team_note}</p>}
                {fbs.length === 0 && v.sent_at && <p className="text-sm text-violetto">Il cliente non ha ancora risposto.</p>}
                {fbs.map((f) => (
                  <div key={f.id} className={`rounded-2xl border p-4 ${f.outcome === "approvato" ? "border-viola" : "border-lilla"}`}>
                    <p className="mb-2 flex items-center gap-2 font-semibold text-viola">
                      {f.outcome === "approvato" ? <CheckCircle2 className="h-5 w-5 text-arancione" /> : <PencilLine className="h-5 w-5 text-lilla" />}
                      {f.outcome === "approvato" ? "Approvato" : "Modifiche richieste"}
                      <span className="ml-auto text-xs font-normal text-violetto">{formatDate(f.created_at, { day: "numeric", month: "short" })} {formatTime(f.created_at)}</span>
                    </p>
                    <p className="mb-2 break-all text-sm text-violetto">
                      {f.file_path ? fileName(f.file_path) : f.reviewed_from_project ? "Intero lavoro · revisione dal progetto" : "Intero lavoro"}
                    </p>
                    {f.pins?.length > 0 && (
                      <ol className="mb-2 space-y-1 text-sm">
                        {f.pins.map((p, i) => (
                          <li key={i} className="flex gap-2"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-arancione text-[11px] font-bold text-viola">{pins.indexOf(p) + 1}</span><span>{!f.file_path && <b>{fileName(p.file)} · </b>}{p.text}</span></li>
                        ))}
                      </ol>
                    )}
                    {f.comment && <p className="text-sm">“{f.comment}”</p>}
                  </div>
                ))}
              </div>
            </Card>
          );
        })}
      </div>

      <Modal open={editingDraft && !!canEditDraft} onClose={() => {
        if (busy) return;
        setEditingDraft(false);
        q.reload();
      }} className="sm:max-w-2xl">
        {editingDraft && canEditDraft && <WorkDraftForm work={work} version={unsent ? latest : undefined} urls={urls} busy={busy} onBusyChange={setBusy} onDone={() => {
          setEditingDraft(false);
          setError("");
          setNotice("Modifiche salvate in bozza.");
          q.reload();
        }} />}
      </Modal>

      <Modal open={newVersion} onClose={() => !busy && setNewVersion(false)}>
        <h2 className="mb-4 text-2xl">Nuova versione</h2>
        <div className="space-y-4">
          <FilePicker files={files} onChange={setFiles} disabled={busy} />
          <div className="space-y-2">
            <Label htmlFor="nota-v">Nota per il cliente</Label>
            <Textarea id="nota-v" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Cosa abbiamo cambiato" />
          </div>
          <ErrorText>{error}</ErrorText>
          <div className="grid gap-3 sm:grid-cols-2">
            <Button variant="outline" onClick={() => setNewVersion(false)} disabled={busy}>Annulla</Button>
            <Button variant="accent" onClick={uploadVersion} disabled={busy}>{busy ? "Caricamento…" : "Carica"}</Button>
          </div>
        </div>
      </Modal>

      <Modal open={!!confirm} onClose={() => !busy && setConfirm(null)}>
        <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-arancione text-viola"><Send className="h-6 w-6" /></span>
        <h2 className="mb-2 text-2xl">Inviare il lavoro a {companyName(work.companies)}?</h2>
        <p className="mb-6 text-violetto">Il cliente può rispondere su tutto il lavoro oppure sui singoli file. Prima di inviarlo, Elisa lo deve aver rivisto di persona.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Button variant="outline" size="lg" onClick={() => setConfirm(null)} disabled={busy}>Non ancora</Button>
          <Button variant="accent" size="lg" onClick={() => confirm && send(confirm)} disabled={busy}>{busy ? "Invio…" : "Sì, invia al cliente"}</Button>
        </div>
      </Modal>
    </>
  );
}
