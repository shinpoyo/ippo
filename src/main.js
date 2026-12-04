/**
 * Entry point & main loop bootstrap for 「あと一歩」.
 * Wires zero-latency pointer/keyboard input, HiDPI resize observer,
 * procedural Web Audio, haptics, and 60fps+ requestAnimationFrame rendering.
 */

import { SoundEngine } from './audio/sound.js';
import { GameEngine } from './game/state.js';
import { GameRenderer } from './render/renderer.js';
import { HudController } from './ui/hud.js';

function boot() {
  const canvas = document.getElementById('game-canvas');
  if (!canvas) return;

  const sound = new SoundEngine();
  let hud = null;

  const engine = new GameEngine({
    onEvent(ev) {
      sound.handleEvent(ev);

      if (ev.type === 'jump_empty' && hud) {
        hud.triggerEmptyPipShake();
        if (navigator.vibrate) navigator.vibrate(14);
      } else if (ev.type === 'close_call') {
        if (navigator.vibrate) navigator.vibrate(ev.quality === 'perfect' ? [12, 24, 16] : 10);
      } else if (ev.type === 'death') {
        if (navigator.vibrate) navigator.vibrate(28);
      }
    },
  });

  // Sync persisted audio preferences
  sound.setMuted(engine.save.muted);
  sound.setBgmEnabled(engine.save.bgmEnabled);

  const renderer = new GameRenderer(canvas);
  hud = new HudController(engine, sound);

  // Responsive HiDPI canvas sizing
  const handleResize = () => {
    const shell = document.getElementById('app');
    const rect = shell ? shell.getBoundingClientRect() : { width: window.innerWidth, height: window.innerHeight };
    renderer.resize(rect.width, rect.height, window.devicePixelRatio || 1);
  };
  handleResize();
  window.addEventListener('resize', handleResize);
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(handleResize).observe(document.getElementById('app'));
  }

  // Zero-latency primary one-button tap input on Canvas
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (hud.hasOpenModal()) return;
    sound.unlock();

    if (engine.sim.phase === 'playing') {
      e.preventDefault();
      engine.triggerTap();
    } else if (engine.sim.phase === 'gameover') {
      engine.triggerTap();
    }
  });

  // Keyboard controls (Space / ArrowUp / W for primary hop & instant retry; P / Esc for pause)
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;

    if (e.code === 'Escape') {
      if (hud.hasOpenModal()) {
        hud.closeAllModals();
        return;
      }
      if (engine.sim.phase === 'playing' || engine.sim.phase === 'paused') {
        engine.togglePause();
      }
      return;
    }

    if (e.code === 'KeyP') {
      if (!hud.hasOpenModal() && (engine.sim.phase === 'playing' || engine.sim.phase === 'paused')) {
        engine.togglePause();
      }
      return;
    }

    if (e.code === 'KeyM') {
      sound.unlock();
      const muted = engine.toggleMute();
      sound.setMuted(muted);
      hud.syncStaticUI();
      return;
    }

    if (hud.hasOpenModal()) return;

    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Enter') {
      e.preventDefault();
      sound.unlock();

      if (engine.sim.phase === 'title') {
        engine.startRun();
      } else if (engine.sim.phase === 'playing') {
        engine.triggerTap();
      } else if (engine.sim.phase === 'gameover') {
        engine.triggerTap();
      } else if (engine.sim.phase === 'paused' && e.code === 'Enter') {
        engine.togglePause();
      }
    }
  });

  // Pause automatically if user switches browser tab mid-run so they never die unfairly!
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && engine.sim.phase === 'playing') {
      engine.togglePause();
    }
  });

  // Expose debug handle on window for automated playtesting & inspection
  window.__ATO_IPPO__ = { engine, renderer, sound, hud };

  // Silky 60Hz/120Hz rAF loop
  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    engine.update(dt);
    const biome = renderer.render(engine);
    hud.update(biome);

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
