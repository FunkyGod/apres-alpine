// Après Alpine — input (on-screen buttons via Pointer Events + debug keyboard)
(function (g) {
  const AP = g.APRES = g.APRES || {};
  const KEYS = ['left', 'right', 'tuck', 'brake', 'jump','prone','roll'];
  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    KeyW: 'tuck', ShiftLeft: 'tuck', ShiftRight: 'tuck',
    KeyS: 'brake', ArrowDown: 'brake', Space: 'jump', KeyJ: 'jump',KeyC:'prone',KeyF:'roll'
  };

  class Input {
    constructor() {
      this.state = { left: false, right: false, tuck: false, brake: false, jump: false,prone:false,roll:false };
      this.pointers = new Map(); // pointerId -> {key, el}
      this.keys = { left: false, right: false, tuck: false, brake: false, jump: false,prone:false,roll:false };
      this.buttons = [];
      this.onKeyCommand = null;
      this.usedPointer = false;
    }
    bind(root, opts) {
      opts = opts || {};
      this.onKeyCommand = opts.onKeyCommand || null;
      this.root = root;
      this.buttons = Array.from(root.querySelectorAll('[data-apres-key]'));
      for (const btn of this.buttons) {
        const key = btn.dataset.apresKey;
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          if (e.pointerType === 'mouse' && e.button !== 0) return;
          this.usedPointer = true;
          try { btn.setPointerCapture(e.pointerId); } catch (_) {}
          this.pointers.set(e.pointerId, { key, el: btn });
          this._mark();
        }, { passive: false });
        const release = (e) => {
          if (this.pointers.has(e.pointerId)) {
            this.pointers.delete(e.pointerId);
            this._mark();
          }
        };
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointercancel', release);
        btn.addEventListener('lostpointercapture', release);
        btn.addEventListener('contextmenu', (e) => e.preventDefault());
        btn.addEventListener('dragstart', (e) => e.preventDefault());
      }
      window.addEventListener('keydown', (e) => {
        if (e.code === 'KeyP' || e.code === 'Escape') {
          if (this.onKeyCommand) this.onKeyCommand('pause', e);
          return;
        }
        if (e.code === 'Enter') {
          if (this.onKeyCommand) this.onKeyCommand('start', e);
          return;
        }
        if (e.code === 'KeyR') {
          if (this.onKeyCommand) this.onKeyCommand('restart', e);
          return;
        }
        const k = KEYMAP[e.code];
        if (k) {
          e.preventDefault();
          if (!e.repeat) { this.keys[k] = true; this._mark(); }
        }
      });
      window.addEventListener('keyup', (e) => {
        const k = KEYMAP[e.code];
        if (k) { e.preventDefault(); this.keys[k] = false; this._mark(); }
      });
      const clearAll = () => this.clear();
      window.addEventListener('blur', clearAll);
      window.addEventListener('pagehide', clearAll);
      window.addEventListener('pointercancel', clearAll);
      document.addEventListener('visibilitychange', () => { if (document.hidden) clearAll(); });
      root.addEventListener('contextmenu', (e) => e.preventDefault());
      document.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches.length) e.preventDefault();
      }, { passive: false });
      document.addEventListener('gesturestart', (e) => e.preventDefault());
      document.addEventListener('dblclick', (e) => e.preventDefault());
    }
    _mark() {
      const active = new Map();
      for (const el of this.buttons) el.classList.remove('is-down');
      for (const { key, el } of this.pointers.values()) {
        active.set(key, true);
        el.classList.add('is-down');
      }
      for (const k of KEYS) this.state[k] = !!this.keys[k] || !!active.get(k);
    }
    clear() {
      this.pointers.clear();
      for (const k of KEYS) this.keys[k] = false;
      for (const el of this.buttons) el.classList.remove('is-down');
      for (const k of KEYS) this.state[k] = false;
    }
    snapshot() {
      return { left: this.state.left, right: this.state.right, tuck: this.state.tuck, brake: this.state.brake, jump: this.state.jump,prone:this.state.prone,roll:this.state.roll };
    }
  }
  AP.Input = Input;
})(window);
