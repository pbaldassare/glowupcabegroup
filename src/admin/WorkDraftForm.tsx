import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ErrorText, Spinner } from "@/components/common";
import { WorkFilePicker, type WorkFileItem } from "@/components/works/FilePicker";
import { supabase } from "@/lib/supabase";
import { unwrap, useQuery } from "@/lib/useQuery";
import { WORK_KINDS, uploadWorkFiles, type Version, type WorkRow } from "@/lib/works";

export function WorkDraftForm({ work, version, urls, busy, onBusyChange, onDone }: {
  work: WorkRow; version?: Version; urls: Record<string, string>; busy: boolean;
  onBusyChange: (busy: boolean) => void; onDone: () => void;
}) {
  const initialDraft = work.status === "bozza";
  const [values, setValues] = useState({
    title: work.title, kind: work.kind ?? "", projectId: work.project_id ?? "",
    note: version?.team_note ?? (initialDraft ? work.client_note ?? "" : ""),
  });
  const [items, setItems] = useState<WorkFileItem[]>(() => (version?.files ?? []).map((path) => ({ path, url: urls[path] })));
  const [error, setError] = useState("");
  const projects = useQuery(async () => initialDraft ? unwrap(await supabase.from("projects").select("id, title")
    .eq("company_id", work.company_id).order("title")) : [], [work.company_id, initialDraft]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    onBusyChange(true);
    setError("");
    try {
      const uploaded = await uploadWorkFiles(work.company_id, work.id, items.flatMap((item) => "file" in item ? [item.file] : []));
      let next = 0;
      const paths = items.map((item) => "path" in item ? item.path : uploaded[next++]);
      const { error } = await supabase.rpc("save_work_draft", {
        work_uuid: work.id, expected_updated_at: work.updated_at, expected_version_uuid: version?.id ?? null,
        draft_title: values.title, draft_kind: values.kind, draft_project_uuid: values.projectId || null,
        draft_note: values.note, draft_files: paths,
      });
      if (error) {
        if (uploaded.length && (error.code === "P0001" || error.code === "42501")) {
          await supabase.storage.from("glowup-lavori").remove(uploaded).catch(() => null);
        }
        throw new Error(error.message);
      }
      onDone();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Salvataggio non riuscito.");
    } finally {
      onBusyChange(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={save}>
      <h2 className="text-2xl">Modifica bozza</h2>
      {initialDraft && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="draft-title">Titolo</Label>
            <Input id="draft-title" required value={values.title} disabled={busy} onChange={(e) => setValues({ ...values, title: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="draft-kind">Tipo</Label>
            <Select id="draft-kind" value={values.kind} disabled={busy} onChange={(e) => setValues({ ...values, kind: e.target.value })}>
              <option value="">Nessun tipo</option>
              {values.kind && !WORK_KINDS.includes(values.kind) && <option value={values.kind}>{values.kind}</option>}
              {WORK_KINDS.map((kind) => <option key={kind} value={kind}>{kind}</option>)}
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="draft-project">Progetto</Label>
            {projects.loading ? <Spinner /> : projects.error ? <ErrorText>{projects.error}</ErrorText> : (
              <Select id="draft-project" value={values.projectId} disabled={busy} onChange={(e) => setValues({ ...values, projectId: e.target.value })}>
                <option value="">Nessun progetto</option>
                {projects.data?.map((row) => <option key={row.id} value={row.id}>{row.title}</option>)}
              </Select>
            )}
          </div>
        </div>
      )}
      <WorkFilePicker items={items} onChange={setItems} disabled={busy} />
      <div className="space-y-1">
        <Label htmlFor="draft-note">Nota per il cliente</Label>
        <Textarea id="draft-note" value={values.note} disabled={busy} onChange={(e) => setValues({ ...values, note: e.target.value })} />
      </div>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" variant="accent" className="w-full" disabled={busy}>{busy ? "Salvataggio…" : "Salva modifiche"}</Button>
    </form>
  );
}
