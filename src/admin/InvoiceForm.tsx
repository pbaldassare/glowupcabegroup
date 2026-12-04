import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { ErrorText, Spinner } from "@/components/common";
import { uploadFile } from "@/lib/files";
import type { Invoice } from "@/lib/invoices";
import { supabase } from "@/lib/supabase";
import { unwrap, useQuery } from "@/lib/useQuery";
import { romeDayKey } from "@/lib/utils";
import { Field } from "./pages/client/Section";

const bucket = "glowup-documenti";

async function uploadPdf(companyId: string, file: File) {
  if (file.size > 20 * 1024 * 1024) throw new Error("Il PDF supera il limite di 20 MB.");
  if (!(await file.slice(0, 1024).text()).includes("%PDF-")) throw new Error("Scegli un file PDF valido.");
  return uploadFile(bucket, `${companyId}/fatture`, new File([file], file.name, { type: "application/pdf" }));
}

export function InvoiceForm({ companyId, contractId, onDone }: {
  companyId?: string; contractId?: string | null; onDone: () => void;
}) {
  const [company, setCompany] = useState(companyId ?? "");
  const [f, setF] = useState({ number: "", issued_on: romeDayKey(new Date().toISOString()), amount: "", due_on: "" });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const companies = useQuery(async () => companyId ? [] : unwrap(await supabase.from("companies").select("id, legal_name, trade_name").order("legal_name")), [companyId]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const amount = Number(f.amount.trim().replace(",", "."));
    if (!company || !f.number.trim() || !f.amount.trim() || !Number.isFinite(amount)) return setError("Verifica cliente, numero e importo della fattura.");
    setBusy(true);
    setError("");
    try {
      const row = {
        company_id: company, number: f.number.trim(), issued_on: f.issued_on, amount,
        due_on: f.due_on || null, contract_id: contractId ?? null,
        file_path: file ? await uploadPdf(company, file) : null,
      };
      unwrap(await supabase.from("invoices").insert(row));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Salvataggio non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <h2 className="text-2xl">Nuova fattura</h2>
      {!companyId && (companies.loading ? <Spinner /> : companies.error ? (
        <ErrorText>{companies.error}</ErrorText>
      ) : (
        <Field label="Cliente">
          <Select required value={company} onChange={(e) => setCompany(e.target.value)}>
            <option value="">Scegli il cliente</option>
            {companies.data?.map((row) => <option key={row.id} value={row.id}>{row.trade_name ?? row.legal_name}</option>)}
          </Select>
        </Field>
      ))}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Numero"><Input required value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} /></Field>
        <Field label="Importo (€)"><Input required inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="1220,00" /></Field>
        <Field label="Data"><Input type="date" required value={f.issued_on} onChange={(e) => setF({ ...f, issued_on: e.target.value })} /></Field>
        <Field label="Scadenza"><Input type="date" value={f.due_on} onChange={(e) => setF({ ...f, due_on: e.target.value })} /></Field>
      </div>
      <Field label="PDF della fattura"><Input type="file" accept=".pdf,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" variant="accent" className="w-full" disabled={busy || !company}>{busy ? "Salvataggio…" : "Salva la fattura"}</Button>
    </form>
  );
}

export function InvoicePdfForm({ invoice, onDone }: { invoice: Invoice; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      const path = await uploadPdf(invoice.company_id, file);
      const update = supabase.from("invoices").update({ file_path: path }).eq("id", invoice.id).eq("company_id", invoice.company_id);
      const pending = invoice.file_path ? update.eq("file_path", invoice.file_path) : update.is("file_path", null);
      const updated = unwrap(await pending.select("id").maybeSingle()) as { id: string } | null;
      if (!updated) {
        await supabase.storage.from(bucket).remove([path]);
        throw new Error("La fattura è stata modificata. Chiudi la finestra e riprova dopo aver aggiornato l’elenco.");
      }
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Caricamento non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <h2 className="text-2xl">{invoice.file_path ? "Sostituisci PDF" : "Carica PDF"}</h2>
      <p className="text-sm text-violetto">Fattura n. {invoice.number}</p>
      <Field label="PDF della fattura"><Input type="file" required accept=".pdf,application/pdf" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" variant="accent" className="w-full" disabled={busy || !file}>{busy ? "Caricamento…" : "Salva PDF"}</Button>
    </form>
  );
}
