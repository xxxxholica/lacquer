export const PLACEHOLDER_YEAR = "----";

/**
 * Return a trimmed displayable release year, or an empty string when the
 * stored value is blank or the internal placeholder ("----").
 */
export function formatDisplayYear(year: string | null | undefined): string {
  if (typeof year !== "string") return "";
  const trimmed = year.trim();
  return trimmed && trimmed !== PLACEHOLDER_YEAR ? trimmed : "";
}
