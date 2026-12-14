/** A customer as a person first: "Musa Bello", with their business ("Bello Stores") shown smaller under or beside it. */
type Named = { name: string; first_name?: string | null; last_name?: string | null; business_name?: string | null };

/** The person's name; the business name only when no person is recorded. */
export function personName(c: Named): string {
  return `${c.first_name ?? ""} ${c.last_name ?? ""}`.trim() || c.name;
}

/** The business name, when there is one beside the person's name. */
export function businessName(c: Named): string | null {
  const b = c.business_name?.trim();
  return b && b !== personName(c) ? b : null;
}
