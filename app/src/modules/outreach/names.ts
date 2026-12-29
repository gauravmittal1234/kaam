/**
 * What the candidate knows somebody by. Many replies come from an address with no name on it;
 * where one of their own emails went to that address by name, that is the name.
 */
export function knownName(
  address: string,
  given: string | null,
  emails: { toEmail: string; toName: string | null }[],
): string | null {
  if (given) return given;
  const same = address.trim().toLowerCase();
  return (
    emails.find((email) => email.toName && email.toEmail.trim().toLowerCase() === same)?.toName ??
    null
  );
}
