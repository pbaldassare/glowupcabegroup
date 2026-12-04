import { useState, type FormEvent } from "react";
import { ClipboardCheck, Plus, Send, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorText, Spinner } from "@/components/common";
import { answerLabel, type CustomQuestion, type QuestionType, type QuestionnaireAssignment, type QuestionnaireTemplate } from "@/lib/customQuestionnaires";
import { supabase } from "@/lib/supabase";
import { unwrap, useQuery } from "@/lib/useQuery";
import { formatDate } from "@/lib/utils";

type Action = { type: "edit"; template?: QuestionnaireTemplate } | { type: "assign" | "answers"; template: QuestionnaireTemplate };
type FormState = { busy: boolean; setBusy: (busy: boolean) => void; onDone: (notice: string) => void };

export function QuestionnaireModels() {
  const [dialog, setDialog] = useState<Action | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const q = useQuery(async () =>
    unwrap(await supabase.from("questionnaire_templates").select("id, title, questions, revision, updated_at").order("updated_at", { ascending: false })) as QuestionnaireTemplate[],
  );

  function onDone(message: string) {
    setDialog(null);
    setNotice(message);
    q.reload();
  }

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-sans text-xl font-semibold text-viola">Modelli dei questionari</h2>
        <Button variant="accent" onClick={() => setDialog({ type: "edit" })}><Plus /> Nuovo questionario</Button>
      </div>
      {notice && <p role="status" className="mb-4 text-sm text-viola">{notice}</p>}
      {q.loading ? <Spinner /> : q.error ? <ErrorText>{q.error}</ErrorText> : !q.data?.length ? (
        <EmptyState title="Nessun modello salvato" />
      ) : (
        <div className="grid gap-3 xl:grid-cols-2">
          {q.data.map((template) => (
            <Card key={template.id} className="space-y-3 p-5">
              <div>
                <h3 className="font-sans text-lg font-semibold text-viola">{template.title}</h3>
                <p className="text-sm text-violetto">{template.questions.length} {template.questions.length === 1 ? "domanda" : "domande"} · Versione {template.revision}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="accent" onClick={() => setDialog({ type: "assign", template })}><Send /> Assegna</Button>
                <Button size="sm" variant="outline" onClick={() => setDialog({ type: "answers", template })}><ClipboardCheck /> Risposte</Button>
                <Button size="sm" variant="ghost" onClick={() => setDialog({ type: "edit", template })}>Modifica</Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Modal open={!!dialog} onClose={() => !busy && setDialog(null)} className="sm:max-w-2xl">
        {dialog?.type === "edit" && <TemplateForm template={dialog.template} busy={busy} setBusy={setBusy} onDone={onDone} />}
        {dialog?.type === "assign" && <AssignmentForm template={dialog.template} busy={busy} setBusy={setBusy} onDone={onDone} />}
        {dialog?.type === "answers" && <TemplateAnswers template={dialog.template} />}
      </Modal>
    </section>
  );
}

type QuestionDraft = Omit<CustomQuestion, "options"> & { optionsText: string };
const emptyQuestion = (): QuestionDraft => ({ id: crypto.randomUUID(), label: "", type: "yes_no", optionsText: "" });

function TemplateForm({ template, busy, setBusy, onDone }: FormState & { template?: QuestionnaireTemplate }) {
  const [title, setTitle] = useState(template?.title ?? "");
  const [questions, setQuestions] = useState<QuestionDraft[]>(() => template
    ? template.questions.map(({ options, ...question }) => ({ ...question, optionsText: options?.join("\n") ?? "" }))
    : [emptyQuestion()]);
  const [error, setError] = useState("");

  function change(id: string, values: Partial<QuestionDraft>) {
    setQuestions((current) => current.map((question) => question.id === id ? { ...question, ...values } : question));
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const valid = questions.map(({ id, type, label, optionsText }): CustomQuestion => ({
      id, type, label: label.trim(),
      ...(type === "select" ? { options: optionsText.split("\n").map((line) => line.trim()).filter(Boolean) } : {}),
    }));
    if (!title.trim() || !valid.length || valid.some(({ label }) => !label)) return setError("Inserisci il titolo e il testo di ogni domanda.");
    if (valid.some(({ options }) => options && (options.length < 2 || new Set(options.map((item) => item.toLowerCase())).size !== options.length))) {
      return setError("Ogni tendina deve avere almeno due opzioni diverse.");
    }
    setBusy(true);
    setError("");
    try {
      const row = { title: title.trim(), questions: valid };
      const result = template
        ? await supabase.from("questionnaire_templates").update(row).eq("id", template.id).eq("revision", template.revision).select("id").maybeSingle()
        : await supabase.from("questionnaire_templates").insert(row).select("id").single();
      if (result.error) throw new Error(result.error.message);
      if (!result.data) throw new Error("Il modello è stato aggiornato. Chiudi la finestra e riaprilo.");
      onDone("Modello salvato.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <h2 className="text-2xl">{template ? "Modifica modello" : "Nuovo questionario"}</h2>
      <div className="space-y-1">
        <Label htmlFor="questionnaire-title">Titolo del questionario</Label>
        <Input id="questionnaire-title" required value={title} disabled={busy} onChange={(e) => setTitle(e.target.value)} />
      </div>
      {questions.map((question, i) => (
        <fieldset key={question.id} className="space-y-2 rounded-2xl border border-border p-3" disabled={busy}>
          <legend className="px-1 text-sm font-semibold text-viola">Domanda {i + 1}</legend>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <Label htmlFor={question.id}>Testo</Label>
              <Input id={question.id} required value={question.label} onChange={(e) => change(question.id, { label: e.target.value })} />
            </div>
            <Button className="mt-5" type="button" size="icon" variant="ghost" disabled={questions.length === 1}
              aria-label={`Rimuovi domanda ${i + 1}`} onClick={() => setQuestions((current) => current.filter((item) => item.id !== question.id))}><X /></Button>
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${question.id}-type`}>Tipo di risposta</Label>
            <Select id={`${question.id}-type`} value={question.type} onChange={(e) => change(question.id, { type: e.target.value as QuestionType })}>
              <option value="yes_no">Sì / No</option>
              <option value="select">Tendina</option>
            </Select>
          </div>
          {question.type === "select" && (
            <div className="space-y-1">
              <Label htmlFor={`${question.id}-options`}>Opzioni, una per riga</Label>
              <Textarea id={`${question.id}-options`} required rows={3} value={question.optionsText} onChange={(e) => change(question.id, { optionsText: e.target.value })} />
            </div>
          )}
        </fieldset>
      ))}
      <Button type="button" variant="outline" disabled={busy} onClick={() => setQuestions((current) => [...current, emptyQuestion()])}><Plus /> Aggiungi domanda</Button>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" variant="accent" className="w-full" disabled={busy}>{busy ? "Salvataggio…" : "Salva modello"}</Button>
    </form>
  );
}

function AssignmentForm({ template, busy, setBusy, onDone }: FormState & { template: QuestionnaireTemplate }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const q = useQuery(async () => {
    const [companies, assignments] = await Promise.all([
      supabase.from("companies").select("id, legal_name, trade_name").eq("status", "attivo").order("legal_name"),
      supabase.from("questionnaire_assignments").select("company_id").eq("template_id", template.id).eq("template_revision", template.revision),
    ]);
    return { companies: unwrap(companies), assigned: new Set(unwrap(assignments).map((row) => row.company_id)) };
  }, [template.id, template.revision]);
  const companies = (q.data?.companies ?? []).filter((row) => [row.trade_name, row.legal_name].some((name) => name?.toLowerCase().includes(search.trim().toLowerCase())));

  async function assign(e: FormEvent) {
    e.preventDefault();
    if (!selected.length || busy) return;
    setError("");
    setBusy(true);
    try {
      const rows = selected.map((company_id) => ({ company_id, template_id: template.id, template_revision: template.revision }));
      const inserted = unwrap(await supabase.from("questionnaire_assignments").upsert(rows, {
        onConflict: "template_id,template_revision,company_id", ignoreDuplicates: true,
      }).select("id"));
      onDone(inserted.length > 0 ? `Questionario assegnato a ${inserted.length} ${inserted.length === 1 ? "cliente" : "clienti"}.` : "Questionario già assegnato ai clienti selezionati.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Assegnazione non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={assign}>
      <h2 className="text-2xl">Assegna questionario</h2>
      <p className="text-sm text-violetto">{template.title} · Versione {template.revision}</p>
      {q.loading ? <Spinner /> : q.error ? <ErrorText>{q.error}</ErrorText> : (
        <>
          <div className="space-y-1">
            <Label htmlFor="questionnaire-clients">Cerca cliente</Label>
            <Input id="questionnaire-clients" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <ul className="max-h-64 divide-y divide-border overflow-auto">
            {companies.map((row) => {
              const alreadyAssigned = q.data?.assigned.has(row.id);
              return (
                <li key={row.id}>
                  <label className="flex items-center gap-3 py-2 text-sm text-viola">
                    <input type="checkbox" className="size-4 accent-viola" disabled={busy || alreadyAssigned}
                      checked={!!alreadyAssigned || selected.includes(row.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, row.id] : selected.filter((id) => id !== row.id))} />
                    <span className="flex-1">{row.trade_name ?? row.legal_name}</span>
                    {alreadyAssigned && <Badge variant="outline">Già assegnato</Badge>}
                  </label>
                </li>
              );
            })}
          </ul>
          {!companies.length && <p className="text-sm text-violetto">Nessun cliente corrisponde alla ricerca.</p>}
        </>
      )}
      <ErrorText>{error}</ErrorText>
      <Button type="submit" variant="accent" className="w-full" disabled={busy || !selected.length}>
        {busy ? "Assegnazione…" : selected.length ? `Assegna a ${selected.length} ${selected.length === 1 ? "cliente" : "clienti"}` : "Assegna ai clienti"}
      </Button>
    </form>
  );
}

function TemplateAnswers({ template }: { template: QuestionnaireTemplate }) {
  const q = useQuery(async () =>
    unwrap(await supabase.from("questionnaire_assignments").select("id, company_id, template_revision, title, questions, answers, assigned_at, responded_at, companies(legal_name, trade_name)")
      .eq("template_id", template.id).order("assigned_at", { ascending: false })) as unknown as QuestionnaireAssignment[],
  [template.id]);

  return (
    <section className="space-y-4">
      <h2 className="text-2xl">Risposte · {template.title}</h2>
      {q.loading ? <Spinner /> : q.error ? <ErrorText>{q.error}</ErrorText> : !q.data?.length ? (
        <EmptyState title="Questionario ancora da assegnare" />
      ) : q.data.map((assignment) => {
        const name = assignment.companies?.trade_name ?? assignment.companies?.legal_name ?? "Cliente";
        return (
          <details key={assignment.id} className="rounded-2xl border border-border bg-card p-4">
            <summary className="cursor-pointer text-sm font-semibold text-viola">
              {name} · v{assignment.template_revision} · {assignment.responded_at ? "Compilato" : "In attesa"}
            </summary>
            {assignment.responded_at ? (
              <>
                <p className="my-2 text-xs text-violetto">Inviato il {formatDate(assignment.responded_at, { day: "numeric", month: "long", year: "numeric" })}</p>
                <dl className="space-y-3 text-sm">
                  {assignment.questions.map((question) => (
                    <div key={question.id}>
                      <dt className="font-semibold">{question.label}</dt>
                      <dd className="text-violetto">{answerLabel(question, assignment.answers?.[question.id]) ?? "—"}</dd>
                    </div>
                  ))}
                </dl>
              </>
            ) : <p className="mt-2 text-sm text-violetto">Assegnato il {formatDate(assignment.assigned_at, { day: "numeric", month: "long", year: "numeric" })}</p>}
          </details>
        );
      })}
    </section>
  );
}
