// Copyright 2026 Andre Cipriani Bandarra
// SPDX-License-Identifier: Apache-2.0

import type { Clue, ItemRef } from './types.ts';

export const CATEGORY_NAMES: readonly string[] = [
  'Faces',
  'Houses',
  'Numbers',
  'Fruits',
  'Signs',
  'Letters',
];

export const ITEM_NAMES: readonly (readonly string[])[] = [
  ['Detective', 'Lady', 'Professor', 'Chef', 'Artist', 'Captain'],
  ['Red House', 'Blue House', 'Green House', 'Yellow House', 'Purple House', 'Brick Manor'],
  ['Number 1', 'Number 2', 'Number 3', 'Number 4', 'Number 5', 'Number 6'],
  ['Apple', 'Banana', 'Grapes', 'Cherry', 'Orange', 'Pear'],
  ['Stop Sign', 'Yield Sign', 'One-Way Sign', 'Caution Sign', 'Railroad Sign', 'No-Entry Sign'],
  ['Letter A', 'Letter B', 'Letter C', 'Letter D', 'Letter E', 'Letter F'],
];

export function itemName(ref: ItemRef): string {
  return ITEM_NAMES[ref.row]?.[ref.item] ?? `R${ref.row + 1}#${ref.item + 1}`;
}

export function describeClue(clue: Clue): string {
  switch (clue.type) {
    case 'same-col':
      return `${itemName(clue.a)} is in the same column as ${itemName(clue.b)}`;
    case 'not-same-col':
      return `${itemName(clue.a)} is NOT in the same column as ${itemName(clue.b)}`;
    case 'next-to':
      return `${itemName(clue.a)} is next to ${itemName(clue.b)}`;
    case 'not-next-to':
      return `${itemName(clue.a)} is NOT next to ${itemName(clue.b)}`;
    case 'left-of':
      return `${itemName(clue.a)} is somewhere to the left of ${itemName(clue.b)}`;
    case 'immediately-left':
      return `${itemName(clue.a)} is immediately left of ${itemName(clue.b)}`;
    case 'between':
      return `${itemName(clue.middle)} is immediately between ${itemName(clue.a)} and ${itemName(clue.b)}`;
  }
}

export function findItemColumn(
  solution: readonly (readonly number[])[],
  ref: ItemRef,
): number {
  const row = solution[ref.row];
  if (!row) return -1;
  return row.indexOf(ref.item);
}

export function clueHoldsForSolution(
  clue: Clue,
  solution: readonly (readonly number[])[],
): boolean {
  const colA = findItemColumn(solution, clue.a);
  const colB = findItemColumn(solution, clue.b);
  if (colA < 0 || colB < 0) return false;

  switch (clue.type) {
    case 'same-col':
      return colA === colB;
    case 'not-same-col':
      return colA !== colB;
    case 'next-to':
      return Math.abs(colA - colB) === 1;
    case 'not-next-to':
      return Math.abs(colA - colB) !== 1;
    case 'left-of':
      return colA < colB;
    case 'immediately-left':
      return colA + 1 === colB;
    case 'between': {
      const colM = findItemColumn(solution, clue.middle);
      if (colM < 0) return false;
      return (
        (colA === colM - 1 && colB === colM + 1) ||
        (colB === colM - 1 && colA === colM + 1)
      );
    }
  }
}
