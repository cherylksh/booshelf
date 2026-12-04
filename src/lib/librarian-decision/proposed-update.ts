import { EDITABLE_FIELDS, type Catalogue, type EditableField } from "../catalogue/types";
import type { ProposedUpdate } from "./recommendation";

/**
 * True only when the update names an Item_ID that exists in the Catalogue and
 * a field in catalogue-core's EDITABLE_FIELDS. Anything else is discarded
 * before the Ask_Screen ever receives it.
 *
 * Requirement: 10.6
 */
export function isDisplayableProposedUpdate(
  cat: Catalogue,
  update: ProposedUpdate,
): update is ProposedUpdate & { field: EditableField } {
  const itemExists = cat.items.some((i) => i.itemId === update.itemId);
  return itemExists && (EDITABLE_FIELDS as readonly string[]).includes(update.field);
}
