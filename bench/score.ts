/** The fewest words to add, drop or change to turn `heard` into `said`. */
export function wordErrors(said: string[], heard: string[]) {
  let row = [0, ...heard.map((_, index) => index + 1)];
  for (const [index, word] of said.entries()) {
    const next = [index + 1];
    for (const [column, other] of heard.entries()) {
      next.push(Math.min(row[column + 1] + 1, next[column] + 1, row[column] + (word === other ? 0 : 1)));
    }
    row = next;
  }
  return row[heard.length];
}

/** The value that this share of the values does not exceed. */
export function percentile(values: number[], share: number) {
  return values.toSorted((a, b) => a - b)[Math.ceil(values.length * share) - 1];
}
