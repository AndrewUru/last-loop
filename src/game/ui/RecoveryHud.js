import FlightRingHud from "./FlightRingHud.js";
import { getRecoveryGuidance, RECOVERY } from "../systems/Recovery.js";
import { tr } from "../i18n.js";

// The flight-ring HUD on the way down: same ring, but the right arc is the
// heat of re-entry and the advice is about getting home.
export function getRecoveryInstruction(state, keys) {
  const guidance = getRecoveryGuidance(state);
  const error = guidance - state.angle;
  const aligned = Math.abs(error) < 0.3;
  const turn = Math.sin(error) > 0 ? "▶" : "◀";
  if (state.fuelRemaining <= 0.01) return { title: tr("Sin combustible: corrige con las aletas", "Out of fuel: steer with the fins"), tone: "danger" };
  if (state.phase === "return") {
    if (Math.abs(state.impactX) > RECOVERY.onCourse) {
      return aligned
        ? { title: tr(`${keys.thrust} hasta el verde`, `${keys.thrust} until it's green`), tone: "warning" }
        : { title: tr(`Gira ${turn} hacia el objetivo`, `Turn ${turn} toward the target`), tone: "warning" };
    }
    if (state.throttle > 0) return { title: tr("¡Suelta! Ya caes sobre el objetivo", "Let go! You're falling on target"), tone: "success" };
    return aligned
      ? { title: tr("Prepárate para la reentrada", "Get ready for re-entry"), tone: "success" }
      : { title: tr(`Ponte vertical ${turn}`, `Get upright ${turn}`), tone: "info" };
  }
  if (Math.abs(state.angle) > 0.6) return { title: tr(`¡Motores abajo! Gira ${turn}`, `Engines down! Turn ${turn}`), tone: "danger" };
  if (state.heat > 1) return { title: tr(`¡Se quema! ${keys.thrust}`, `Burning up! ${keys.thrust}`), tone: "danger" };
  if (state.heat > 0.7) return { title: tr(`${keys.thrust} para frenar`, `${keys.thrust} to brake`), tone: "warning" };
  if (state.throttle > 0 && state.heat < 0.5) return { title: tr("Suelta: guarda combustible", "Let go: save your fuel"), tone: "info" };
  return { title: tr("Sigue la marca y vigila el calor", "Hold the marker and watch the heat"), tone: "info" };
}

export default class RecoveryHud extends FlightRingHud {
  constructor(scene) {
    super(scene);
    this.loadLabel = tr("CALOR", "HEAT");
  }

  update(state) {
    const touch = this.scene.controls?.visible;
    const pad = !touch && this.scene.registry.get("gamepad")?.isActive();
    const keys = { thrust: touch ? tr("Mantén la palanca", "Hold the lever") : pad ? tr("Mantén RT", "Hold RT") : tr("Mantén ESPACIO", "Hold SPACE") };
    const hint = touch || pad ? "" : tr("ESPACIO  impulso      SHIFT  aflojar      A / D  girar      ESC  hangar", "SPACE  thrust      SHIFT  ease off      A / D  steer      ESC  hangar");
    if (this.keyHint.text !== hint) this.keyHint.setText(hint);
    const status = `${tr("VUELTA", "RETURN")} ${state.phase === "return" ? 1 : 2}/3`;
    if (this.status.text !== status) this.status.setText(status);
    const { x, y, width, height } = this.panelBounds;
    this.status.setPosition(x + width - 14, y + height / 2);
    const { title, tone } = getRecoveryInstruction(state, keys);
    this.drawBar(tone);
    this.setTitle(title);

    // The ring reads the state of a flight: this is the same thing falling.
    const guidance = getRecoveryGuidance(state);
    this.drawRing({
      launched: true, orbitAchieved: false, altitude: state.altitude,
      fuelRemaining: state.fuelRemaining, stageCapacity: state.fuel,
      atmosphereDensity: 1, airLoad: state.heat, hull: state.hull, horizontalVelocity: state.vx,
      guidanceAngle: guidance - Math.PI / 2, arcAngle: 0, guidanceError: guidance - state.angle,
      cutEngineCue: false, timingCue: null, incident: null,
    });
  }
}
