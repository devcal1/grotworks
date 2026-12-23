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
  },
};
