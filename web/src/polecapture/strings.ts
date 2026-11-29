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
  // Part 2
  'New capture': 'புதிய படம்',
  'My poles': 'என் கம்பங்கள்',
  'Take a photo of poles: each pole found gets its own ID.': 'கம்பங்களைப் படம் எடுங்கள்: கண்டுபிடித்த ஒவ்வொரு கம்பத்துக்கும் தனி அடையாள எண் கிடைக்கும்.',
  'The poles you saved, newest first.': 'நீங்கள் சேமித்த கம்பங்கள், புதியவை முதலில்.',
  'Save': 'சேமி',
  'Untick a box that is not a pole, then Save.': 'கம்பம் இல்லாத பெட்டியின் டிக்கை நீக்கி, பிறகு சேமியுங்கள்.',
  '{n} pole saved': '{n} கம்பம் சேமிக்கப்பட்டது',
  '{n} poles saved': '{n} கம்பங்கள் சேமிக்கப்பட்டன',
  '{d} m from the camera': 'கேமராவிலிருந்து {d} மீ',
  'about {d} m (base not visible)': 'சுமார் {d} மீ (அடிப்பகுதி தெரியவில்லை)',
  'over {d} m (too far to measure)': '{d} மீக்கு மேல் (அளக்க முடியாத தொலைவு)',
  'no direction (no compass)': 'திசை இல்லை (திசைகாட்டி இல்லை)',
  'no GPS': 'GPS இல்லை',
  'within ± {d} m': '± {d} மீ வரம்பில்',
  'Confidence': 'நம்பகத்தன்மை',
  'Distance from camera': 'கேமராவிலிருந்து தொலைவு',
  'Position': 'இடம்',
  'Uncertainty': 'பிழை வரம்பு',
  'Direction': 'திசை',
  'Saved': 'சேமித்தது',
  'Not saved': 'சேமிக்கவில்லை',
  'No poles saved yet.': 'இன்னும் கம்பம் எதுவும் சேமிக்கவில்லை.',
  'Couldn’t load this. Try again.': 'இதை ஏற்ற முடியவில்லை. மீண்டும் முயலுங்கள்.',
  'Other saved poles nearby': 'அருகில் சேமித்த மற்ற கம்பங்கள்',
  'Map: the camera, the line to the pole, and the area it is likely in': 'வரைபடம்: கேமரா, கம்பத்துக்கான கோடு, அது இருக்கக்கூடிய பகுதி',
  'No position: the phone had no GPS for this photo.': 'இடம் இல்லை: இந்தப் படத்துக்கு போனில் GPS இல்லை.',
  'Camera': 'கேமரா',
  'Open the pole': 'கம்பத்தைத் திற',
  'Pole capture is not working on the server right now.': 'கம்பம் படம் இப்போது சர்வரில் வேலை செய்யவில்லை.',
}

const fill = (s: string, v?: Record<string, string | number>) => (v ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in v ? String(v[k]) : m)) : s)

export function pt(en: string, v?: Record<string, string | number>) {
  return fieldTamil() && TA[en] ? fill(TA[en], v) : ft(en, v)
}
export const ptn = (n: number, one: string, many: string) => pt(n === 1 ? one : many, { n })
