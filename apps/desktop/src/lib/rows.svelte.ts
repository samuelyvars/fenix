/** A long table: its first rows, and all of them on demand. */
export class Rows<T> {
  all = $state(false);
  constructor(
    private list: () => T[],
    readonly limit = 10,
  ) {}
  get shown(): T[] {
    const l = this.list();
    return this.all ? l : l.slice(0, this.limit);
  }
  get total(): number {
    return this.list().length;
  }
}
