import { describeChallengeResult } from "./FlightChallenge.js";
import { formatSeconds } from "../ui/theme.js";
import { tr } from "../i18n.js";

export function buildFlightReport(rocket, result, { journal, log = {}, invitation } = {}) {
  const { achieved, orbited, unlocked, missedAll = [], missed } = result.challenge;
  const primaryIsNext = Boolean(orbited && unlocked);
  const goal = rocket.challenge.goal?.type;
  const title = achieved ? goal === "escape" ? tr("La Luna te espera.", "The Moon awaits.") : goal === "raise" ? tr("Un poco más lejos.", "A little farther.") : tr("Ya estás en órbita.", "You're in orbit.")
    : orbited ? tr("La órbita es tuya.", "Orbit is yours.") : result.maxAltitude >= 100 ? tr("Has tocado el espacio.", "You touched space.") : tr("Tu próximo vuelo empieza aquí.", "Your next flight starts here.");
  const badge = achieved ? tr("MISIÓN COMPLETADA", "MISSION COMPLETE") : orbited ? tr("ÓRBITA CONSEGUIDA", "ORBIT REACHED") : tr("VUELO FINALIZADO", "FLIGHT OVER");
  const record = !journal?.newBest ? null : journal.previousBest == null ? tr("Primera marca de misión", "First mission record")
    : tr(`Nuevo récord · ${formatSeconds(journal.improvement)} más rápido`, `New record · ${formatSeconds(journal.improvement)} faster`);
  const timeline = [
    ...(log.events || []).map((event) => ({ time: event.tiempo_s, label: event.evento })),
    ...(log.separations || []).map((event) => ({ time: event.tiempo_s, label: `${tr("Separación", "Separation")} · ${event.etapa}` })),
    { time: result.time, label: achieved ? tr("Misión completada", "Mission complete") : orbited ? tr("Vuelo terminado en órbita", "Flight ended in orbit") : tr("Fin del vuelo", "End of flight") },
  ].filter((event) => Number.isFinite(event.time) && event.time >= 0 && event.time <= result.time + 1)
    .sort((a, b) => a.time - b.time);
  return {
    title, badge, record, tone: achieved ? "success" : orbited ? "orbit" : "retry",
    missed: missedAll.length ? missedAll : missed ? [missed] : [],
    invitation: describeChallengeResult(invitation, rocket.id, result),
    timeline, unlocked,
    primary: primaryIsNext ? `${tr("Volar", "Fly")} ${unlocked.shortName || unlocked.name}` : achieved ? tr("Mejorar mi marca", "Beat my time") : tr("Volver a intentarlo", "Try again"),
    secondary: primaryIsNext ? achieved ? tr("Repetir vuelo", "Fly again") : tr("Reintentar por la estrella", "Retry for the star") : tr("Volver al hangar", "Back to hangar"),
    primaryIsNext,
  };
}
