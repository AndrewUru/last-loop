import Phaser from "phaser";
import { loadSelectedRocketId } from "../data/rockets.js";
import { readFlightChallenge } from "../systems/FlightChallenge.js";
import { trackScreen } from "../systems/Analytics.js";
import Launchpad from "../ui/Launchpad.js";

export default class HangarScene extends Phaser.Scene {
  constructor() { super({ key: "HangarScene" }); }

  init(data = {}) {
    if (!this.registry.get("invitationChecked")) {
      this.registry.set("invitation", readFlightChallenge(window.location.search));
      this.registry.set("invitationChecked", true);
    }
    this.selectedRocketId = data.rocketId || this.registry.get("invitation")?.rocketId || loadSelectedRocketId();
    this.revealId = data.revealId;
    this.audio = this.registry.get("audio");
  }

  create() {
    trackScreen("/hangar");
    // Native HTML gives the menu focus, scrolling and responsive text.
    // Phaser continues to own the flight and its simulation.
    this.input.keyboard.enabled = false;
    this.input.keyboard.disableGlobalCapture();
    this.launchpad = new Launchpad(this, this.selectedRocketId);
    this.events.once("shutdown", () => {
      this.launchpad.destroy();
      this.input.keyboard.enabled = true;
      this.input.keyboard.enableGlobalCapture();
    });
  }
}
