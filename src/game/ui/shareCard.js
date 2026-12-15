import { ART } from "../data/art.js";
import { getPatchTextureKey, getRocketTextureKey } from "../data/rockets.js";
import { UI_FONT, formatSeconds } from "./theme.js";
import { tr } from "../i18n.js";

// The square picture sent along when a flight is shared: the rocket over the
// Earth and how the flight went. Drawn on its own canvas, not on the game's.

const SIZE = 1080;
const LEFT = 76;
const TEXT_WIDTH = 600;
const TEXT = "#f3f7fb";
const MUTED = "#a9c0d6";
const GREEN = "#73f7c0";
const GOLD = "#ffd166";
const RED = "#ff9b8a";

// Writes a line, shrunk to fit, with its top at y. Returns where it ends.
function writeLine(ctx, text, y, size, color, { bold = true, width = TEXT_WIDTH } = {}) {
  const font = (pixels) => `${bold ? "bold " : ""}${pixels}px ${UI_FONT}`;
  ctx.font = font(size);
  const fitted = Math.min(size, Math.floor((size * width) / Math.max(1, ctx.measureText(text).width)));
  ctx.font = font(fitted);
  ctx.fillStyle = color;
  ctx.fillText(text, LEFT, y);
  return y + fitted;
}

function drawSpace(ctx, earth) {
  const sky = ctx.createLinearGradient(0, 0, 0, SIZE);
  sky.addColorStop(0, "#050b14");
  sky.addColorStop(1, "#123454");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, SIZE, SIZE);
  // The same stars every time.
  for (let index = 0; index < 130; index += 1) {
    ctx.globalAlpha = 0.25 + ((index * 37) % 60) / 100;
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc((index * 397) % SIZE, (index * 283) % 900, 0.8 + (index % 4) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const diameter = 1700;
  ctx.drawImage(earth, (SIZE - diameter) / 2, 800, diameter, diameter);
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 5;
  ctx.setLineDash([22, 16]);
  ctx.beginPath();
  ctx.arc(SIZE / 2, 800 + diameter / 2, diameter / 2 + 70, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawRocket(ctx, image) {
  const scale = Math.min(600 / image.height, 270 / image.width);
  ctx.save();
  ctx.translate(850, 400);
  ctx.rotate(0.3);
  ctx.drawImage(image, (-image.width * scale) / 2, (-image.height * scale) / 2, image.width * scale, image.height * scale);
  ctx.restore();
}

// Resolves to a File ready to share, or null if the picture cannot be made.
export async function createShareCard(scene, rocket, result, host) {
  try {
    const source = (key) => scene.textures.get(key).getSourceImage();
    const canvas = document.createElement("canvas");
    canvas.width = SIZE;
    canvas.height = SIZE;
    const ctx = canvas.getContext("2d");
    ctx.textBaseline = "top";
    drawSpace(ctx, source(ART.earth.key));
    drawRocket(ctx, source(getRocketTextureKey(rocket)));

    const { achieved, orbited } = result.challenge;
    const goal = rocket.challenge.goal?.type;
    const headline = !orbited
      ? tr(`Hasta ${Math.round(result.maxAltitude)} km`, `Up to ${Math.round(result.maxAltitude)} km`)
      : !result.success
        ? tr("¡En órbita!", "In orbit!")
        : goal === "escape"
          ? tr("¡Rumbo a la Luna!", "Bound for the Moon!")
          : goal === "raise"
            ? tr("¡Órbita alta!", "High orbit!")
            : tr("¡En órbita!", "In orbit!");
    let y = writeLine(ctx, "LAST LOOP", 76, 38, MUTED);
    y = writeLine(ctx, headline, y + 46, 92, orbited ? GREEN : RED);
    y = writeLine(ctx, rocket.name, y + 34, 54, TEXT);
    if (achieved) y = writeLine(ctx, `★ ${rocket.challenge.title}`, y + 26, 40, GOLD);
    y += 44;
    const stats = [
      [tr("Tiempo", "Time"), formatSeconds(result.time)],
      [tr("Altura máxima", "Max altitude"), `${Math.round(result.maxAltitude)} km`],
      [tr("Combustible", "Fuel"), `${result.fuelPercent}%`],
    ];
    stats.forEach(([label, value]) => {
      writeLine(ctx, label, y + 4, 32, MUTED, { bold: false });
      ctx.textAlign = "right";
      ctx.font = `bold 36px ${UI_FONT}`;
      ctx.fillStyle = TEXT;
      ctx.fillText(value, LEFT + 470, y);
      ctx.textAlign = "left";
      y += 58;
    });

    if (achieved) ctx.drawImage(source(getPatchTextureKey(rocket)), SIZE - 276, 690, 200, 200);
    ctx.fillStyle = "rgba(5, 11, 20, 0.72)";
    ctx.fillRect(0, SIZE - 132, SIZE, 132);
    writeLine(ctx, tr("¿Puedes superarme?", "Can you beat me?"), SIZE - 108, 36, GOLD, { width: SIZE - LEFT * 2 });
    writeLine(ctx, host, SIZE - 60, 30, TEXT, { bold: false, width: SIZE - LEFT * 2 });

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return blob && new File([blob], `last-loop-${rocket.id}.jpg`, { type: "image/jpeg" });
  } catch {
    return null;
  }
}
