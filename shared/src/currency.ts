/**
 * Which currencies there are, how each splits into smaller units, and which
 * one a country uses. A group has one currency for good; amounts in different
 * currencies are never added together.
 */

/** What a group without a (valid) currency is in: every one made before there was a choice. */
export const DEFAULT_CURRENCY = 'INR';

/** `CUR country country…`, by ISO 3166 code. */
const BY_CURRENCY = `
AED AE|AFN AF|ALL AL|AMD AM|AOA AO|ARS AR|AUD AU CC CX HM KI NF NR TV|AWG AW|AZN AZ|BAM BA|BBD BB|BDT BD|BHD BH|BIF BI
BMD BM|BND BN|BOB BO|BRL BR|BSD BS|BTN BT|BWP BW|BYN BY|BZD BZ|CAD CA|CDF CD|CHF CH LI|CLP CL|CNY CN|COP CO|CRC CR|CUP CU
CVE CV|CZK CZ|DJF DJ|DKK DK FO GL|DOP DO|DZD DZ|EGP EG|ERN ER|ETB ET
EUR AD AT AX BE BG BL CY DE EE ES FI FR GF GP GR HR IE IT LT LU LV MC ME MF MQ MT NL PM PT RE SI SK SM TF VA XK YT
FJD FJ|FKP FK|GBP GB GG GS IM JE|GEL GE|GHS GH|GIP GI|GMD GM|GNF GN|GTQ GT|GYD GY|HKD HK|HNL HN|HTG HT|HUF HU|IDR ID
ILS IL PS|INR IN|IQD IQ|IRR IR|ISK IS|JMD JM|JOD JO|JPY JP|KES KE|KGS KG|KHR KH|KMF KM|KPW KP|KRW KR|KWD KW|KYD KY|KZT KZ
LAK LA|LBP LB|LKR LK|LRD LR|LSL LS|LYD LY|MAD MA EH|MDL MD|MGA MG|MKD MK|MMK MM|MNT MN|MOP MO|MRU MR|MUR MU|MVR MV|MWK MW
MXN MX|MYR MY|MZN MZ|NAD NA|NGN NG|NIO NI|NOK NO SJ BV|NPR NP|NZD NZ CK NU PN TK|OMR OM|PAB PA|PEN PE|PGK PG|PHP PH|PKR PK
PLN PL|PYG PY|QAR QA|RON RO|RSD RS|RUB RU|RWF RW|SAR SA|SBD SB|SCR SC|SDG SD|SEK SE|SGD SG|SHP SH|SLE SL|SOS SO|SRD SR
SSP SS|STN ST|SYP SY|SZL SZ|THB TH|TJS TJ|TMT TM|TND TN|TOP TO|TRY TR|TTD TT|TWD TW|TZS TZ|UAH UA|UGX UG
USD US AS BQ EC FM GU IO MH MP PR PW SV TC TL UM VG VI ZW|UYU UY|UZS UZ|VES VE|VND VN|VUV VU|WST WS
XAF CF CG CM GA GQ TD|XCD AG AI DM GD KN LC MS VC|XCG CW SX|XOF BF BJ CI GW ML NE SN TG|XPF NC PF WF|YER YE|ZAR ZA|ZMW ZM`;

const countryCurrency = new Map<string, string>();
const currencies = new Set<string>();
for (const entry of BY_CURRENCY.trim().split(/[|\n]/)) {
  const [currency, ...countries] = entry.trim().split(' ') as [string, ...string[]];
  currencies.add(currency);
  for (const country of countries) countryCurrency.set(country, currency);
}

export const CURRENCIES: readonly string[] = [...currencies].sort();

export const currencyOfCountry = (country: string | null | undefined): string | null =>
  countryCurrency.get(country?.toUpperCase() ?? '') ?? null;

/** A stored currency, or rupees when it is absent or no code at all. */
export const groupCurrency = (group: { currency?: unknown } | null | undefined): string =>
  typeof group?.currency === 'string' && /^[A-Z]{3}$/.test(group.currency) ? group.currency : DEFAULT_CURRENCY;

/**
 * Digits after the point. Written down rather than asked of Intl: stored
 * amounts are counted in these units, so every device and the server must
 * agree, whatever version of the tables each one has.
 */
const NO_DECIMALS = new Set('BIF CLP DJF GNF ISK JPY KMF KRW PYG RWF UGX VND VUV XAF XOF XPF'.split(' '));
const THREE_DECIMALS = new Set('BHD IQD JOD KWD LYD OMR TND'.split(' '));
export const currencyDigits = (currency: string): number =>
  NO_DECIMALS.has(currency) ? 0 : THREE_DECIMALS.has(currency) ? 3 : 2;
