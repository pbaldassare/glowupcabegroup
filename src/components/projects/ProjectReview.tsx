import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { ErrorText } from "@/components/common";
import { supabase } from "@/lib/supabase";
import type { ReviewOutcome } from "@/lib/works";

export type ReviewableWork = { versionId: string; title: string; number: number };

export function ProjectReview({ projectId, works, onDone }: {
  projectId: string; works: ReviewableWork[]; onDone: (message: string) => void;
}) {
  const [checked, setChecked] = useState<string[]>([]);
  const [decision, setDecision] = useState<ReviewOutcome | null>(null);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = works.filter((work) => checked.includes(work.versionId));
  const all = selected.length === works.length;

  function start(next: ReviewOutcome) {
    setError("");
    setComment("");
    setDecision(next);
  }

  async function submit() {
    if (!decision || !selected.length) return;
    if (decision === "modifiche" && !comment.trim()) return setError("Scrivi quali modifiche chiedi.");
    setBusy(true);
    setError("");
    const { error } = await supabase.rpc("review_project_works", {
      project_uuid: projectId, version_uuids: selected.map((work) => work.versionId),
      review_outcome: decision, review_comment: comment.trim() || null,
    });
    setBusy(false);
    if (error) return setError(error.message);
    setDecision(null);
    setChecked([]);
    const count = selected.length === 1 ? "1 lavoro" : `${selected.length} lavori`;
    onDone(decision === "approvato" ? `Approvazione registrata per ${count}.` : `Modifiche richieste per ${count}.`);
  }

  return (
    <Card className="mb-4 space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-sans font-semibold text-viola">Rivedi più lavori insieme</h3>
        <Button type="button" size="sm" variant="outline" onClick={() => setChecked(all ? [] : works.map((work) => work.versionId))}>
          {all ? "Deseleziona tutti" : "Seleziona tutti"}
        </Button>
      </div>
      <ul className="divide-y divide-border">
        {works.map((work) => (
          <li key={work.versionId}>
            <label className="flex cursor-pointer items-center gap-3 py-2 text-sm text-viola">
              <input type="checkbox" className="size-4 shrink-0 accent-viola" checked={checked.includes(work.versionId)}
                onChange={(e) => setChecked(e.target.checked ? [...checked, work.versionId] : checked.filter((id) => id !== work.versionId))} />
              <span className="min-w-0 flex-1 break-words">{work.title}</span>
              <span className="text-xs text-violetto">v{work.number}</span>
            </label>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="accent" disabled={!selected.length} onClick={() => start("approvato")}>Approva selezionati</Button>
        <Button type="button" variant="outline" disabled={!selected.length} onClick={() => start("modifiche")}>Chiedi modifiche</Button>
      </div>
      <Modal open={!!decision} onClose={() => !busy && setDecision(null)}>
        {decision && (
          <div className="space-y-4">
            <h2 className="text-2xl">{decision === "approvato" ? "Approva i lavori selezionati" : "Chiedi modifiche ai lavori selezionati"}</h2>
            <ul className="list-disc space-y-1 pl-5 text-sm text-violetto">
              {selected.map((work) => <li key={work.versionId}>{work.title} · v{work.number}</li>)}
            </ul>
            {decision === "modifiche" ? (
              <div className="space-y-2">
                <Label htmlFor="project-review-comment">Commento per i lavori selezionati</Label>
                <Textarea id="project-review-comment" value={comment} disabled={busy} onChange={(e) => setComment(e.target.value)} />
              </div>
            ) : <p className="text-sm text-violetto">L’approvazione si applica a tutti i file delle versioni selezionate.</p>}
            <ErrorText>{error}</ErrorText>
            <Button type="button" variant="accent" className="w-full" disabled={busy} onClick={submit}>
              {busy ? "Invio…" : decision === "approvato" ? "Conferma approvazione" : "Invia le modifiche"}
            </Button>
          </div>
        )}
      </Modal>
    </Card>
  );
}
