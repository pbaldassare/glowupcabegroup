import { useParams } from "react-router-dom";
import { PageHeader } from "@/app/AppLayout";
import { Card } from "@/components/ui/card";
import { EmptyState, ErrorText, Spinner } from "@/components/common";
import { signedUrls } from "@/lib/files";
import { supabase } from "@/lib/supabase";
import { tipBucket, tipFields, type Tip } from "@/lib/tips";
import { unwrap, useQuery } from "@/lib/useQuery";
import { SubPage } from "@/app/pages/space/SubPage";

export function Tips() {
  const q = useQuery(async () => {
    const tips = unwrap(await supabase.from("tips").select(tipFields).eq("status", "pubblicato").order("publish_at", { ascending: false })) as Tip[];
    const images = await signedUrls(tipBucket, tips.flatMap((tip) => tip.image_path ? [tip.image_path] : []));
    return { tips, images };
  });

  return (
    <>
      <PageHeader title="Consigli" />
      {q.loading ? <Spinner /> : q.error ? <ErrorText>{q.error}</ErrorText> : !q.data?.tips.length ? (
        <EmptyState title="Ancora nessun consiglio" text="Presto qui idee pratiche per la tua comunicazione." />
      ) : (
        <div className="space-y-4">
          {q.data.tips.map((tip) => <TipArticle key={tip.id} tip={tip} image={tip.image_path ? q.data?.images[tip.image_path] : undefined} />)}
        </div>
      )}
    </>
  );
}

export function TipDetails() {
  const { id } = useParams();
  const q = useQuery(async () => {
    const tip = unwrap(await supabase.from("tips").select(tipFields).eq("id", id!).eq("status", "pubblicato").maybeSingle()) as Tip | null;
    const image = tip?.image_path ? (await signedUrls(tipBucket, [tip.image_path]))[tip.image_path] : undefined;
    return { tip, image };
  }, [id]);

  return (
    <SubPage title={q.data?.tip?.title ?? "Consiglio"} back="/consigli">
      {q.loading ? <Spinner /> : q.error ? <ErrorText>{q.error}</ErrorText> : q.data?.tip ? (
        <TipArticle tip={q.data.tip} image={q.data.image} hideTitle />
      ) : <EmptyState title="Consiglio non disponibile" />}
    </SubPage>
  );
}

function TipArticle({ tip, image, hideTitle = false }: { tip: Tip; image?: string; hideTitle?: boolean }) {
  const meta = [tip.category, tip.read_minutes && `${tip.read_minutes} min`].filter(Boolean).join(" · ");
  return (
    <Card className="overflow-hidden">
      {image && <img src={image} alt="" className="aspect-video w-full object-cover" loading="lazy" />}
      <article className="space-y-3 p-5">
        {meta && <p className="eyebrow">{meta}</p>}
        {!hideTitle && <h2 className="break-words font-sans text-lg font-semibold">{tip.title}</h2>}
        {tip.body && <p className="whitespace-pre-wrap break-words text-sm">{tip.body}</p>}
        {tip.points.length > 0 && (
          <ol className="space-y-2">
            {tip.points.map((point, i) => (
              <li key={i} className="flex gap-3 text-sm">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-arancione text-xs font-semibold text-viola">{i + 1}</span>
                {point}
              </li>
            ))}
          </ol>
        )}
        {tip.link && <a href={tip.link} target="_blank" rel="noreferrer" className="inline-block text-sm font-semibold text-viola underline">Approfondisci</a>}
      </article>
    </Card>
  );
}
