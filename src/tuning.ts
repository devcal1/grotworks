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
    every: [16, 30],
    /** Chance that a second opens somewhere else moments later. */
    pairChance: 0.4,
    mostOpen: 6,
    /** Seconds from the first drip to a full breach. */
    growSeconds: 60,
    /** Cubic metres a second through a full breach. The whole sub holds about 520. */
    fullRate: 0.55,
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
    pace: [0.7, 1, 1.35, 1.7],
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
    /** Cubic metres a second that trickle out of each room unaided, and that a crewed pump lifts. */
    seep: 0.012,
    pump: 0.7,
    /** Fastest a doorway's current carries anyone, and how far from it the pull is felt. */
    pull: 3.2,
    pullReach: 1.6,
  },
};
