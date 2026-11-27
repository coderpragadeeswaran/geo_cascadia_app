/** D83 "Explain this screen": plain words per page and per role, written by hand (no AI). The "?" in every top bar opens
 *  them in a side panel: what the page shows, what its colours and badges mean, what YOU can do here, one or two tips. */
import type { Page } from '@/store/ui'

export type HelpRole = 'head' | 'zonal' | 'field'
export interface Swatch { color: string; label: string; dashed?: boolean; hollow?: boolean }
export interface Help { title: string; shows: string; colours: Swatch[]; can: string[]; tips: string[] }

const MAP_COLOURS: Swatch[] = [
  { color: 'var(--ns-matched)', label: 'Matches the register: nothing to do' },
  { color: 'var(--ns-discrepancy)', label: 'Differs from the register (more floors, other use, bigger)' },
  { color: 'var(--ns-no-record)', label: 'Not in the register at all' },
  { color: 'var(--ns-review)', label: 'Waiting for a person to check', dashed: true },
  { color: 'var(--ns-sodium)', label: 'Possible dark stretch: no streetlight seen for 60 m', dashed: true },
  { color: 'var(--ns-ink3)', label: 'Position is approximate', hollow: true },
]
const DUE_COLOURS: Swatch[] = [
  { color: 'var(--ns-discrepancy)', label: 'On track: more than 2 days left' },
  { color: 'var(--ns-sodium)', label: 'Due soon: due today, tomorrow or the day after' },
  { color: 'var(--ns-no-record)', label: 'Late: past the due date and not closed' },
]

type Entry = Partial<Record<HelpRole, Help>> & { all?: Help }

const H: Partial<Record<Page, Entry>> = {
  explore: {
    head: {
      title: 'Map', shows: 'Your whole city. Coloured shapes are buildings, poles and streetlights the system checked from Street View photos, compared with the property and asset registers.',
      colours: MAP_COLOURS,
      can: ['Tap a number at the top to see those places on the map.', 'Tap any building to see its photo, what was found and why.',
        'Make a work order from a finding and send it to a zone.', 'Analyse new streets (top bar): pick a street or type ward numbers, see coverage and cost, then Start.'],
      tips: ['Ask a question in plain words in the search bar, e.g. “shops with more than 2 floors not in the register”.', '“Today” in the top bar shows what changed since your last visit.'],
    },
    zonal: {
      title: 'Map', shows: 'Your zone. Everything outside it is dimmed. Coloured shapes are buildings, poles and streetlights checked from Street View photos and compared with the registers.',
      colours: MAP_COLOURS,
      can: ['Tap a number at the top to see those places.', 'Tap a building to see its photo and the reason it was flagged.',
        'Make a work order for your field staff from any finding.', 'Ask Head office to analyse streets in your zone (Request analysis): pick, see coverage and cost, then Send request.'],
      tips: ['“Today” in the top bar shows new visits and late work since your last visit.'],
    },
  },
  review: {
    all: {
      title: 'Review', shows: 'Findings the system was not sure about. A person decides each one before it counts.',
      colours: [{ color: 'var(--ns-sodium)', label: 'Priority 1 is the most important' }, { color: 'var(--ns-review)', label: 'Waiting for a decision', dashed: true }],
      can: ['Approve it (A), reject it (R) or appeal with a note or photo (E).', 'Move between items with J and K.', 'Undo a decision: every one is kept under your name.'],
      tips: ['Look at the photo with the box first; the reason is written under it.'],
    },
  },
  workorders: {
    head: {
      title: 'Orders', shows: 'Every work order in your city: a finding that needs a site visit, with the department, the zone, who has it and its due date.',
      colours: DUE_COLOURS,
      can: ['Send an order to a zone; the zone office picks the person.', 'Filter by status, department, zone or ward; tap “Overdue” to see late work.',
        'Open an order to see its history and its next step.', 'Download the Revenue notice list.'],
      tips: ['Late work moves up by itself: a reminder, then the zonal office, then you (days set in Admin → Settings).'],
    },
    zonal: {
      title: 'Orders', shows: 'Work orders sent to your zone, with the department, who has it and its due date.',
      colours: DUE_COLOURS,
      can: ['Assign an order to one of your field staff of the same department.', '“No person” lists orders nobody covers yet: assign them.',
        'Move an order on after the visit (notice, fixed, closed).'],
      tips: ['Orders usually go to the right person by ward and department on their own.', 'Late work reaches Head office after a few days: assign early.'],
    },
  },
  visits: {
    zonal: {
      title: 'Visit photos to check', shows: 'Field visits whose photo did not look like the street photo of the building. The check runs on this system’s own computer and is only a hint.',
      colours: [{ color: 'var(--ns-no-record)', label: 'Doesn’t match' }, { color: 'var(--ns-sodium)', label: 'Unsure' }],
      can: ['Compare the officer’s photo with the street photo.', 'Approve: the visit stands.', 'Send back: the officer visits again (add a short note).'],
      tips: ['Neighbouring buildings can look alike: check the floors and the signboard.'],
    },
    head: {
      title: 'Visit photos to check', shows: 'Field visits across the city whose photo did not look like the street photo of the building.',
      colours: [{ color: 'var(--ns-no-record)', label: 'Doesn’t match' }, { color: 'var(--ns-sodium)', label: 'Unsure' }],
      can: ['Approve or send back, like the zonal office.'],
      tips: ['Settings › “How close a visit must be” sets the distance for every visit.'],
    },
  },
  scorecard: {
    head: {
      title: 'Zones', shows: 'How each zone keeps up with its work orders, counted from the orders themselves.',
      colours: [{ color: 'var(--ns-discrepancy)', label: 'Good: most work closed on time' }, { color: 'var(--ns-sodium)', label: 'Watch: some late work' }, { color: 'var(--ns-no-record)', label: 'Behind: much late work' }],
      can: ['Compare zones: ranked by work closed on time, then fewest late orders.', 'Tap a zone to see its late work orders.'],
      tips: ['The small line shows late orders over the last 4 weeks: going down is good.'],
    },
    zonal: {
      title: 'Zones', shows: 'How your zone keeps up with its work orders, next to the city average.',
      colours: [{ color: 'var(--ns-discrepancy)', label: 'Better than the city average' }, { color: 'var(--ns-no-record)', label: 'Worse than the city average' }],
      can: ['See your late work and open it.', 'Watch the 4-week line: fewer late orders is better.'],
      tips: ['Closing on time counts more than closing fast.'],
    },
  },
  timeline: {
    all: {
      title: 'Timeline', shows: 'Everything that happened to one building, pole or dark stretch: what the system found, what the office decided and what field staff saw.',
      colours: [{ color: 'var(--ns-sodium)', label: 'Found by the system' }, { color: 'var(--ns-matched)', label: 'Office decision' }, { color: 'var(--ns-discrepancy)', label: 'Field visit' }],
      can: ['Search a street, building or work order number.', 'Open the evidence or the work order from any step.'],
      tips: ['Open a timeline with “View timeline” on a building or a work order.'],
    },
  },
  requests: {
    head: {
      title: 'Requests', shows: 'Zonal offices asking you to analyse a street in their zone.',
      colours: [{ color: 'var(--ns-sodium)', label: 'Waiting for your decision' }],
      can: ['Approve or decline each request, with a note.', 'Start an approved request on the map: it opens already picked, with its coverage and cost.'],
      tips: ['Approving starts nothing by itself: Start on the map does, so you always see the cost first. The request then shows “Started”.'],
    },
    zonal: {
      title: 'Requests', shows: 'Streets your office asked Head office to analyse, and their answers.',
      colours: [{ color: 'var(--ns-sodium)', label: 'Waiting for Head office' }],
      can: ['Ask for new streets from the map (Request analysis in the top bar).', 'See if each request was approved, declined or started.'],
      tips: [],
    },
  },
  settings: {
    head: {
      title: 'Settings', shows: 'How your corporation is set up: zones, which zone each area is in, users, due dates and when late work moves up.',
      colours: [],
      can: ['Add or rename zones and move areas between them.', 'Add users, switch them off, reset a password.',
        'Change the days a new work order gets, and the escalation steps.', 'Connect GIS software (QGIS, ArcGIS) to the city’s map data.'],
      tips: ['A reset password is temporary: the person chooses their own at the next sign-in.'],
    },
    zonal: {
      title: 'Settings', shows: 'Your field staff: their department and the wards each one covers.',
      colours: [],
      can: ['Set the wards of each field person: new work of those wards goes to them by itself.', 'Switch the Today card on or off for yourself.'],
      tips: ['A ward with nobody, or with two people of the same department, ends up in “No person” on Orders.'],
    },
  },
  audit: {
    all: {
      title: 'Audit', shows: 'Who did what, and when. Every sign-in, decision, assignment and change is written here and cannot be changed afterwards.',
      colours: [],
      can: ['Filter by person, action or date.', 'Download it as a spreadsheet.', 'Check that nothing was altered (Check integrity).'],
      tips: ['“system” rows are the automatic deadline check.'],
    },
  },
  trust: {
    head: {
      title: 'Trust', shows: 'How accurate the system is, measured on real examples, and what it cannot do yet.',
      colours: [{ color: 'var(--ns-discrepancy)', label: 'Measured and passed' }, { color: 'var(--ns-sodium)', label: 'Not verified yet' }],
      can: ['See each number with how many examples it was checked on.', 'Read what was tried and dropped.'],
      tips: ['Quote these numbers, not guesses: each one says how it was measured.'],
    },
  },
  hood: {
    head: {
      title: 'System', shows: 'How the photos of a street became findings: the steps, what was kept or dropped at each, the time and the cost.',
      colours: [],
      can: ['Pick an area to see its run.', 'Switch between plain words and technical detail.'],
      tips: ['Use it to explain to someone why a building has no answer.'],
    },
  },
  jobs: {
    head: {
      title: 'Jobs', shows: 'Every analysis: the ready-made areas and every street analysed from the app, with status, time and cost.',
      colours: [{ color: 'var(--ns-sodium)', label: 'Running or waiting' }],
      can: ['Follow a running analysis.', 'Approve one that costs more than the cap, or cancel one.'],
      tips: ['“Analysis off” means the analysis computer is not connected: new streets wait in the queue.'],
    },
  },
  field: {
    field: {
      title: 'My jobs', shows: 'The places your zonal office asked you to check, nearest or oldest first.',
      colours: [{ color: 'var(--ns-ink)', label: 'To visit' }, { color: 'var(--ns-sodium)', label: 'Due soon' }, { color: 'var(--ns-no-record)', label: 'Late' }, { color: 'var(--ns-discrepancy)', label: 'Sent' }],
      can: ['Tap a job, look at the photo, answer Yes, No or Not sure.', 'Add your own photo or a note, then Send.', '“Open in Google Maps” walks you there.'],
      tips: ['No signal? Your answer waits on the phone and goes by itself later.', 'Answer at the place: the app notes if you were on site.'],
    },
  },
}

export function helpFor(page: Page, role: HelpRole | null | undefined): Help | null {
  const e = H[page]
  if (!e) return null
  return (role && e[role]) || e.all || e.head || e.zonal || null
}
