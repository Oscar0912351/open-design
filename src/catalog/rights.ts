import type { CatalogElementRecord } from "./contract.js";

/**
 * Enforces v1 agent transfer policy:
 * - Unknown rights are never eligible for external model transfer.
 * - `allowModelTransfer` must be explicitly granted (never inferred from `internal-only`).
 * - Reusable elements must carry owned or licensed rights.
 */
export function isAllowedForAgent(record: CatalogElementRecord): boolean {
  if (!record.source.allowModelTransfer) {
    return false;
  }
  if (record.source.rights === "unknown") {
    return false;
  }
  if (
    record.usage === "reusable" &&
    record.source.rights !== "owned" &&
    record.source.rights !== "licensed"
  ) {
    return false;
  }
  return true;
}
