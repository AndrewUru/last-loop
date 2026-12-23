import { ROCKETS, ROCKETS_BY_ID, evaluateChallenge } from "../data/rockets.js";

const PROGRESS_KEY = "last-loop-progress-v3";

function readProgress() {
  try {
    const data = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    if (data && Array.isArray(data.completed)) {
      return { launches: 0, orbits: 0, ...data, orbited: Array.isArray(data.orbited) ? data.orbited : [] };
    }
  } catch (error) {
    // Private mode or corrupt data: start fresh.
  }
  return { completed: [], orbited: [], launches: 0, orbits: 0 };
}

// Progress saved before `orbited` existed shows it in the other records.
function hasOrbited(progress, rocketId) {
  return (
    progress.orbited.includes(rocketId) || progress.completed.includes(rocketId) || Boolean(progress.best?.[rocketId])
  );
}

function writeProgress(progress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  } catch (error) {
    // Progress just won't persist.
  }
}

// Every rocket has one mission, and it only counts when flown with that
// rocket. `completed` holds the ids of the rockets whose mission is done and
// `orbited` those that have reached orbit, which is what unlocks the next one.
export default class MissionSystem {
  static getProgress() {
    return readProgress();
  }

  static isCompleted(rocketId) {
    return readProgress().completed.includes(rocketId);
  }

  static hasOrbited(rocketId) {
    return hasOrbited(readProgress(), rocketId);
  }

  // { time, fuelPercent } over every orbit reached with the rocket, or null.
  static getBest(rocketId) {
    return readProgress().best?.[rocketId] || null;
  }

  static isUnlocked(rocketId) {
    const index = ROCKETS.findIndex((rocket) => rocket.id === rocketId);
    return index === 0 || (index > 0 && hasOrbited(readProgress(), ROCKETS[index - 1].id));
  }

  // The first rocket whose mission is still open.
  static getCurrentRocket() {
    const { completed } = readProgress();
    return ROCKETS.find((rocket) => !completed.includes(rocket.id)) || null;
  }

  // flight: { rocketId, success, orbited, fuelPercent, time, ...mission counters }
  // `orbited` is set when the flight reached orbit but not the rest.
  // Returns whether this flight met the rocket's mission (achieved), whether
  // that is new (completed), why not (missed), whether it reached orbit and
  // the rocket it unlocked.
  static recordFlight(flight) {
    const progress = readProgress();
    const alreadyOrbited = hasOrbited(progress, flight.rocketId);
    const orbited = Boolean(flight.success || flight.orbited);
    progress.launches += 1;
    if (orbited && !progress.orbited.includes(flight.rocketId)) {
      progress.orbited.push(flight.rocketId);
    }
    if (flight.success) {
      progress.orbits += 1;
      const best = progress.best?.[flight.rocketId];
      progress.best = {
        ...progress.best,
        [flight.rocketId]: {
          time: Math.min(best?.time ?? Number.POSITIVE_INFINITY, flight.time),
          fuelPercent: Math.max(best?.fuelPercent ?? 0, flight.fuelPercent),
        },
      };
    }

    const rocket = ROCKETS_BY_ID[flight.rocketId];
    const outcome = rocket ? evaluateChallenge(rocket.challenge, flight) : { completed: false, missed: null, missedAll: [] };
    const completed = outcome.completed && !progress.completed.includes(rocket.id);
    if (completed) {
      progress.completed.push(rocket.id);
    }
    writeProgress(progress);

    const unlocked = rocket && orbited && !alreadyOrbited ? ROCKETS[ROCKETS.indexOf(rocket) + 1] || null : null;
    return { achieved: outcome.completed, completed, orbited, unlocked, missed: outcome.missed, missedAll: outcome.missedAll };
  }
}
