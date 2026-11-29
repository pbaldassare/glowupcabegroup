import { useEffect } from "react";
import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { BackButton } from "@/components/BackButton";
import { EmptyState, Spinner } from "@/components/common";
import { supabase } from "@/lib/supabase";
import { unwrap, useQuery } from "@/lib/useQuery";
import { cn, formatDate, formatTime } from "@/lib/utils";

type Notification = { id: string; title: string; body: string | null; link: string | null; read_at: string | null; created_at: string };

// Le notifiche nascono nel database con percorsi dell'app; i consigli non hanno una pagina singola
const target = (link: string | null) => (!link ? null : link.startsWith("/consigli/") ? "/consigli" : link);

/** Centro notifiche (campanello della Home). Aprendolo, tutte risultano lette. */
export function Notifications() {
  const q = useQuery(async () => unwrap(await supabase.from("notifications").select("id, title, body, link, read_at, created_at").order("created_at", { ascending: false }).limit(50)) as Notification[]);

  useEffect(() => {
    if (q.data?.some((n) => !n.read_at)) {
      supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null).then(() => {});
    }
  }, [q.data]);

  return (
    <>
      <div className="mb-6 flex items-center gap-4">
        <BackButton to="/" />
        <h1 className="font-sans text-2xl font-semibold">Notifiche</h1>
      </div>
      {q.loading ? <Spinner /> : !q.data?.length ? (
        <EmptyState title="Nessuna notifica" text="Ti avvisiamo qui quando c'è un lavoro da approvare, un messaggio o un appuntamento." />
      ) : (
        <Card className="divide-y divide-border">
          {q.data.map((n) => {
            const content = (
              <div className="flex gap-3 p-4">
                <span className={cn("mt-2 h-2.5 w-2.5 shrink-0 rounded-full", n.read_at ? "bg-transparent" : "bg-arancione")} />
                <div className="min-w-0 flex-1">
                  <p className={cn("text-viola", !n.read_at && "font-semibold")}>{n.title}</p>
                  {n.body && <p className="truncate text-sm text-violetto">{n.body}</p>}
                  <p className="mt-1 text-xs text-violetto">{formatDate(n.created_at, { day: "numeric", month: "short" })} · {formatTime(n.created_at)}</p>
                </div>
              </div>
            );
            const to = target(n.link);
            return to ? <Link key={n.id} to={to} className="block hover:bg-secondary/50">{content}</Link> : <div key={n.id}>{content}</div>;
          })}
        </Card>
      )}
    </>
  );
}
