import { useState } from "react";
import { Download } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { EmptyState, ErrorText, Spinner } from "@/components/common";
import { supabase } from "@/lib/supabase";
import { unwrap, useQuery } from "@/lib/useQuery";
import { cn, euro, formatDate } from "@/lib/utils";
import { invoiceBadge, invoiceLabel, invoiceState, type Invoice } from "@/lib/invoices";
import { downloadUrl } from "@/lib/files";
import { SubPage } from "./SubPage";

const d = (x: string) => formatDate(x, { day: "2-digit", month: "2-digit", year: "numeric" });

/** Fatture e pagamenti (mockup C11): riepilogo, elenco e scheda della fattura. Nessun pagamento nell'app. */
export function Invoices() {
  const [open, setOpen] = useState<Invoice | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");
  const { data, loading, error } = useQuery(async () => unwrap(await supabase.from("invoices").select("*").order("issued_on", { ascending: false })) as Invoice[]);
  const list = data ?? [];
  const unpaid = list.filter((i) => invoiceState(i) !== "pagata");
  const total = unpaid.reduce((s, i) => s + Number(i.amount), 0);
  const today = new Date().toISOString().slice(0, 10);
  const dues = unpaid.map((i) => i.due_on).filter(Boolean).sort() as string[];
  const next = dues.find((x) => x >= today) ?? dues[0];

  async function download(invoice: Invoice) {
    if (!invoice.file_path || downloading) return;
    setDownloadError("");
    setDownloading(true);
    try {
      const url = await downloadUrl("glowup-documenti", invoice.file_path);
      if (!url) throw new Error("PDF non disponibile");
      window.location.assign(url);
    } catch {
      setDownloadError(`Non riusciamo a scaricare il PDF della fattura n. ${invoice.number}. Riprova.`);
    } finally {
      setDownloading(false);
    }
  }

  return (
    <SubPage title="Fatture e pagamenti">
      <div className="mb-4 flex items-end justify-between rounded-3xl bg-viola p-5 text-white">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-white/70">Da pagare</p>
          <p className="font-display text-3xl">{euro(total)}</p>
        </div>
        {next && (
          <div className="text-right">
            <p className="text-sm text-white/70">Prossima scadenza</p>
            <p className="font-semibold">{d(next)}</p>
          </div>
        )}
      </div>
      {!open && <ErrorText>{downloadError}</ErrorText>}
      {loading ? <Spinner /> : error ? <ErrorText>{error}</ErrorText> : !list.length ? (
        <EmptyState title="Nessuna fattura" />
      ) : (
        <div className="space-y-3">
          {list.map((i) => {
            const st = invoiceState(i);
            return (
              <Card key={i.id} className="space-y-2 p-4">
                <button type="button" onClick={() => { setDownloadError(""); setOpen(i); }} className="flex w-full items-center gap-3 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-viola">Fattura n. {i.number}</span>
                    <span className="block text-sm text-violetto">{d(i.issued_on)}</span>
                  </span>
                  <span className="font-semibold text-viola">{euro(i.amount)}</span>
                  <span className={cn("rounded-full px-3 py-1 text-xs font-semibold", invoiceBadge[st])}>{invoiceLabel[st]}</span>
                </button>
                {i.file_path && <Button size="sm" variant="outline" aria-label={`Scarica PDF fattura n. ${i.number}`} disabled={downloading} onClick={() => download(i)}>
                  <Download /> Scarica PDF
                </Button>}
              </Card>
            );
          })}
          <p className="pt-2 text-center text-xs text-violetto">Il pagamento non avviene nell'app: paga con i canali abituali.</p>
        </div>
      )}

      <Modal open={!!open} onClose={() => setOpen(null)}>
        {open && (
          <>
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="font-sans text-xl font-semibold">Fattura n. {open.number}</h2>
                <p className="text-violetto">{d(open.issued_on)} · {euro(open.amount)}{open.due_on ? ` · scade il ${d(open.due_on)}` : ""}</p>
              </div>
              <span className={cn("rounded-full px-3 py-1 text-sm font-semibold", invoiceBadge[invoiceState(open)])}>{invoiceLabel[invoiceState(open)]}</span>
            </div>
            <ErrorText>{downloadError}</ErrorText>
            {open.file_path ? (
              <Button variant="accent" size="lg" className="w-full" disabled={downloading} onClick={() => download(open)}><Download /> Scarica la fattura</Button>
            ) : (
              <p className="text-center text-sm text-violetto">Il PDF non è ancora disponibile.</p>
            )}
          </>
        )}
      </Modal>
    </SubPage>
  );
}
