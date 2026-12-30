/** Elle girilen sayıyı okur: 1.250,50 · 1250.50 · 100.000 (noktalar üçerli ise binlik ayırıcıdır). */
export function parseNum(s: string): number {
  const v = s.replace(/\s/g, '')
  if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(v)) return Number(v.replace(/\./g, ''))
  if (v.includes(',')) return Number((v.lastIndexOf(',') > v.lastIndexOf('.') ? v.replace(/\./g, '').replace(',', '.') : v.replace(/,/g, '')) || NaN)
  return v ? Number(v) : NaN
}
/** Giriş alanına yazılacak biçim: ondalık virgülle, böylece 1,085 binlik sanılmaz. */
export const numText = (n: number | string | undefined) => (n === undefined ? '' : String(n).replace('.', ','))
