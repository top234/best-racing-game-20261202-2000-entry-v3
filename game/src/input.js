// input.js — keyboard plus mouse: the keys, the pointer, the clickable menu
// buttons, and the optional hold-the-mouse steering. One object owns all of
// it so the game loop reads a single snapshot per frame.
export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, down: false, clicked: false };
    this.mouseSteer = false;
    this.canvas = canvas;
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      this.keys.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
      this._pressed.add(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    });
    this._pressed = new Set();
    canvas.addEventListener('mousemove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    canvas.addEventListener('mousedown', (e) => {
      this.mouse.down = true; this.mouse.clicked = true;
      const r = canvas.getBoundingClientRect();
      this.mouse.x = (e.clientX - r.left) * (canvas.width / r.width);
      this.mouse.y = (e.clientY - r.top) * (canvas.height / r.height);
    });
    window.addEventListener('mouseup', () => { this.mouse.down = false; });
  }

  // True only on the frame the key went down.
  pressed(key) { return this._pressed.has(key); }
  endFrame() { this._pressed.clear(); this.mouse.clicked = false; }

  down(...keys) { return keys.some((k) => this.keys.has(k)); }

  // Driving input for the player car: keyboard, or mouse-steer when held.
  drive() {
    const up = this.down('arrowup', 'w');
    const downKey = this.down('arrowdown', 's');
    const left = this.down('arrowleft', 'a');
    const right = this.down('arrowright', 'd');
    let steer = (left ? -1 : 0) + (right ? 1 : 0);
    if (this.mouseSteer && this.mouse.down) {
      steer = Math.max(-1, Math.min(1, (this.mouse.x - this.canvas.width / 2) / 220));
    }
    return {
      steer,
      throttle: up ? 1 : 0,
      brake: downKey ? 1 : 0,
      drift: this.down(' '),
    };
  }

  // Hit-test a button rect against the last click.
  clickedRect(x, y, w, h) {
    return this.mouse.clicked && this.mouse.x >= x && this.mouse.x <= x + w && this.mouse.y >= y && this.mouse.y <= y + h;
  }
  hoverRect(x, y, w, h) {
    return this.mouse.x >= x && this.mouse.x <= x + w && this.mouse.y >= y && this.mouse.y <= y + h;
  }
}
