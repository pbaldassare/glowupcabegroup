import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorText, Spinner } from "@/components/common";
import { useAuth } from "@/lib/auth";
import { downloadUrl } from "@/lib/files";
import { QuestionnaireModels } from "./QuestionnaireModels";
import { QuestionnaireUploadForm, questionnaireBucket, type QuestionnaireKind } from "./QuestionnaireUploadForm";
import { supabase } from "@/lib/supabase";
import { unwrap, useQuery } from "@/lib/useQuery";
import { cn, formatDate } from "@/lib/utils";
import type { KnowAnswers, SurveyAnswers } from "@/lib/questionnaire";

type Row = { id: string; kind: QuestionnaireKind; user_id: string; company_id: string | null; answers: KnowAnswers & SurveyAnswers; submitted_at: string; companies: { legal_name: string; trade_name: string | null } | null };

type UploadRow = {
  id: string; kind: QuestionnaireKind; title: string; file_path: string; file_name: string; uploaded_at: string;
  companies: { legal_name: string; trade_name: string | null } | null;
};

export function Questionnaires() {
  const { profile } = useAuth();
  const isAdmin = profile?.team_role === "amministratore";
  const [view, setView] = useState<"modelli" | "storico">("modelli");
  return (
    <>
      <h1 className="mb-6 text-4xl">Questionari</h1>
      {isAdmin && (
        <div className="mb-6 flex flex-wrap gap-2" role="group" aria-label="Sezione questionari">
          <Button size="sm" variant={view === "modelli" ? "default" : "outline"} aria-pressed={view === "modelli"} onClick={() => setView("modelli")}>Modelli e risposte</Button>
          <Button size="sm" variant={view === "storico" ? "default" : "outline"} aria-pressed={view === "storico"} onClick={() => setView("storico")}>Questionari precedenti</Button>
        </div>
      )}
      {isAdmin && view === "modelli" ? <QuestionnaireModels /> : <LegacyQuestionnaires />}
    </>
  );
}

/** Questionari conoscitivi e di gradimento preesistenti. */
function LegacyQuestionnaires() {
  const { profile } = useAuth();
  const canUpload = profile?.team_role === "amministratore" || profile?.team_role === "operativo";
  const [kind, setKind] = useState<QuestionnaireKind>("conoscitivo");
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [downloading, setDownloading] = useState<string | null>(null);
  const q = useQuery(async () => {
    const [r, p] = await Promise.all([
      supabase.from("questionnaires").select("*, companies(legal_name, trade_name)").order("submitted_at", { ascending: false }),
      supabase.from("profiles").select("id, full_name"),
    ]);
    return { rows: unwrap(r) as unknown as Row[], names: Object.fromEntries(((p.data as { id: string; full_name: string | null }[]) ?? []).map((x) => [x.id, x.full_name ?? ""])) };
  });
  const uploads = useQuery(async () => canUpload
    ? unwrap(await supabase.from("questionnaire_uploads").select("id, kind, title, file_path, file_name, uploaded_at, companies(legal_name, trade_name)")
      .order("uploaded_at", { ascending: false })) as unknown as UploadRow[]
    : [], [canUpload]);
  const rows = (q.data?.rows ?? []).filter((r) => r.kind === kind);
  const files = (uploads.data ?? []).filter((row) => row.kind === kind);

  async function download(row: UploadRow) {
    setDownloadError("");
    setDownloading(row.id);
    try {
      const url = await downloadUrl(questionnaireBucket, row.file_path, row.file_name);
      if (!url) throw new Error("File non disponibile");
      window.location.assign(url);
    } catch {
      setDownloadError(`Non riusciamo a scaricare “${row.title}”. Riprova.`);
    } finally {
      setDownloading(null);
    }
  }

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h2 className="font-sans text-xl font-semibold text-viola">Questionari conoscitivi e di gradimento</h2>
        {canUpload && <Button variant="accent" onClick={() => { setNotice(""); setOpen(true); }}><Upload /> Carica questionario</Button>}
      </header>
      {notice && <p role="status" className="mb-4 text-sm text-viola">{notice}</p>}
      <div className="mb-6 flex gap-2">
        {(["conoscitivo", "gradimento"] as const).map((k) => (
          <button key={k} onClick={() => setKind(k)} className={cn("rounded-full px-4 py-2 text-sm", kind === k ? "bg-viola text-white" : "border border-border text-viola")}>
            {k === "conoscitivo" ? "Conoscitivi" : "Di gradimento"} {((q.data?.rows ?? []).filter((r) => r.kind === k).length + (uploads.data ?? []).filter((r) => r.kind === k).length)}
          </button>
        ))}
      </div>
      {canUpload && (
        <section className="mb-6">
          {uploads.loading ? <Spinner /> : uploads.error ? <ErrorText>Non riusciamo a caricare gli allegati. {uploads.error}</ErrorText> : files.length > 0 && (
            <>
              <h2 className="mb-3 font-sans text-lg font-semibold">Allegati caricati</h2>
              <ErrorText>{downloadError}</ErrorText>
              <div className="grid gap-3 xl:grid-cols-2">
                {files.map((row) => (
                  <Card key={row.id} className="flex items-start justify-between gap-3 p-4">
                    <div className="min-w-0">
                      <h3 className="break-words font-sans font-semibold text-viola">{row.title}</h3>
                      <p className="break-words text-sm text-violetto">{row.companies?.trade_name ?? row.companies?.legal_name} · {row.file_name}</p>
                      <p className="mt-1 text-xs text-violetto">{formatDate(row.uploaded_at, { day: "numeric", month: "long", year: "numeric" })}</p>
                    </div>
                    <Button type="button" size="sm" variant="outline" aria-label={`Scarica ${row.title}`} disabled={!!downloading} onClick={() => download(row)}><Download /> Scarica</Button>
                  </Card>
                ))}
              </div>
            </>
          )}
        </section>
      )}
      {q.loading ? <Spinner /> : q.error ? <ErrorText>Non riusciamo a caricare i questionari. {q.error}</ErrorText> : !rows.length ? (
        !files.length && <EmptyState title="Nessun questionario" />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {rows.map((r) => (
            <Card key={r.id} className="p-5">
              <p className="font-semibold text-viola">{r.companies ? (r.companies.trade_name ?? r.companies.legal_name) : r.answers.azienda ?? q.data!.names[r.user_id]}</p>
              <p className="mb-3 text-sm text-violetto">{q.data!.names[r.user_id]} · {formatDate(r.submitted_at, { day: "numeric", month: "long", year: "numeric" })}</p>
              {r.kind === "conoscitivo" ? (
                <div className="space-y-2 text-sm">
                  {!!r.answers.bisogni?.length && <div className="flex flex-wrap gap-1.5">{r.answers.bisogni.map((b) => <Badge key={b} variant="outline">{b}</Badge>)}</div>}
                  <p>{[r.answers.settore, r.answers.modalita === "in_sede" ? "incontro in sede" : r.answers.modalita ? "al telefono" : null, r.answers.telefono].filter(Boolean).join(" · ")}</p>
                  {r.answers.note && <p className="text-violetto">“{r.answers.note}”</p>}
                </div>
              ) : (
                <div className="space-y-1.5 text-sm">
                  {r.answers.domande?.map((d) => (
                    <p key={d.domanda} className="flex justify-between gap-3"><span>{d.domanda}</span><b className="text-arancione">{d.voto ?? "—"}/5</b></p>
                  ))}
                  {r.answers.commento && <p className="pt-2 text-violetto">“{r.answers.commento}”</p>}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
      <Modal open={open && canUpload} onClose={() => setOpen(false)}>
        {open && canUpload && profile && <QuestionnaireUploadForm initialKind={kind} userId={profile.id} onSaved={(savedKind) => {
          setKind(savedKind);
          setOpen(false);
          setNotice("Questionario caricato.");
          uploads.reload();
        }} />}
      </Modal>
    </>
  );
}
