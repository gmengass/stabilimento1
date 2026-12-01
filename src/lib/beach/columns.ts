/**
 * The map grid column of a spot (ADR 0033): its position, or mirrored when the space is numbered
 * from the right, so position 1 sits in the last column.
 */
export function gridColumnOf(position: number, columns: number, fromRight: boolean): number {
  return fromRight ? columns - position + 1 : position;
}
