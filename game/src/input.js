// Keyboard and mouse state, translated into one drive vector.
// Keys thrust, Shift boosts, Space brakes, holding the mouse burns
// toward the pointer, and a click plots a target planet.

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    pointer: { x: 0, y: 0, down: false, clicked: null },
    pressed: new Set(),
  };

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    if (!event.repeat) input.pressed.add(key);
    input.keys.add(key);
  });
  window.addEventListener("keyup", (event) => {
    input.keys.delete(event.key.toLowerCase());
  });
  window.addEventListener("blur", () => {
    input.keys.clear();
    input.pointer.down = false;
  });

  function trackPointer(event) {
    const rect = canvas.getBoundingClientRect();
    input.pointer.x = (event.clientX - rect.left) * (canvas.width / rect.width);
    input.pointer.y = (event.clientY - rect.top) * (canvas.height / rect.height);
  }
  canvas.addEventListener("pointermove", trackPointer);
  canvas.addEventListener("pointerdown", (event) => {
    trackPointer(event);
    input.pointer.down = true;
    input.pointer.clicked = { x: input.pointer.x, y: input.pointer.y };
  });
  window.addEventListener("pointerup", () => {
    input.pointer.down = false;
  });

  return input;
}

export function driveFromInput(input, shipScreenX, shipScreenY) {
  const keys = input.keys;
  let x = 0;
  let y = 0;
  if (keys.has("a") || keys.has("arrowleft")) x -= 1;
  if (keys.has("d") || keys.has("arrowright")) x += 1;
  if (keys.has("w") || keys.has("arrowup")) y -= 1;
  if (keys.has("s") || keys.has("arrowdown")) y += 1;

  // Holding the mouse burns toward the pointer when no key is steering.
  if (x === 0 && y === 0 && input.pointer.down) {
    const dx = input.pointer.x - shipScreenX;
    const dy = input.pointer.y - shipScreenY;
    if (Math.hypot(dx, dy) > 26) {
      x = dx;
      y = dy;
    }
  }

  return {
    x,
    y,
    boost: keys.has("shift"),
    brake: keys.has(" "),
  };
}

export function takePressed(input, key) {
  if (!input.pressed.has(key)) return false;
  input.pressed.delete(key);
  return true;
}

export function clearPressed(input) {
  input.pressed.clear();
}
