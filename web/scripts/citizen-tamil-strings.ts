/** D85: writes docs/citizen_tamil_strings.md — every string of the owner's self-check page and the message offices send
 *  with the link, English → Tamil, for review — from src/pages/owner/strings.ts (the one source; re-run after a change):
 *  npx tsx --tsconfig tsconfig.app.json scripts/citizen-tamil-strings.ts */
import { writeFileSync } from 'node:fs'
import { STRINGS } from '../src/pages/owner/strings'

const GROUPS: [RegExp, string][] = [
  [/^top\./, 'Top bar'], [/^(intro|place\.|photo\.(alt|none|later))/, 'The property'], [/^(found\.|kind\.)/, 'What was found'],
  [/^(q|yes|no|what\.|floors\.|use\.|photo\.(add|change|remove|busy)|note\.|phone\.|send|sending|back)$|^(what|floors|use|photo|note|phone)\./, 'The question and “Something is wrong”'],
  [/^(thanks\.|ref|done\.)/, 'After the answer'], [/^(expired|revoked|bad|err)\.|^retry$/, 'Closed links and errors'],
  [/^(privacy|expires)$/, 'Footer'],
  [/^(cmp|u|bldg)\./, 'The comparison at the top: what was recorded / what the register shows (new in D86)'],
  [/^msg\./, 'The message offices send (WhatsApp / Copy; Tamil first, then English) — rewritten in D86 to say why'],
]
// D86: the strings added for "the message says why" and the comparison on the page, flagged for review
const NEW = (k: string) => /^(cmp|u|bldg|msg)\./.test(k)
const esc = (s: string) => s.replace(/\|/g, '\\|')
const rows = Object.entries(STRINGS) as [string, { en: string; ta: string }][]
const used = new Set<string>()
let out = `# Owner self-check page — English → Tamil strings (for review)

Written for Praga to check and correct the Tamil of the citizen self-check link (D85): the owner's page (Tamil by
default, English switch) and the message an office sends with the link. Generated from
\`web/src/pages/owner/strings.ts\` by \`web/scripts/citizen-tamil-strings.ts\` — **the .ts file is the source**:
corrections go there (or into the "Correction" column below, and they are copied over), then this file is generated again.

**How the Tamil is written:** the same plain spoken-official Tamil as the landing page (docs/landing_tamil_strings.md),
written for a property owner rather than an officer: polite plural (சொல்லுங்கள், பாருங்கள்), short sentences, no
office jargon. Common words people use are kept: லிங்க். Names from the data (street, corporation, zone) stay as the
data has them; the corporation name in the message is the English name from the database.

**Key terms used throughout:** property = சொத்து · property register = சொத்துவரிப் பதிவேடு · street photo = தெருப்
புகைப்படம் · floor = தளம் · shop = கடை · house = வீடு · reference number = குறிப்பு எண் · zone office = மண்டல அலுவலகம் ·
corporation = மாநகராட்சி.

\`{n}\`, \`{zone}\`, \`{s}\`, \`{d}\`, \`{what}\`, \`{corp}\`, \`{street}\`, \`{url}\`, \`{place}\`, \`{seen}\`, \`{reg}\`, \`{bldg}\` are filled
in by the page. **D86:** the message now says why, from the order's real finding — \`msg.diff\` (a difference: \`{seen}\` and
\`{reg}\` are built from the \`u.*\` / \`cmp.*\` words, comma-separated), \`msg.new\` (not in the register; \`{bldg}\` is a
\`bldg.*\` phrase) or \`msg.plain\` (nothing to compare). Rows marked **new** are the D86 additions to review.

`
for (const [re, title] of GROUPS) {
  const g = rows.filter(([k]) => !used.has(k) && re.test(k))
  if (!g.length) continue
  out += `## ${title}\n\n| Key | English | தமிழ் | Correction |\n|---|---|---|---|\n`
  for (const [k, v] of g) { used.add(k); out += `| \`${k}\`${NEW(k) ? ' **new**' : ''} | ${esc(v.en)} | ${esc(v.ta)} | |\n` }
  out += '\n'
}
const rest = rows.filter(([k]) => !used.has(k))
if (rest.length) {
  out += `## Other\n\n| Key | English | தமிழ் | Correction |\n|---|---|---|---|\n`
  for (const [k, v] of rest) out += `| \`${k}\` | ${esc(v.en)} | ${esc(v.ta)} | |\n`
}
out += `\n${rows.length} strings.\n`
writeFileSync('../docs/citizen_tamil_strings.md', out, 'utf-8')
console.log(`docs/citizen_tamil_strings.md: ${rows.length} strings`)
