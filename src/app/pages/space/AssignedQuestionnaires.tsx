import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { EmptyState, ErrorText, Spinner } from "@/components/common";
import { answerLabel, type QuestionnaireAssignment } from "@/lib/customQuestionnaires";
import { supabase } from "@/lib/supabase";
import { unwrap, useQuery } from "@/lib/useQuery";
import { formatDate } from "@/lib/utils";
import { SubPage } from "./SubPage";

const path = "/il-mio-spazio/questionari";

export function AssignedQuestionnaires() {
  const q = useQuery(async () =>
    unwrap(await supabase.from("questionnaire_assignments").select("id, title, assigned_at, responded_at").order("assigned_at", { ascending: false })),
  );

  return (
    <SubPage title="Questionari assegnati">
      {q.loading ? <Spinner /> : q.error ? <ErrorText>{q.error}</ErrorText> : !q.data?.length ? (
        <EmptyState title="Nessun questionario assegnato" />
      ) : (
        <div className="space-y-3">
          {q.data.map((assignment) => (
            <Link key={assignment.id} className="block" to={`${path}/${assignment.id}`}>
              <Card className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <h2 className="break-words font-sans font-semibold text-viola">{assignment.title}</h2>
                  <span className="text-sm text-violetto">{formatDate(assignment.assigned_at, { day: "numeric", month: "short", year: "numeric" })}</span>
                </div>
                <Badge variant={assignment.responded_at ? "success" : "accent"}>{assignment.responded_at ? "Compilato" : "Da compilare"}</Badge>
                <ChevronRight className="size-4 shrink-0 text-violetto" />
              </Card>
            </Link>
          ))}
        </div>
      )}
    </SubPage>
  );
}

export function AssignedQuestionnaire() {
  const { id } = useParams();
  const q = useQuery(async () =>
    unwrap(await supabase.from("questionnaire_assignments").select("id, title, questions, answers, responded_at").eq("id", id!).maybeSingle()) as QuestionnaireAssignment | null,
  [id]);
  return (
    <SubPage title={q.data?.title ?? "Questionario"} back={path}>
      {q.loading ? <Spinner /> : q.error ? <ErrorText>{q.error}</ErrorText> : !q.data ? (
        <EmptyState title="Questionario non disponibile" />
      ) : q.data.responded_at ? <SubmittedAnswers assignment={q.data} /> : <QuestionnaireForm key={q.data.id} assignment={q.data} onDone={q.reload} />}
    </SubPage>
  );
}

function QuestionnaireForm({ assignment, onDone }: { assignment: QuestionnaireAssignment; onDone: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function choose(id: string, value: string) {
    setValues((previous) => ({ ...previous, [id]: value }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (assignment.questions.some((question) => !values[question.id])) return setError("Rispondi a tutte le domande.");
    setBusy(true);
    setError("");
    try {
      const result = await supabase.from("questionnaire_assignments").update({ answers: values })
        .eq("id", assignment.id).is("responded_at", null).select("id").maybeSingle();
      if (result.error) throw new Error(result.error.message);
      if (!result.data) {
        const { data } = await supabase.from("questionnaire_assignments").select("responded_at").eq("id", assignment.id).maybeSingle();
        if (!data?.responded_at) throw new Error("Al momento non puoi inviare il questionario.");
      }
      onDone();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Invio non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4 pb-4" onSubmit={submit}>
      {assignment.questions.map((question) => (
        <Card key={question.id} className="p-4">
          {question.type === "yes_no" ? (
            <fieldset disabled={busy}>
              <legend className="mb-3 text-sm font-semibold text-viola">{question.label}</legend>
              <div className="grid grid-cols-2 gap-2">
                {[{ value: "si", label: "Sì" }, { value: "no", label: "No" }].map(({ value, label }) => (
                  <label key={value} className="cursor-pointer">
                    <input type="radio" name={question.id} value={value} required className="peer sr-only" checked={values[question.id] === value}
                      onChange={() => choose(question.id, value)} />
                    <span className="block rounded-full border border-border py-2 text-center font-medium text-viola peer-checked:bg-viola peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-lilla">{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ) : (
            <div className="space-y-2">
              <Label htmlFor={question.id}>{question.label}</Label>
              <Select id={question.id} required disabled={busy} value={values[question.id] ?? ""} onChange={(e) => choose(question.id, e.target.value)}>
                <option value="">Scegli una risposta</option>
                {question.options?.map((option) => <option key={option} value={option}>{option}</option>)}
              </Select>
            </div>
          )}
        </Card>
      ))}
      <ErrorText>{error}</ErrorText>
      <Button type="submit" variant="accent" className="w-full" disabled={busy}>{busy ? "Invio…" : "Invia risposte"}</Button>
    </form>
  );
}

function SubmittedAnswers({ assignment }: { assignment: QuestionnaireAssignment }) {
  return (
    <Card className="space-y-3 p-4">
      <p role="status" className="font-semibold text-viola">Risposte inviate</p>
      <dl className="space-y-3 text-sm">
        {assignment.questions.map((question) => (
          <div key={question.id}>
            <dt className="font-medium">{question.label}</dt>
            <dd className="text-violetto">{answerLabel(question, assignment.answers?.[question.id]) ?? "—"}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
