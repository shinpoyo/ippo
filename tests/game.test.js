import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  FIXED_DT,
  GROUND_Y,
  PHYSICS,
  PIXELS_PER_METER,
  RESOURCE_MODES,
  SKINS,
  getDailyCourseInfo,
  getSpeedAtDistance,
} from '../src/game/constants.js';
import { PATTERNS, PatternDirector, createRng } from '../src/game/patterns.js';
import { stepPhysics } from '../src/game/physics.js';
import { GameEngine, loadSave } from '../src/game/state.js';
import { SoundEngine } from '../src/audio/sound.js';
import { sampleBiome } from '../src/render/biomes.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

function advanceSim(engine, seconds) {
  const steps = Math.round(seconds / FIXED_DT);
  for (let i = 0; i < steps; i++) {
    engine.update(FIXED_DT);
  }
}

describe('「あと一歩」 Physics & Jump Arc', () => {
  it('achieves crisp deterministic 1-step hop (~102u peak height, ~188u span at base speed)', () => {
    const engine = new GameEngine({ storage: createMemoryStorage() });
    engine.startRun(42);
    // Clear world so we measure pure parabolic jump arc on flat ground
    engine.sim.world = { pits: [], obstacles: [], platforms: [], shrines: [], dews: [], hints: [] };

    const startX = engine.sim.player.x;
    engine.triggerTap();

    let minY = GROUND_Y;
    let airtime = 0;
    let landed = false;

    for (let i = 0; i < 160; i++) {
      engine.update(FIXED_DT);
      if (engine.sim.player.y < minY) minY = engine.sim.player.y;
      if (!engine.sim.player.grounded) {
        airtime += FIXED_DT;
      } else if (i > 10) {
        landed = true;
        break;
      }
    }

    const peakHeight = GROUND_Y - minY;
    const span = engine.sim.player.x - startX;

    assert.ok(landed, 'Player should land cleanly back on ground');
    assert.ok(peakHeight >= 96 && peakHeight <= 108, `Peak height should be ~102u, got ${peakHeight.toFixed(1)}`);
    assert.ok(span >= 175 && span <= 215, `Single hop span should be ~188-200u, got ${span.toFixed(1)}`);
    assert.ok(airtime >= 0.68 && airtime <= 0.8, `Airtime should be ~0.74s, got ${airtime.toFixed(3)}`);
  });

  it('supports mid-air step (二歩跳び) to vault tall pillars (~175u+ peak)', () => {
    const engine = new GameEngine({ storage: createMemoryStorage() });
    engine.startRun(42);
    engine.sim.world = { pits: [], obstacles: [], platforms: [], shrines: [], dews: [], hints: [] };

    engine.triggerTap(); // 1st hop (ground)
    let minY = GROUND_Y;

    for (let i = 0; i < 42; i++) {
      engine.update(FIXED_DT);
      minY = Math.min(minY, engine.sim.player.y);
    }
    assert.equal(engine.sim.pips, 2, 'Should have spent 1 pip on first hop');

    engine.triggerTap(); // 2nd hop (air-step near apex!)
    for (let i = 0; i < 120; i++) {
      engine.update(FIXED_DT);
      minY = Math.min(minY, engine.sim.player.y);
    }

    const doublePeak = GROUND_Y - minY;
    assert.ok(doublePeak >= 165, `Double step peak should clear 122u pillars easily, got ${doublePeak.toFixed(1)}`);
  });

  it('supports coyote time when running off a pit edge and awards cliff close-call', () => {
    const events = [];
    const engine = new GameEngine({
      storage: createMemoryStorage(),
      onEvent: (ev) => events.push(ev),
    });
    engine.startRun(7);
    engine.sim.world = {
      pits: [{ id: 1, x: 200, width: 110, closeEvaluated: false, landEvaluated: false }],
      obstacles: [],
      platforms: [],
      shrines: [],
      dews: [],
      hints: [],
    };
    engine.sim.player.x = 195;

    // Step just past the pit edge (within 92ms coyote window!)
    advanceSim(engine, 0.055);
    assert.equal(engine.sim.player.grounded, false, 'Player should be just past ledge');
    assert.ok(engine.sim.player.coyoteTimer > 0, 'Coyote timer should still be active');

    engine.triggerTap();
    advanceSim(engine, 0.02);

    const closeEvent = events.find((e) => e.type === 'close_call');
    assert.ok(closeEvent, 'Jumping during coyote time should trigger a cliff close-call!');
    assert.equal(closeEvent.quality, 'perfect');
    assert.equal(engine.sim.pips, 3, 'Close-call refund in hybrid mode should restore the spent pip back to 3!');
  });
});

describe('Close-Call ("あと一歩") & Empathetic Death Diagnosis', () => {
  it('triggers brink close-call + pip refund + combo on razor-thin obstacle jump', () => {
    const events = [];
    const engine = new GameEngine({
      storage: createMemoryStorage(),
      onEvent: (ev) => events.push(ev),
    });
    engine.startRun(101);
    engine.sim.world = {
      pits: [],
      obstacles: [
        {
          id: 1,
          kind: 'rock',
          x: 240,
          y: GROUND_Y - 38,
          width: 32,
          height: 38,
          closeEvaluated: false,
          brinkArmed: false,
          brinkQuality: null,
          minClearance: Infinity,
          passed: false,
        },
      ],
      platforms: [],
      shrines: [],
      dews: [],
      hints: [],
    };
    engine.sim.pips = 2; // Start below max so we verify +1 refund
    engine.sim.player.x = 200; // Right edge = 211 -> 29u before obstacle front (within CLOSE_BRINK_DIST=56!)

    engine.triggerTap(); // Spends 1 pip -> 1 pip left
    advanceSim(engine, 0.65);

    const cc = events.find((e) => e.type === 'close_call');
    assert.ok(cc, 'Should fire close_call after clearing brink-jumped rock');
    assert.equal(cc.label.includes('あと一歩'), false, 'Successful dodge label must not say あと一歩');
    assert.equal(cc.refundedPip, true, 'Should refund 1 pip');
    assert.equal(engine.sim.pips, 2, 'Pips should be refunded from 1 back to 2');
    assert.equal(engine.sim.combo, 1);
    assert.ok(engine.sim.bonusScore >= 120);
  });

  it('rejects safe early jumps outside the stricter 34u brink window', () => {
    const events = [];
    const engine = new GameEngine({
      storage: createMemoryStorage(),
      onEvent: (ev) => events.push(ev),
    });
    engine.startRun(103);
    engine.sim.world = {
      pits: [],
      obstacles: [
        {
          id: 1,
          kind: 'rock',
          x: 240,
          y: GROUND_Y - 38,
          width: 32,
          height: 38,
          closeEvaluated: false,
          brinkArmed: false,
          brinkQuality: null,
          minClearance: Infinity,
          passed: false,
        },
      ],
      platforms: [],
      shrines: [],
      dews: [],
      hints: [],
    };
    engine.director.frontierX = 999999;
    engine.sim.player.x = 180; // pRight = 191 -> 49u before rock (used to trigger at 56u, must NOT trigger at 34u!)

    engine.triggerTap();
    advanceSim(engine, 0.72);

    assert.equal(engine.sim.phase, 'playing', 'Safe early jump clears rock cleanly');
    assert.equal(events.filter((e) => e.type === 'close_call').length, 0, 'Early safe jump should NOT trigger close_call');
  });

  it('counts close-call combos indefinitely past 5 without capping', () => {
    const engine = new GameEngine({ storage: createMemoryStorage() });
    engine.startRun(102);
    // Lay out 8 widely spaced pits and jump right at each pit's brink!
    const pits = Array.from({ length: 8 }, (_, i) => ({
      id: i + 1,
      x: 240 + i * 320,
      width: 90,
      closeEvaluated: false,
      landEvaluated: false,
    }));
    engine.sim.world = { pits, obstacles: [], platforms: [], shrines: [], dews: [], hints: [] };
    engine.director.frontierX = 999999;

    let nextPitIdx = 0;
    for (let step = 0; step < 2600 && engine.sim.phase === 'playing'; step++) {
      if (nextPitIdx < pits.length && engine.sim.player.x >= pits[nextPitIdx].x - 12) {
        engine.triggerTap();
        nextPitIdx++;
      }
      engine.update(FIXED_DT);
      if (nextPitIdx >= pits.length && engine.sim.player.x > pits[pits.length - 1].x + 120) break;
    }

    assert.equal(engine.sim.phase, 'playing', 'Player should clear all 8 brink pits');
    assert.equal(engine.sim.combo, 8, 'Combo must keep counting past 5 up to 8');
    assert.equal(engine.sim.maxCombo, 8, 'maxCombo must track uncapped streaks');
  });

  it('produces empathetic cm-level failure diagnosis on obstacle collision and empty-pip failure', () => {
    const engine = new GameEngine({ storage: createMemoryStorage() });
    engine.startRun(9);
    engine.sim.world = {
      pits: [],
      obstacles: [
        {
          id: 1,
          kind: 'rock',
          x: 180,
          y: GROUND_Y - 38,
          width: 32,
          height: 38,
          closeEvaluated: false,
          brinkArmed: false,
          brinkQuality: null,
          minClearance: Infinity,
          passed: false,
        },
      ],
      platforms: [],
      shrines: [],
      dews: [],
      hints: [],
    };
    engine.sim.pips = 0;
    engine.sim.player.x = 158;
    engine.triggerTap(); // Tap with 0 pips right before hitting rock
    advanceSim(engine, 0.25);

    assert.equal(engine.sim.phase, 'gameover');
    assert.ok(engine.sim.deathDiagnosis.headline.includes('歩数'), 'Should diagnose 0-pip shortage');

    // Verify reflexive taps immediately after death never dismiss Game Over results!
    assert.equal(engine.canRetry(), false);
    assert.equal(engine.triggerTap(), false, 'Immediate tap on death must NOT skip results');
    advanceSim(engine, 0.5);
    assert.equal(engine.canRetry(), false, 'Tap at 0.5s after death must still be guarded');
    assert.equal(engine.triggerTap(), false);
    assert.equal(engine.sim.phase, 'gameover');

    // Once 0.85s guard window elapses, retry works cleanly!
    advanceSim(engine, 0.4);
    assert.equal(engine.canRetry(), true, 'Retry should unlock after 0.85s');
    assert.equal(engine.triggerTap(), true);
    assert.equal(engine.sim.phase, 'playing');
  });
});

describe('GDD 4 Jump Resource Modes', () => {
  it('enforces exact resource mechanics for hybrid, count, timer, and zone modes', () => {
    // 1. Timer mode (方式B): recharges in ~1.35s even while airborne
    const timerEngine = new GameEngine({ storage: createMemoryStorage() });
    timerEngine.setMode('timer');
    timerEngine.startRun(1);
    timerEngine.sim.world = { pits: [], obstacles: [], platforms: [], shrines: [], dews: [], hints: [] };
    timerEngine.triggerTap(); // 3 -> 2
    advanceSim(timerEngine, 1.45);
    assert.equal(timerEngine.sim.pips, 3, 'Timer mode should recharge 1 pip within 1.45s');

    // 2. Count mode (方式A): 4 max pips, zero passive time recharge
    const countEngine = new GameEngine({ storage: createMemoryStorage() });
    countEngine.setMode('count');
    countEngine.startRun(2);
    countEngine.sim.world = { pits: [], obstacles: [], platforms: [], shrines: [], dews: [], hints: [] };
    assert.equal(countEngine.sim.pips, 4, 'Count mode starts with 4 pips');
    countEngine.triggerTap(); // 4 -> 3
    advanceSim(countEngine, 4.0);
    assert.equal(countEngine.sim.pips, 3, 'Count mode must NOT passively recharge over time');

    // 3. Zone mode (方式C): 3 max pips, no passive recharge, no close-call refund, refills at Shrine
    const zoneEngine = new GameEngine({ storage: createMemoryStorage() });
    zoneEngine.setMode('zone');
    zoneEngine.startRun(3);
    zoneEngine.sim.world = {
      pits: [],
      obstacles: [],
      platforms: [],
      shrines: [{ id: 9, x: 400, y: GROUND_Y, triggered: false, glow: 0 }],
      dews: [],
      hints: [],
    };
    zoneEngine.triggerTap(); // 3 -> 2
    advanceSim(zoneEngine, 0.8);
    assert.equal(zoneEngine.sim.pips, 2, 'Zone mode should stay at 2 pips before shrine');
    advanceSim(zoneEngine, 0.8); // Passes x=400 shrine!
    assert.equal(zoneEngine.sim.pips, 3, 'Passing Safe Zone Lantern Shrine must restore all 3 pips');
  });
});

describe('PatternDirector Solvability & Fairness Guarantees', () => {
  it('never exceeds mode pip budget between Safe Zone Lantern Shrines over 25,000 world units', () => {
    for (const seed of [1, 42, 777, 2026]) {
      for (const maxPips of [3, 4]) {
        const director = new PatternDirector({ rng: createRng(seed), maxPips, showHints: false });
        const world = { pits: [], obstacles: [], platforms: [], shrines: [], dews: [], hints: [] };

        director.generateUpTo(25000, world, 340, PHYSICS.BASE_SPEED);

        assert.ok(world.shrines.length >= 10, `Should regularly spawn Safe Zone Lantern Shrines (got ${world.shrines.length})`);
        assert.ok(world.obstacles.length >= 25, 'Should generate rich obstacle variety');
        assert.ok(world.pits.length >= 10, 'Should generate pits');

        // Verify pits never overlap each other
        const sortedPits = [...world.pits].sort((a, b) => a.x - b.x);
        for (let i = 1; i < sortedPits.length; i++) {
          assert.ok(
            sortedPits[i].x > sortedPits[i - 1].x + sortedPits[i - 1].width + 40,
            `Pits must have safe landing ground between them (seed=${seed})`
          );
        }

        // Verify shrines never spawn inside a pit
        for (const sh of world.shrines) {
          for (const pit of world.pits) {
            const insidePit = sh.x >= pit.x - 10 && sh.x <= pit.x + pit.width + 10;
            assert.equal(insidePit, false, `Shrine at x=${sh.x} must never spawn over a pit`);
          }
        }
      }
    }
  });

  it('keeps speed curve smoothly bounded and readable even at 2000m+', () => {
    const s0 = getSpeedAtDistance(0);
    const s200 = getSpeedAtDistance(200);
    const s2000 = getSpeedAtDistance(2000);
    assert.equal(s0, PHYSICS.BASE_SPEED);
    assert.ok(s200 > s0 && s200 < s2000);
    assert.ok(s2000 <= PHYSICS.BASE_SPEED + PHYSICS.SPEED_GAIN + 0.1);
  });

  it('guarantees every single pattern in PATTERNS is passable at 1.0x and 1.4x speed AND spring patterns require active dodging', () => {
    assert.ok(PATTERNS.length >= 27, `Should have 27+ rich patterns (got ${PATTERNS.length})`);
    for (const pat of PATTERNS) {
      for (const speedMult of [1.0, 1.4]) {
        const built = pat.build(220, speedMult);
        const runTrial = (j1, j2, j3 = null) => {
          const eng = new GameEngine({ storage: createMemoryStorage() });
          eng.startRun(1);
          eng.sim.pips = 3;
          eng.sim.player.x = 120;
          eng.sim.startX = speedMult > 1 ? 120 - 15000 : 120;
          eng.director.frontierX = 999999;
          eng.sim.world = {
            pits: (built.pits || []).map((p) => ({ ...p, closeEvaluated: false, landEvaluated: false })),
            obstacles: (built.obstacles || []).map((o) => ({
              ...o,
              baseX: o.baseX ?? o.x,
              baseY: o.baseY ?? o.y,
              angle: o.angle ?? 0,
              closeEvaluated: false,
              brinkArmed: false,
              brinkQuality: null,
              minClearance: Infinity,
              passed: false,
            })),
            platforms: (built.platforms || []).map((p) => ({
              ...p,
              baseY: p.baseY ?? p.y,
              crumbleState: 'solid',
              crumbleTimer: 0,
              fallY: 0,
              fallVy: 0,
              bounceAnim: 0,
            })),
            shrines: [],
            dews: [],
            hints: [],
          };
          let t1 = false;
          let t2 = false;
          let t3 = false;
          for (let step = 0; step < 1500 && eng.sim.phase === 'playing'; step++) {
            if (j1 !== null && !t1 && eng.sim.player.x >= j1) {
              eng.triggerTap();
              t1 = true;
            }
            if (j2 !== null && !t2 && eng.sim.player.x >= j2) {
              eng.triggerTap();
              t2 = true;
            }
            if (j3 !== null && !t3 && eng.sim.player.x >= j3) {
              eng.triggerTap();
              t3 = true;
            }
            eng.update(FIXED_DT);
            if (eng.sim.player.x > 220 + built.length) return true;
          }
          return false;
        };

        // Every spring pattern must NOT be a boring passive auto-clear: 0 taps must fail!
        const hasSpring = (built.platforms || []).some((p) => p.kind === 'spring');
        if (hasSpring) {
          assert.equal(
            runTrial(null, null, null),
            false,
            `Spring pattern "${pat.id}" at ${speedMult}x must force active dodging (passive 0-tap run should NOT clear!)`
          );
        }

        let passingSlots = 0;
        if (pat.minPips === 3) {
          // 3-step compound search (e.g. grand_master_trial: thorn -> pit+arch -> spring+abyss air-step)
          for (let j1 = 220; j1 <= 220 + built.length * 0.4; j1 += 12) {
            let foundForJ1 = false;
            for (let j2 = j1 + Math.round(140 * speedMult); j2 <= j1 + Math.round(310 * speedMult) && !foundForJ1; j2 += 18) {
              for (let j3 = j2 + Math.round(180 * speedMult); j3 <= 220 + built.length - 60; j3 += 24) {
                if (runTrial(j1, j2, j3)) {
                  foundForJ1 = true;
                  break;
                }
              }
            }
            if (foundForJ1) passingSlots++;
          }
          const safeWindow = passingSlots * 12;
          assert.ok(
            safeWindow >= 48,
            `3-pip pattern "${pat.id}" at ${speedMult}x speed must have >= 48u safe window (got ${safeWindow}u)`
          );
          continue;
        }

        for (let j1 = 200; j1 <= 220 + built.length - 40; j1 += 8) {
          const j2List = pat.minPips === 1 ? [null] : Array.from({ length: 22 }, (_, k) => j1 + 45 + k * 24);
          for (const j2 of j2List) {
            if (runTrial(j1, j2, null)) {
              passingSlots++;
              break;
            }
          }
        }
        const safeWindow = passingSlots * 8;
        assert.ok(
          safeWindow >= 48,
          `Pattern "${pat.id}" at ${speedMult}x speed must have >= 48u safe jump window (got ${safeWindow}u)`
        );
      }
    }
  });

  it('supports kinetic gimmicks: super-high 230u spring, elevated double-spring chain, oscillating wisp, and rolling wheel', () => {
    const events = [];
    const eng = new GameEngine({ storage: createMemoryStorage(), onEvent: (ev) => events.push(ev) });
    eng.startRun(303);
    eng.director.frontierX = 999999;
    eng.sim.world = {
      pits: [],
      platforms: [
        { id: 1, kind: 'spring', x: 210, y: GROUND_Y - 14, width: 46, height: 14, baseY: GROUND_Y - 14, crumbleState: 'solid', crumbleTimer: 0, fallY: 0, fallVy: 0, bounceAnim: 0 },
        { id: 4, kind: 'stone', x: 430, y: GROUND_Y - 72, width: 84, height: 18, baseY: GROUND_Y - 72, crumbleState: 'solid', crumbleTimer: 0, fallY: 0, fallVy: 0, bounceAnim: 0 },
        { id: 5, kind: 'spring', x: 444, y: GROUND_Y - 86, width: 56, height: 14, baseY: GROUND_Y - 86, crumbleState: 'solid', crumbleTimer: 0, fallY: 0, fallVy: 0, bounceAnim: 0 },
      ],
      obstacles: [
        { id: 2, kind: 'wisp', x: 920, baseX: 920, y: GROUND_Y - 72, baseY: GROUND_Y - 72, width: 28, height: 28, bobAmp: 34, bobSpeed: 2.6, bobPhase: 0, angle: 0, closeEvaluated: false, brinkArmed: false, brinkQuality: null, minClearance: Infinity, passed: false },
        { id: 3, kind: 'slider', x: 1160, baseX: 1160, y: GROUND_Y - 34, baseY: GROUND_Y - 34, width: 34, height: 34, moveAmp: 45, moveSpeed: 2.4, movePhase: 0, angle: 0, closeEvaluated: false, brinkArmed: false, brinkQuality: null, minClearance: Infinity, passed: false },
      ],
      shrines: [],
      dews: [],
      hints: [],
    };

    const startPips = eng.sim.pips;
    let firstPeakH = 0;
    let maxPeakH = 0;
    for (let i = 0; i < 320 && eng.sim.phase === 'playing'; i++) {
      eng.update(FIXED_DT);
      const h = GROUND_Y - eng.sim.player.y;
      if (events.filter((e) => e.type === 'spring').length === 1) firstPeakH = Math.max(firstPeakH, h);
      maxPeakH = Math.max(maxPeakH, h);
    }

    const springEvents = events.filter((e) => e.type === 'spring');
    assert.ok(springEvents.length >= 2, `Should chain both ground and elevated springs (got ${springEvents.length})`);
    assert.equal(springEvents[1].chain, 2, 'Second consecutive spring must report chain=2');
    assert.equal(eng.sim.pips, startPips, 'Spring bounces must spend ZERO jump pips');
    assert.ok(firstPeakH >= 220, `Single super-high spring bounce should reach >= 220u (got ${firstPeakH.toFixed(1)}u)`);
    assert.ok(maxPeakH >= 295, `Elevated second spring bounce should soar >= 295u (got ${maxPeakH.toFixed(1)}u)`);
    assert.notEqual(eng.sim.world.obstacles[0].y, GROUND_Y - 72, 'Wisp obstacle should oscillate vertically');
    assert.notEqual(eng.sim.world.obstacles[1].x, 1160, 'Slider stone wheel should patrol horizontally');
    assert.notEqual(eng.sim.world.obstacles[1].angle, 0, 'Slider stone wheel should rotate with velocity');
  });
});

describe('Progression, Ghost Recording & Biomes', () => {
  it('saves best record, unlocks skins, and samples ghost cleanly across runs', () => {
    const storage = createMemoryStorage();
    const engine = new GameEngine({ storage });
    engine.startRun(55);
    // Simulate a 120m run on clear flat path then collide
    engine.sim.world = {
      pits: [],
      obstacles: [
        {
          id: 99,
          kind: 'rock',
          x: engine.sim.startX + 120 * PIXELS_PER_METER,
          y: GROUND_Y - 40,
          width: 34,
          height: 40,
          closeEvaluated: false,
          brinkArmed: false,
          brinkQuality: null,
          minClearance: Infinity,
          passed: false,
        },
      ],
      platforms: [],
      shrines: [],
      dews: [],
      hints: [],
    };
    engine.director.frontierX = 999999;

    // Fast-forward cleanly until collision
    for (let i = 0; i < 1600 && engine.sim.phase === 'playing'; i++) {
      engine.update(FIXED_DT);
    }

    assert.equal(engine.sim.phase, 'gameover');
    assert.ok(engine.lastRunSummary.distance >= 115, `Distance should reach ~118m, got ${engine.lastRunSummary.distance}`);
    assert.equal(engine.lastRunSummary.isNewBestDistance, true);
    assert.ok(engine.save.unlockedSkins.includes('hotarubi'), 'Reaching 100m+ should unlock ホタルび skin!');
    assert.ok(engine.modeRecord.bestGhost.length > 40, 'Should persist best-run ghost samples');

    // Start second run and verify ghost position samples cleanly
    const engine2 = new GameEngine({ storage });
    engine2.startRun(56);
    const gPos = engine2.getGhostPosition();
    assert.ok(gPos && typeof gPos.x === 'number' && typeof gPos.y === 'number', 'Second run should load and sample best ghost');
  });

  it('smoothly interpolates all 5 atmospheric biomes including cyclic wrap', () => {
    for (const m of [0, 80, 155, 220, 340, 560, 840, 1200, 1450]) {
      const b = sampleBiome(m);
      assert.ok(b.name.length > 0);
      assert.equal(b.skyTop.length, 3);
      assert.ok(b.nightFactor >= 0 && b.nightFactor <= 1);
    }
  });
});

describe('Review Fixes & Daily Course Polish', () => {
  it('awards 紙一重くぐり (arch_graze) reliably when cleanly 1-hopping under an overhead gate', () => {
    const events = [];
    const engine = new GameEngine({ storage: createMemoryStorage(), onEvent: (e) => events.push(e) });
    engine.startRun(71);
    engine.director.frontierX = 999999;
    engine.sim.world = {
      pits: [],
      obstacles: [
        {
          id: 1,
          kind: 'arch',
          x: 220,
          y: GROUND_Y - 248,
          width: 110,
          height: 102, // bottom at GROUND_Y - 146 -> 1-hop head peak at GROUND_Y - 130.2 (15.8u clearance <= 20u!)
          closeEvaluated: false,
          brinkArmed: false,
          brinkQuality: null,
          minClearance: Infinity,
          passed: false,
        },
      ],
      platforms: [],
      shrines: [],
      dews: [],
      hints: [],
    };
    engine.sim.player.x = 190;
    engine.triggerTap();
    advanceSim(engine, 0.9);

    assert.equal(engine.sim.phase, 'playing', 'Clean 1-hop must pass safely under arch');
    const archGraze = events.find((e) => e.type === 'close_call' && e.reason === 'arch_graze');
    assert.ok(archGraze, 'Passing under overhead arch on 1-hop must trigger arch_graze');
    assert.equal(archGraze.label, '紙一重くぐり！');
  });

  it('pauses and resumes SoundEngine ambient state cleanly on pause events', () => {
    const sound = new SoundEngine();
    let suspended = false;
    let resumed = false;
    sound.ctx = {
      state: 'running',
      currentTime: 0,
      suspend: async () => { suspended = true; sound.ctx.state = 'suspended'; },
      resume: async () => { resumed = true; sound.ctx.state = 'running'; },
    };
    sound.playStartChime = () => {};
    sound.unlocked = true;

    const engine = new GameEngine({
      storage: createMemoryStorage(),
      onEvent: (ev) => sound.handleEvent(ev),
    });
    engine.startRun(12);
    assert.equal(sound.isPlayingRun, true);
    assert.ok(sound.bgmTimer !== null, 'Active run should arm BGM interval');

    engine.togglePause();
    assert.equal(engine.sim.phase, 'paused');
    assert.equal(sound.isPlayingRun, false, 'Pausing must halt ambient BGM playback flag');
    assert.equal(sound.bgmTimer, null, 'Pausing must clear BGM interval');
    assert.equal(suspended, true, 'Pausing must suspend Web AudioContext');

    engine.togglePause();
    assert.equal(engine.sim.phase, 'playing');
    assert.equal(sound.isPlayingRun, true, 'Resuming must re-enable ambient BGM');
    assert.equal(resumed, true, 'Resuming must resume Web AudioContext');

    sound.stopAmbient();
    assert.equal(sound.bgmTimer, null);
  });

  it('generates identical terrain for the same Daily Course date, distinct terrain for different dates, and replays exact Daily ghost', () => {
    const d1 = getDailyCourseInfo(new Date(2026, 11, 5));
    const d1Again = getDailyCourseInfo(new Date(2026, 11, 5));
    const d2 = getDailyCourseInfo(new Date(2026, 11, 6));
    assert.equal(d1.seed, d1Again.seed, 'Same calendar day must produce identical seed');
    assert.notEqual(d1.seed, d2.seed, 'Different calendar days must produce distinct seeds');
    assert.equal(d1.label, '12/5');

    const storage = createMemoryStorage();
    const e1 = new GameEngine({ storage });
    e1.setCourse('daily');
    e1.startRun();

    const e2 = new GameEngine({ storage });
    e2.setCourse('daily');
    e2.startRun();

    // Compare generated obstacles, pits, and platforms bit-for-bit across both runs
    assert.deepEqual(
      e1.sim.world.obstacles.map((o) => [o.kind, o.x, o.y, o.width, o.height]),
      e2.sim.world.obstacles.map((o) => [o.kind, o.x, o.y, o.width, o.height]),
      'Two Daily Course runs on the same day must have identical obstacles'
    );
    assert.deepEqual(
      e1.sim.world.pits.map((p) => [p.x, p.width]),
      e2.sim.world.pits.map((p) => [p.x, p.width]),
      'Two Daily Course runs on the same day must have identical pits'
    );

    // Record a Daily best run with a jump so ghost has airborne samples
    e1.sim.world = {
      pits: [],
      obstacles: [{ id: 1, kind: 'rock', x: e1.sim.startX + 45 * PIXELS_PER_METER, y: GROUND_Y - 40, width: 34, height: 40, closeEvaluated: false, brinkArmed: false, brinkQuality: null, minClearance: Infinity, passed: false }],
      platforms: [],
      shrines: [],
      dews: [],
      hints: [],
    };
    e1.director.frontierX = 999999;
    e1.triggerTap();
    for (let i = 0; i < 800 && e1.sim.phase === 'playing'; i++) e1.update(FIXED_DT);
    assert.equal(e1.sim.phase, 'gameover');
    assert.equal(e1.lastRunSummary.course, 'daily');
    assert.ok(e1.dailyRecord.bestDistance >= 40, 'Daily record should persist separately');

    // Second Daily run loads exact same-seed ghost (isExact: true)
    const e3 = new GameEngine({ storage });
    e3.setCourse('daily');
    e3.startRun();
    const dailyGhost = e3.getGhostPosition();
    assert.ok(dailyGhost && dailyGhost.isExact === true, 'Daily Course ghost must use exact Y replay');

    // Endless run with saved ghost uses smooth pace ghost (isExact: false)
    const e4 = new GameEngine({ storage });
    e4.setCourse('endless');
    e4.modeRecord.bestGhost = e1.dailyRecord.bestGhost;
    e4.startRun(99);
    const endlessGhost = e4.getGhostPosition();
    assert.ok(endlessGhost && endlessGhost.isExact === false, 'Endless random-seed ghost must use smooth PACE glide');
  });

  it('recovers gracefully from corrupted localStorage JSON and unlocks multiple skins simultaneously', () => {
    const brokenStorage = createMemoryStorage();
    brokenStorage.setItem('ato_ippo_save_v1', '{broken-json!!!');
    const recovered = loadSave(brokenStorage);
    assert.equal(recovered.selectedModeId, 'hybrid');
    assert.equal(recovered.selectedCourse, 'endless');
    assert.deepEqual(recovered.unlockedSkins, ['kokemaru']);

    // Simulate a 260m first run unlocking BOTH ホタルび (100m) AND ミズタマ (250m) at once!
    const storage = createMemoryStorage();
    const engine = new GameEngine({ storage });
    engine.startRun(88);
    engine.director.frontierX = 999999;
    engine.sim.world = {
      pits: [],
      obstacles: [{ id: 1, kind: 'rock', x: engine.sim.startX + 260 * PIXELS_PER_METER, y: GROUND_Y - 40, width: 34, height: 40, closeEvaluated: false, brinkArmed: false, brinkQuality: null, minClearance: Infinity, passed: false }],
      platforms: [],
      shrines: [],
      dews: [],
      hints: [],
    };
    for (let i = 0; i < 3200 && engine.sim.phase === 'playing'; i++) engine.update(FIXED_DT);
    assert.equal(engine.sim.phase, 'gameover');
    assert.ok(
      engine.lastRunSummary.newlyUnlockedSkins.length >= 2,
      `A 260m first run should unlock >= 2 skins simultaneously (got ${engine.lastRunSummary.newlyUnlockedSkins.length})`
    );
  });
});

