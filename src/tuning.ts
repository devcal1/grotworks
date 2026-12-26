/** Every balance and feel number in the game. Distances in metres, times in seconds. */
export const TUNING = {
  net: {
    stepsPerSecond: 30,
    snapshotsPerSecond: 20,
    /**
     * Inputs the server holds back to absorb uneven arrival. Each time a player runs dry their
     * cushion grows by one, up to the maximum; it shrinks again after a steady spell.
     */
    inputCushion: 2,
    maxInputCushion: 5,
    steadySteps: 600,
    /** This many inputs beyond the cushion and the server works through two per step. */
    inputBacklog: 4,
    maxQueuedInputs: 30,
    /** Steps without input before the server moves a player on its own. */
    starvedSteps: 15,
    /** How long a dropped goblin waits, asleep, for its player to return. */
    rejoinSeconds: 90,
    /** How long an empty room survives. */
    emptyRoomSeconds: 600,
    /** Limits on abuse, well clear of real players: a browser sends about 30 messages a second. */
    messagesPerSecond: 120,
    messageBurst: 900,
    /** How long a new connection has to say who it is. */
    helloSeconds: 15,
    mostConnections: 200,
    /** Wrong crew codes one visitor may try, and the seconds each takes to be forgiven. A saved crew is only as safe as its code. */
    wrongCodes: 12,
    codeSeconds: 30,
  },
  crew: { max: 4 },
  /** Bots that make up a crew's numbers. */
  bots: {
    /** Seconds a post is kept for a person who has let go of it. */
    waits: 6,
    /** Seconds a switch or the engine is left as a person set it, and how near they must have stood. */
    defers: 60,
    near: 2.5,
    /** Seconds one stands about before starting on something new. */
    dithers: 2,
    /** Seconds they mean to stay at the race's wreck. */
    stay: 150,
    /** Seconds they let people look round the aeroplane before they take the wheel and go. */
    lets: 40,
  },
  goblin: {
    radius: 0.27,
    height: 1.26,
    crouchHeight: 0.76,
    eye: 1.1,
    crouchEye: 0.62,
    /** How long a gesture lasts. */
    signSeconds: 2.4,
    walkSpeed: 3.3,
    crouchSpeed: 1.5,
    groundGrip: 14,
    airGrip: 3,
    jumpSpeed: 4.7,
    gravity: 14,
    maxFall: 20,
    /** Tallest ledge walked up without jumping. */
    stepHeight: 0.25,

    /** How fast it goes up and down ladders, and how near one it must be to take hold. */
    climbSpeed: 2.1,
    ladderReach: 0.6,

    /** Water this deep starts to slow a goblin, and this deep lifts it off its feet. */
    wadeDepth: 0.15,
    swimDepth: 0.95,
    /** Speed left when wading at chest height. */
    wadeSlow: 0.42,
    swimSpeed: 1.9,
    /** How deep the feet hang when afloat, and how fast it dives and rises. */
    floatDepth: 0.92,
    diveSpeed: 1.5,
    /** Ledge a swimmer can clamber over. */
    swimClimb: 0.4,
    /** Sliding to a stop on one's back. */
    downGrip: 2.2,
  },
  leaks: {
    /** Seconds before the first, then between them, at random within the range. */
    first: 14,
    every: [50, 90],
    /** Hull strain makes them come this many times sooner, on top of the usual. */
    strained: 1.6,
    /** Seconds of creaking at the very spot before a leak opens. */
    omen: 5,
    /** Chance that a second opens somewhere else moments later. */
    pairChance: 0.4,
    mostOpen: 6,
    /** Seconds from the first drip to a full breach. */
    growSeconds: 60,
    /** Cubic metres a second through a full breach. The whole sub holds about 760. */
    fullRate: 0.68,
    /** Size (0 to 1) at which the water comes as a jet. */
    jetAt: 0.5,
    jetReach: 3,
    jetWidth: 0.3,
    /** How hard a jet throws a goblin, how long it lies there, and how long before it can be hit again. */
    jetPush: 5.5,
    downSeconds: 1.7,
    mercySeconds: 2.5,
  },
  /** By how many are aboard, one to four: how often leaks come, how fast they pour, and what a ram does. */
  crewed: {
    /** How eagerly fire grows and spreads, and worn wiring gives way. */
    fire: [0.4, 0.5, 0.8, 1],
    pace: [0.4, 0.55, 1, 1.3],
    pour: [0.8, 1, 1.1, 1.2],
    /** Leaks the hunter's ram opens. */
    rammed: [1, 2, 2, 3],
  },
  air: {
    /** How long a full tank lasts a crew at rest, whatever its size. */
    minutes: 40,
    /** Hammering and pumping take this many times the air. */
    work: 1.8,
    /** Seconds from a full breath to drowning, to choking once the tank is empty, and to recover. */
    drownSeconds: 14,
    chokeSeconds: 22,
    recoverSeconds: 4,
    /** The bell by the gauge rings as the tank falls past these. */
    bells: [0.5, 0.25, 0.1],
  },
  spares: {
    /** Seconds until a dead goblin's player is back, and how much of the tank the new one brings to life. */
    seconds: 20,
    air: 0.06,
    /** Climbing out of the barrel: how long, how far up, and the hop at the end. */
    climbSeconds: 1.6,
    climb: 1.2,
    hop: 3.2,
    pop: 3,
  },
  wipe: {
    /** Seconds before anyone can dive again, and before the sub does so by itself. */
    pause: 3,
    longest: 40,
  },
  repair: {
    reach: 1.6,
    /** Seconds of hammering for the smallest and the largest leak. */
    seconds: [3, 9],
  },
  parts: {
    /** Planks, iron plates and copper coils in the rack when she sails. */
    racks: [8, 8, 3],
    /** How many more of each there can ever be lying about, out of crates and broken salvage. */
    spare: [10, 8, 5],
    /** Share of leaks that are sprung iron, and want a plate. */
    iron: 0.4,
    /** The sub's leaks take this many times longer to open up, since mending them means a walk. */
    slower: 2,
    rags: {
      /** Seconds to stuff a leak, seconds until the rags are out again, and how much of the water they stop. */
      seconds: 2.2,
      lasts: 34,
      stops: 0.75,
      /** How fast a stuffed leak still grows, and the size at which it spits them back. */
      grows: 0.5,
      tooBig: 0.7,
    },
    /** Seconds to break up a piece of salvage, how many parts a heavy one makes, and how loud it is. */
    breakSeconds: 3.5,
    heavy: 3,
    noise: 0.5,
    /** Planks, plates and coils in a crate of fittings. */
    crate: [3, 2, 1],
  },
  /** What brass buys, and what losing the sub costs. See yard.ts. */
  yard: {
    price: { crate: 80, rope: 110, slam: 130, tanks: 160, screw: 210, ribs: 270 },
    /** Seconds of holding E to buy, so that nobody spends the crew's brass by accident. */
    buySeconds: 1.2,
    /** Metres of the longer rope. */
    cable: 62,
    /** How much more air the second tanks hold than one, the share of the screw's noise that is left, and metres deeper that the ribs let her go. */
    tanks: 1.5,
    hushed: 0.5,
    braced: 30,
    /** Seconds of hauling on the slamming lever, and how loud it is. */
    slamSeconds: 0.5,
    slam: 0.3,
    /** Brass for raising a lost vessel, for each hole left in her and each thing fitted to her, and the most of the tin it can take. */
    bill: { raise: 20, hole: 4, ware: 5, most: 0.5 },
  },
  /** What goblins learn by doing. See trades.ts. */
  trades: {
    /** Practice that each takes: seconds at the sonar under way, seconds steering with way on her, loads of coal, leaks fitted, boxes mended or saved, and seconds in the sea. */
    needs: { ears: 600, pilot: 660, stoker: 45, carpenter: 12, sparks: 4, frogman: 480 },
    /** A leap: metres a second upwards, seconds until the next, the share of the tank it blows, how loud it is, and how long a charging beast is fooled by it. */
    leap: { speed: 4.6, rest: 25, air: 0.03, noise: 0.35, fools: 1.6 },
    /** A head of steam: times her usual speed, for how many seconds, the least fire it needs and how much of that it burns, how loud it is, and seconds at the valve. */
    steam: { speed: 1.8, seconds: 16, least: 0.45, burns: 0.33, noise: 0.35, valve: 0.8 },
    /** Seconds to pull the wire out of a sound box. */
    stripSeconds: 1.6,
    /** A thrown harpoon: metres a second, metres it goes, how near counts as a hit, how nearly it must be aimed, and seconds of flight it sinks for. */
    dart: { speed: 17, range: 15, hits: 1.1, aim: 0.95, sinks: 1.2 },
  },
  hatch: {
    /** Seconds of heaving, plus more for each metre the water stands higher on one side. */
    seconds: 0.55,
    perMetre: 1.6,
  },
  water: {
    /** How freely water pours through a doorway; 1 is real water. */
    flow: 0.7,
    /** And down through a ladder's hole. */
    fall: 0.6,
    /** Cubic metres a second that trickle out of each room unaided, and that a crewed pump lifts. */
    seep: 0.012,
    /** And that find their way through the boards to the deck below, so that no corner of a leaning sub stays wet for ever. */
    scupper: 0.09,
    pump: 0.7,
    /** Fastest a doorway's current carries anyone, and how far from it the pull is felt. */
    pull: 3.2,
    pullReach: 1.6,
  },
  /** Picking things up and throwing them. */
  throwing: {
    /** Metres a second at which a thing in flight knocks a goblin down, and for how long. */
    hurts: 3.6,
    downSeconds: 0.7,
    /** How hard it shoves them. */
    push: 0.45,
    /** Faster than this it lands with a crash that can be heard outside. */
    loud: 3.2,
    noise: 0.035,
    /** Walking speed with something heavy in one's arms. */
    laden: 0.72,
  },
  /** How the sub leans under the water inside it. All of the slopes are metres down for each metre along. */
  lean: {
    /** The steepest it goes by the bow or stern, and over to one side. */
    trim: 0.15,
    list: 0.13,
    /** Tonnes times metres forward or aft for about three quarters of that, and tonnes on one side for the same. */
    trimAt: 150,
    listAt: 22,
    /** How quickly it settles, in shares a second. */
    settle: 0.22,
    /** How much a goblin walks faster downhill and slower uphill, and how steep makes one slide standing still. */
    pull: 5,
    slip: 0.1,
    /** Loose things start to slide sooner than this many metres a second for each unit of slope. */
    slide: 13,
    slideAt: 0.045,
  },
  craft: {
    /** Metres a second at full throttle, and the share of the throttle's travel that goes astern. */
    speed: 3.6,
    reverse: 0.5,
    /** How briskly the sub gathers way, stops sliding sideways, rises, and starts to turn. Heavy things are slow. */
    push: 0.16,
    keel: 0.5,
    lift: 0.35,
    swing: 0.7,
    /** Radians a second with the wheel hard over, and metres a second of rise with ballast blown. */
    turn: 0.13,
    rise: 1.5,
    /** Share of each control's travel per second, and how fast a loose wheel comes back. */
    wheelRate: 0.9,
    wheelReturn: 0.7,
    leverRate: 0.55,
    /** How fast the ballast lever settles back to level once nobody has hold of it. */
    trimReturn: 0.1,
    notch: 0.07,
    /** Below this much fire the engine weakens; at none it stops. */
    fullSteam: 0.55,
    /** Seconds a full firebox lasts with the engine idling, and flat out. */
    burnSeconds: [420, 170],
    /** Seconds to shovel in one load of coal, or rake one out, and how much of the firebox it is. */
    stokeSeconds: 0.9,
    shovelful: 0.12,
    /** More fire than this roars, up to so much extra noise. */
    roarAt: 0.8,
    /** Metres of water in the engine room that reach the fire, and how much it loses a second then. */
    douse: 0.55,
    doused: 0.12,
    /** Turns of the flywheel a second. */
    idleTurns: 0.5,
    fullTurns: 2.2,
    /** The sea's current. */
    drift: 0.35,
    /** Water aboard weighs the sub down: metres a second for each tonne, up to a limit. */
    sinkPerTonne: 0.006,
    sinkMost: 1.3,
    shallowest: -5,
    /** Depth in metres where the hull starts to strain, and where strain reaches 1. */
    safeDepth: 100,
    crushDepth: 215,
    bounce: 0.25,
    spin: 0.08,
    /** Knocks harder than this, in metres a second, spring a leak; harder than the second floor everyone. */
    leakAt: 0.7,
    floorAt: 1.7,
    /** Seconds before another knock can do more damage. */
    knockRest: 3,
    /** How close to the bell counts as having arrived. */
    arrive: 42,
  },
  sonar: {
    /** Metres, and how many directions a ping looks in. */
    range: 95,
    bearings: 96,
    restSeconds: 4,
    /** Metres a second the ping's ring crosses the glass. Far slower than real sound. */
    speed: 38,
    /** Rock no higher than this above the keel shows as something to rise over. */
    lowRock: 16,
    /** Passive listening: distance at which a voice is half as loud, own noise that hides everything, and the faintest heard. */
    hearing: 260,
    deafAt: 0.75,
    faintest: 0.02,
    /** How loud the hunter is in each mood, where the bell is 1. */
    hunter: { curious: 0.6, hunting: 0.95, losing: 0.5, stalking: 0.7, fooled: 0.7 },
    /** And a whale. */
    song: 0.32,
    /** And a pack of lampjaws, chattering. */
    pack: 0.8,
  },
  /** How loud each thing is. The sea hears the sum. */
  noise: {
    idle: 0.12,
    engine: 0.4,
    roar: 0.14,
    stoke: 0.04,
    hammer: 0.12,
    pump: 0.07,
    winch: 0.1,
    /** Something heavy landing in the hold, and the whole hold being let go. */
    thump: 0.18,
    dump: 1.4,
    ping: 0.6,
    /** For each metre a second of a knock. */
    knock: 0.4,
    /** Seconds for a sudden noise to die away to a third. */
    fade: 2.5,
  },
  /** The thing that listens. */
  hunter: {
    /** Noise it can stand to ignore. An engine ticking over with one hammer going is well over it. */
    quiet: 0.15,
    /** Interest gained a second for each unit of noise over that, and lost a second in total silence. */
    rouse: 0.045,
    forget: 0.024,
    /** Distance at which noise is half as loud to it, and how far off it counts as being while away. */
    hearing: 90,
    farEar: 60,
    /** Share of the noise hidden by rock in between, or by rock close all round; and how close that is. */
    muffled: 0.6,
    snug: 15,
    /** Interest at which it comes, hunts, stops hunting, and stops being curious. */
    comeAt: 0.3,
    huntAt: 0.65,
    loseAt: 0.4,
    boredAt: 0.15,
    /** Left after a blow. */
    afterwards: 0.55,
    arriveFrom: 120,
    closeBy: 38,
    goneAt: 75,
    speed: { come: 7, curious: 4, hunting: 6, charge: 11 },
    /** Half the length and width of its circles, and how thick it is. */
    circle: [32, 16],
    girth: 1.4,
    /** Metres from the hull when it goes past the windows. */
    passAt: 5.5,
    circleSeconds: [7, 11],
    wonderSeconds: [14, 22],
    recoverSeconds: 14,
    lingerSeconds: 6,
    /** Seconds between calls in each mood. */
    calls: { curious: 9, hunting: 6.5, losing: 8, stalking: 5, fooled: 6 },
    /** Seconds from the call before a charge to the charge itself. */
    warnSeconds: 7,
    /** Longest run it takes at the sub, and the shortest worth taking. */
    runUp: 38,
    leastRun: 20,
    /** How hard it hits and how fast it leaves the sub moving, metres a second. */
    blow: 1.9,
    shove: 1.3,
    /** Metres at which it begins to be felt aboard, and at which that is worst. */
    feltFrom: 42,
    feltFully: 13,
  },
  /** Harmless things that come to look. */
  wildlife: {
    /** Seconds until the first and between the rest, and how many there may be at once. */
    first: 12,
    every: [16, 46],
    most: 3,
    /** Seconds the sea stays empty once the hunter has gone. */
    shy: 14,
    /** How far off they come from, and where they are forgotten. */
    from: 58,
    gone: 74,
    /**
     * For each kind: length and thickness in metres, pace at ease and afraid, how close and how wide it
     * passes, seconds it stops to look, and seconds between its calls.
     */
    whale: { long: 21, girth: 2.4, speed: 2.4, flee: 4.5, pass: [13, 34], stay: 0, sings: 13 },
    ray: { long: 6, girth: 0.8, speed: 2.2, flee: 5, pass: [7.5, 13], stay: 0, sings: 0 },
    eel: { long: 13, girth: 0.7, speed: 1.9, flee: 4.5, pass: [7, 12], stay: 0, sings: 0 },
    squid: { long: 8, girth: 0.9, speed: 2.4, flee: 8, pass: [7.5, 10], stay: 11, sings: 6 },
    angler: { long: 2.6, girth: 0.9, speed: 1.3, flee: 3, pass: [6.8, 9], stay: 16, sings: 0 },
  },
  /** Suits, the diving pot, and the open sea. */
  diver: {
    /** Seconds to get into or out of a suit, and to pass through the pot. */
    dressSeconds: 1.6,
    lockSeconds: 4.8,
    /** Tonnes of sea each diver brings back into the lock. */
    bilge: 1.1,
    /** Metres a second flat out, and how fast an idle diver sinks. */
    speed: 2.5,
    sink: 0.28,
    /** How briskly it answers, and how loosely a limp body does. */
    grip: 1.5,
    limp: 0.5,
    /** Share of a goblin's usual pace left when walking about in a suit. */
    laden: 0.7,
    /** Water this close to the hull is dragged along with it, less and less out to the second. */
    wakeFrom: 0.9,
    wakeTo: 3.6,
    /** How near the hatch to climb back in, and how near the surface a diver can come. */
    reach: 2.3,
    ceiling: 0.8,
    /** Seconds of air in a suit at rest, and how much faster hard swimming uses it. */
    airSeconds: 210,
    effort: 0.6,
    /** Seconds to refill one on its peg, and the share of the sub's tank a whole filling takes. */
    fillSeconds: 45,
    fillAir: 0.03,
    /** Share of the suit's air left when its whistle starts. */
    low: 0.25,
    /** How loud a diver swimming flat out is, and the pot as it floods. */
    noise: 0.3,
    pot: 0.08,
  },
  /** How the hunter goes after a diver. */
  stalker: {
    /** Distance at which a diver is half as loud to it, and the noise it ignores. */
    hearing: 26,
    quiet: 0.05,
    /** Scent gained a second for each unit of noise over that, and lost a second otherwise. */
    rouse: 1,
    forget: 0.13,
    /** Scent at which it turns on a diver, and at which it gives up. */
    noticeAt: 0.6,
    loseAt: 0.12,
    /** Share of a diver's noise that gets past rock, and that reaches it before it has come. */
    muffled: 0.3,
    draw: 0.7,
    /** Seconds spent circling, closing from the first distance to the second. */
    circleSeconds: [9, 14],
    circle: [19, 10],
    /** Seconds from the call before a lunge to the lunge itself, from this far off. */
    warnSeconds: 2.6,
    poiseAt: 13,
    speed: { stalk: 5.5, lunge: 8 },
    /** Seconds a lunge lasts, how near its mouth must come, and scent lost by a miss. */
    lungeSeconds: 3.5,
    bite: 1.5,
    missed: 0.3,
  },
  /** Bringing things up from the bottom. */
  salvage: {
    /** How near a diver must be to take hold of something. */
    reach: 2.1,
    /** Share of a diver's speed left with a light piece, and with one end of a heavy one. */
    slow: { light: 0.8, shared: 0.6 },
    /** Two goblins further apart than this lose their grip. */
    part: 3.6,
    /** Metres of rope on the winch, how fast it reels in with something on it and with nothing, and how far past its end the knot gives. */
    cable: 38,
    reel: 1.1,
    empty: 3.6,
    /** How much of it hangs out under the sub when it is wound right in. */
    hangs: 1.5,
    snap: 14,
    sink: 1.3,
    /** Tonnes each kind weighs, the load that slows the sub's climb most, and by what share. */
    tonnes: { light: 1, heavy: 4 },
    fullLoad: 28,
    burden: 0.62,
    /** What a flask of air puts back in the tank. */
    flask: 0.12,
    /** Seconds of heaving on the red lever, the share of the salvage kept, and how fast the sub goes up. */
    dumpSeconds: 2.5,
    keep: 0.25,
    blown: 4.2,
  },
  /** The harpoons in the lock. */
  harpoon: {
    count: 2,
    /** Seconds between stabs, and how much of that the point is out in front. */
    rest: 0.75,
    out: 0.45,
    /** Metres it reaches to an octopus, and to a shark, which comes to meet it. */
    reach: 2.5,
    shark: 3.1,
  },
  /** What takes hold of the hull and squeezes. The lists are for one to four aboard. */
  octopus: {
    /** Seconds until the first and between the rest, how quickly those pass, how many at once, and how deep the sub must be. */
    first: 150,
    every: [190, 290],
    pace: [0.4, 0.55, 0.85, 1.1],
    most: [1, 1, 1, 2],
    depth: 25,
    /** How far off it comes from, how fast, and how fast it leaves. */
    from: 24,
    speed: 4.5,
    flee: 8,
    stabs: 3,
    /** Share of the sub's speed each one costs, and the tonnes of water it is as good as. */
    drags: 0.15,
    weighs: 12,
    /** Seconds between leaks it springs, and how big they are. */
    squeeze: [40, 60],
    leak: 0.13,
    noise: 0.1,
  },
  /** Drawn by whoever goes out to one of those. */
  sharks: {
    /** Seconds with a diver out until the first, until another, and until they lose interest. */
    first: 5,
    next: 16,
    patience: 9,
    /** By how many are aboard, how many at once. */
    most: [1, 1, 2, 2],
    from: 34,
    girth: 0.9,
    /** Half the width of the rings it swims, from first to last, and seconds between its lunges. */
    circle: [12, 7],
    circleSeconds: [8, 14],
    /** Seconds from arriving to its first. */
    eager: [5, 8],
    /** Seconds it faces its prey first, how long it keeps coming, and how sharply it can steer while it does, in radians a second. */
    warnSeconds: 2.2,
    lungeSeconds: 2.4,
    steer: 0.24,
    speed: { circle: 4.2, lunge: 8, flee: 9 },
    /** How near its mouth must come, and the share of a full suit's air one bite lets out. With less than that left, it is fatal. */
    bite: 1.05,
    rips: 0.5,
    /** Seconds until one that is leaving is forgotten. */
    gone: 6,
  },
  /** What blows out of the ground at the Kettles. See geysers.ts. */
  geyser: {
    /** Seconds it rumbles first, and blows. */
    warns: 5,
    blows: 4,
    /** Metres a second in the middle of it, how high it reaches, how wide it is where it comes out, and how much wider with each metre up. */
    speed: 7.5,
    high: 25,
    wide: 2.4,
    spreads: 0.06,
    /** How near the mouth it knocks a diver silly, and for how long. */
    scalds: 2.2,
    downSeconds: 0.9,
    /** What it does to a sub that is over it: metres a second upwards for each second, and how hard it knocks. */
    lifts: 2.6,
    knock: 0.85,
    /** Share of the sub's noise that the hunter hears over them all, this near. */
    hides: 0.5,
    near: 75,
  },
  /** Things to be done out in the sea by hand. */
  chores: {
    /** How near a diver must be, and seconds with E held for a street lantern and a valve. What is done of a valve stays done. */
    reach: 1.9,
    lantern: 2.5,
    valve: 7,
    /** How near a ping must be sent to one of the crosses on the chart. */
    sounding: 24,
    /** What the noise of it adds. */
    noise: 0.05,
    /** How much of a sub's lamps one street lantern is worth to a lampjaw, and how near she must be to them. */
    glow: 0.25,
    near: 60,
  },
  /** Lampjaws, which come to light. The lists of four are for one to four aboard. See pack.ts. */
  pack: {
    /** Seconds with lights showing until the first visit, and between the rest. */
    first: 95,
    every: [210, 320],
    /** The depths they live at, and how much further down they will follow. */
    depth: [16, 115],
    follows: 15,
    many: [3, 3, 4, 5],
    from: 38,
    girth: 0.5,
    /** How much of the sub's lamps one diver's lantern is worth. */
    lantern: 0.7,
    /** Seconds of light until they are sure of it, and of dark until they have forgotten. */
    rouse: 20,
    forget: 11,
    /** How far off they circle the sub, and a diver in the dark, from doubtful to sure. */
    circle: [22, 13],
    close: [11, 6],
    /** Seconds from making up their minds to the first dart, and between darts. */
    eager: 1.5,
    darts: [2.6, 5],
    /** How often they would sooner have a lantern than a window. */
    fancies: 0.7,
    /** Seconds one turns and stares first, how long it keeps coming, and how sharply it can steer, in radians a second. */
    warnSeconds: 1.2,
    dartSeconds: 3.6,
    steer: 0.7,
    speed: { circle: 4, dart: 8.5, flee: 8 },
    /** How near its mouth must come, and the share of a full suit's air one bite lets out. With less than that left, it is fatal. */
    bite: 0.95,
    rips: 0.2,
    downSeconds: 0.4,
    /** Every so many blows on the windows something gives: a leak this big. */
    cracks: 5,
    leak: 0.1,
    noise: 0.07,
    /** Seconds until they give up whatever happens, and that they take to go. */
    bored: 100,
    gone: 6,
  },
  /** What drinks the sub's current. See ticks.ts. */
  tick: {
    /** Seconds until the first and between the rest, how quickly those pass, and how deep the sub must be. */
    first: 230,
    every: [280, 400],
    pace: [0.4, 0.6, 0.85, 1],
    depth: 30,
    /** How far off it comes from, how fast, and how fast it falls away. */
    from: 20,
    speed: 3,
    flee: 5,
    /** What it takes, lean and fat: as much as a circuit or more. */
    drinks: [0.5, 1.6],
    /** Seconds of drinking until it is as fat as it gets, between the holes it then bites, and how many of those until it has had its fill and drops off. */
    fattens: 170,
    bites: [45, 70],
    holes: 4,
    leak: 0.12,
    noise: 0.06,
    /** Seconds for one goblin to pull off a lean one and a fat one, how near it must be, and seconds until one let go has dug itself back in. */
    pry: [4, 9],
    reach: 2.4,
    regrips: 5,
  },
  /** What is sent off to draw creatures away. See lures.ts. */
  lures: {
    /** How many drummers and flares there are aboard on each dive. */
    many: [2, 3],
    /** How fast one leaves the tube, how soon the water slows it, and seconds before the tube will take another. */
    speed: 15,
    drag: 0.6,
    reload: 3,
    /** How loud the tube is. */
    noise: 0.12,
    drummer: {
      /** Seconds its spring lasts, and how many of those are left once something has hold of it. */
      seconds: 32,
      mauled: 7,
      swims: 1.5,
      sinks: 0.15,
      /** What it adds to the noise in the sea when nothing is about yet; and how far off the hunter will turn aside for it. */
      noise: 0.9,
      hearing: 110,
      /** How sure of the sub the hunter still is when it has done. */
      leaves: 0.22,
      /** How fast it comes, and how near it has to be to bite. */
      speed: 8,
      bite: 2.2,
    },
    flare: {
      seconds: 34,
      swims: 0,
      sinks: 0.5,
      /** How far off lampjaws and the giant see it, how long the giant is dazzled, and how soon lampjaws staring at it forget the sub. */
      seen: 70,
      dazzles: 10,
      forget: 24,
      /** How close they gather round it. */
      circle: [6, 3.5],
      /** How much sooner lampjaws come while one burns and there are none about. */
      calls: 5,
    },
  },
  /** The jars let go through the hull's iron hoops. */
  pulse: {
    /** Seconds of holding the lever, and the share of the jars it takes. */
    seconds: 1.1,
    takes: 0.45,
    /** Metres from the hull that it reaches the hunter, smaller things with teeth, and divers. */
    hunter: 13,
    fish: 13,
    divers: 3.5,
    noise: 0.45,
    /** How sure of the sub the hunter still is. */
    leaves: 0.25,
    /** What a tick makes of it. */
    fattens: 0.4,
    /** Water this deep over a goblin's feet knocks it down, for so long; and a diver for longer. */
    wades: 0.2,
    downSeconds: 0.9,
    diverSeconds: 2,
    /** A box this damp burns out. */
    damp: 0.05,
  },
  /** From the dock and back to it. */
  /** What stands in the gulf. It goes by movement. */
  giant: {
    /** Its eyes come round every so many seconds, and are open for this many of them. */
    every: 40,
    open: 26,
    /** It sees what is deeper than this, and so far off. */
    below: -161,
    sight: 150,
    /** Its breath is heard on the sonar from so deep, and so near. */
    heard: { depth: -130, from: 190 },
    /** Metres a second that it does not notice, and that are as plain as can be. */
    still: { sub: 0.55, diver: 0.8 },
    flat: { sub: 1.6, diver: 2.2 },
    /** Seconds of plain movement that rouse it from nothing to reaching out. */
    rouse: { sub: 19, diver: 46 },
    /** Seconds without any until it has forgotten; and with its hand out, feeling about. */
    forget: 30,
    gropes: 11,
    /** Interest at which it groans and leans nearer, and at which it settles again. */
    stirsAt: 0.4,
    boredAt: 0.12,
    /** Metres a second the hand comes, for how many seconds after something last moved, and how near it must be to catch a diver. */
    speed: 6,
    lingers: 0.5,
    grabs: 2.6,
    /** What it does with a sub: how fast and how far it draws her out, and to what depth. */
    draws: { speed: 0.9, far: 24, depth: -188 },
    /** Seconds of nobody stirring until it puts her down; seconds of stirring it will bear; and the least between squeezes. */
    calms: 9,
    patience: 1.6,
    firstSqueeze: 5,
    between: 7,
    /** After so many it has had enough of her anyway. How hard each is, in metres a second, as a blow would be. */
    squeezes: 4,
    hard: 1.2,
    /** A goblin walking faster than this can be seen through a lit window. */
    walks: 0.9,
    /** Seconds until it can be roused again: after nothing came of it, and after something did. And how long it takes to go. */
    rest: 20,
    sated: 80,
    gone: 16,
  },
  voyage: {
    /** Where the sub lies when it casts off. */
    top: -9,
    /** It is home once it is back this high, having once been this deep. */
    surface: -5.6,
    deep: -40,
    /** Seconds until casting off once everyone is aboard, and once anyone is. */
    castOff: 3,
    patience: 45,
    /** Seconds before the first leak. */
    grace: 50,
  },
  /** The bombing raid. */
  raid: {
    /** Goblins in the barrel at the start. */
    spares: 6,
    /** Seconds of ringing the bell to give up and go home. */
    bellSeconds: 3,
    /** Metres above the ground, among the clouds, where she means to fly, and how high she can. */
    height: 1500,
    ceiling: 2300,
    /** The best she can climb, in metres a second, on no engines, one, two, three and four. */
    climbs: [-10, -5, -1.6, 0.4, 8],
    /** How fast everything goes wrong, by how many are aboard. */
    crewed: [0.4, 0.55, 0.8, 1],
    fly: {
      /** On the runway: metres a second each second from each engine, and how hard she brakes. */
      rolls: 0.29,
      brakes: 4.5,
      /** Metres a second below which her wings do not hold her, and how hard she then drops. */
      lifts: 34,
      drops: 22,
      /** Metres a second on no engines, and more for each. */
      glides: 28,
      each: 3.5,
      /** How far she banks, in radians, and seconds to do it. */
      bank: 0.42,
      leans: 1.2,
      /** Metres a second down with the wheel pushed, and the height near the ground at which that is halved. */
      dives: 8,
      cushion: 16,
      /** How hard dead engines drag her round. */
      drags: 0.045,
      /** Metres a second down for a good landing, a rough one, and one in a field. More is a crash. */
      smooth: 2.6,
      rough: 6,
      astray: 4.6,
    },
    engine: {
      /** Seconds a full firebox lasts, and how fast it burns before she sets off. */
      lasts: 300,
      idles: 0.08,
      /** Power falls away below this much. */
      sags: 0.18,
      /** Seconds to warm up, or cool down by itself. */
      warms: 30,
      /** How much hotter or cooler a second of a goblin's attention makes it. It is over its fit once this cool. */
      cools: 0.13,
      cooled: 0.45,
      /** Seconds from the first flame until it is all alight, and how long it then hangs on. */
      burns: 42,
      hangs: 16,
      /** Seconds between fits, for a crew of four. */
      fits: [38, 75],
    },
    /** Fuel bricks and boards she sets out with. */
    bricks: 60,
    boards: 26,
    hole: {
      /** How often she tears, against how often the sub leaks. */
      pace: 0.62,
      /** What a full one costs her, in engines. */
      sinks: 0.4,
      /** How far off one pulls, in metres, how hard at its edge, in metres a second, and the most that several do together. */
      reach: 2.8,
      pull: 3,
      most: 2.1,
      /** How big it is before a goblin goes out through it, how near, and after how many seconds. */
      takes: 0.5,
      near: 0.85,
      seconds: 0.35,
    },
    /** What throwing out something heavy, something light, or losing an engine is worth, in engines. */
    lighter: { heavy: 0.06, light: 0.025, engine: 0.12 },
    line: {
      /** Metres of line a goblin dangles on, how fast each pair of hands hauls it, and seconds until it parts. */
      long: 11,
      haul: 1.8,
      lasts: 75,
    },
    /** How much of the smoke in her blows away each second, and how much more with the bomb doors open. */
    draught: 0.045,
    airing: 0.14,
    /** Share of the pay that a rough landing costs. */
    dents: 0.3,
    /** How near the city's middle counts as having been there. */
    there: 1200,
    /** Everything here that is a list goes by the kinds of bomb: plain, chickens, bouncer, Special. */
    bombs: {
      gravity: 9.8,
      /** How many are in the works at the start, and how many plain ones are in their racks already. */
      stock: [5, 3, 3, 1],
      ready: 2,
      /** What each weighs, in engines, and seconds for one pair of hands to winch it to a rack. */
      weighs: [0.01, 0.008, 0.012, 0.25],
      winds: [9, 8, 10, 26],
      /** How big each bang is, against the plain one's, and how far off one of size 1 brings down a landmark, in metres. */
      big: [1, 0.14, 0.32, 3.2],
      reach: 62,
      /** The smallest that does anything to the Guildhall. */
      tough: 2,
      /** How many chickens to a crate and how far they get, and how far the bouncer goes between bounces. */
      chickens: 7,
      scatter: 120,
      skips: 95,
      /** How often one catches on its hook, and seconds to kick it loose. */
      jams: 0.16,
      kicks: 1.3,
      /** Seconds for two goblins to set the Special's fuse. */
      arms: 5,
      /** Seconds for the doors to open, and what they cost her open, in engines. */
      doors: 2.2,
      drags: 0.3,
      /** Seconds between one and the next. */
      rests: 0.4,
      /** How far a blast throws her, at 1500 metres from a plain one. */
      heaves: 2.6,
    },
    /** The turrets. A gun fires for as long as it is held, and gets hot. */
    guns: {
      /** Seconds between shots, what each adds to the heat, and how much of it goes in a second. At 1 it stops until it is down to `cooled`. */
      every: 0.14,
      heats: 0.05,
      cools: 0.2,
      cooled: 0.25,
      /** Metres it carries, and how near the line of it counts: metres, and more for each metre off. */
      range: 260,
      wide: 0.6,
      spreads: 0.008,
    },
    /** What the gnomes send up. Lists go by how many are aboard. */
    foes: {
      /** Seconds from leaving the ground to the first of them, and from the last of one lot to the next lot. */
      first: 45,
      every: [32, 58],
      /** How near the city's middle they leave her to its guns, and how near home they leave her alone. */
      city: 1700,
      home: 3200,
      /** Above this many metres nothing with pedals will follow her. */
      thin: 1900,
      /** Seconds in cloud before they have lost her. */
      loses: 3,
      copter: {
        /** Metres off when they are first seen. */
        sees: 330,
        many: [1, 1, 2, 3],
        /** Shots to bring one down, and how big it is to a gunner. */
        tough: 12,
        size: 1.7,
        /** Metres a second, metres off that they keep, seconds they stay, and seconds between bursts. */
        speed: 21,
        keeps: 40,
        stays: 42,
        every: [5, 8],
        /** How often a burst tears her, how big the hole is, and how often an engine catches it instead. */
        hits: 0.34,
        hole: 0.25,
        engine: 0.25,
      },
      goose: {
        /** Heard from a long way off, so that there is time to get to a gun. */
        sees: 640,
        many: [1, 1, 2, 2],
        tough: 4,
        size: 1.6,
        speed: 30,
        /** Radians a second it can turn. She can turn faster than it can follow. */
        turns: 0.13,
        /** Metres from an engine that counts as having flown into it. */
        near: 2.6,
        /** How much of the engine is alight at once. */
        lights: 0.65,
      },
      balloon: {
        many: [1, 1, 1, 1],
        tough: 14,
        size: 3,
        /** Metres a second that it rises. */
        speed: 7,
        /** How many get out of it. */
        lands: [1, 1, 2, 2],
      },
      gnome: {
        /** Metres a second on foot, seconds to undo a panel, how big a hole that leaves, and seconds to get up again. */
        walks: 0.9,
        undoes: 14,
        hole: 0.3,
        dazed: 3.5,
      },
    },
    /** The gnomes' airship, on the way home. Lists go by how many are aboard. */
    decorum: {
      /** Metres from the city at which it may heave into sight, and seconds it waits for others to have done with her. */
      from: 2600,
      waits: 15,
      /** How near the city and home it leaves her alone, and the most seconds it stays. */
      city: 1900,
      home: 2600,
      stays: [60, 70, 110, 150],
      /** Metres off that it keeps, metres a second against hers, and radians a second it turns. */
      keeps: 165,
      speed: 20,
      turns: 0.15,
      /** Shots to burst each bag, how big one is to a gunner, and how far apart they are. */
      tough: [12, 18, 28, 36],
      size: 6,
      apart: 17,
      /** Seconds for the ports to open, for the shot to get here, and from one broadside to opening them again, with more for each bag gone. */
      opens: 4,
      flies: 2.2,
      every: 11,
      slower: 4,
      /** How many metres short of true some of it goes. Nearer than the first of these it tears her, and nearer than the other it shakes her and may. */
      strays: 5,
      tears: 7,
      shakes: 15,
      grazes: 0.35,
      /** Holes, how big, and how often an engine is hit as well. */
      holes: [1, 1, 2, 2],
      hole: 0.4,
      engine: 0.25,
      /** Seconds in the open before it finds her again, how often it will look, and how long it takes to go. */
      finds: 14,
      escapes: 2,
      leaves: 14,
      /** Brass for bringing it down, whatever the job was. */
      pays: 50,
    },
    /** Ice on the engines: above so many metres it grows, for so many seconds to the full, and below the other it melts. */
    ice: { above: 1800, grows: 80, below: 1650, melts: 30, /** How much of an engine's power it takes, and how fast it is chipped off. */ costs: 0.7, chips: 0.3 },
    flak: {
      /** Metres from the middle of the city within which she is shot at, and beyond which the next time counts as another pass. */
      range: 1500,
      leaves: 1900,
      /** Seconds before the first of each pass is fired, and that each is in the air. */
      wakes: 4,
      flies: 5,
      /** Seconds between them, by pass. */
      every: [3.6, 1.8, 1, 0.65],
      /** How far they miss by in metres, before the lights have her and once they do. */
      miss: [110, 34],
      /** Seconds to learn which way she is going, and to close on where she is, and how near the lights must point. */
      learns: 5,
      closes: 3,
      beam: 45,
      /** Within how many metres one tears her, and one shakes her. */
      tears: 34,
      shakes: 95,
      /** How big the hole is, and how often it is an engine that is hit instead. */
      hole: 0.35,
      engine: 0.2,
      /** Seconds that one is remembered for, as smoke. */
      lingers: 9,
    },
  },
  /** The other mission, under sail. */
  race: {
    /** Goblins in the barrel at the start. */
    spares: 6,
    /** Seconds of ringing the bell to give up and go home. */
    bellSeconds: 3,
    /** Seconds of fair weather once she is out, and then how long the storm takes to reach its worst. */
    fairSeconds: 60,
    buildSeconds: 560,
    /** How much of the deck's true lean pulls at goblins and loose things. */
    tips: 0.8,
    /** Metres she settles for each tonne of water in her. */
    settles: 0.0075,
    /** Waves count for this much of their height when they come aboard or sweep goblins away. They were made a fifth higher to look at, not to drown in. */
    felt: 0.88,
    /** How freely the sea comes over her low sides, how freely it runs off again, and through the slots at the deck's edge. */
    ships: 2.5,
    /** Metres higher than the sea itself that its splashing reaches in the worst weather. */
    splash: 0.86,
    sheds: 1.7,
    /** With full way on her, the share of a wave from dead ahead or astern that her ends throw aside. */
    flare: 0.7,
    scuppers: 0.9,
    /** A wave this deep over her side throws open the covers near it. Shut, each still lets this many tonnes a second through under a metre of water. */
    bursts: 1.1,
    seams: 0.12,
    /** The same by how many are aboard, one to four. */
    crewed: [0.45, 0.45, 0.8, 1.1],
    /** How often leaks come, against the sub, by how many are aboard. The storm strains her as depth does the sub. */
    leaks: [0.55, 0.64, 0.8, 0.8],
    /** Share of the gun deck that is full when she founders, how fast she then goes down, and seconds until she has gone. */
    founders: 0.8,
    sinks: 0.55,
    sinkSeconds: 9,
    /** A wave this far over her side sweeps goblins off their feet: metres a second, more for each metre, the most, and seconds on their backs. */
    sweep: { at: 0.4, speed: 3, perMetre: 3, most: 7.5, seconds: 1.5 },
    /** Seconds to climb the rope ladder from the sea, and how far from her a diver is left behind. */
    climbs: 1.4,
    strays: 95,
    /** How near the rail or the mast one must be to hang on to it. */
    grasp: 0.75,
    /** Overboard: metres a second one is carried off and can paddle, and how far away is lost for good. */
    drift: 1.15,
    paddle: 0.6,
    lost: 30,
    /** How much of her own speed leaves them behind. All of it would leave no time for a rope. */
    outrun: 0.22,
    /** How deep one floats out there, thrashing: higher than in a flooded room. */
    bobs: 0.66,
    /** The ropes at the rail: how far one can be thrown, seconds until it is there, and metres a second hauled by each goblin. */
    rope: { reach: 26, throwSeconds: 0.9, haul: 3.4, slack: 0.5 },
  },
  /** The race's course. See course.ts. */
  course: {
    /** Each leg out: the way it goes (clockwise from +X), how long it is, and how far to starboard of it a rock lies in the way, if one does. The wind comes from about -0.14. */
    legs: [
      { way: 0.76, long: 225 }, { way: 1.15, long: 250, rock: 9 }, { way: 0.62, long: 235 },
      { way: 1.25, long: 260, rock: -8 }, { way: 0.75, long: 235, rock: 7 }, { way: 1.1, long: 235 },
    ] as { way: number; long: number; rock?: number }[],
    /** Metres of open water before the start line. */
    before: 65,
    /** Half the width of a gate, and how near the far light she must come to have rounded it. */
    wide: 17,
    rounds: 34,
    /** Striking a rock: the least and most leaks sprung, by speed, the share of her speed left, and seconds before another can hurt. */
    leaks: [1, 3],
    keeps: 0.25,
    mercy: 3,
    /** A knock harder than this, in metres a second, floors everyone and springs a leak. */
    hard: 1,
  },
  /** The sea about the far light, and the wreck in it. See shallows.ts. */
  shallows: {
    /** Metres deep, how far that reaches, and how much deeper it is beyond. */
    deep: 14,
    wide: 85,
    falls: 45,
    /** Metres a second the swell rocks divers to and fro in the worst weather. */
    surge: 0.4,
    /** Metres of the salvage rope that hang from its arm over the ship's side. */
    hangs: 5.6,
  },
  anchor: {
    /** Seconds to let go, and seconds of chopping to be rid of it. */
    drops: 1,
    cuts: 2.5,
    /** Metres of cable, and metres a second it runs out, each goblin heaves in, and comes in slack. */
    scope: 16,
    runs: 5,
    heaves: 0.62,
    slack: 2.4,
    /** Share of the usual leaks that come while she lies to it. */
    eases: 0.6,
    /** The deepest water it can reach the bottom of. */
    deepest: 24,
    /** The strength of wind it holds against with her bow on, how much more it feels with her side to it or sail set, and metres a second it drags for what is over that. */
    holds: 1.3,
    beam: 0.35,
    sail: 0.5,
    drags: 2.6,
    /** How briskly she swings to it, how far the storm sheers her to and fro, and how much of that the wheel can stop. */
    swings: 0.35,
    sheers: 1,
    steers: 0.75,
  },
  /** The other ship in the race. See gnomes.ts. */
  gnomes: {
    /** How big she is against ours, how far to starboard of us she starts, and the seconds she will wait for us to get going. */
    size: 0.88,
    aside: 32,
    patience: 40,
    /** Her speed for the same wind and sail, against ours, by how many goblins are aboard. */
    pace: [0.72, 0.76, 0.95, 1.02],
    /** So many metres ahead she has eased off by the first share, and as far behind she has hurried by the second. No more than that. */
    within: 260,
    eases: 0.22,
    hurries: 0.16,
    /** Seconds without headway before the oars come out, metres a second under them, radians a second, how many metres closer she passes rocks, and how many she gains before they are put away. */
    oars: { after: 12, speed: 3.2, turns: 0.45, closer: 6, clear: 25 },
    /** How near the middle of a gate she aims. */
    line: 7,
    /** Tonnes a second she ships in the worst weather side on, and the share of that she ships end on. A great wave from the side adds so many at once. */
    ships: 1.1,
    ends: 0.35,
    drenched: 14,
    /** Tonnes a second through each hole, and out by her pumps. She starts pumping at the first weight, stops at the second, and never holds more than the last. */
    pours: 0.35,
    pumps: 1.15,
    wet: [9, 2, 80],
    /** Seconds to mend a hole. The storm springs one about this often at its worst. */
    mends: 13,
    springs: 75,
    /** The most sail she carries with her hands at the pumps or mending. */
    busy: 0.55,
    /** How often a squall in the worst of it catches her with too much set. */
    slips: 0.3,
    /** Where she anchors: upwind of the wreck and away from the light, on the other side of it from us. */
    upwind: 22,
    beyond: 40,
    /** Seconds at the wreck, least and most, and between one piece and the next coming aboard. With us gone, she goes too, after so many. */
    stay: [120, 165],
    each: 17,
    follows: 12,
    /** What a ball does: so many holes, and this much of her speed gone for good, up to so many times. Anything else only leaves them speechless, so many seconds at this share of their pace. */
    holed: 4,
    batters: 0.07,
    battered: 2,
    speechless: 8,
    dawdles: 0.6,
    /** Their own gun, once provoked: seconds of warning, seconds between shots, how near and far they will try, and how far off they may point it, in radians. */
    gun: { warns: 7, every: 90, near: 16, far: 72, errs: 0.11 },
  },
  /** Cannons. See gunnery.ts and armoury.ts. */
  guns: {
    /** Metres a second out of the barrel, and how fast a shot falls. */
    speed: 42,
    falls: 9.8,
    /** Seconds to swab, ram, run out, and shut the port again. */
    swabs: 3,
    rams: 1.8,
    hauls: 2.6,
    shuts: 1.6,
    /** How often powder goes off early in a barrel nobody swabbed, and how near it is then unwise to stand. */
    early: 0.4,
    near: 1.9,
    /** Seconds on the floor for whoever is behind one, and how hard it pushes them. */
    floors: 1.6,
    push: 4,
    /** How deep the powder room may be under water before its powder is spoilt. */
    dry: 0.35,
    /** Radians they point each way, how low and high, and where they start. */
    wide: 0.6,
    low: -0.3,
    high: 0.5,
    rests: 0.1,
    /** Metres off that a gunner can pick a spot to hit. */
    sees: 110,
    /** How far over or under the gnomes, in radians, is still aimed at them. */
    slack: 0.04,
    /** The barrel's height over the gun deck, and tonnes a second in through a port a metre under. */
    barrel: 0.95,
    pours: 1.1,
    /** A shot that comes down this near the gnomes is taken personally. */
    insults: 22,
  },
  /** The bolt throwers on her rail, and the gnomes', who answer bolts with bolts. */
  throwers: {
    /** Metres a second a bolt flies, seconds to wind one back, and how far to either side it points. */
    speed: 46,
    winds: 1.5,
    wide: 1.15,
    /** Seconds the gnomes keep their heads down after a hit, and their pace meanwhile. So many in her hull spring a leak, if she has none. */
    ducks: 2.5,
    dawdles: 0.86,
    springs: 6,
    /** Theirs: seconds they stay cross after our last bolt lands near them, before their first and between the rest, how near and far they try, and how far off they may point it, in radians. */
    sulks: 25,
    first: 3.5,
    every: [3.5, 6.5],
    near: 9,
    far: 75,
    errs: 0.03,
    /** How near one must pass to knock a goblin down, for how many seconds, and how hard. */
    hits: 0.42,
    floors: 1,
    push: 2.5,
  },
  /** The harpoon gun and its rope. */
  towing: {
    /** Metres a second it flies, and how far to either side of ahead it points. */
    speed: 36,
    wide: 1.2,
    /** Seconds to tie its rope on, wind the gun back, and cut the rope again. */
    ties: 2,
    cocks: 4,
    cuts: 1.5,
    /** The shortest the rope can be wound, metres a second each goblin winds, and how far over its length it parts. */
    least: 15,
    winds: 0.7,
    breaks: 22,
    /** Metres a second each second it speeds us and slows them, and metres a second it draws them together. */
    pulls: 0.3,
    gives: 0.5,
    /** How it swings our bow after it, how it wrenches it about in the worst weather, and the seconds until that is at its worst. */
    swings: 0.12,
    wrenches: 0.16,
    wearies: 22,
    /** Seconds the gnomes take to chop through it, and how much slower they are at it with other things to do. */
    chops: 26,
    distracted: 0.55,
  },
  /** How she sails. See sails.ts. */
  sailing: {
    /** Metres a second she could never pass, and how readily more wind brings her near it. */
    top: 7.5,
    eager: 2,
    /** Seconds to gather way, and to lose it. */
    gathers: 7,
    carries: 10,
    /** Tonnes of water aboard that halve her speed. */
    weighs: 130,
    /** How well she goes with the wind from so many radians off her bow. */
    drive: [[0, 0.17], [0.5, 0.35], [0.9, 0.7], [1.6, 1], [2.5, 0.95], [Math.PI, 0.8]],
    /** How far the yard swings each way, how quickly, how much a poor setting matters, and what is left with the worst. */
    braces: 1,
    swings: 0.45,
    fussy: 1.3,
    flaps: 0.12,
    /** Seconds to set all of the sail, and to take it all in. */
    sets: 7,
    shortens: 4,
    /** Strength of the wind in fair weather and the worst, and how far it wanders from the way of the waves. */
    wind: { calm: 0.78, storm: 1.25 },
    wanders: 0.4,
    /** The most the sail holds, how fast it goes for each time over that, how fast it recovers, how much a split one draws, and seconds to sew it up. */
    holds: 0.95,
    frays: 0.4,
    rests: 0.12,
    tatters: 0.04,
    mendSeconds: 14,
    /** Squalls: how wild the weather must be, seconds to the first and between the rest, how long before one can be seen, how long it blows, how much it adds, and how fast it comes. */
    gust: { from: 0.1, first: 8, every: [26, 48], warning: 10, seconds: 7, adds: 0.48, speed: 17 },
    /** Radians a second at the hardest over, the speed at which she answers fully, what she answers with none, and how soon. */
    turns: 0.17,
    answers: 3.2,
    crawls: 0.22,
    nimble: 1.1,
    wheel: 1.6,
    returns: 1.2,
    knocks: 0.035,
    /** How far the wind lays her over; how much further with more on the sail than it holds; and the furthest. */
    heels: 0.075,
    presses: 0.16,
    lies: 0.36,
    /** Metres a second she is blown sideways and back. */
    leeway: 0.35,
  },
  /** For bailing. */
  bucket: {
    /** Tonnes one holds. They are goblin buckets. */
    holds: 2.5,
    /** How deep the water must stand to fill it, how far a throw of it goes, and seconds between doing either. */
    dips: 0.1,
    flies: 1.9,
    seconds: 0.45,
    /** What it does to a friend's face. */
    downSeconds: 1,
    push: 3,
    /** How far a goblin can hand something on, which is far enough up a ladder's hole. */
    passes: 2.6,
  },
  /** The sub's dynamo, jars and circuits. See power.ts. */
  power: {
    /** What the dynamo makes with the engine idling over a good fire, and how much of that full throttle takes. */
    /** How often leaks open on a dive, now that they are not the only trouble. */
    leaks: 0.6,
    idle: 3.7,
    pull: 1.3,
    /** What each circuit takes: lamps, sonar, scrubber, pump motor. Never let them all fit in `idle`. */
    loads: [1, 1, 1, 1.5],
    /** How much the jars hold: this many seconds of one lamp circuit. */
    jars: 360,
    /** Seconds to throw the main back up. */
    resetSeconds: 1.4,
    /** How much of a goblin the pump's motor is worth, and what it can be heard as. */
    motor: 0.4,
    hum: 0.05,
    /** How much faster the air goes with the scrubber off. */
    stale: 1.3,
    /** Seconds a live box crackles in the wet before it shorts, and that it takes to dry. */
    warning: 5,
    dries: 8,
    /** Seconds between bits of worn wiring giving way by themselves, and that one crackles before it shorts. */
    frays: [130, 260],
    fraying: 16,
    /** How far under its middle a box reaches down. */
    hangs: 0.25,
    /** How big a leak throws spray, and how far. */
    sprayAt: 0.55,
    sprayReach: 2.5,
    scorch: 0.8,
    /** How long a short sparks, what share of the jars goes with it, and how often it starts a fire. */
    sparks: 2.6,
    spills: 0.2,
    burns: 0.8,
    /** How likely a blow that knocks goblins down is to pop a live box. */
    pops: 0.35,
    mendSeconds: 6,
  },
  /** Fires aboard, and their smoke. See fire.ts. */
  fire: {
    /** How big one is when it starts, how big before it spreads, and how small it goes out. */
    starts: 0.12,
    spreadsAt: 0.65,
    dies: 0.04,
    most: 7,
    growSeconds: 42,
    spreadSeconds: 16,
    /** Loose things this near catch, in about this long. */
    catches: 0.9,
    fuelSeconds: 9,
    /** Seconds in which one full fire would eat a full tank. */
    airSeconds: 540,
    /** How fast water puts one out, and seconds to go out for want of air. */
    drowns: 1.5,
    starves: 6,
    /** How much one goblin beats out of one in a second, and a bucket all at once. */
    beaten: 0.17,
    /** Beaten at arm's length, and a jacket's. */
    reach: 1.9,
    bucket: 0.65,
    /** Tonnes in a bucket aboard the sub, where water should not be so easy to move. */
    bucketful: 0.4,
    /** How near a full one scorches, how long that floors a goblin, and the breath it costs. */
    scorches: 0.62,
    downSeconds: 0.8,
    push: 2.6,
    gasp: 0.18,
    /** Cubic metres of smoke a second from a full one, the most a room fills, and how little does no harm. */
    smokes: 0.75,
    thickest: 0.72,
    thin: 0.12,
    /** How fast it goes up a ladder's hole and under a lintel, and seconds to clear with the scrubber on and off. */
    rises: 1.1,
    rolls: 0.6,
    clears: 45,
    lingers: 260,
    /** Seconds a goblin can hold its breath in it. */
    chokeSeconds: 15,
    /** A firebox filled past this spits embers, about this often. */
    embersAt: 0.93,
    emberSeconds: 45,
  },
  /** The open sea, for ships. See ocean.ts. */
  ocean: {
    /**
     * Each wave's way (radians clockwise from +X), length, and half its height in fair weather and in the
     * worst. They come mostly from ahead of a ship pointing along +X, and near lengths beat into sets.
     */
    waves: [
      { way: 3.0, long: 88, calm: 0.66, storm: 3.72 },
      { way: 3.45, long: 66, calm: 0.408, storm: 1.92 },
      { way: 2.6, long: 41, calm: 0.204, storm: 0.84 },
      { way: 3.7, long: 24, calm: 0.108, storm: 0.432 },
      { way: 2.9, long: 13, calm: 0.06, storm: 0.24 },
      { way: 2.2, long: 8.3, calm: 0.042, storm: 0.156 },
      { way: 3.9, long: 5.1, calm: 0.024, storm: 0.084 },
    ],
    peaked: 0.8,
    /** How briskly a ship answers in each way, in radians a second, and how soon she settles. */
    ride: { y: { quick: 5, damp: 0.45 }, pitch: { quick: 4.5, damp: 0.45 }, roll: { quick: 3, damp: 0.35 } },
    /**
     * Rogue waves: how wild the weather must be, seconds until the first and between the rest, how long
     * before it strikes one can be seen, how high, how long from front to back and side to side, how
     * fast, and how far to either side of dead ahead one may come from.
     */
    rogue: { from: 0.5, first: 20, every: [55, 95], warning: 17, high: 6.24, long: 11, broad: 95, speed: 15, aside: 0.8 },
    /** No flashes in weather milder than this. Then one at most in so many seconds, and how often there is one. */
    /** Thunder comes after it at `sound` metres a second, which is slower than it should be, and better. */
    lightning: { from: 0.45, every: 7, often: 0.8, sound: 210 },
  },
  /** What spaces trouble out. */
  director: {
    firstVisit: 70,
    betweenVisits: [80, 150],
    /** What adds to tension: each leak, each tonne aboard, fires, and the hunter. */
    perLeak: 0.22,
    perTonne: 0.003,
    /** Each full fire. */
    perFire: 0.3,
    hunter: { away: 0, curious: 0.25, hunting: 0.6, losing: 0.3, stalking: 0.35, fooled: 0.25 },
    /** Seconds for tension to rise and to settle most of the way. */
    tighten: 3,
    settle: 25,
    /** Leaks come at this share of their pace when tension is full, and this one after a long calm. */
    stretchedPace: 0.45,
    boredAfter: 45,
    boredPace: 1.3,
    /** Tension that keeps the hunter from coming. */
    tooMuch: 0.5,
  },
};
