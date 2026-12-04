/**
 * Accessible name of the Burn button for an evidence item. A cited card reads
 * "Burn and ask again, evidence E001". A compact row reads "Burn evidence E001".
 */
export function burnName(evidenceId: string): RegExp {
  return new RegExp(`^Burn (?:and ask again, )?evidence ${evidenceId}$`);
}
