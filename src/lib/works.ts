import { MAX_MB, uploadFile } from "./files";
import { supabase } from "./supabase";
import type { WorkStatus } from "./types";

export type Pin = { file: string; x: number; y: number; text: string };
export type Version = { id: string; work_id: string; number: number; files: string[]; team_note: string | null; uploaded_by: string | null; sent_at: string | null; created_at: string };
export type ReviewOutcome = "approvato" | "modifiche";
export type Feedback = { id: string; version_id: string; outcome: ReviewOutcome; file_path: string | null; reviewed_from_project: string | null; comment: string | null; pins: Pin[]; author_id: string | null; created_at: string };
export type WorkRow = {
  id: string; title: string; kind: string | null; status: WorkStatus; client_note: string | null; created_at: string; sent_at: string | null;
  company_id: string; project_id: string | null; created_by: string | null;
  companies?: { legal_name: string; trade_name: string | null } | null;
  projects?: { title: string } | null;
  work_versions?: (Pick<Version, "id" | "number" | "files" | "sent_at"> & { feedback?: Pick<Feedback, "file_path" | "outcome">[] })[];
};

export const WORK_KINDS = ["Post", "Carosello", "Reel / video", "Foto", "Sito", "Stampa", "Pubblicità", "Branding", "Restituzione", "Altro"];

/** Ultima versione (eventualmente solo tra quelle inviate al cliente). */
export function latestVersion<T extends { number: number; sent_at: string | null }>(versions: T[] | undefined, onlySent = false): T | undefined {
  return [...(versions ?? [])].filter((v) => !onlySent || v.sent_at).sort((a, b) => b.number - a.number)[0];
}

/** Pubblica la versione e apre la revisione nella stessa transazione. */
export async function sendToClient(workId: string, versionId: string) {
  const { error } = await supabase.rpc("publish_work_version", { work_uuid: workId, version_uuid: versionId });
  if (error) throw new Error(error.message);
}

export async function uploadWorkFiles(companyId: string, workId: string, files: File[]) {
  const tooLarge = files.find((file) => file.size > MAX_MB * 1024 * 1024);
  if (tooLarge) throw new Error(`"${tooLarge.name}" supera ${MAX_MB} MB`);

  const paths: string[] = [];
  for (let i = 0; i < files.length; i += 3) {
    const results = await Promise.allSettled(files.slice(i, i + 3).map((file) =>
      uploadFile("glowup-lavori", `${companyId}/${workId}`, file),
    ));
    const failure = results.find((result) => result.status === "rejected");
    for (const result of results) {
      if (result.status === "fulfilled") paths.push(result.value);
    }
    if (failure) {
      if (paths.length) await supabase.storage.from("glowup-lavori").remove(paths).catch(() => null);
      throw failure.reason;
    }
  }
  return paths;
}

export function canReviewVersion(work: Pick<WorkRow, "status">, feedback: Pick<Feedback, "file_path">[]) {
  return (work.status === "da_approvare" || work.status === "in_modifica") && !feedback.some((item) => !item.file_path);
}

export function fileReviewOutcome(feedback: Pick<Feedback, "file_path" | "outcome">[], path: string): ReviewOutcome | undefined {
  if (feedback.some((item) => !item.file_path && item.outcome === "approvato")) return "approvato";
  return feedback.find((item) => item.file_path === path)?.outcome;
}

export const companyName = (c?: { legal_name: string; trade_name: string | null } | null) => c?.trade_name ?? c?.legal_name ?? "";
