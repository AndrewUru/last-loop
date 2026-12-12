import { ROCKETS_BY_ID } from "../data/rockets.js";

const KEY = "last-loop-journal-v1";
const LIMIT = 12;
const validTime = (time) => Number.isFinite(time) && time >= 0 && time <= 86400;
const knownRocket = (id) => Object.hasOwn(ROCKETS_BY_ID, id);
const tenths = (time) => Math.round(time * 10) / 10;

// Separate from unlocks: a short flight diary and comparable, completed missions.
// If storage is blocked, the diary remains available for this browser session.
export function createFlightJournal(storage) {
  let memory = { attempts: 0, recent: [], bestTimes: {} };
  let sessionOnly = false;
  const read = () => {
    if (sessionOnly) return memory;
    try {
      const raw = (storage ?? globalThis.localStorage).getItem(KEY);
      if (!raw) return memory;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.recent)) return memory;
      const recent = data.recent.filter((entry) => entry && knownRocket(entry.rocketId) && validTime(entry.time)
        && Number.isFinite(entry.maxAltitude) && Number.isFinite(entry.fuelPercent)
        && typeof entry.achieved === "boolean" && typeof entry.orbited === "boolean").slice(0, LIMIT);
      const bestTimes = Object.fromEntries(Object.entries(data.bestTimes || {})
        .filter(([id, time]) => knownRocket(id) && validTime(time)));
      memory = { attempts: Number.isSafeInteger(data.attempts) && data.attempts >= 0 ? data.attempts : recent.length, recent, bestTimes };
    } catch { /* Corrupt or unavailable storage must never block a launch. */ }
    return memory;
  };
  return {
    getRecent: () => [...read().recent],
    getBestTime: (rocketId) => read().bestTimes[rocketId] ?? null,
    record(rocketId, result, now = new Date()) {
      if (!knownRocket(rocketId) || !validTime(result.time)) return null;
      const data = read();
      const previousBest = data.bestTimes[rocketId] ?? null;
      const time = tenths(result.time);
      const achieved = Boolean(result.challenge?.achieved);
      const newBest = achieved && (previousBest == null || time < previousBest);
      const entry = {
        rocketId, time, achieved, orbited: Boolean(result.challenge?.orbited || result.success),
        maxAltitude: Math.max(0, Math.round(Number.isFinite(result.maxAltitude) ? result.maxAltitude : 0)),
        fuelPercent: Math.max(0, Math.min(100, Math.round(Number.isFinite(result.fuelPercent) ? result.fuelPercent : 0))),
        date: now.toISOString(), number: data.attempts + 1,
      };
      memory = {
        attempts: entry.number,
        recent: [entry, ...data.recent].slice(0, LIMIT),
        bestTimes: newBest ? { ...data.bestTimes, [rocketId]: time } : data.bestTimes,
      };
      try { (storage ?? globalThis.localStorage).setItem(KEY, JSON.stringify(memory)); } catch { sessionOnly = true; }
      return { entry, newBest, previousBest, bestTime: memory.bestTimes[rocketId] ?? null,
        improvement: newBest && previousBest != null ? tenths(previousBest - time) : null };
    },
  };
}

export default createFlightJournal();
