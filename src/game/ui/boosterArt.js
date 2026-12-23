import { getRocketTextureKey } from "../data/rockets.js";

// The part of a rocket's artwork that flies home, as a texture frame.
// rect: [left, top, right, bottom] as shares of the image.
export function getBoosterFrame(scene, rocket, [left, top, right, bottom]) {
  const key = getRocketTextureKey(rocket);
  const texture = scene.textures.get(key);
  const { width, height } = texture.getSourceImage();
  const name = "booster";
  const size = { width: Math.round((right - left) * width), height: Math.round((bottom - top) * height) };
  if (!texture.has(name)) texture.add(name, 0, Math.round(left * width), Math.round(top * height), size.width, size.height);
  return { texture: key, frame: name, aspect: size.width / size.height };
}
