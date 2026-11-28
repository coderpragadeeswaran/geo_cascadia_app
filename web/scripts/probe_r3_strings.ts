/** R3: every ft('…') text on the field app's job / visit screens that has no Tamil in lib/fieldT.ts TA */
import { readFileSync } from 'node:fs'
import { TA } from '../src/lib/fieldT'

const files = ['src/pages/Field.tsx', 'src/components/FieldHelper.tsx', 'src/components/AskOwner.tsx', 'src/components/EvidenceViews.tsx',
  'src/components/EvidencePhoto.tsx', 'src/components/FieldToday.tsx', 'src/components/Notifications.tsx', 'src/lib/placeNames.tsx']
const missing = new Map<string, string>()
for (const f of files) {
  const s = readFileSync(f, 'utf-8')
  for (const m of s.matchAll(/\bftn?\(\s*(?:[^,'"`]+,\s*)?(['"`])((?:\\.|(?!\1).)*)\1/g)) {
    const k = m[2].replace(/\\'/g, "'")
    if (!(k in TA) && !missing.has(k)) missing.set(k, f)
  }
}
for (const [k, f] of missing) console.log(`${f}: ${k}`)
console.log(`${missing.size} missing`)
