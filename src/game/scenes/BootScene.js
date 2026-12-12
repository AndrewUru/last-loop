import Phaser from "phaser";
import { ART } from "../data/art.js";
import {
  ROCKETS,
  getPatchImagePath,
  getPatchTextureKey,
  getRocketImagePath,
  getRocketTextureKey,
} from "../data/rockets.js";
import AudioSystem from "../systems/AudioSystem.js";
import { filterConsoleArt, loadConsoleArt } from "../ui/consoleArt.js";

const FLIGHT_ART = Object.values(ART).filter((art) => art !== ART.hangar);

export default class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: "BootScene" });
  }

  preload() {
    // The page shows a loading bar (index.html) until the artwork is in.
    const bar = document.getElementById("boot-progress");
    if (bar) this.load.on("progress", (value) => { bar.style.transform = `scaleX(${value})`; });
    ROCKETS.forEach((rocket) => {
      this.load.image(getRocketTextureKey(rocket), getRocketImagePath(rocket));
      this.load.image(getPatchTextureKey(rocket), getPatchImagePath(rocket));
    });
    FLIGHT_ART.forEach((art) => this.load.image(art.key, art.path));
    loadConsoleArt(this.load);
  }

  create() {
    document.getElementById("boot-loader")?.remove();

    // The game renders without antialiasing, which turns scaled-down artwork
    // into jagged pixels; the artwork is smooth images, so filter it.
    [
      ...ROCKETS.flatMap((rocket) => [getRocketTextureKey(rocket), getPatchTextureKey(rocket)]),
      ...FLIGHT_ART.map((art) => art.key),
    ].forEach((key) => this.textures.get(key).setFilter(Phaser.Textures.FilterMode.LINEAR));
    filterConsoleArt(this.textures);

    this.audio = this.registry.get("audio") || new AudioSystem();
    this.audio.init();
    this.registry.set("audio", this.audio);

    this.scene.start("HangarScene");
  }
}
