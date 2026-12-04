import { useState, type FormEvent } from "react";
import { Field } from "./client/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ErrorText, Spinner } from "@/components/common";
import { uploadFile } from "@/lib/files";
import { supabase } from "@/lib/supabase";
import { unwrap, useQuery } from "@/lib/useQuery";

export type QuestionnaireKind = "conoscitivo" | "gradimento";
export const questionnaireBucket = "glowup-questionari";
const maxSize = 20 * 1024 * 1024;

export function QuestionnaireUploadForm({ initialKind, userId, onSaved }: {
  initialKind: QuestionnaireKind; userId: string; onSaved: (kind: QuestionnaireKind) => void;
}) {
  const [company, setCompany] = useState("");
  const [kind, setKind] = useState(initialKind);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const options = useQuery(async () => unwrap(await supabase.from("companies").select("id, legal_name, trade_name").order("legal_name")));

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const file = new FormData(e.currentTarget).get("questionnaire-file");
    if (!(file instanceof File) || !file.size) return setError("Scegli un file da caricare.");
    if (file.size > maxSize) return setError("Il file supera il limite di 20 MB.");
    if (!title.trim()) return setError("Inserisci un titolo.");

    setBusy(true);
    setError("");
    let path: string | undefined;
    try {
      path = await uploadFile(questionnaireBucket, `${company}/${userId}`, file);
      unwrap(await supabase.from("questionnaire_uploads").insert({
        company_id: company, kind, title: title.trim(), file_path: path, file_name: file.name,
      }));
      onSaved(kind);
    } catch (err) {
      // La policy di Storage consente la pulizia solo se la scheda non è stata salvata.
      if (path) void supabase.storage.from(questionnaireBucket).remove([path]).catch(() => null);
      setError(err instanceof Error ? err.message : "Caricamento non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <h2 className="text-2xl">Carica questionario</h2>
      {options.loading ? <Spinner /> : options.error ? (
        <div className="space-y-2"><ErrorText>{options.error}</ErrorText><Button type="button" onClick={options.reload}>Riprova</Button></div>
      ) : (
        <>
          <Field label="Cliente">
            <Select value={company} onChange={(e) => setCompany(e.target.value)} required disabled={busy}>
              <option value="">Scegli il cliente</option>
              {options.data?.map((row) => <option key={row.id} value={row.id}>{row.trade_name ?? row.legal_name}</option>)}
            </Select>
          </Field>
          <Field label="Tipo di questionario">
            <Select value={kind} onChange={(e) => setKind(e.target.value as QuestionnaireKind)} disabled={busy}>
              <option value="conoscitivo">Conoscitivo</option>
              <option value="gradimento">Di gradimento</option>
            </Select>
          </Field>
          <Field label="Titolo"><Input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={180} disabled={busy} /></Field>
          <Field label="File del questionario">
            <Input type="file" name="questionnaire-file" required disabled={busy} accept=".pdf,.doc,.docx,.odt,.xls,.xlsx,.ods,.txt,.jpg,.jpeg,.png,.webp" />
          </Field>
          <p className="text-xs text-violetto">PDF, documenti, fogli di calcolo o immagini. Massimo 20 MB.</p>
          <ErrorText>{error}</ErrorText>
          <Button type="submit" variant="accent" disabled={busy || !options.data?.length} className="w-full">{busy ? "Caricamento…" : "Carica questionario"}</Button>
        </>
      )}
    </form>
  );
}
