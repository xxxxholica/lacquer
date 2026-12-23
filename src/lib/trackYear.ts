export const PLACEHOLDER_YEAR = "----";

export function formatDisplayYear(year: string | null | undefined): string {
  if (typeof year !== "string") return "";
  const trimmed = year.trim();
  return trimmed && trimmed !== PLACEHOLDER_YEAR ? trimmed : "";
}
