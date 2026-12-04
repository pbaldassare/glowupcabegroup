export type TipStatus = "bozza" | "pubblicato" | "ritirato";

export type Tip = {
  id: string;
  title: string;
  body: string | null;
  image_path: string | null;
  category: string | null;
  read_minutes: number | null;
  points: string[];
  link: string | null;
};

export const tipBucket = "glowup-consigli";
export const tipFields = "id, title, body, image_path, category, read_minutes, points, link";
