/**
 * Server-only founder identity check.
 * Compares the Supabase-verified user email against `process.env.FOUNDER_EMAIL`
 * (ignoring unset or `.env.example` placeholder values).
 */
export function isFounderEmail(email: string | null | undefined): boolean {
  const configured = process.env.FOUNDER_EMAIL?.trim().toLowerCase();
  if (
    !configured ||
    !configured.includes("@") ||
    configured === "founder@example.com" ||
    !email
  ) {
    return false;
  }
  return email.trim().toLowerCase() === configured;
}
