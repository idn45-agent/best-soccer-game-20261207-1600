// Human input: keyboard state with edge detection (a press fires once),
// mouse position in canvas coordinates for aiming shots, and clicks for
// menus. The match reads this each tick; nothing here knows game rules.

export function createInput(canvas) {
  const input = {
    keys: new Set(),
    pressed: new Set(),   // codes pressed since the last tick consumed them
    mouse: { x: 640, y: 240, down: false, clicked: false },
    anyKey: false,
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) {
      input.pressed.add(e.code);
      input.anyKey = true;
    }
    input.keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => input.keys.delete(e.code));
  window.addEventListener('blur', () => input.keys.clear());

  canvas.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    input.mouse.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
  });
  canvas.addEventListener('mousedown', () => {
    input.mouse.down = true;
    input.mouse.clicked = true;
    input.anyKey = true;
  });
  window.addEventListener('mouseup', () => { input.mouse.down = false; });

  return input;
}

export function keyDown(input, ...codes) {
  return codes.some((c) => input.keys.has(c));
}

// True once per physical press; the press is consumed.
export function keyPressed(input, ...codes) {
  for (const c of codes) {
    if (input.pressed.has(c)) {
      input.pressed.delete(c);
      return true;
    }
  }
  return false;
}

export function endInputTick(input) {
  input.pressed.clear();
  input.mouse.clicked = false;
  input.anyKey = false;
}

// Movement vector from WASD / arrows, normalised by the caller.
export function moveVector(input) {
  let x = 0, y = 0;
  if (keyDown(input, 'KeyA', 'ArrowLeft')) x -= 1;
  if (keyDown(input, 'KeyD', 'ArrowRight')) x += 1;
  if (keyDown(input, 'KeyW', 'ArrowUp')) y -= 1;
  if (keyDown(input, 'KeyS', 'ArrowDown')) y += 1;
  return { x, y };
}
