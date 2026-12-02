import { normalizeDoi, type SourceType } from './reference'

/** Запис бібліографічної бази Crossref (лише поля, які використовує застосунок). */
export interface CrossrefItem {
  DOI?: string
  URL?: string
  type?: string
  title?: string[]
  author?: { given?: string; family?: string; name?: string }[]
  issued?: { 'date-parts'?: (number | null)[][] }
  'container-title'?: string[]
  volume?: string
  issue?: string
  page?: string
  publisher?: string
  'publisher-location'?: string
}

/** Джерело у вигляді, готовому до збереження в бібліотеці роботи. */
export interface FoundSource {
  type: SourceType
  title: string
  authors: string[]
  year: number | null
  container: string
  volume: string
  issue: string
  pages: string
  city: string
  publisher: string
  doi: string | null
  url: string | null
}

/** Зовнішній сервіс недоступний або відповів помилкою. Маршрути перетворюють це на відповідь 502. */
export class ExternalServiceError extends Error {}

/** Публікацію з таким DOI не знайдено. */
export class NotFoundError extends Error {}

/** Адресу можна замінити змінною середовища: наскрізні тести підставляють локальну заглушку. */
const API = process.env.CROSSREF_URL ?? 'https://api.crossref.org/works'
const TIMEOUT_MS = 8000
const FIELDS = 'DOI,URL,type,title,author,issued,container-title,volume,issue,page,publisher,publisher-location'

const TYPES: Record<string, SourceType> = {
  'journal-article': 'ARTICLE',
  'proceedings-article': 'ARTICLE',
  'book-chapter': 'ARTICLE',
  'posted-content': 'ARTICLE',
  book: 'BOOK',
  monograph: 'BOOK',
  'edited-book': 'BOOK',
  'reference-book': 'BOOK',
}

/** «John Robert» → «J. R.», «Jean-Paul» → «J.-P.». */
function initials(given: string): string {
  return given
    .split(/\s+/)
    .filter(Boolean)
    .map((word) =>
      word
        .split('-')
        .filter(Boolean)
        .map((part) => `${part[0].toUpperCase()}.`)
        .join('-'),
    )
    .join(' ')
}

/** Імʼя автора у вигляді «Прізвище І. Б.», як вимагає бібліографічний опис. */
function authorName(author: NonNullable<CrossrefItem['author']>[number]): string {
  if (!author.family) return author.name?.trim() ?? ''
  return author.given ? `${author.family.trim()} ${initials(author.given)}` : author.family.trim()
}

/*
 * Іменовані сутності HTML 4 у вигляді «назва:код символу». Вони трапляються в назвах, які видавці
 * передали до Crossref як фрагмент вебсторінки: «Fe&ndash;Zr», «R&uuml;ckblick», «&laquo;Нотатки&raquo;».
 * Назви чутливі до регістру: «&Eacute;» — це «É», а «&eacute;» — «é».
 */
const ENTITY_TABLE = `
  quot:34 QUOT:34 amp:38 AMP:38 apos:39 lt:60 LT:60 gt:62 GT:62
  nbsp:160 iexcl:161 cent:162 pound:163 curren:164 yen:165 brvbar:166 sect:167 uml:168 copy:169 COPY:169 ordf:170
  laquo:171 not:172 shy:173 reg:174 REG:174 macr:175 deg:176 plusmn:177 sup2:178 sup3:179 acute:180 micro:181 para:182
  middot:183 cedil:184 sup1:185 ordm:186 raquo:187 frac14:188 frac12:189 frac34:190 iquest:191 Agrave:192 Aacute:193
  Acirc:194 Atilde:195 Auml:196 Aring:197 AElig:198 Ccedil:199 Egrave:200 Eacute:201 Ecirc:202 Euml:203 Igrave:204
  Iacute:205 Icirc:206 Iuml:207 ETH:208 Ntilde:209 Ograve:210 Oacute:211 Ocirc:212 Otilde:213 Ouml:214 times:215
  Oslash:216 Ugrave:217 Uacute:218 Ucirc:219 Uuml:220 Yacute:221 THORN:222 szlig:223 agrave:224 aacute:225 acirc:226
  atilde:227 auml:228 aring:229 aelig:230 ccedil:231 egrave:232 eacute:233 ecirc:234 euml:235 igrave:236 iacute:237
  icirc:238 iuml:239 eth:240 ntilde:241 ograve:242 oacute:243 ocirc:244 otilde:245 ouml:246 divide:247 oslash:248
  ugrave:249 uacute:250 ucirc:251 uuml:252 yacute:253 thorn:254 yuml:255
  OElig:338 oelig:339 Scaron:352 scaron:353 Yuml:376 fnof:402 circ:710 tilde:732 Alpha:913 Beta:914 Gamma:915
  Delta:916 Epsilon:917 Zeta:918 Eta:919 Theta:920 Iota:921 Kappa:922 Lambda:923 Mu:924 Nu:925 Xi:926 Omicron:927
  Pi:928 Rho:929 Sigma:931 Tau:932 Upsilon:933 Phi:934 Chi:935 Psi:936 Omega:937 alpha:945 beta:946 gamma:947
  delta:948 epsilon:949 zeta:950 eta:951 theta:952 iota:953 kappa:954 lambda:955 mu:956 nu:957 xi:958 omicron:959
  pi:960 rho:961 sigmaf:962 sigma:963 tau:964 upsilon:965 phi:966 chi:967 psi:968 omega:969 thetasym:977 upsih:978
  piv:982
  ensp:8194 emsp:8195 thinsp:8201 zwnj:8204 zwj:8205 lrm:8206 rlm:8207 ndash:8211 mdash:8212 lsquo:8216 rsquo:8217
  sbquo:8218 ldquo:8220 rdquo:8221 bdquo:8222 dagger:8224 Dagger:8225 bull:8226 hellip:8230 permil:8240 prime:8242
  Prime:8243 lsaquo:8249 rsaquo:8250 oline:8254 frasl:8260 euro:8364 image:8465 weierp:8472 real:8476 trade:8482
  alefsym:8501
  larr:8592 uarr:8593 rarr:8594 darr:8595 harr:8596 crarr:8629 lArr:8656 uArr:8657 rArr:8658 dArr:8659 hArr:8660
  forall:8704 part:8706 exist:8707 empty:8709 nabla:8711 isin:8712 notin:8713 ni:8715 prod:8719 sum:8721 minus:8722
  lowast:8727 radic:8730 prop:8733 infin:8734 ang:8736 and:8743 or:8744 cap:8745 cup:8746 int:8747 there4:8756
  sim:8764 cong:8773 asymp:8776 ne:8800 equiv:8801 le:8804 ge:8805 sub:8834 sup:8835 nsub:8836 sube:8838 supe:8839
  oplus:8853 otimes:8855 perp:8869 sdot:8901 lceil:8968 rceil:8969 lfloor:8970 rfloor:8971 loz:9674 spades:9824
  clubs:9827 hearts:9829 diams:9830 lang:10216 rang:10217
`

const ENTITIES = new Map(
  ENTITY_TABLE.trim()
    .split(/\s+/)
    .map((pair): [string, number] => {
      const [name, code] = pair.split(':')
      return [name, Number(code)]
    }),
)

/** «&amp;» → «&», «&ndash;» і «&#8211;» → «–». Невідомі сутності лишаються як є. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (match, code: string) => {
    let point: number | undefined
    if (code[0] !== '#') point = ENTITIES.get(code)
    else if (code[1].toLowerCase() === 'x') point = parseInt(code.slice(2), 16)
    else point = parseInt(code.slice(1), 10)
    if (point === undefined || point <= 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return match
    return String.fromCodePoint(point)
  })
}

/*
 * Теги HTML, які частина видавців передає до Crossref разом із назвою: «<h1 style="…">Наукові нотатки</h1>».
 * Перелік назв потрібен, щоб не зачепити кутові дужки в самому тексті: «vector<bool>», «p < 0.05».
 * Теги з префіксом («o:p», «mml:mi») лишають текстові редактори та редактори формул.
 */
const HTML_TAG =
  /<\/?(b|i|u|em|strong|small|big|sub|sup|span|font|tt|br|p|div|pre|center|h[1-6]|html|body|[a-z]+:[a-z]+)(?:\s+[^\s<>=]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s<>]+))*\s*\/?>/gi

/** Теги всередині слова чи речення: на їхньому місці пробіл не потрібен («H<sub>2</sub>O»). */
const INLINE_TAGS = new Set(['b', 'i', 'u', 'em', 'strong', 'small', 'big', 'sub', 'sup', 'span', 'font', 'tt'])

function stripHtmlTags(text: string): string {
  return text.replace(HTML_TAG, (_tag, name: string) => (INLINE_TAGS.has(name.toLowerCase()) ? '' : ' '))
}

/** Скільки зайвих шарів кодування знімається з назви; у даних Crossref траплялося до трьох. */
const MAX_EXTRA_LAYERS = 4

/**
 * Зводить назву з даних Crossref до простого тексту. Розмітка самого Crossref (<i>, <sub>, формули) —
 * це справжні теги, а решта тексту закодована сутностями, тому спершу знімаються теги, потім сутності:
 * інакше «a &lt; b» втратив би текст.
 *
 * Частина видавців передає назву як фрагмент вебсторінки, і після першого розкодування в ній знову
 * видно сутності й теги: «MQTT-S &#x2014; A publish…», «<i>in vitro</i>». Такі шари знімаються, доки
 * рядок змінюється; кожен прохід його лише скорочує, а кількість проходів про всяк випадок обмежено.
 */
function plain(text: string | undefined): string {
  let result = decodeEntities((text ?? '').replace(/<[^>]+>/g, ''))
  for (let layer = 0; layer < MAX_EXTRA_LAYERS; layer++) {
    const next = decodeEntities(stripHtmlTags(result))
    if (next === result) break
    result = next
  }
  return result.replace(/\s+/g, ' ').trim()
}

/** Перетворює запис Crossref на джерело бібліотеки. Повертає null, якщо запис без назви. */
export function normalizeCrossrefItem(item: CrossrefItem): FoundSource | null {
  const title = plain(item.title?.[0])
  if (!title) return null
  return {
    type: TYPES[item.type ?? ''] ?? 'OTHER',
    title,
    authors: (item.author ?? []).map(authorName).filter(Boolean),
    year: item.issued?.['date-parts']?.[0]?.[0] ?? null,
    container: plain(item['container-title']?.[0]),
    volume: item.volume ?? '',
    issue: item.issue ?? '',
    pages: item.page ?? '',
    city: plain(item['publisher-location']),
    publisher: plain(item.publisher),
    doi: item.DOI ? normalizeDoi(item.DOI) : null,
    url: item.URL ?? null,
  }
}

async function request<T>(url: string): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      // Crossref просить клієнтів називати себе; особистих даних у заголовку немає.
      headers: { 'User-Agent': 'CourseFlow/1.0 (student coursework tool)', Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (error) {
    throw new ExternalServiceError('Crossref не відповідає', { cause: error })
  }
  if (response.status === 404) throw new NotFoundError()
  if (!response.ok) throw new ExternalServiceError(`Crossref відповів кодом ${response.status}`)
  return (await response.json()) as T
}

/** Пошук публікацій за назвою, автором чи ключовими словами. */
export async function searchCrossref(query: string, rows = 10): Promise<FoundSource[]> {
  const url = `${API}?query.bibliographic=${encodeURIComponent(query)}&rows=${rows}&select=${FIELDS}`
  const data = await request<{ message: { items: CrossrefItem[] } }>(url)
  return data.message.items.flatMap((item) => normalizeCrossrefItem(item) ?? [])
}

/** Метадані однієї публікації за її DOI. */
export async function fetchByDoi(doi: string): Promise<FoundSource> {
  const data = await request<{ message: CrossrefItem }>(`${API}/${encodeURIComponent(normalizeDoi(doi))}`)
  const source = normalizeCrossrefItem(data.message)
  if (!source) throw new NotFoundError()
  return source
}

/** Чи схожий рядок на DOI: «10.1000/xyz», з префіксом doi: або адресою doi.org. */
export function looksLikeDoi(text: string): boolean {
  return /^10\.\d{4,9}\/\S+$/.test(normalizeDoi(text))
}
