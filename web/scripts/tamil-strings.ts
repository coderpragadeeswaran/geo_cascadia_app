/** D78: writes docs/landing_tamil_strings.md — every landing-page string, English → Tamil, for review — from
 *  src/pages/landing/strings.ts (the one source; re-run after any change):
 *  npx tsx --tsconfig tsconfig.app.json scripts/tamil-strings.ts */
import { writeFileSync } from 'node:fs'
import { STRINGS } from '../src/pages/landing/strings'

const GROUPS: [string, string][] = [
  ['nav.', 'Top bar'], ['hero.', 'Hero (first screen)'], ['role.', 'Roles'], ['job.', 'Each role’s job'], ['b.', 'Three things each role does'],
  ['try', '“Try as <role>”'], ['shot.', 'Real screens (lightbox)'], ['lb.', 'Lightbox buttons'], ['fail.', 'When a demo can’t open'],
  ['mini.', 'Hero mini-screens'], ['kind.', 'Work-order kinds (mini-screens)'], ['story.', 'How it works (story)'], ['s', 'Story steps'],
  ['v.', 'Story pictures'], ['h.', 'City → Zone → Ward → Field'], ['c.', 'What comes with it'], ['p.', 'Pilot numbers'], ['f.', 'Footer'],
]
const esc = (s: string) => s.replace(/\|/g, '\\|')
const rows = Object.entries(STRINGS) as [string, { en: string; ta: string }][]
const used = new Set<string>()
let out = `# Landing page — English → Tamil strings (for review)

Written for Praga to check and correct the Tamil on the landing page (D78). Generated from
\`web/src/pages/landing/strings.ts\` by \`web/scripts/tamil-strings.ts\` — **the .ts file is the source**: corrections
go there (or into the "Correction" column below, and they are copied over), then this file is generated again.

**How the Tamil is written:** plain spoken-official Tamil, the way a Tamil Nadu corporation officer says it — not
literary. Common English words officers use are kept where natural: டெமோ, ஆப், Play Store, லிங்க், அப்டேட், நெட்வொர்க்,
சர்வர், பிரவுசர், cookies, GIS, QGIS / ArcGIS, GeoPackage, Street View, Google, பைலட். Names from the data (streets,
"Coimbatore", order numbers such as WO-N-0012) stay as they are; the five zone names (North → வடக்கு, South → தெற்கு,
East → கிழக்கு, West → மேற்கு, Central → மத்திய) and the departments (Revenue → வருவாய், Engineering – Electrical → மின்
பொறியியல், Town Planning → நகரமைப்பு) are shown in Tamil on the Tamil page.

**Key terms used throughout:** Commissioner = ஆணையர் · Zonal Officer = மண்டல அலுவலர் · Field Officer = களப் பணியாளர் ·
work order = பணி ஆணை · property register = சொத்துவரிப் பதிவேடு · ward = வார்டு · zone = மண்டலம் · site visit =
நேரில் ஆய்வு · verified = சரிபார்க்கப்பட்டது · read only = பார்வைக்கு மட்டும் · "Try as Commissioner" = "ஆணையர்
பார்வையில் காண்க" (not "ஆணையராக முயலுங்கள்", which reads as "try to become the Commissioner").

\`{role}\`, \`{n}\`, \`{area}\` … are filled in by the page (a role name, a number, the pilot's name).

`
for (const [prefix, title] of GROUPS) {
  const g = rows.filter(([k]) => !used.has(k) && (prefix === 'try' ? k === 'try' || k.startsWith('try.') : prefix === 's' ? /^s\d\./.test(k) : k.startsWith(prefix)))
  if (!g.length) continue
  out += `## ${title}\n\n| Key | English | தமிழ் | Correction |\n|---|---|---|---|\n`
  for (const [k, v] of g) { used.add(k); out += `| \`${k}\` | ${esc(v.en)} | ${esc(v.ta)} | |\n` }
  out += '\n'
}
const rest = rows.filter(([k]) => !used.has(k))
if (rest.length) {
  out += `## Other\n\n| Key | English | தமிழ் | Correction |\n|---|---|---|---|\n`
  for (const [k, v] of rest) out += `| \`${k}\` | ${esc(v.en)} | ${esc(v.ta)} | |\n`
}
out += `\n${rows.length} strings.\n`
writeFileSync('../docs/landing_tamil_strings.md', out, 'utf-8')
console.log(`docs/landing_tamil_strings.md: ${rows.length} strings`)
