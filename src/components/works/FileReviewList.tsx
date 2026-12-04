import { Badge } from "@/components/ui/badge";
import { fileName } from "@/lib/files";
import { cn } from "@/lib/utils";
import { fileReviewOutcome, type Feedback } from "@/lib/works";

export function FileReviewList({ files, feedback, active, onSelect, reviewing }: {
  files: string[]; feedback: Feedback[]; active: string; onSelect: (file: string) => void; reviewing: boolean;
}) {
  return (
    <ol className="divide-y divide-border" aria-label="Riscontro per file">
      {files.map((path, index) => {
        const outcome = fileReviewOutcome(feedback, path);
        return (
          <li key={path}>
            <button type="button" onClick={() => onSelect(path)} aria-pressed={path === active}
              className={cn("flex w-full flex-wrap items-center justify-between gap-2 rounded-xl px-2 py-2 text-left text-sm hover:bg-secondary", path === active && "bg-secondary")}>
              <span className="min-w-0 flex-1 truncate font-medium text-viola" title={fileName(path)}>{index + 1}. {fileName(path)}</span>
              <Badge variant={outcome === "approvato" ? "success" : outcome === "modifiche" ? "lilla" : "outline"}>
                {outcome === "approvato" ? "Approvato" : outcome === "modifiche" ? "Modifiche" : reviewing ? "Da rivedere" : "Senza riscontro"}
              </Badge>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
