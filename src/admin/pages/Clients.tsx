import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Mail, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { InviteForm } from "./client/InviteForm";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorText, Spinner } from "@/components/common";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { unwrap, useQuery } from "@/lib/useQuery";
import { formatDate } from "@/lib/utils";

type Company = {
  id: string; legal_name: string; trade_name: string | null; sector: string | null; contact_name: string | null;
  email: string | null; status: "attivo" | "chiuso"; client_since: string | null;
  profiles: { id: string; email: string | null; last_seen_at: string | null; client_invite_sent_at: string | null; active: boolean; kind: string }[];
};

export function Clients() {
  const { profile } = useAuth();
  const isAdmin = profile?.team_role === "amministratore";
  const canEdit = isAdmin || profile?.team_role === "operativo";
  const [open, setOpen] = useState(false);
  const [inviteTarget, setInviteTarget] = useState<{ companyId: string; defaultEmail: string; existingAccount: boolean } | null>(null);
  const [notice, setNotice] = useState("");
  const list = useQuery(async () =>
    unwrap(await supabase.from("companies").select("id, legal_name, trade_name, sector, contact_name, email, status, client_since, profiles!profiles_company_id_fkey(id, email, last_seen_at, client_invite_sent_at, active, kind)").order("legal_name")) as unknown as Company[],
  );

  return (
    <>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-4xl">Clienti</h1>
        {canEdit && <Button variant="accent" onClick={() => setOpen((o) => !o)}><Plus /> Nuovo cliente</Button>}
      </header>
      {notice && <p role="status" className="mb-4 text-sm text-viola">{notice}</p>}
      {open && canEdit && <NewClient onDone={() => {
        setOpen(false);
        setNotice("Cliente creato. Nessuna email inviata.");
        list.reload();
      }} />}
      {list.loading ? (
        <Spinner />
      ) : list.error ? (
        <ErrorText>Non riusciamo a caricare i clienti: {list.error}</ErrorText>
      ) : !list.data?.length ? (
        <EmptyState title="Nessun cliente" text={canEdit ? "Crea la prima scheda cliente." : undefined} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {list.data.map((c) => {
            const account = c.profiles.find((p) => p.kind === "cliente");
            const canInvite = isAdmin && c.status === "attivo" && (!account || (account.active && !account.last_seen_at));
            return (
              <Card key={c.id} className="flex flex-col p-5">
                <Link to={`/admin/clienti/${c.id}`} className="flex-1 rounded-md hover:text-violetto">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <p className="font-semibold text-viola">{c.trade_name ?? c.legal_name}</p>
                    <Badge variant={c.status === "attivo" ? "success" : "outline"}>{c.status === "attivo" ? "Attivo" : "Chiuso"}</Badge>
                  </div>
                  <p className="text-sm text-violetto">{[c.sector, c.contact_name].filter(Boolean).join(" · ") || c.legal_name}</p>
                  <p className="mt-3 text-xs text-violetto">
                    {account ? `${account.email ?? "Account cliente"} · ${!account.active ? "Disattivato" : account.last_seen_at ? "Accesso effettuato" : account.client_invite_sent_at ? "Email inviata" : "In attesa di attivazione"}` : "Accesso da invitare"}
                    {c.client_since ? ` · Cliente da ${formatDate(c.client_since, { month: "long", year: "numeric" })}` : ""}
                  </p>
                </Link>
                {canInvite && <Button size="sm" variant="outline" className="mt-4 self-start" onClick={() => {
                  setNotice("");
                  setInviteTarget({ companyId: c.id, defaultEmail: account?.email ?? c.email ?? "", existingAccount: !!account });
                }}><Mail /> {account?.client_invite_sent_at ? "Reinvia invito" : "Invia invito"}</Button>}
              </Card>
            );
          })}
        </div>
      )}
      <Modal open={!!inviteTarget} onClose={() => { setInviteTarget(null); list.reload(); }}>
        {inviteTarget && <InviteForm
          {...inviteTarget}
          onDone={(message) => { setInviteTarget(null); setNotice(message); list.reload(); }}
        />}
      </Modal>
    </>
  );
}

function NewClient({ onDone }: { onDone: () => void }) {
  const [f, setF] = useState({ legal_name: "", trade_name: "", sector: "", contact_name: "", email: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      unwrap(await supabase.from("companies").insert({
        legal_name: f.legal_name.trim(), trade_name: f.trade_name.trim() || null, sector: f.sector.trim() || null,
        contact_name: f.contact_name.trim() || null, email: f.email.trim() || null, client_since: new Date().toISOString().slice(0, 10),
      }));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Creazione non riuscita");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="mb-8 p-6">
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
        {([
          ["legal_name", "Ragione sociale", true],
          ["trade_name", "Nome commerciale", false],
          ["sector", "Settore", false],
          ["contact_name", "Referente", false],
          ["email", "Email del cliente", false],
        ] as const).map(([key, label, required]) => (
          <div key={key} className="space-y-2">
            <Label htmlFor={key}>{label}</Label>
            <Input id={key} type={key === "email" ? "email" : "text"} required={required} value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} />
          </div>
        ))}
        <div className="md:col-span-2 space-y-3">
          <ErrorText>{error}</ErrorText>
          <Button type="submit" disabled={busy}>{busy ? "Creazione…" : "Crea cliente"}</Button>
        </div>
      </form>
    </Card>
  );
}
