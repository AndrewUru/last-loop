// Controller support for every screen at once. The pad is read each frame
// and its buttons are replayed as the keys the game already understands, so
// the hangar, the flight, the landing training and the flight report all
// work with it without knowing a pad exists.
//
// Standard mapping (Xbox names; PlayStation in brackets):
//   A [✕] or RT [R2]   thrust (Space) and confirm (Enter)
//   left stick / D-pad steer, and pick a rocket in the hangar (← →)
//   X [□]              drop a stage (S)
//   Y [△]              retry (R)
//   Start [Options]    pause (P)
//   B [○] / Back       back to the hangar (Esc); B never quits a flight
const STICK_DEADZONE = 0.5;
const TRIGGER_THRESHOLD = 0.3;

const KEYS = {
  thrust: { key: " ", code: "Space", keyCode: 32 },
  confirm: { key: "Enter", code: "Enter", keyCode: 13 },
  left: { key: "ArrowLeft", code: "ArrowLeft", keyCode: 37 },
  right: { key: "ArrowRight", code: "ArrowRight", keyCode: 39 },
  stage: { key: "s", code: "KeyS", keyCode: 83 },
  retry: { key: "r", code: "KeyR", keyCode: 82 },
  pause: { key: "p", code: "KeyP", keyCode: 80 },
  back: { key: "Escape", code: "Escape", keyCode: 27 },
};

// Which virtual keys a pad holds down right now.
// flying: B is ignored mid-flight so a stray press never throws one away.
export function readPadKeys(pad, { flying = false } = {}) {
  const pressed = (index) => Boolean(pad.buttons[index]?.pressed);
  const axis = pad.axes[0] || 0;
  const trigger = pad.buttons[7]?.value || 0;
  const held = new Set();
  if (pressed(0) || trigger > TRIGGER_THRESHOLD) held.add("thrust");
  if (pressed(0)) held.add("confirm");
  if (pressed(14) || axis < -STICK_DEADZONE) held.add("left");
  if (pressed(15) || axis > STICK_DEADZONE) held.add("right");
  if (pressed(2)) held.add("stage");
  if (pressed(3)) held.add("retry");
  if (pressed(9)) held.add("pause");
  if (pressed(8) || (pressed(1) && !flying)) held.add("back");
  return held;
}

function sendKey(type, name) {
  const { key, code, keyCode } = KEYS[name];
  const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
  // A focused button in a menu is pressed, as the keyboard would.
  if (type === "keydown" && name === "confirm" && target.matches?.("button:not([disabled]), summary, a[href]")) {
    target.click();
    return;
  }
  const event = new KeyboardEvent(type, { key, code, bubbles: true, cancelable: true });
  // Phaser still reads keyCode, which the constructor does not set everywhere.
  Object.defineProperty(event, "keyCode", { get: () => keyCode });
  Object.defineProperty(event, "which", { get: () => keyCode });
  target.dispatchEvent(event);
}

// game: the Phaser game, to know whether a flight is under way and to
// announce the pad. Returns whether the pad was the last thing used.
export function installGamepad(game, { onConnect } = {}) {
  if (typeof window === "undefined" || !navigator.getGamepads) return { isActive: () => false, getThrottle: () => 1 };
  let held = new Set();
  let active = false;
  let throttle = 1;
  const isFlying = () => {
    const flight = game.scene.isActive("FlightScene") ? game.scene.getScene("FlightScene") : null;
    return Boolean(flight && !flight.finished && !flight.paused);
  };

  const poll = () => {
    const pad = [...navigator.getGamepads()].find((candidate) => candidate?.connected);
    const now = pad ? readPadKeys(pad, { flying: isFlying() }) : new Set();
    // A half-pulled trigger is a half-open throttle; the A button is full power.
    throttle = pad && !pad.buttons[0]?.pressed && pad.buttons[7]?.value > TRIGGER_THRESHOLD ? pad.buttons[7].value : 1;
    for (const name of now) {
      if (!held.has(name)) {
        sendKey("keydown", name);
        active = true;
      }
    }
    for (const name of held) {
      if (!now.has(name)) sendKey("keyup", name);
    }
    held = now;
    requestAnimationFrame(poll);
  };

  window.addEventListener("gamepadconnected", () => {
    active = true;
    onConnect?.();
  });
  // A real key press hands the hints back to the keyboard.
  window.addEventListener("keydown", (event) => {
    if (event.isTrusted) active = false;
  }, true);
  requestAnimationFrame(poll);
  return { isActive: () => active, getThrottle: () => (active ? throttle : 1) };
}
