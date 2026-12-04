import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { downloadUrl } from "@/lib/files";
import { invoiceBadge, invoiceLabel, invoiceState, type Invoice } from "@/lib/invoices";
import { supabase } from "@/lib/supabase";
import { cn, euro, formatDate } from "@/lib/utils";
import { InvoicePdfForm } from "./InvoiceForm";

const d = (date: string) => formatDate(date, { day: "numeric", month: "short", year: "numeric" });

export function InvoiceList({ invoices, canEdit, onChanged, onError, showClient = false }: { invoices: Invoice[]; canEdit: boolean; onChanged: () => void; onError: (m: string) => void; showClient?: boolean }) {
  const [editingPdf, setEditingPdf] = useState<Invoice | null>(null);
  if (!invoices.length) return <p className="text-sm text-violetto">Nessuna fattura.</p>;
  async function setStatus(i: Invoice, status: Invoice["status"]) {
    const { error } = await supabase.from("invoices").update({ status, paid_on: status === "pagata" ? new Date().toISOString().slice(0, 10) : null }).eq("id", i.id);
    if (error) onError("Stato non aggiornato"); else onChanged();
  }
  async function open(path: string) {
    const url = await downloadUrl("glowup-documenti", path);
    if (url) window.location.assign(url);
    else onError("Il PDF non è disponibile.");
  }
  return (
    <>
      <ul className="divide-y divide-border">
        {invoices.map((i) => {
          const st = invoiceState(i);
          return (
            <li key={i.id} className="flex flex-wrap items-center gap-3 py-3 text-sm">
              <span className="min-w-0 flex-1">
                <b className="text-viola">n. {i.number}</b>{showClient && i.companies ? ` · ${i.companies.trade_name ?? i.companies.legal_name}` : ""}
                <span className="block text-violetto">{d(i.issued_on)}{i.due_on ? ` · scade ${d(i.due_on)}` : ""}{i.paid_on ? ` · pagata ${d(i.paid_on)}` : ""}</span>
              </span>
              <b className="text-viola">{euro(i.amount)}</b>
              {canEdit ? (
                <div className="w-36">
                  <Select value={i.status === "pagata" ? "pagata" : "da_pagare"} onChange={(e) => setStatus(i, e.target.value as Invoice["status"])} aria-label={`Stato fattura ${i.number}`}>
                    <option value="da_pagare">{st === "scaduta" ? "Scaduta" : "Da pagare"}</option>
                    <option value="pagata">Pagata</option>
                  </Select>
                </div>
              ) : <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", invoiceBadge[st])}>{invoiceLabel[st]}</span>}
              {i.file_path && <Button size="sm" variant="ghost" onClick={() => open(i.file_path!)} aria-label={`Scarica PDF fattura ${i.number}`}><Download /> Scarica PDF</Button>}
              {canEdit && <Button size="sm" variant="outline" onClick={() => setEditingPdf(i)} aria-label={`${i.file_path ? "Sostituisci" : "Carica"} PDF fattura ${i.number}`}>
                <Upload /> {i.file_path ? "Sostituisci PDF" : "Carica PDF"}
              </Button>}
            </li>
          );
        })}
      </ul>
      <Modal open={!!editingPdf} onClose={() => setEditingPdf(null)}>
        {editingPdf && <InvoicePdfForm invoice={editingPdf} onDone={() => { setEditingPdf(null); onChanged(); }} />}
      </Modal>
    </>
  );
}
