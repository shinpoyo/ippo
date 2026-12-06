/**
 * Complete game state manager: run lifecycle, persistence (best scores/distances per GDD mode,
 * lifetime stats, unlockable skins, best-run ghost replay), visual juice state (particles,
 * floating calligraphy callouts, hit-stop, camera zoom/shake, Verlet scarf, orbiting jump orbs).
 */

import {
  DEFAULT_MODE_ID,
  FIXED_DT,
  GROUND_Y,
  PHYSICS,
  PIXELS_PER_METER,
  RESOURCE_MODES,
  SKINS,
  getDailyCourseInfo,
  getRankForScore,
  getSpeedAtDistance,
} from './constants.js';
import { PatternDirector, createRng, resetEntityIds } from './patterns.js';
import { stepPhysics } from './physics.js';

const STORAGE_KEY = 'ato_ippo_save_v1';

export function createDefaultSave() {
  return {
    selectedModeId: DEFAULT_MODE_ID,
    selectedCourse: 'endless', // 'endless' | 'daily'
    selectedSkinId: 'kokemaru',
    muted: false,
    bgmEnabled: true,
    ghostEnabled: true,
    modes: {
      hybrid: { bestDistance: 0, bestScore: 0, bestGhost: [] },
      count: { bestDistance: 0, bestScore: 0, bestGhost: [] },
      timer: { bestDistance: 0, bestScore: 0, bestGhost: [] },
      zone: { bestDistance: 0, bestScore: 0, bestGhost: [] },
    },
    daily: {},
    stats: {
      runs: 0,
      bestDistance: 0,
      bestScore: 0,
      totalDistance: 0,
      totalCloseCalls: 0,
      bestRunCloseCalls: 0,
      maxCombo: 0,
    },
    unlockedSkins: ['kokemaru'],
  };
}

export function loadSave(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const base = createDefaultSave();
  if (!storage) return base;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      ...base,
      ...parsed,
      selectedCourse: parsed.selectedCourse === 'daily' ? 'daily' : 'endless',
      modes: { ...base.modes, ...(parsed.modes || {}) },
      daily: parsed.daily && typeof parsed.daily === 'object' ? parsed.daily : {},
      stats: { ...base.stats, ...(parsed.stats || {}) },
      unlockedSkins: Array.isArray(parsed.unlockedSkins) ? parsed.unlockedSkins : base.unlockedSkins,
    };
  } catch {
    return base;
  }
}

export function persistSave(save, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

export class GameEngine {
  constructor({ storage, onEvent } = {}) {
    this.storage = storage !== undefined ? storage : (typeof localStorage !== 'undefined' ? localStorage : null);
    this.save = loadSave(this.storage);
    this.onEvent = onEvent || (() => {});

    this.accumulator = 0;
    this.hitStopTimer = 0;
    this.timeScale = 1;
    this.idleTime = 0;

    // Visual juice channels
    this.camera = {
      x: 0,
      y: 0,
      shake: 0,
      zoom: 1,
      targetZoom: 1,
      flashAlpha: 0,
      flashColor: '#FFF5DA',
      pipShake: 0,
    };

    this.particles = [];
    this.callouts = [];
    this.slashEffects = [];
    this.pipSparks = [];
    this.scarf = [];
    this.orbs = [];

    this.lastRunSummary = null;
    this.newlyUnlockedSkins = [];

    this._initSimulation('title');
  }

  get mode() {
    return RESOURCE_MODES[this.save.selectedModeId] || RESOURCE_MODES[DEFAULT_MODE_ID];
  }

  get course() {
    return this.save.selectedCourse === 'daily' ? 'daily' : 'endless';
  }

  get dailyInfo() {
    return getDailyCourseInfo();
  }

  get skin() {
    return SKINS.find((s) => s.id === this.save.selectedSkinId) || SKINS[0];
  }

  get modeRecord() {
    const id = this.mode.id;
    if (!this.save.modes[id]) {
      this.save.modes[id] = { bestDistance: 0, bestScore: 0, bestGhost: [] };
    }
    return this.save.modes[id];
  }

  get dailyRecord() {
    const key = `${this.dailyInfo.key}:${this.mode.id}`;
    if (!this.save.daily) this.save.daily = {};
    if (!this.save.daily[key]) {
      this.save.daily[key] = { bestDistance: 0, bestScore: 0, bestGhost: [] };
    }
    return this.save.daily[key];
  }

  get activeRecord() {
    return this.course === 'daily' ? this.dailyRecord : this.modeRecord;
  }

  setCourse(course) {
    const next = course === 'daily' ? 'daily' : 'endless';
    if (this.save.selectedCourse === next) return;
    this.save.selectedCourse = next;
    persistSave(this.save, this.storage);
    if (this.sim && this.sim.phase === 'title') {
      this.onEvent({ type: 'course_changed', course: next });
    }
  }

  setMode(modeId) {
    if (!RESOURCE_MODES[modeId]) return;
    this.save.selectedModeId = modeId;
    persistSave(this.save, this.storage);
    if (this.sim.phase === 'title') {
      this._initSimulation('title');
    }
  }

  setSkin(skinId) {
    if (!this.save.unlockedSkins.includes(skinId)) return;
    this.save.selectedSkinId = skinId;
    persistSave(this.save, this.storage);
  }

  toggleMute() {
    this.save.muted = !this.save.muted;
    persistSave(this.save, this.storage);
    return this.save.muted;
  }

  toggleBgm() {
    this.save.bgmEnabled = !this.save.bgmEnabled;
    persistSave(this.save, this.storage);
    return this.save.bgmEnabled;
  }

  toggleGhost() {
    this.save.ghostEnabled = !this.save.ghostEnabled;
    persistSave(this.save, this.storage);
    return this.save.ghostEnabled;
  }

  _initSimulation(phase = 'playing', seed = Date.now()) {
    resetEntityIds();
    const mode = this.mode;
    const course = this.course;
    const daily = this.dailyInfo;
    const startX = 120;
    const rng = createRng(seed);
    const showHints = this.save.stats.runs < 3 && course !== 'daily';

    this.director = new PatternDirector({
      rng,
      maxPips: mode.maxPips,
      showHints,
    });

    const record = this.activeRecord;

    this.sim = {
      phase, // 'title' | 'playing' | 'paused' | 'gameover'
      mode,
      course,
      dailyKey: daily.key,
      dailyLabel: daily.label,
      seed,
      startX,
      elapsed: 0,
      distanceMeters: 0,
      score: 0,
      bonusScore: 0,
      pips: mode.maxPips,
      rechargeProgress: 0,
      combo: 0,
      comboTimer: 0,
      maxCombo: 0,
      closeCalls: 0,
      perfectCloseCalls: 0,
      shrinesPassed: 0,
      deathCause: null,
      deathDiagnosis: null,
      deathTimer: 0,
      bestDistanceAtStart: record.bestDistance || 0,
      passedBestFlag: false,
      bestGhost: Array.isArray(record.bestGhost) ? record.bestGhost : [],
      currentGhost: [[0, GROUND_Y]],
      lastGhostSampleX: startX,
      player: {
        x: startX,
        y: GROUND_Y,
        vx: PHYSICS.BASE_SPEED,
        vy: 0,
        grounded: true,
        onPlatform: null,
        coyoteTimer: PHYSICS.COYOTE_TIME,
        jumpBuffer: 0,
        airJumpsUsed: 0,
        springFlight: false,
        springChain: 0,
        emptyTapNotified: false,
        emptyTapTimer: 0,
        jumpsMade: 0,
        scaleX: 1,
        scaleY: 1,
        runCycle: 0,
        stepTimer: 0,
        blinkTimer: 2.2,
        blinking: false,
        lookAngle: 0,
      },
      world: {
        pits: [],
        obstacles: [],
        platforms: [],
        shrines: [],
        dews: [],
        hints: [],
      },
    };

    // Pre-generate world ahead (keep Title screen serene with scenic Lantern Shrines only!)
    if (phase === 'title') {
      for (let sx = 240; sx <= 6000; sx += 360) {
        this.sim.world.shrines.push({ id: sx, x: sx, y: GROUND_Y, triggered: true, glow: 0.72 });
      }
    } else {
      this.director.generateUpTo(startX + 1800, this.sim.world, PHYSICS.BASE_SPEED, PHYSICS.BASE_SPEED);
    }

    // Initialize Verlet-like ribbon scarf nodes behind creature
    this.scarf = [];
    for (let i = 0; i < 10; i++) {
      this.scarf.push({ x: startX - i * 4.5, y: GROUND_Y - 14 });
    }

    // Initialize orbiting jump-pip spirit fireflies
    this.orbs = [];
    for (let i = 0; i < mode.maxPips; i++) {
      this.orbs.push({
        x: startX - 24 - i * 12,
        y: GROUND_Y - 26,
        alpha: 1,
        scale: 1,
      });
    }

    this.particles = [];
    this.callouts = [];
    this.slashEffects = [];
    this.pipSparks = [];
    this.hitStopTimer = 0;
    this.camera.x = startX;
    this.camera.y = 0;
    this.camera.shake = 0;
    this.camera.zoom = 1;
    this.camera.targetZoom = 1;
    this.camera.flashAlpha = 0;
    this.camera.pipShake = 0;
    this.accumulator = 0;
  }

  startRun(seed) {
    this.newlyUnlockedSkins = [];
    this.lastRunSummary = null;
    const effectiveSeed = seed !== undefined
      ? seed
      : this.course === 'daily'
        ? this.dailyInfo.seed
        : Date.now();
    this._initSimulation('playing', effectiveSeed);
    this.onEvent({ type: 'run_start', mode: this.mode, course: this.course });
  }

  returnToTitle() {
    this._initSimulation('title');
    this.onEvent({ type: 'return_title' });
  }

  togglePause() {
    if (this.sim.phase === 'playing') {
      this.sim.phase = 'paused';
      this.onEvent({ type: 'pause', paused: true });
    } else if (this.sim.phase === 'paused') {
      this.sim.phase = 'playing';
      this.onEvent({ type: 'pause', paused: false });
    }
  }

  canRetry() {
    return this.sim.phase === 'gameover' && this.sim.deathTimer >= PHYSICS.RETRY_LOCK_SECONDS;
  }

  /**
   * Single-button primary action: Tap / Click / Space / Up.
   */
  triggerTap() {
    if (this.sim.phase === 'playing') {
      this.sim.player.jumpBuffer = PHYSICS.JUMP_BUFFER;
      this.sim.player.emptyTapNotified = false;
      return true;
    }
    if (this.canRetry()) {
      this.startRun();
      return true;
    }
    return false;
  }

  /**
   * Advances simulation + visual FX by frame delta `rawDt` (seconds).
   */
  update(rawDt) {
    const dt = Math.min(rawDt, 0.05);
    this.idleTime += dt;

    // Title scenic autonomous gentle run along mossy terrace
    if (this.sim.phase === 'title') {
      const p = this.sim.player;
      p.x += 92 * dt;
      p.runCycle += dt * 5.2;
      this.camera.x = p.x;
      const shrines = this.sim.world.shrines;
      const lastShrineX = shrines.length ? shrines[shrines.length - 1].x : p.x;
      if (lastShrineX < p.x + 1400) {
        shrines.push({ id: lastShrineX + 360, x: lastShrineX + 360, y: GROUND_Y, triggered: true, glow: 0.72 });
      }
      if (shrines.length > 16) shrines.shift();
      this._updateScarf(dt, 92);
      this._updateOrbs(dt);
      this._updateAmbientParticles(dt);
      this._updateBlink(dt);
      return;
    }

    if (this.sim.phase === 'paused') {
      return;
    }

    // Handle juicy micro hit-stop (crisp slow-motion freeze on ギリギリ or death)
    let simDt = dt;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      simDt = dt * 0.07;
    }

    // Fixed-timestep physics loop
    if (this.sim.phase === 'playing') {
      this.accumulator += simDt;
      const frameEvents = [];
      let guard = 0;
      while (this.accumulator >= FIXED_DT && guard < 12) {
        this.accumulator -= FIXED_DT;
        stepPhysics(this.sim, FIXED_DT, frameEvents);
        if (this.sim.phase !== 'playing') break;
        guard++;
      }

      // Generate world smoothly ahead of player
      const speed = getSpeedAtDistance(this.sim.distanceMeters);
      this.director.generateUpTo(this.sim.player.x + 1700, this.sim.world, speed, PHYSICS.BASE_SPEED);

      // Process all simulation events into particles, camera juice, save updates, and audio callbacks
      for (const ev of frameEvents) {
        this._handleSimEvent(ev);
        this.onEvent(ev);
      }
    } else if (this.sim.phase === 'gameover') {
      this.sim.deathTimer += dt;
    }

    // Update camera smoothly (including vertical skyward look-up during super-high spring flights!)
    this.camera.x += (this.sim.player.x - this.camera.x) * Math.min(1, dt * 18);
    const skyLift = Math.max(0, (GROUND_Y - 135) - this.sim.player.y);
    const targetCamY = Math.min(115, skyLift * 0.48);
    this.camera.y += (targetCamY - this.camera.y) * Math.min(1, dt * 7.5);

    const restZoom = this.sim.player.springFlight && this.sim.player.y < GROUND_Y - 110 ? 0.94 : 1;
    this.camera.zoom += (this.camera.targetZoom - this.camera.zoom) * Math.min(1, dt * 10);
    this.camera.targetZoom += (restZoom - this.camera.targetZoom) * Math.min(1, dt * 6.5);
    if (this.camera.shake > 0) this.camera.shake = Math.max(0, this.camera.shake - dt * 28);
    if (this.camera.flashAlpha > 0) this.camera.flashAlpha = Math.max(0, this.camera.flashAlpha - dt * 2.8);
    if (this.camera.pipShake > 0) this.camera.pipShake = Math.max(0, this.camera.pipShake - dt * 5);

    // Emit luminous wind-spore trail while rocketing upward from a spring pad!
    if (this.sim.phase === 'playing' && this.sim.player.springFlight && this.sim.player.vy < -150) {
      if (Math.random() < Math.min(1, dt * 42)) {
        this.particles.push({
          x: this.sim.player.x + (Math.random() - 0.5) * 14,
          y: this.sim.player.y - 6,
          vx: -60 - Math.random() * 55,
          vy: 40 + Math.random() * 65,
          size: 2.2 + Math.random() * 2.4,
          life: 0,
          maxLife: 0.34 + Math.random() * 0.2,
          color: this.sim.player.springChain >= 2 ? '#FFE588' : '#8CF2B5',
          glow: true,
          gravity: 50,
        });
      }
    }

    this._updateScarf(dt, this.sim.player.vx);
    this._updateOrbs(dt);
    this._updateParticles(dt);
    this._updateAmbientParticles(dt);
    this._updateCallouts(dt);
    this._updateSlashEffects(dt);
    this._updatePipSparks(dt);
    this._updateBlink(dt);
  }

  _handleSimEvent(ev) {
    const skin = this.skin;
    switch (ev.type) {
      case 'jump': {
        // Dust puff or mid-air spirit ring!
        if (ev.isAirStep) {
          this.slashEffects.push({
            kind: 'air_ring',
            x: ev.x,
            y: ev.y + 2,
            life: 0,
            maxLife: 0.34,
            color: skin.glowColor,
          });
          for (let i = 0; i < 10; i++) {
            const ang = (i / 10) * Math.PI * 2;
            this.particles.push({
              x: ev.x + Math.cos(ang) * 8,
              y: ev.y,
              vx: Math.cos(ang) * (55 + Math.random() * 45) - 40,
              vy: Math.sin(ang) * 28 + 30,
              size: 2.5 + Math.random() * 2.5,
              life: 0,
              maxLife: 0.35 + Math.random() * 0.2,
              color: skin.glowColor,
              glow: true,
              gravity: 120,
            });
          }
        } else {
          for (let i = 0; i < 9; i++) {
            this.particles.push({
              x: ev.x + (Math.random() - 0.5) * 14,
              y: ev.y - 2,
              vx: -50 - Math.random() * 90 + (Math.random() - 0.5) * 40,
              vy: -15 - Math.random() * 65,
              size: 3 + Math.random() * 3.5,
              life: 0,
              maxLife: 0.32 + Math.random() * 0.2,
              color: '#EAE3CE',
              glow: false,
              gravity: 180,
            });
          }
        }
        break;
      }

      case 'land': {
        for (let i = 0; i < 6; i++) {
          this.particles.push({
            x: ev.x + (Math.random() - 0.5) * 16,
            y: ev.y - 1,
            vx: (Math.random() - 0.5) * 110 - 30,
            vy: -12 - Math.random() * 42,
            size: 2.5 + Math.random() * 2.5,
            life: 0,
            maxLife: 0.26 + Math.random() * 0.16,
            color: '#DFD8C2',
            glow: false,
            gravity: 220,
          });
        }
        break;
      }

      case 'footstep': {
        this.particles.push({
          x: ev.x - 4,
          y: ev.y - 1,
          vx: -45 - Math.random() * 35,
          vy: -14 - Math.random() * 20,
          size: 2 + Math.random() * 1.8,
          life: 0,
          maxLife: 0.22 + Math.random() * 0.12,
          color: 'rgba(235,228,208,0.75)',
          glow: false,
          gravity: 90,
        });
        break;
      }

      case 'jump_empty': {
        this.camera.pipShake = 1;
        this.callouts.push({
          x: ev.x,
          y: ev.y - 44,
          text: '歩数ゼロ！',
          subtext: '',
          color: '#F26B4E',
          scale: 0.85,
          life: 0,
          maxLife: 0.65,
        });
        break;
      }

      case 'close_call': {
        const isPerfect = ev.quality === 'perfect';
        this.hitStopTimer = isPerfect ? 0.056 : 0.036;
        this.camera.targetZoom = isPerfect ? 1.055 : 1.032;
        this.camera.shake = Math.max(this.camera.shake, isPerfect ? 5.5 : 3.2);
        this.camera.flashAlpha = isPerfect ? 0.26 : 0.14;
        this.camera.flashColor = isPerfect ? '#FFE599' : '#FFF4D6';

        // Crisp luminous slash arc!
        this.slashEffects.push({
          kind: 'close_slash',
          x: ev.x,
          y: ev.y,
          playerX: ev.playerX,
          playerY: ev.playerY - 14,
          life: 0,
          maxLife: isPerfect ? 0.44 : 0.34,
          color: isPerfect ? '#F5C451' : '#F27852',
          isPerfect,
        });

        // Celebratory calligraphy callout!
        const comboStr = ev.combo > 1 ? ` ×${ev.combo}` : '';
        const sub = ev.refundedPip
          ? `+${ev.points}  +1歩回復`
          : ev.fullPipBonus
          ? `+${ev.points}  満歩ボーナス`
          : `+${ev.points}`;
        this.callouts.push({
          x: ev.playerX + 12,
          y: ev.playerY - 58,
          text: `${ev.label}${comboStr}`,
          subtext: sub,
          color: isPerfect ? '#FFD86B' : '#FFF6E3',
          accent: isPerfect ? '#E55B44' : '#F28B50',
          scale: isPerfect ? 1.18 : 1.0,
          life: 0,
          maxLife: 1.05,
        });

        // Glowing petal / spark burst
        const count = isPerfect ? 22 : 14;
        for (let i = 0; i < count; i++) {
          const ang = (Math.random() * Math.PI * 2);
          const spd = 70 + Math.random() * (isPerfect ? 190 : 130);
          this.particles.push({
            x: ev.playerX,
            y: ev.playerY - 14,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 40,
            size: 2.5 + Math.random() * 3.5,
            life: 0,
            maxLife: 0.45 + Math.random() * 0.35,
            color: i % 2 === 0 ? '#FFE285' : '#F26B4E',
            glow: true,
            gravity: 220,
          });
        }

        // Visual spark flying into HUD / orbiting pip when refunded!
        if (ev.refundedPip) {
          this.pipSparks.push({
            startX: ev.playerX,
            startY: ev.playerY - 16,
            life: 0,
            maxLife: 0.38,
          });
        }
        break;
      }

      case 'shrine': {
        this.camera.flashAlpha = 0.14;
        this.camera.flashColor = '#FFE9A8';
        this.slashEffects.push({
          kind: 'shrine_ring',
          x: ev.x,
          y: ev.y,
          life: 0,
          maxLife: 0.6,
          color: '#FFD77A',
        });
        this.callouts.push({
          x: ev.x,
          y: ev.y - 48,
          text: ev.recovered > 0 ? '歩数全回復！' : `${ev.distanceMeters}m 通過`,
          subtext: ev.recovered > 0 ? `${ev.distanceMeters}m 安全地帯` : '安全地帯',
          color: '#FFE599',
          accent: '#63B88C',
          scale: 0.96,
          life: 0,
          maxLife: 1.15,
        });
        for (let i = 0; i < 18; i++) {
          const ang = -Math.PI * 0.9 + Math.random() * Math.PI * 0.8;
          const spd = 40 + Math.random() * 110;
          this.particles.push({
            x: ev.x + (Math.random() - 0.5) * 16,
            y: ev.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 30,
            size: 3 + Math.random() * 3,
            life: 0,
            maxLife: 0.65 + Math.random() * 0.45,
            color: i % 3 === 0 ? '#FFF4C2' : '#8BE0B0',
            glow: true,
            gravity: 60,
          });
        }
        break;
      }

      case 'dew': {
        this.callouts.push({
          x: ev.x,
          y: ev.y - 18,
          text: ev.pipGained ? '+1歩 露' : '+100',
          subtext: '',
          color: '#9CF5E6',
          scale: 0.86,
          life: 0,
          maxLife: 0.72,
        });
        for (let i = 0; i < 12; i++) {
          const ang = (i / 12) * Math.PI * 2;
          this.particles.push({
            x: ev.x,
            y: ev.y,
            vx: Math.cos(ang) * 85,
            vy: Math.sin(ang) * 85,
            size: 2.5 + Math.random() * 2,
            life: 0,
            maxLife: 0.36,
            color: '#9CF5E6',
            glow: true,
            gravity: 80,
          });
        }
        break;
      }

      case 'new_best_passed': {
        this.camera.flashAlpha = 0.2;
        this.camera.flashColor = '#FFF1B5';
        this.callouts.push({
          x: ev.x + 15,
          y: ev.y - 36,
          text: '自己ベスト更新！',
          subtext: `${ev.meters}m 突破`,
          color: '#FFE066',
          accent: '#E55B44',
          scale: 1.15,
          life: 0,
          maxLife: 1.4,
        });
        for (let i = 0; i < 26; i++) {
          this.particles.push({
            x: ev.x + (Math.random() - 0.5) * 30,
            y: ev.y,
            vx: (Math.random() - 0.5) * 200 + 60,
            vy: -90 - Math.random() * 140,
            size: 3 + Math.random() * 3.5,
            life: 0,
            maxLife: 0.8 + Math.random() * 0.5,
            color: i % 2 === 0 ? '#FFE066' : '#FF7C5C',
            glow: true,
            gravity: 200,
          });
        }
        break;
      }

      case 'crumble_break': {
        for (let i = 0; i < 12; i++) {
          this.particles.push({
            x: ev.x + (Math.random() - 0.5) * 65,
            y: ev.y + Math.random() * 10,
            vx: (Math.random() - 0.5) * 90,
            vy: -20 + Math.random() * 50,
            size: 4 + Math.random() * 4,
            life: 0,
            maxLife: 0.55 + Math.random() * 0.25,
            color: '#9AA093',
            glow: false,
            gravity: 650,
          });
        }
        break;
      }

      case 'spring': {
        const isChain = (ev.chain || 1) >= 2;
        this.camera.shake = Math.max(this.camera.shake, isChain ? 4.4 : 2.8);
        this.camera.targetZoom = Math.min(this.camera.targetZoom, isChain ? 0.91 : 0.945);
        this.camera.flashAlpha = Math.max(this.camera.flashAlpha, isChain ? 0.2 : 0.08);
        this.camera.flashColor = isChain ? '#FFF2A6' : '#A6F7C8';
        this.slashEffects.push({
          kind: 'air_ring',
          x: ev.x,
          y: ev.y + 4,
          life: 0,
          maxLife: isChain ? 0.52 : 0.44,
          color: isChain ? '#FFE57F' : '#7CE8A8',
        });
        if (isChain) {
          this.callouts.push({
            x: ev.x + 12,
            y: ev.y - 46,
            text: '二段大跳躍!!',
            subtext: '超高空スカイウェイ',
            color: '#FFE680',
            accent: '#56D696',
            scale: 1.12,
            life: 0,
            maxLife: 1.0,
          });
        }
        const count = isChain ? 24 : 18;
        for (let i = 0; i < count; i++) {
          const ang = -Math.PI * 0.92 + Math.random() * Math.PI * 0.84;
          const spd = 75 + Math.random() * (isChain ? 180 : 140);
          this.particles.push({
            x: ev.x + (Math.random() - 0.5) * 24,
            y: ev.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 75,
            size: 2.5 + Math.random() * 3.2,
            life: 0,
            maxLife: 0.48 + Math.random() * 0.28,
            color: i % 2 === 0 ? '#8CF2B5' : '#FFF1A8',
            glow: true,
            gravity: 140,
          });
        }
        break;
      }

      case 'death': {
        this.hitStopTimer = 0.085;
        this.camera.shake = 12;
        this.camera.flashAlpha = 0.34;
        this.camera.flashColor = '#E85D4A';

        for (let i = 0; i < 26; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 50 + Math.random() * 190;
          this.particles.push({
            x: ev.x,
            y: ev.y - 12,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 60,
            size: 3 + Math.random() * 4,
            life: 0,
            maxLife: 0.55 + Math.random() * 0.45,
            color: i % 3 === 0 ? skin.accentColor : skin.bodyColor,
            glow: i % 3 === 0,
            gravity: 340,
          });
        }

        this._finalizeRun();
        break;
      }
    }
  }

  _finalizeRun() {
    const dist = Math.floor(this.sim.distanceMeters);
    const score = this.sim.score;
    const record = this.activeRecord;

    const isNewBestDistance = dist > record.bestDistance;
    const isNewBestScore = score > record.bestScore;

    if (isNewBestDistance) {
      record.bestDistance = dist;
      // Save compact ghost trajectory (every ~16u) for best distance!
      record.bestGhost = this.sim.currentGhost.slice(0, 1200);
    }
    if (isNewBestScore) {
      record.bestScore = score;
    }

    // Keep stored daily records compact (latest 16 daily+mode entries)
    if (this.save.daily) {
      const dailyKeys = Object.keys(this.save.daily).sort();
      while (dailyKeys.length > 16) {
        const oldest = dailyKeys.shift();
        delete this.save.daily[oldest];
      }
    }

    const s = this.save.stats;
    s.runs += 1;
    s.totalDistance += dist;
    s.totalCloseCalls += this.sim.closeCalls;
    if (dist > s.bestDistance) s.bestDistance = dist;
    if (score > s.bestScore) s.bestScore = score;
    if (this.sim.closeCalls > s.bestRunCloseCalls) s.bestRunCloseCalls = this.sim.closeCalls;
    if (this.sim.maxCombo > s.maxCombo) s.maxCombo = this.sim.maxCombo;

    // Check skin unlocks!
    this.newlyUnlockedSkins = [];
    for (const sk of SKINS) {
      if (!this.save.unlockedSkins.includes(sk.id) && sk.checkUnlock(s)) {
        this.save.unlockedSkins.push(sk.id);
        this.newlyUnlockedSkins.push(sk);
      }
    }

    persistSave(this.save, this.storage);

    this.lastRunSummary = {
      distance: dist,
      score,
      bonusScore: this.sim.bonusScore,
      closeCalls: this.sim.closeCalls,
      perfectCloseCalls: this.sim.perfectCloseCalls,
      maxCombo: this.sim.maxCombo,
      shrinesPassed: this.sim.shrinesPassed,
      bestDistance: record.bestDistance,
      bestScore: record.bestScore,
      isNewBestDistance,
      isNewBestScore,
      diagnosis: this.sim.deathDiagnosis,
      rank: getRankForScore(score),
      modeName: this.mode.name,
      course: this.sim.course,
      dailyLabel: this.sim.dailyLabel,
      newlyUnlockedSkins: this.newlyUnlockedSkins,
    };
  }

  _updateScarf(dt, vx) {
    if (this.scarf.length === 0) return;
    const p = this.sim.player;
    // Anchor node at creature's neck
    this.scarf[0].x = p.x - 5;
    this.scarf[0].y = p.y - 13 * p.scaleY;

    const segLen = 4.6;
    for (let i = 1; i < this.scarf.length; i++) {
      const prev = this.scarf[i - 1];
      const cur = this.scarf[i];
      // Trailing wind flutter
      cur.x -= Math.max(70, vx * 0.55) * dt;
      cur.y += Math.sin(this.idleTime * 14 - i * 0.7) * 28 * dt;

      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      const d = Math.hypot(dx, dy) || 0.001;
      cur.x = prev.x + (dx / d) * segLen;
      cur.y = prev.y + (dy / d) * segLen;
    }
  }

  _updateOrbs(dt) {
    const p = this.sim.player;
    const count = this.mode.maxPips;
    while (this.orbs.length < count) {
      this.orbs.push({ x: p.x - 28, y: p.y - 24, alpha: 1, scale: 1 });
    }
    if (this.orbs.length > count) this.orbs.length = count;

    for (let i = 0; i < count; i++) {
      const orb = this.orbs[i];
      const active = i < this.sim.pips;
      const angle = this.idleTime * 2.6 + i * ((Math.PI * 2) / count);
      const targetX = p.x - 24 - i * 11 + Math.cos(angle) * 4;
      const targetY = p.y - 26 + Math.sin(angle) * 6.5 - (p.grounded ? 0 : 4);
      const follow = Math.min(1, dt * (11 - i * 1.4));
      orb.x += (targetX - orb.x) * follow;
      orb.y += (targetY - orb.y) * follow;
      orb.alpha += ((active ? 1 : 0.16) - orb.alpha) * Math.min(1, dt * 12);
      orb.scale += ((active ? 1 : 0.55) - orb.scale) * Math.min(1, dt * 12);
    }
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life += dt;
      if (pt.life >= pt.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy += (pt.gravity || 0) * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
    }
  }

  _updateAmbientParticles(dt) {
    // Gentle flow-aura sparkles when player holds x3+ close-call combo!
    if (this.sim.phase === 'playing' && this.sim.combo >= 3 && Math.random() < dt * 28) {
      const p = this.sim.player;
      this.particles.push({
        x: p.x + (Math.random() - 0.5) * 18,
        y: p.y - 8 - Math.random() * 20,
        vx: -80 - Math.random() * 60,
        vy: -20 + (Math.random() - 0.5) * 40,
        size: 2 + Math.random() * 2.2,
        life: 0,
        maxLife: 0.4 + Math.random() * 0.25,
        color: this.sim.combo >= 5 ? '#FFE066' : '#FFA666',
        glow: true,
        gravity: -20,
      });
    }
  }

  _updateCallouts(dt) {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life += dt;
      c.y -= 28 * dt * (1 - c.life / c.maxLife);
      if (c.life >= c.maxLife) this.callouts.splice(i, 1);
    }
  }

  _updateSlashEffects(dt) {
    for (let i = this.slashEffects.length - 1; i >= 0; i--) {
      const s = this.slashEffects[i];
      s.life += dt;
      if (s.life >= s.maxLife) this.slashEffects.splice(i, 1);
    }
  }

  _updatePipSparks(dt) {
    for (let i = this.pipSparks.length - 1; i >= 0; i--) {
      const sp = this.pipSparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) this.pipSparks.splice(i, 1);
    }
  }

  _updateBlink(dt) {
    const p = this.sim.player;
    p.blinkTimer -= dt;
    if (p.blinkTimer <= 0) {
      p.blinking = !p.blinking;
      p.blinkTimer = p.blinking ? 0.11 : 2.1 + Math.random() * 2.4;
    }
  }

  /**
   * Samples Best-Run Ghost world position at current player's X progress.
   * - On same-seed Daily Course: replays exact best-run Y trajectory (isExact: true)!
   * - On random Endless runs: glides as a smooth PACE spirit so it never jumps through mismatched terrain!
   */
  getGhostPosition() {
    if (!this.save.ghostEnabled || this.sim.phase !== 'playing') return null;
    const ghost = this.sim.bestGhost;
    if (!ghost || ghost.length < 2) return null;
    const relX = this.sim.player.x - this.sim.startX;
    const idx = Math.floor(relX / 16);
    if (idx < 0 || idx >= ghost.length - 1) return null;

    if (this.sim.course === 'daily') {
      const [x0, y0] = ghost[idx];
      const [x1, y1] = ghost[idx + 1];
      const span = Math.max(1, x1 - x0);
      const t = Math.max(0, Math.min(1, (relX - x0) / span));
      return {
        x: this.sim.startX + relX + 18,
        y: y0 + (y1 - y0) * t,
        isExact: true,
      };
    }

    return {
      x: this.sim.startX + relX + 26,
      y: GROUND_Y - 26 + Math.sin(this.idleTime * 3.2) * 5,
      isExact: false,
    };
  }
}
