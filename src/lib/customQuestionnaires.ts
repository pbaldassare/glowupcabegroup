export type QuestionType = "yes_no" | "select";

export type CustomQuestion = {
  id: string;
  label: string;
  type: QuestionType;
  options?: string[];
};

export type QuestionnaireTemplate = {
  id: string;
  title: string;
  questions: CustomQuestion[];
  revision: number;
  updated_at: string;
};

export type QuestionnaireAssignment = {
  id: string;
  template_id: string;
  template_revision: number;
  company_id: string;
  title: string;
  questions: CustomQuestion[];
  answers: Record<string, string> | null;
  assigned_at: string;
  responded_at: string | null;
  companies?: { legal_name: string; trade_name: string | null } | null;
};

export function answerLabel(question: CustomQuestion, answer: string | undefined) {
  if (question.type !== "yes_no") return answer;
  return answer === "si" ? "Sì" : answer === "no" ? "No" : undefined;
}
