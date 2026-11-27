/** D87: writes docs/field_tamil_strings.md — every English → Tamil string of the field phone app (lib/fieldT.ts, the one
 *  source), for review. Re-run after a change:
 *  npx tsx --tsconfig tsconfig.app.json scripts/field-tamil-strings.ts */
import { readFileSync, writeFileSync } from 'node:fs'
import { TA } from '../src/lib/fieldT'

// the groups are the comment lines of the table in lib/fieldT.ts, in order
const src = readFileSync('src/lib/fieldT.ts', 'utf-8')
const body = src.slice(src.indexOf('export const TA'), src.indexOf('\n}\n', src.indexOf('export const TA')))
const groups: { title: string; keys: string[] }[] = []
for (const line of body.split('\n')) {
  const g = /^\s*\/\/\s*-*\s*(.+?)\s*$/.exec(line)
  if (g && !line.includes("':")) { groups.push({ title: g[1].replace(/^-+\s*/, ''), keys: [] }); continue }
  const k = /^\s*(['"])(.*?)\1\s*:/.exec(line)
  if (k) (groups.at(-1) ?? (groups.push({ title: 'Strings', keys: [] }), groups[0])).keys.push(k[2].replace(/\'/g, "'"))
}
const esc = (s: string) => s.replace(/\|/g, '\|')
const n = Object.keys(TA).length
let out = `# Field app — English → Tamil strings (for review)

Written for Praga to check and correct the Tamil of the field staff's phone app (D87): every screen, step, button and
message a field officer sees. Generated from \`web/src/lib/fieldT.ts\` by \`web/scripts/field-tamil-strings.ts\` —
**the .ts file is the source**: corrections go there (or into the "Correction" column below, and they are copied over),
then this file is generated again.

**How it works:** Tamil is the default for field staff; the "EN / தமிழ்" button in the field app's top bar switches, and
the choice is saved for the user (and on the phone). Head office and zonal offices are not affected: their app stays
English. Texts the server writes (the job's question, finding titles, due labels, notification titles) are translated
from the server's fixed templates (the "texts written by the server" group); street names, people and zones stay as the
data has them. Anything not in this table shows in English.

**How the Tamil is written:** the same plain spoken-official Tamil as the landing and owner pages
(docs/landing_tamil_strings.md, docs/citizen_tamil_strings.md): short sentences, polite plural (பாருங்கள், சொல்லுங்கள்),
icon-led screens; common English words people use are kept (GPS, Google Maps, ஆப், போன், சிக்னல், நெட்வொர்க்).

**Key terms:** job = பணி · visit = வருகை / பார்வையிடு · zonal office = மண்டல அலுவலகம் · property register = சொத்துவரிப்
பதிவேடு · asset register = சொத்துப் பதிவேடு · floor = தளம் · photo = புகைப்படம் · due = கெடு · overdue = தாமதம் ·
pole = மின்கம்பம் · streetlight = தெருவிளக்கு · owner = உரிமையாளர்.

\`{n}\`, \`{m}\`, \`{s}\`, \`{d}\`, \`{a}\`, \`{b}\`, \`{k}\`, \`{u}\`, \`{f}\`, \`{w}\`, \`{x}\`, \`{r}\`, \`{km}\`, \`{street}\`, \`{use}\` are filled in by the app.

`
for (const g of groups) {
  if (!g.keys.length) continue
  out += `## ${g.title[0].toUpperCase()}${g.title.slice(1)}\n\n| English | தமிழ் | Correction |\n|---|---|---|\n`
  for (const k of g.keys) out += `| ${esc(k)} | ${esc(TA[k] ?? '')} | |\n`
  out += '\n'
}
out += `${n} strings.\n`
writeFileSync('../docs/field_tamil_strings.md', out, 'utf-8')
console.log(`docs/field_tamil_strings.md: ${n} strings in ${groups.filter((g) => g.keys.length).length} groups`)
