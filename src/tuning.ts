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
  },
  crew: { max: 4 },
  goblin: {
    radius: 0.27,
    height: 1.26,
    crouchHeight: 0.76,
    eye: 1.1,
    crouchEye: 0.62,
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
    every: [26, 46],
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
  /** By how many are aboard, one to four: how often leaks come, and how fast they pour. */
  crewed: {
    pace: [0.5, 0.7, 1.15, 1.6],
    pour: [0.8, 1, 1.1, 1.2],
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
  hatch: {
    /** Seconds of heaving, plus more for each metre the water stands higher on one side. */
    seconds: 0.55,
    perMetre: 1.6,
  },
  water: {
    /** How freely water pours through a doorway; 1 is real water. */
    flow: 0.45,
    /** And down through a ladder's hole. */
    fall: 0.6,
    /** Cubic metres a second that trickle out of each room unaided, and that a crewed pump lifts. */
    seep: 0.012,
    pump: 0.7,
    /** Fastest a doorway's current carries anyone, and how far from it the pull is felt. */
    pull: 3.2,
    pullReach: 1.6,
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
    notch: 0.07,
    /** Turns of the flywheel a second. */
    idleTurns: 0.5,
    fullTurns: 2.2,
    /** The canyon's current. */
    drift: 0.35,
    /** Water aboard weighs the sub down: metres a second for each tonne, up to a limit. */
    sinkPerTonne: 0.006,
    sinkMost: 1.3,
    shallowest: -5,
    /** Depth in metres where the hull starts to strain, and where strain reaches 1. */
    safeDepth: 50,
    crushDepth: 150,
    bounce: 0.25,
    spin: 0.08,
    /** Knocks harder than this, in metres a second, spring a leak; harder than the second floor everyone. */
    leakAt: 0.7,
    floorAt: 1.7,
    /** Seconds before another knock can do more damage. */
    knockRest: 3,
    /** How close to the bell counts as through the canyon. */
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
  },
  /** How loud each thing is. The sea hears the sum. */
  noise: {
    idle: 0.12,
    engine: 0.4,
    hammer: 0.12,
    pump: 0.07,
    ping: 0.6,
    /** For each metre a second of a knock. */
    knock: 0.4,
    /** Seconds for a sudden noise to die away to a third. */
    fade: 2.5,
  },
};
