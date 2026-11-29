/** Pole capture: its own English → Tamil strings (the field app's language switch decides, as everywhere in the field
 *  app). A string not listed here goes through the field app's own table (ft), so shared words ("Retake", "Back",
 *  the camera's messages) read the same as on the other screens. */
import { fieldTamil, ft } from '@/lib/fieldT'

const TA: Record<string, string> = {
  'Pole capture': 'கம்பம் படம்',
  'Photograph a pole: the app finds the poles and lamp heads in the photo.': 'ஒரு கம்பத்தைப் படம் எடுங்கள்: படத்தில் உள்ள கம்பங்களையும் விளக்குகளையும் ஆப் கண்டுபிடிக்கும்.',
  'Point the camera at the pole and take the photo.': 'கேமராவைக் கம்பத்தை நோக்கி வைத்து படம் எடுங்கள்.',
  'Finding the poles…': 'கம்பங்களைத் தேடுகிறது…',
  '{n} pole found': '{n} கம்பம் கிடைத்தது',
  '{n} poles found': '{n} கம்பங்கள் கிடைத்தன',
  'No pole found – try again closer': 'கம்பம் கிடைக்கவில்லை – இன்னும் அருகில் சென்று மீண்டும் எடுங்கள்',
  'Pole {n}': 'கம்பம் {n}',
  'Lamp head {n}': 'விளக்கு {n}',
  '{n} lamp head': '{n} விளக்கு',
  '{n} lamp heads': '{n} விளக்குகள்',
  'Poles': 'கம்பங்கள்',
  'Lamp heads': 'விளக்குகள்',
  'Your photo with the poles found': 'கண்டுபிடித்த கம்பங்களுடன் உங்கள் படம்',
  'GPS': 'GPS',
  'Compass': 'திசைகாட்டி',
  'Tilt': 'சாய்வு',
  'not available': 'கிடைக்கவில்லை',
  '{d}° from north': 'வடக்கிலிருந்து {d}°',
  '{d}° up': '{d}° மேலே',
  '{d}° down': '{d}° கீழே',
  'level': 'நேராக',
  'Checked in {s} s': '{s} வினாடியில் சரிபார்த்தது',
  'The photo couldn’t be checked. Try again.': 'படத்தைச் சரிபார்க்க முடியவில்லை. மீண்டும் முயலுங்கள்.',
  'Pole capture is not working on the server right now.': 'கம்பம் படம் இப்போது சர்வரில் வேலை செய்யவில்லை.',
}

const fill = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m)) : s)

export function pt(en: string, v?: Record<string, string | number>) {
  return fieldTamil() && TA[en] ? fill(TA[en], v) : ft(en, v)
}
export const ptn = (n: number, one: string, many: string) => pt(n === 1 ? one : many, { n })
