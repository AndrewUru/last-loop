import { describeChallengeResult } from "./FlightChallenge.js";
import { formatSeconds } from "../ui/theme.js";

export function buildFlightReport(rocket, result, { journal, log = {}, invitation } = {}) {
  const { achieved, orbited, unlocked, missedAll = [], missed } = result.challenge;
  const primaryIsNext = Boolean(orbited && unlocked);
  const goal = rocket.challenge.goal?.type;
  const title = achieved ? goal === "escape" ? "La Luna te espera." : goal === "raise" ? "Un poco más lejos." : "Ya estás en órbita."
    : orbited ? "La órbita es tuya." : result.maxAltitude >= 100 ? "Has tocado el espacio." : "Tu próximo vuelo empieza aquí.";
  const badge = achieved ? "MISIÓN COMPLETADA" : orbited ? "ÓRBITA CONSEGUIDA" : "VUELO FINALIZADO";
  const record = !journal?.newBest ? null : journal.previousBest == null ? "Primera marca de misión"
    : `Nuevo récord · ${formatSeconds(journal.improvement)} más rápido`;
  const timeline = [
    ...(log.events || []).map((event) => ({ time: event.tiempo_s, label: event.evento })),
    ...(log.separations || []).map((event) => ({ time: event.tiempo_s, label: `Separación · ${event.etapa}` })),
    { time: result.time, label: achieved ? "Misión completada" : orbited ? "Vuelo terminado en órbita" : "Fin del vuelo" },
  ].filter((event) => Number.isFinite(event.time) && event.time >= 0 && event.time <= result.time + 1)
    .sort((a, b) => a.time - b.time);
  return {
    title, badge, record, tone: achieved ? "success" : orbited ? "orbit" : "retry",
    missed: missedAll.length ? missedAll : missed ? [missed] : [],
    invitation: describeChallengeResult(invitation, rocket.id, result),
    timeline, unlocked,
    primary: primaryIsNext ? `Volar ${unlocked.shortName || unlocked.name}` : achieved ? "Mejorar mi marca" : "Volver a intentarlo",
    secondary: primaryIsNext ? achieved ? "Repetir vuelo" : "Reintentar por la estrella" : "Volver al hangar",
    primaryIsNext,
  };
}
