/** Round step (1, 2 or 5 × a power of ten) that cuts `span` into about `target` parts. */
export function niceStep(span: number, target = 4): number {
  const raw = span / target;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const f = raw / pow;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * pow;
}

/** Multiples of `step` from `lo` to `hi`, without the noise of repeated additions. */
export function ticksBetween(lo: number, hi: number, step: number): number[] {
  const out: number[] = [];
  for (let v = Math.ceil(lo / step - 1e-6) * step; v <= hi + step / 1e6; v += step) out.push(Number(v.toFixed(6)));
  return out;
}
