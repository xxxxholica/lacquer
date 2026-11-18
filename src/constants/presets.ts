import type { RouteCategory } from "@/types/lacquer";

export const MAX_DISC_GROOVES = 12;
export const MAX_ROOT_GROOVES = 3;
export const MAX_NOTE_LENGTH = 140;
export const MAX_EDGE_NOTE_LENGTH = 60;

export interface EdgeCategoryOption {
  id: RouteCategory;
  label: string;
}

export const EDGE_CATEGORY_OPTIONS: EdgeCategoryOption[] = [
  {
    id: "structural",
    label: "構造的な繋がり",
  },
  {
    id: "serendipity",
    label: "感覚・偶然の出会い",
  },
];
