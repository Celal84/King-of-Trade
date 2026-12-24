import { cached, workerUrl } from '../adapters/http'
import { scanRows } from '../adapters/ScannerAdapter'
import type { Disclosure } from './company'

export type Tone = 'good' | 'bad' | 'info'
export interface KapCard { index: number; at: number; tag: string; title: string; text: string; points: [string, string][]; meaning: string; tone: Tone }
interface Kind { re: RegExp; tier: 0 | 1 | 2; tag: string; meaning: string; tone?: Tone; once?: boolean; fields?: [string, string][] }

// Bildirim türleri: önem (2 önemli, 1 yer kalırsa, 0 gösterilmez), sade ad ve "bu ne demek?" açıklaması
const KINDS: Kind[] = [
  { re: /^(Şirket Genel Bilgi|Sorumluluk Beyanı|Faaliyet Raporu|Finansal Takvim|Katılım Finansı|.*Sürdürülebilirlik|Kurumsal Yönetim (Bilgi|Uyum)|Esas Sözleşme$|.*İhraç Belgesi|İzahname|Bağımsız Denetim)/, tier: 0, tag: '', meaning: '' },
  { re: /^Finansal Rapor/, tier: 2, once: true, tag: 'Bilanço', meaning: 'Şirket çeyrek sonuçlarını açıkladı. Tek çeyrek yanıltabilir; satış ve kârın birkaç çeyrektir hangi yöne gittiğine de bakın.' },
  { re: /Kar Payı|Kâr Payı/, tier: 2, once: true, tag: 'Temettü', tone: 'info', meaning: 'Temettü hak kullanım tarihinde hisse fiyatı dağıtılan tutar kadar düşerek açılır. Paranın hesabınıza geçmesi için o tarihten önce hisseye sahip olmanız gerekir.' },
  { re: /Sermaye Artırımı|Sermaye Azaltımı/, tier: 2, once: true, tag: 'Sermaye artırımı', meaning: 'Bedelsizde adediniz artar, fiyat aynı oranda düşer; toplam değeriniz değişmez. Bedellide ise katılmak için ödeme yapmanız gerekir, katılmazsanız payınız küçülür. Tahsislide yeni hisse belirli bir yatırımcıya satılır, sizin payınız bir miktar küçülür.' },
  { re: /Geri Alın|Geri Alım/, tier: 2, once: true, tag: 'Geri alım', tone: 'good', meaning: 'Şirket borsadan kendi hissesini alıyor. Genellikle yönetimin fiyatı düşük bulduğunun işareti sayılır; ancak tek başına yükseliş garantisi değildir.' },
  { re: /Yeni İş İlişkisi|İhale/, tier: 2, tag: 'Yeni iş', tone: 'good', meaning: 'Şirket yeni bir iş aldı veya bir ihale sürecinde. Tutarı şirketin yıllık satışlarıyla kıyaslayın: oran büyükse etkisi de büyük olabilir. Gelir işin süresine yayılır.',
    fields: [['NameSurnameOrCompanyTitleOfCustomer', 'Karşı taraf'], ['ShareOfCustomerOrSupplierInNetSales', 'Satışlardaki payı'], ['ExpectedStartingDate', 'Başlangıç'], ['ImpactOfNewBusinessRelation', 'Beklenen etki']] },
  { re: /Durdurulması|İmkansız Hale/, tier: 2, tag: 'Üretim duruşu', tone: 'bad', meaning: 'Faaliyetin bir bölümü durdu. Planlı bakım veya izin ise olağandır; plansızsa satışları etkileyebilir. Nedenine ve süresine bakın.',
    fields: [['ReasonOfSuspension', 'Neden'], ['InformationAboutOperations', 'Duran faaliyet'], ['Period', 'Süre'], ['EffectOf', 'Etki']] },
  { re: /Finansal Duran Varlık Edinimi/, tier: 2, tag: 'İştirak / şirket alımı', meaning: 'Şirket başka bir şirketten pay alıyor veya yeni bir şirket kuruyor. Alım tutarının büyüklüğü ve nasıl ödeneceği (nakit, borç, hisse) önemlidir.',
    fields: [['TitleOfNoncurrentFinancialAsset', 'Alınan şirket'], ['TotalPurchasingValue', 'Tutar'], ['RatioOfNewSharesAcquired', 'Alınan pay'], ['TitleNameSurnameOfCounterParty', 'Satan'], ['EffectsOnCompanyOperations', 'Beklenen etki']] },
  { re: /Finansal Duran Varlık Satışı/, tier: 2, tag: 'Şirket satışı', meaning: 'Şirket elindeki bir iştiraki veya payı satıyor. Kasaya nakit girer; satılan işin kârı ise artık bilançoya yansımaz.',
    fields: [['TitleOfNoncurrentFinancialAsset', 'Satılan şirket'], ['TotalSal', 'Tutar'], ['TitleNameSurnameOfCounterParty', 'Alıcı'], ['EffectsOnCompanyOperations', 'Beklenen etki']] },
  { re: /Maddi Duran Varlık/, tier: 2, tag: 'Varlık alım/satımı', meaning: 'Arsa, bina veya makine gibi bir varlık alınıyor ya da satılıyor. Satışlarda bir defalık kâr oluşabilir.', fields: [['Total', 'Tutar'], ['Effects', 'Beklenen etki']] },
  { re: /Birleşme|Bölünme|Pay Alım Teklifi|Ortaklıktan Çıkarma/, tier: 2, once: true, tag: 'Birleşme / teklif', meaning: 'Ortaklık yapısını değiştiren bir işlem. Değişim oranı veya teklif fiyatı doğrudan sizi ilgilendirir; bildirimin tamamını okuyun.' },
  { re: /Pay Alım Satım|Toptan Alış Satış|Pay Sahipliği/, tier: 2, once: true, tag: 'Ortak işlemi', meaning: 'Büyük bir ortak veya yönetici hisse aldı ya da sattı. Alım güven işareti sayılır; satış ise piyasada dolaşan hisseyi artırıp fiyatı baskılayabilir.' },
  { re: /Geleceğe Dönük/, tier: 2, once: true, tag: 'Beklentiler', meaning: 'Şirket yıl sonu hedeflerini paylaştı veya güncelledi. Yukarı güncelleme olumlu, aşağı güncelleme olumsuz okunur; rakamlar çoğunlukla ekteki sunumdadır.' },
  { re: /Dava|Ceza|Konkordato|İflas/, tier: 2, tag: 'Hukuki süreç', tone: 'bad', meaning: 'Şirketi ilgilendiren hukuki bir gelişme. Olası tutarı şirketin kârıyla kıyaslayın; süreçler uzun sürebilir.' },
  { re: /Kredi Derecelendirmesi/, tier: 1, once: true, tag: 'Kredi notu', meaning: 'Şirketin borç ödeme gücüne verilen not. Yükselmesi borçlanmayı ucuzlatır, düşmesi pahalılaştırır; aynı kalması yeni bir haber değildir.' },
  { re: /Genel Kurul/, tier: 1, once: true, tag: 'Genel kurul', meaning: 'Ortaklar toplantısı. Temettü, sermaye artırımı ve yönetim seçimi burada karara bağlanır.' },
  { re: /İhraç Tavanı|Borçlanma|Pay Dışında/, tier: 1, once: true, tag: 'Borçlanma', meaning: 'Şirket tahvil veya bono çıkararak borçlanıyor ya da bunun için izin alıyor. Olağan bir finansman yoludur; hisse adediniz değişmez.' },
  { re: /Kayıtlı Sermaye Tavanı|Esas Sözleşme/, tier: 1, once: true, tag: 'Sözleşme değişikliği', meaning: 'Şirket ana sözleşmesini veya sermaye üst sınırını değiştiriyor. İleride sermaye artırımına zemin hazırlayabilir, tek başına artırım değildir.' },
  { re: /Kurumsal Yönetim İlkelerine/, tier: 1, once: true, tag: 'Yönetim notu', meaning: 'Şirketin yönetim ve şeffaflık notu. Fiyata etkisi genellikle sınırlıdır.' },
]
const TOPICS: [RegExp, string, Tone, string][] = [
  [/sunum|bülten|web sitesi|toplantı duyurusu|telekonferans/i, '', 'info', ''],
  [/soruştur|rekabet|dava|ceza|konkordato|iflas/i, 'Hukuki süreç', 'bad', 'Şirketi ilgilendiren hukuki veya idari bir süreç var. Soruşturma açılması ceza verildiği anlamına gelmez; sonuç aylar sürebilir.'],
  [/trafik|yolcu|üretim (adet|sonuç|verileri)|satış (adet|sonuç|verileri)/i, 'Faaliyet verisi', 'info', 'Şirketin dönemlik faaliyet rakamları. Geçen yılın aynı dönemiyle kıyaslayın; bilançodan önce gidişat hakkında fikir verir.'],
  [/finansal (sonuç|tablo)|bilanço|çeyrek/i, 'Bilanço', 'info', 'Çeyrek sonuçlarına ilişkin açıklama. Ayrıntılı rakamlar çoğunlukla ekteki sunumdadır.'],
  [/temettü|kar payı|kâr payı/i, 'Temettü', 'info', 'Temettüyle ilgili bir gelişme. Tutar ve tarih kesinleşmeden hesap yapmayın.'],
  [/geri al/i, 'Geri alım', 'good', 'Şirket kendi hissesini alıyor veya bunun için karar aldı.'],
  [/kredi/i, 'Borçlanma', 'info', 'Şirket kredi aldı veya bir kredi anlaşması yaptı. Kaynak çeşitlenir ama faiz gideri de artar.'],
  [/sözleşme|ihale|sipariş|anlaşma|proje/i, 'Anlaşma / proje', 'info', 'Yeni bir anlaşma, sipariş ya da proje. Şirketin burada satıcı mı (gelir) alıcı mı (gider, yatırım) olduğuna bakın.'],
  [/satın al|birleş|devral|ortaklık|iştirak|bağlı ortak|hisse devri/i, 'Ortaklık', 'info', 'Şirketin ortaklık veya iştirak yapısında bir gelişme.'],
  [/yatırım(?!cı)|kapasite|tesis|fabrika|teşvik/i, 'Yatırım', 'info', 'Yeni yatırım ileride büyüme getirebilir; kısa vadede ise nakit çıkışı veya borç demektir.'],
  [/sermaye/i, 'Sermaye', 'info', 'Sermaye yapısıyla ilgili bir gelişme.'],
  [/genel müdür|yönetim kurulu|istifa|atama|görev/i, 'Yönetim', 'info', 'Yönetimde değişiklik. Üst düzey ayrılıklarda nedenine dikkat edin.'],
]
interface Read { d: Disclosure; tier: number; tag: string; tone: Tone; meaning: string; once: boolean; fields?: [string, string][]; report?: boolean }

function read(d: Disclosure): Read {
  const k = KINDS.find((x) => x.re.test(d.subject))
  if (k) return { d, tier: k.tier, tag: k.tag, tone: k.tone ?? 'info', meaning: k.meaning, once: !!k.once, fields: k.fields, report: /^Finansal Rapor/.test(d.subject) }
  const t = TOPICS.find(([re]) => re.test(d.summary))
  if (t && !t[1]) return { d, tier: 0, tag: '', tone: 'info', meaning: '', once: false }
  return t ? { d, tier: 2, tag: t[1], tone: t[2], meaning: t[3], once: t[1] === 'Bilanço' || t[1] === 'Faaliyet verisi' || t[1] === 'Geri alım' } : { d, tier: 1, tag: 'Açıklama', tone: 'info', meaning: 'Şirketin genel bir açıklaması. Ayrıntısı bildirimin kendisindedir.', once: false }
}

/** Şirketin en yeni üç önemli bildirimi; önemli bildirim üçten azsa daha düşük önemdekilerle tamamlanır. */
export function pickImportant(list: Disclosure[], n = 3): Read[] {
  const seen = new Set<string>()
  const cards = list.filter((d) => d.own).sort((a, b) => b.at - a.at).map(read)
  // Aynı günlerde hem duyuru hem mali tablo varsa rakamları gösterebilen mali tablo kartı kalır
  const reports = cards.filter((r) => r.report).map((r) => r.d.at)
  const all = cards.filter((r) => {
    if (!r.tier || (r.tag === 'Bilanço' && !r.report && reports.some((t) => Math.abs(t - r.d.at) < 4 * 86_400_000))) return false
    // Aynı konunun tekrarları (güncellemeler, günlük geri alımlar) tek kart olur
    const key = r.once ? r.tag : r.d.index + ''
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
  const top = all.filter((r) => r.tier === 2).slice(0, n)
  return [...top, ...all.filter((r) => r.tier === 1).slice(0, n - top.length)].sort((a, b) => b.d.at - a.d.at)
}

/** KAP sayfasına gömülü bildirim gövdesini (HTML) çıkarır. */
export function bodyOf(page: string): string {
  const all = [...page.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => JSON.parse(`"${m[1]}"`) as string).join('')
  const ref = all.match(/"disclosureBody":\["\$([0-9a-f]+)"/)?.[1]
  const at = ref && new RegExp(`(?:^|[\\n>\\]}])${ref}:T([0-9a-f]+),`).exec(all)
  if (!at) return ''
  // Uzunluk bayt cinsindendir
  const from = at.index + at[0].length
  const size = parseInt(at[1], 16)
  return new TextDecoder().decode(new TextEncoder().encode(all.slice(from, from + size)).slice(0, size))
}
const tidy = (s: string) => s.replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim()

interface Fields { text: string; get: (name: string) => string; label: (re: RegExp) => string; table: string[][] }
export function fieldsOf(html: string): Fields {
  const doc = new DOMParser().parseFromString(html.replace(/<\/(p|div|li)>|<br\s*\/?>/gi, '$&\n'), 'text/html')
  const named: [string, string][] = []
  const table: string[][] = []
  doc.querySelectorAll('tr').forEach((tr) => {
    const name = tr.querySelector(':scope > td > .taxonomy-field-name')?.textContent?.split('|')[0].trim()
    if (name) {
      const v = tr.querySelector(':scope > td.content-tr')
      if (v) named.push([name, tidy(v.textContent ?? '')])
    } else if (!tr.querySelector('table')) table.push([...tr.children].map((c) => tidy(c.textContent ?? '')).filter(Boolean))
  })
  const get = (name: string) => named.find(([k, v]) => k.includes(name) && v && v !== '-')?.[1].replace(/\s*\((?:[A-Za-z ]+)\)$/, '') ?? ''
  const extra = table.findIndex((r) => r[0] === 'Ek Açıklamalar')
  return {
    text: get('ExplanationTextBlock') || (extra >= 0 ? table[extra + 1]?.join('\n') ?? '' : ''), get, table,
    label: (re) => table.find((r) => r.length === 2 && re.test(r[0]))?.[1] ?? '',
  }
}

/** 1.281.101.744 → 1,28 milyar */
export const shortNumbers = (s: string) => s.replace(/\d{1,3}(?:\.\d{3}){2,}(?:,\d+)?/g, (m) => {
  const v = +m.replace(/\./g, '').replace(',', '.')
  const [d, u] = v >= 1e12 ? [1e12, 'trilyon'] : v >= 1e9 ? [1e9, 'milyar'] : [1e6, 'milyon']
  return `${(v / d).toLocaleString('tr-TR', { maximumFractionDigits: 2 })} ${u}`
})
const SKIP = /İngilizce|saygıyla|saygılarımız|beyan ederiz|Türkçe açıklama|duyurulur|bilgilerine sunar|kamuya açıklanacaktır|düzeltme metni|^İlgi\s?:|bilgisine sunul|^Özet bilgi|^ÖZEL DURUM/i
// "Yönetim Kurulumuzun 13.10.2026 tarihli kararı doğrultusunda;" gibi girişler özeti uzatır
const LEAD = /^(Şirketimiz(in)?|Bankamız(ın)?|Ortaklığımız(ın)?)?\s*Yönetim Kurulu(muz)?(nun|un|'nun)?\s+[\d./]+\s+(\S+\s+){0,5}?(kararı(nda|yla)?|toplantısında)(\s+(ve \d+ sayılı kararı )?(ile|doğrultusunda|uyarınca|kapsamında|çerçevesinde))?\s*[;,:]\s*/i
const ABBR = /(A\.Ş|T\.A\.Ş|A\.O|Ltd|Şti|San|Tic|Ve Tic|Sn|vb|vs|No|Inc|Corp|Co|Dr|Av|Prof|md|Mad|[0-9]|\b[A-ZÇĞİÖŞÜ])$/
/** Resmî metinden kalıp cümleleri atıp ilk iki anlamlı cümleyi bırakır. */
export function gist(text: string, max = 340): string {
  const parts: string[] = []
  // Noktalı virgülle biten satırın devamı sonraki satırdadır
  for (const line of text.replace(/([;:,])\s*\n\s*(?:[-•–]\s*)?/g, '$1 ').replace(/\.\?(?=[a-zçğıöşü])/g, ".'").split('\n')) {
    let buf = ''
    for (const piece of line.split(/(?<=[.!?])\s+/)) {
      buf = buf ? `${buf} ${piece}` : piece
      if (ABBR.test(buf.replace(/\.$/, '')) && /\.$/.test(buf)) continue
      parts.push(buf)
      buf = ''
    }
    if (buf) parts.push(buf)
  }
  const good = parts.map((p) => p.replace(/\s*\([^)]*\)/g, '').trim()).filter((p) => p.length > 25 && !SKIP.test(p))
  let out = ''
  if (good[0]) good[0] = good[0].replace(LEAD, '').replace(/^./, (c) => c.toLocaleUpperCase('tr'))
  for (const p of good.slice(0, 2)) if (!out || out.length + p.length < max) out += (out ? ' ' : '') + p
  out = shortNumbers(out)
  return out.length > max ? `${out.slice(0, out.lastIndexOf(' ', max))}…` : out
}
const words = (v: number) => shortNumbers(Math.round(v).toLocaleString('tr-TR'))
const caps = (s: string) => (s === s.toLocaleUpperCase('tr') ? s.toLocaleLowerCase('tr').replace(/(^|\s)(\S)/g, (_, a: string, b: string) => a + b.toLocaleUpperCase('tr')) : s)
const pct = (v: number) => `${v >= 0 ? '+' : '−'}%${Math.abs(v).toLocaleString('tr-TR', { maximumFractionDigits: 0 })}`

const REPORT = ['net_income_fq', 'net_income_yoy_growth_fq', 'total_revenue_fq', 'total_revenue_yoy_growth_fq', 'earnings_release_date', 'fundamental_currency_code']
async function reportCard(r: Read, code: string): Promise<Partial<KapCard>> {
  const row = (await scanRows('turkey', { symbols: { tickers: [`BIST:${code}`] } }, REPORT))[`BIST:${code}`]
  const [net, netG, rev, revG, at] = (row ?? []).map((v) => (typeof v === 'number' && isFinite(v) ? v : undefined))
  // Rakamlar başka bir çeyreğe aitse karta yazılmaz
  if (net === undefined || !at || Math.abs(at * 1000 - r.d.at) > 5 * 86_400_000) return { text: 'Yeni dönem mali tabloları yayımlandı. Rakamlar için Analiz sekmesindeki mali tablolara bakın.' }
  const cur = row[5] === 'TRY' ? '₺' : String(row[5] ?? '')
  const dir = netG === undefined ? '' : net < 0 ? '' : `, geçen yılın aynı çeyreğine göre ${Math.abs(netG) < 3 ? 'neredeyse aynı' : `${pct(netG).slice(1)} ${netG > 0 ? 'artış' : 'düşüş'}`}`
  return {
    text: `Son çeyrekte ${words(Math.abs(net))} ${cur} net ${net < 0 ? 'zarar' : 'kâr'} açıklandı${dir}.`,
    points: [...(rev !== undefined ? [['Satışlar', `${words(rev)} ${cur}`] as [string, string]] : []), ...(revG !== undefined ? [['Satış değişimi (yıllık)', pct(revG)] as [string, string]] : []), ...(netG !== undefined && net > 0 ? [['Kâr değişimi (yıllık)', pct(netG)] as [string, string]] : [])],
    tone: net < 0 || (netG ?? 0) < -10 ? 'bad' : (netG ?? 0) > 10 ? 'good' : 'info',
  }
}
function dividendCard(f: Fields, code: string): Partial<KapCard> {
  const pay = f.table.find((r) => r.length >= 7 && r[0].includes(code))
  const dates = f.table.find((r) => r.length >= 5 && r.slice(1).every((x) => /^\d{2}\.\d{2}\.\d{4}$/.test(x)))
  const no = /Ödenmeyecek/i.test(f.label(/Nakit Kar Payı Ödeme Şekli/))
  const n = (s: string) => (+s.replace(/\./g, '').replace(',', '.')).toLocaleString('tr-TR', { maximumFractionDigits: 4 })
  if (no) return { text: 'Bu dönem için nakit temettü ödenmeyecek.', tone: 'bad' }
  if (!pay) return {}
  return { text: `Hisse başına net ${n(pay[5])} ₺ (brüt ${n(pay[2])} ₺) nakit temettü.`, points: [...(dates ? [['Hak kullanım', dates[2]], ['Hesaba geçiş', dates[3]]] as [string, string][] : []), ['100 hisse için net', `${n(String(100 * +pay[5].replace(/\./g, '').replace(',', '.')).replace('.', ','))} ₺`]], tone: 'good' }
}

/** Bildirimin tam metnini okuyup sade karta çevirir; metin alınamazsa başlık ve genel açıklama gösterilir. */
export function cardOf(r: Read, code: string): Promise<KapCard> {
  const title = caps(r.d.summary.replace(/\.\?(?=[a-zçğıöşü])/g, ".'").replace(/\s+(hk|hakkında)\.?$/i, '').trim()) || r.d.subject
  const base: KapCard = { index: r.d.index, at: r.d.at, tag: r.tag, title, text: '', points: [], meaning: r.meaning, tone: r.tone }
  return cached(`kapd:${r.d.index}`, 6 * 3_600_000, async (): Promise<KapCard> => {
    if (r.report) return { ...base, title: 'Çeyrek sonuçları açıklandı', ...(await reportCard(r, code)) }
    const res = await fetch(`${workerUrl()}/kapd?id=${r.d.index}`, { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const f = fieldsOf(bodyOf(await res.text()))
    const points = (r.fields ?? []).flatMap(([k, l]) => {
      const v = shortNumbers(f.get(k)).split('\n')[0]
      return v && v.length <= 90 && !/^%?0(,0+)?%?$/.test(v) ? [[l, / pay$/.test(l) && /^[\d.,]+$/.test(v) ? `%${v}` : v] as [string, string]] : []
    })
    const text = gist(f.text)
    const special = r.tag === 'Temettü' ? dividendCard(f, code) : {}
    return { ...base, text: text || (/ek(te|inde|li)/.test(f.text) ? 'Ayrıntılar bildirimin ekindeki dosyada.' : ''), points, ...special }
  }).catch(() => base)
}
