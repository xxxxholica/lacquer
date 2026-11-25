const SKIP_WINDOW_MS = 3000;

let activeQrUsername: string | null = null;
let skippedUsername: string | null = null;
let skippedAt = 0;

/** Track while the QR view for `username` is mounted so Back/CD/EJECT skips intro dwell. */
export function setActiveQrUsername(username: string | null): void {
  activeQrUsername = username ? username.toLowerCase() : null;
}

/** Mark the next DiscWorkspace mount for `username` to skip the intro loading dwell. */
export function markSkipDiscIntro(username: string): void {
  skippedUsername = username.toLowerCase();
  skippedAt = Date.now();
}

/** Clear pending skip markers (e.g. when entering the home gallery). */
export function clearSkipDiscIntro(): void {
  activeQrUsername = null;
  skippedUsername = null;
  skippedAt = 0;
}

/** Consume the skip marker if it matches `username` (either currently leaving its QR view or within window). */
export function consumeSkipDiscIntro(username: string): boolean {
  const lower = username.toLowerCase();
  if (activeQrUsername === lower) {
    activeQrUsername = null;
    skippedUsername = null;
    skippedAt = 0;
    return true;
  }
  if (skippedUsername === lower && Date.now() - skippedAt <= SKIP_WINDOW_MS) {
    skippedUsername = null;
    skippedAt = 0;
    return true;
  }
  return false;
}
