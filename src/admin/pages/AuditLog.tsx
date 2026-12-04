import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { EmptyState, ErrorText, Spinner } from "@/components/common";
import { supabase } from "@/lib/supabase";
import { unwrap, useQuery } from "@/lib/useQuery";

const pageSize = 25;
const actions: Record<string, string> = {
  insert: "Creazione", update: "Modifica", delete: "Eliminazione", sign_in: "Accesso",
  questionnaire_assigned: "Assegnazione", questionnaire_answered: "Risposte inviate",
  invite_sent: "Email inviata", invite_link: "Link generato", invite_failed: "Invio non riuscito",
};
const entities: Record<string, string> = {
  auth: "Accessi", client_invites: "Inviti clienti", companies: "Clienti", company_team: "Referenti",
  profiles: "Account", contracts: "Contratti", company_services: "Servizi attivi", invoices: "Fatture",
  projects: "Progetti", project_files: "Documenti di progetto", works: "Lavori", work_versions: "Versioni",
  feedback: "Approvazioni e richieste", appointments: "Appuntamenti", availability: "Disponibilità",
  visitors: "Visitatori", tips: "Consigli", services: "Catalogo servizi", packages: "Pacchetti",
  questionnaires: "Questionari", questionnaire_templates: "Modelli questionari", questionnaire_assignments: "Questionari assegnati", questionnaire_uploads: "Allegati questionari", shared_files: "Materiali condivisi", messages: "Messaggi",
};

type Event = {
  id: number;
  created_at: string;
  actor_id: string | null;
  actor_label: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  company_id: string | null;
};
type Filters = { actor: string; action: string; entity: string; company: string; from: string; to: string };
const emptyFilters: Filters = { actor: "", action: "", entity: "", company: "", from: "", to: "" };
const dateTime = new Intl.DateTimeFormat("it-IT", { dateStyle: "short", timeStyle: "medium" });

export function AuditLog() {
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<Event | null>(null);
  const companies = useQuery(async () =>
    unwrap(await supabase.from("companies").select("id, legal_name, trade_name").order("legal_name")),
  );
  const directory = useQuery(async () =>
    unwrap(await supabase.from("profiles").select("id, full_name, email").order("full_name")),
  );
  const eventList = useQuery(async () => {
    let query = supabase.from("audit_log")
      .select("id, created_at, actor_id, actor_label, action, entity, entity_id, company_id", { count: "exact" })
      .order("id", { ascending: false });
    if (filters.actor) query = query.eq("actor_id", filters.actor);
    if (filters.action) query = query.eq("action", filters.action);
    if (filters.entity) query = query.eq("entity", filters.entity);
    if (filters.company) query = query.eq("company_id", filters.company);
    if (filters.from) query = query.gte("created_at", new Date(`${filters.from}T00:00:00`).toISOString());
    if (filters.to) {
      const after = new Date(`${filters.to}T00:00:00`);
      after.setDate(after.getDate() + 1);
      query = query.lt("created_at", after.toISOString());
    }

    const result = await query.range(page * pageSize, (page + 1) * pageSize - 1);
    const events = unwrap(result) as Event[];
    const ids = [...new Set(events.flatMap((entry) => entry.actor_id && !entry.actor_label ? [entry.actor_id] : []))];
    const actors = ids.length ? unwrap(await supabase.from("profiles").select("id, full_name, email").in("id", ids)) : [];
    return { events, total: result.count ?? 0, actors: new Map(actors.map((a) => [a.id, a.full_name || a.email])) };
  }, [filters, page]);

  const companyNames = new Map((companies.data ?? []).map((company) => [company.id, company.trade_name || company.legal_name]));
  const actorOptions = (directory.data ?? []).map((p): [string, string] => [p.id, p.full_name || p.email || p.id]);
  const total = eventList.data?.total ?? 0;

  function filter(key: keyof Filters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(0);
  }

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl">Registro attività</h1>
        <Button type="button" variant="outline" onClick={eventList.reload} disabled={eventList.loading}>Aggiorna</Button>
      </header>

      <Card className="mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        <FilterSelect id="audit-actor" label="Utente" value={filters.actor} options={actorOptions} onChange={(v) => filter("actor", v)} />
        <FilterSelect id="audit-action" label="Azione" value={filters.action} options={Object.entries(actions)} onChange={(v) => filter("action", v)} />
        <FilterSelect id="audit-entity" label="Sezione" value={filters.entity} options={Object.entries(entities)} onChange={(v) => filter("entity", v)} />
        <FilterSelect id="audit-company" label="Cliente" value={filters.company} options={[...companyNames]} onChange={(v) => filter("company", v)} />
        <div className="space-y-1">
          <Label htmlFor="audit-from">Dal</Label>
          <Input id="audit-from" type="date" value={filters.from} max={filters.to || undefined} onChange={(e) => filter("from", e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="audit-to">Al</Label>
          <Input id="audit-to" type="date" value={filters.to} min={filters.from || undefined} onChange={(e) => filter("to", e.target.value)} />
        </div>
      </Card>

      {eventList.loading ? <Spinner /> : eventList.error ? (
        <ErrorText>Non riusciamo a caricare il registro. {eventList.error}</ErrorText>
      ) : !eventList.data?.events.length ? (
        <EmptyState title="Nessuna attività trovata" />
      ) : (
        <>
          <Card className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-white text-viola">
                <tr>{["Data e ora", "Utente", "Azione", "Sezione", "Cliente", ""].map((heading) => <th scope="col" key={heading} className="px-4 py-3">{heading || <span className="sr-only">Dettagli</span>}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-border">
                {eventList.data.events.map((entry) => (
                  <tr key={entry.id}>
                    <td className="whitespace-nowrap px-4 py-3">{dateTime.format(new Date(entry.created_at))}</td>
                    <td className="px-4 py-3">{entry.actor_label || (entry.actor_id ? eventList.data!.actors.get(entry.actor_id) || entry.actor_id : "Sistema")}</td>
                    <td className="px-4 py-3">{actions[entry.action] ?? entry.action}</td>
                    <td className="px-4 py-3">{entities[entry.entity] ?? entry.entity}</td>
                    <td className="px-4 py-3">{entry.company_id ? companyNames.has(entry.company_id)
                      ? <Link className="font-medium text-viola underline" to={`/admin/clienti/${entry.company_id}`}>{companyNames.get(entry.company_id)}</Link>
                      : entry.company_id : "—"}</td>
                    <td className="px-4 py-3 text-right"><Button variant="outline" size="sm" onClick={() => setSelected(entry)} aria-label={`Dettagli evento ${entry.id}`}>Dettagli</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-violetto" role="status">{page * pageSize + 1}–{Math.min((page + 1) * pageSize, total)} di {total} eventi</p>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Indietro</Button>
              <Button variant="outline" size="sm" disabled={(page + 1) * pageSize >= total} onClick={() => setPage((p) => p + 1)}>Avanti</Button>
            </div>
          </div>
        </>
      )}

      <Modal open={!!selected} onClose={() => setSelected(null)} className="sm:max-w-2xl">
        {selected && <EventDetails key={selected.id} entry={selected} />}
      </Modal>
    </>
  );
}

function FilterSelect({ id, label, value, options, onChange }: {
  id: string; label: string; value: string; options: [string, string][]; onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Tutti</option>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </Select>
    </div>
  );
}

function EventDetails({ entry }: { entry: Event }) {
  const detail = useQuery(async () =>
    unwrap(await supabase.from("audit_log").select("data").eq("id", entry.id).single()) as { data: unknown },
  );
  const payload = detail.data?.data as Record<string, unknown> | null | undefined;
  const before = entry.action === "update" ? payload?.old as Record<string, unknown> | undefined : undefined;
  const after = entry.action === "update" ? payload?.new as Record<string, unknown> | undefined : undefined;
  const fields = before && after ? [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key])) : [];

  return (
    <section className="space-y-3">
      <h2 className="text-2xl">{actions[entry.action] ?? entry.action} · {entities[entry.entity] ?? entry.entity}</h2>
      <p className="text-sm text-violetto">Evento {entry.id} · {dateTime.format(new Date(entry.created_at))}</p>
      {entry.entity_id && <p className="break-all text-sm text-violetto">ID record {entry.entity_id}</p>}
      {detail.loading ? <Spinner /> : detail.error ? (
        <ErrorText>{detail.error}</ErrorText>
      ) : fields.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr>{["Campo", "Prima", "Dopo"].map((label) => <th key={label} scope="col" className="p-2">{label}</th>)}</tr></thead>
            <tbody className="divide-y divide-border">
              {fields.map((key) => <tr key={key}>
                <th scope="row" className="p-2 align-top font-medium">{key}</th>
                <td className="break-all p-2 align-top">{formatValue(before?.[key])}</td>
                <td className="break-all p-2 align-top">{formatValue(after?.[key])}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      ) : payload ? (
        <pre className="max-h-96 overflow-auto rounded-2xl bg-white p-3 text-xs">{JSON.stringify(payload, null, 2)}</pre>
      ) : <p className="text-sm text-violetto">Nessun dettaglio aggiuntivo.</p>}
    </section>
  );
}

function formatValue(value: unknown) {
  return typeof value === "string" ? value : value == null ? "—" : JSON.stringify(value);
}
