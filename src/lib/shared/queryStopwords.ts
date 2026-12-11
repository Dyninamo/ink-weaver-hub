/**
 * Words that never identify a venue on their own in an "ask your ghillie"
 * question: ordinary English, weather and time words, angling vocabulary, and
 * the generic place nouns that turn up inside venue names ("Mill", "Hill",
 * "Court", "Farm").
 *
 * Why this exists: the venue matcher used to accept ANY leftover word of 3+
 * letters that was a whole word in some venue name. "best dry flies for brown
 * trout" resolved to "Darlington Brown Trout AA North Bank - River Tees",
 * "hot sunny day" to "Great day at Lyepole (Lugg)", "new flies to try" to
 * "New Mills Trout Fishery". A word in this list can still be PART of a match
 * ("new mills", "paper mill", "upper irfon") but cannot carry one alone.
 *
 * Deliberately NOT here, although they are English words, because anglers
 * call the river by the bare word: test, dove, eden, dee, dart, otter, arrow,
 * swale, spey, avon, wye, usk.
 *
 * Pure data — no imports — so venueQuery stays unit-testable.
 */

const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);

const ENGLISH = words(`
  about above after again all also any anyone anything are around ask away
  back bad because been before being below best better between big bit both
  but can cannot come coming could day days did does doing done down during
  each either else end enough even ever every everyone everything everywhere
  far few find first from full get getting give goes going gone good got great
  had half hard has have having help her here him his hour hours how into its
  just keep kind know last late later least less let like likely little long
  look lot lots made make many may maybe might more most much must near nearly
  need never new next nice none not nothing now off often old once one only
  onto other our out over own past people place please put quite rather real
  really right same say see seem seen she should show side since some someone
  something soon sort still such sure take tell than thank thanks that the
  their them then there these they thing things think this those though time
  times too try trying two under until upon use used using very want was way
  ways week weeks weekend well went were what when where whether which while
  who why will with within without work works worked working worth would year
  years yes yet you your
  dont cant wont isnt arent doesnt didnt wasnt shouldnt wouldnt couldnt havent
  ive youre theyre thats theres
  one two three four five six seven eight nine ten dozen hundred couple
  north south east west northern southern eastern western central
  county region area local nearby wales scotland england ireland britain
  welsh scottish english irish british
  red blue green black white yellow orange pink purple olive brown grey gray
  gold golden silver dark light bright pale
  big bigger small smaller large larger little tiny huge long longer short
  shorter high higher low lower upper middle mid top bottom deep deeper shallow
  shallower fast faster slow slower heavy heavier fine finer thin thick wide
  narrow open clear clearer coloured colored dirty clean fresh quiet busy easy
  difficult tricky tough great amazing poor decent
  go going move moving stay start stop change switch choose pick bring carry
  wear wearing buy sell hire book visit travel drive walk wade park arrive
  leave catch caught catching land landed lose lost miss missed hook hooked
  rise rising rose drop dropped dropping fall falling fell lift lifting pull
  pulling strip stripping cast casting retrieve retrieving hang drift drifting
  anchor anchored troll watch watching read reading spot spotted stalk
  stalking feed feeding fed take taking took hold holding sit sitting lie lying
  show showing swirl swirling follow following chase chasing
`);

const WEATHER_AND_TIME = words(`
  weather forecast conditions condition wind windy breeze breezy gust gusty calm
  rain rainy raining shower showers drizzle wet dry sun sunny sunshine cloud
  cloudy overcast dull fog foggy mist misty frost frosty ice icy snow storm
  stormy thunder hot hotter warm warmer mild cool cooler cold colder freezing
  heat humid pressure temperature temp degrees level levels flow flood flooded
  spate drought
  morning afternoon evening night dawn dusk midday noon lunchtime sunrise
  sunset early daytime tonight yesterday daily
  spring summer autumn winter season seasonal month months
  january february march april june july august september october november
  december jan feb mar apr jun jul aug sep sept oct nov dec
  mon tue tues wed thu thur thurs fri sat sun
`);

const ANGLING = words(`
  fish fishing fished fisher fishers fisherman angler anglers angling angle
  trout brown brownie rainbow rainbows blue tiger sparctic char grayling salmon
  grilse sewin sea pike perch coarse carp roach chub dace barbel stockie
  stocked stocking stock wild resident fry parr smolt
  fly flies pattern patterns dry dries wet wets nymph nymphs nymphing emerger
  emergers buzzer buzzers lure lures streamer streamers booby boobies blob
  blobs fab fabs diawl bach cormorant damsel daddy daddies hopper hoppers
  spider spiders klinkhammer klink sedge caddis mayfly mayflies olive olives
  dun duns spinner spinners midge midges gnat hawthorn heather beetle ant ants
  shrimp scud snail corixa hoglouse bloodworm squirmy egg eggs minkie zonker
  humungus snake nomad muddler bung indicator dropper droppers point team
  cdc hare pheasant tail peacock gold bead beadhead tungsten hackle foam
  rod rods reel reels line lines leader leaders tippet tippets fluoro
  fluorocarbon mono copolymer floating floater intermediate sinking sinker
  midge tip sink di3 di5 di7 weight weighted tackle gear kit net waders wading
  boots jacket glasses hat licence permit ticket tickets price prices cost
  costs rules limit limits bag catch release barbless
  bank banks boat boats float tube shore margin margins dam tower lodge
  jetty pontoon inlet outlet bay bays point corner shallows deeps drop
  weed weedbed weedbeds reed reeds tree trees bridge weir pool pools run runs
  riffle riffles glide glides pocket pockets beat beats stretch section bend
  bends crease seam tail head upstream downstream surface subsurface depth
  water waters
  tactics tactic method methods technique techniques approach setup rig rigs
  retrieve figure roly washing static drift loch style euro czech french
  hatch hatches hatching rise rises feeding takes taking sport session
  advice tips tip help guide report reports rating score prospects
  size sizes colour colours color colors hook hooks
`);

const PLACE_NOUNS = words(`
  abbey alliance amateur arms association backs barn beat boat brick bridge
  cafe canal castle centre center church clay club coffee corner cottage
  cottages court crag cross dare dean district drive eagle elbow estate farm
  farms forest foundation free game grant green grove hall hill hills hobby
  holiday home hotel house hundred hut huts inn instructor island isle jubilee
  lane lion lodge ltd llp maize manor meadow meadows mere mill mills moon
  mouth oak oaks orchard paddock paper paradise passport pavilion pike pikes
  pub rib riding rock rocks royal scheme school scout sea shop smokery society
  spread spring springs swan tank tanks temple tops town trust valley village
  watch wood woods yard kingfisher private public syndicate members member
  day ticket free stretch season
`);

export const COMMON_QUERY_WORDS: ReadonlySet<string> = new Set([
  ...ENGLISH, ...WEATHER_AND_TIME, ...ANGLING, ...PLACE_NOUNS,
]);

/** Candidate base forms of an inflected word: "dropped" → drop, "rising" →
 *  rise, "flies" → fly, "sunny" → sun, "deeper" → deep. Crude on purpose; it
 *  only ever widens the stop list. */
function baseForms(w: string): string[] {
  const out: string[] = [];
  const push = (stem: string) => {
    if (stem.length < 3) return;
    out.push(stem, `${stem}e`);
    // doubled final consonant: dropp → drop, bigg → big, sunn → sun
    if (stem.length >= 4 && stem[stem.length - 1] === stem[stem.length - 2]) out.push(stem.slice(0, -1));
  };
  if (w.endsWith('ies')) out.push(`${w.slice(0, -3)}y`);
  for (const suffix of ['ing', 'est', 'ed', 'er', 'es', 'ly', 's', 'y']) {
    if (w.endsWith(suffix)) push(w.slice(0, -suffix.length));
  }
  return out;
}

/** True for a word that cannot identify a venue by itself. */
export function isCommonQueryWord(word: string): boolean {
  const w = word.toLowerCase();
  if (COMMON_QUERY_WORDS.has(w)) return true;
  return baseForms(w).some(b => COMMON_QUERY_WORDS.has(b));
}
