import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Modal } from "@/components/ui/modal";
import { Textarea } from "@/components/ui/textarea";
import { EmptyState, ErrorText, Spinner } from "@/components/common";
import { useAuth } from "@/lib/auth";
import { signedUrls, uploadFile } from "@/lib/files";
import { supabase } from "@/lib/supabase";
import { tipBucket, tipFields, type Tip, type TipStatus } from "@/lib/tips";
import { unwrap, useQuery } from "@/lib/useQuery";

type Row = Tip & { status: TipStatus; updated_at: string };
const statusLabel = { bozza: "Bozza", pubblicato: "Pubblicato", ritirato: "Ritirato" } as const;

export function AdminTips() {
  const { profile } = useAuth();
  const isAdmin = profile?.team_role === "amministratore";
  const [dialog, setDialog] = useState<{ tip?: Row } | null>(null);
  const [publish, setPublish] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const q = useQuery(async () => {
    const rows = unwrap(await supabase.from("tips").select(`${tipFields}, status, updated_at`).order("updated_at", { ascending: false })) as Row[];
    const images = await signedUrls(tipBucket, rows.flatMap((row) => row.image_path ? [row.image_path] : []));
    return { rows, images };
  });

  async function setStatus(tip: Row, status: TipStatus) {
    if (busy) return;
    if (status === "pubblicato" && (!tip.title.trim() || !tip.body?.trim() || !tip.image_path)) {
      setError("Aggiungi titolo, testo e immagine prima di pubblicare.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const row = status === "pubblicato" ? { status, publish_at: new Date().toISOString() } : { status };
      unwrap(await supabase.from("tips").update(row).eq("id", tip.id).eq("updated_at", tip.updated_at).select("id").single());
      setPublish(null);
      setNotice(status === "pubblicato" ? "Consiglio pubblicato nell’app." : "Consiglio ritirato.");
      q.reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Operazione non riuscita.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-4xl">Consigli</h1>
        {isAdmin && <Button variant="accent" onClick={() => { setError(""); setDialog({}); }}><Plus /> Nuovo consiglio</Button>}
      </header>
      {notice && <p role="status" className="mb-4 text-sm text-viola">{notice}</p>}
      {!publish && <ErrorText>{error}</ErrorText>}
      {q.loading ? <Spinner /> : q.error ? <ErrorText>{q.error}</ErrorText> : !q.data?.rows.length ? (
        <EmptyState title="Nessun consiglio" />
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {q.data.rows.map((tip) => {
            const image = tip.image_path && q.data?.images[tip.image_path];
            return (
              <Card key={tip.id} className="overflow-hidden">
                {image && <img alt="" src={image} className="aspect-video w-full object-cover" loading="lazy" />}
                <div className="space-y-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="break-words font-sans text-lg font-semibold text-viola">{tip.title}</h2>
                    <Badge variant={tip.status === "pubblicato" ? "success" : "outline"}>{statusLabel[tip.status]}</Badge>
                  </div>
                  {tip.body && <p className="line-clamp-3 whitespace-pre-wrap break-words text-sm text-violetto">{tip.body}</p>}
                  {isAdmin && (
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" variant="outline" onClick={() => setDialog({ tip })}>Modifica</Button>
                      {tip.status === "pubblicato" ? (
                        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setStatus(tip, "ritirato")}>Ritira</Button>
                      ) : (
                        <Button size="sm" variant="accent" disabled={busy} onClick={() => { setError(""); setPublish(tip); }}>Pubblica</Button>
                      )}
                    </div>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <Modal open={!!dialog} onClose={() => !busy && setDialog(null)}>
        {dialog && isAdmin && <TipForm tip={dialog.tip} image={dialog.tip?.image_path ? q.data?.images[dialog.tip.image_path] : undefined}
          busy={busy} setBusy={setBusy} onDone={() => {
            setDialog(null);
            setNotice(dialog.tip?.status === "pubblicato" ? "Modifiche pubblicate." : "Consiglio salvato.");
            q.reload();
          }} />}
      </Modal>
      <Modal open={!!publish} onClose={() => !busy && setPublish(null)}>
        {publish && isAdmin && (
          <div className="space-y-4">
            <h2 className="text-2xl">Pubblica consiglio</h2>
            <p className="text-violetto">“{publish.title}” sarà visibile nella sezione Consigli dell’app.</p>
            <ErrorText>{error}</ErrorText>
            <Button className="w-full" variant="accent" disabled={busy} onClick={() => setStatus(publish, "pubblicato")}>
              {busy ? "Pubblicazione…" : "Conferma pubblicazione"}
            </Button>
          </div>
        )}
      </Modal>
    </>
  );
}

function TipForm({ tip, image, busy, setBusy, onDone }: {
  tip?: Row; image?: string; busy: boolean; setBusy: (busy: boolean) => void; onDone: () => void;
}) {
  const [title, setTitle] = useState(tip?.title ?? "");
  const [body, setBody] = useState(tip?.body ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!title.trim() || !body.trim()) return setError("Compila titolo e testo.");
    if (file && (!file.type.startsWith("image/") || file.size > 10 * 1024 * 1024)) return setError("Scegli un’immagine fino a 10 MB.");
    setBusy(true);
    setError("");
    const id = tip?.id ?? crypto.randomUUID();
    try {
      const image_path = file ? await uploadFile(tipBucket, id, file) : tip?.image_path ?? null;
      const row = { title: title.trim(), body: body.trim(), image_path };
      if (tip) {
        unwrap(await supabase.from("tips").update(row).eq("id", id).eq("updated_at", tip.updated_at).select("id").single());
      } else {
        unwrap(await supabase.from("tips").insert({ id, ...row, status: "bozza", clients_only: true }));
      }
      onDone();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Salvataggio non riuscito.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={save}>
      <h2 className="text-2xl">{tip ? "Modifica consiglio" : "Nuovo consiglio"}</h2>
      <div className="space-y-1">
        <Label htmlFor="tip-title">Titolo</Label>
        <Input id="tip-title" value={title} required disabled={busy} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label htmlFor="tip-image">Immagine</Label>
        {image && <img src={image} alt="" className="mb-2 aspect-video w-full rounded-2xl object-cover" />}
        <Input id="tip-image" type="file" accept="image/*" disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <p className="text-xs text-violetto">Fino a 10 MB. L’immagine è necessaria per pubblicare.</p>
      </div>
      <div className="space-y-1">
        <Label htmlFor="tip-body">Testo</Label>
        <Textarea id="tip-body" rows={10} value={body} required disabled={busy} onChange={(e) => setBody(e.target.value)} />
      </div>
      <ErrorText>{error}</ErrorText>
      <Button type="submit" className="w-full" variant="accent" disabled={busy}>
        {busy ? "Salvataggio…" : tip?.status === "pubblicato" ? "Salva modifiche" : "Salva bozza"}
      </Button>
    </form>
  );
}
