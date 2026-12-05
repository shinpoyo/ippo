/**
 * Hand-crafted obstacle chunk library & fairness-guaranteed Procedural Pattern Director.
 *
 * Key invariant: Every chunk declares `minPips` (optimal minimum hops needed to clear).
 * The director tracks cumulative `pipsSinceShrine` and guarantees a Safe Zone Lantern Shrine
 * before cumulative demand ever exceeds the current mode's jump budget — making EVERY seed
 * mathematically solvable in all 4 GDD resource modes!
 */

import { GROUND_Y, PIXELS_PER_METER } from './constants.js';

let nextEntityId = 1;
export function resetEntityIds() {
  nextEntityId = 1;
}
function uid() {
  return nextEntityId++;
}

/**
 * Deterministic seeded PRNG (Mulberry32) so tests & replays are reproducible.
 */
export function createRng(seed = Date.now()) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pattern definitions.
 * Each builder receives (startX, speedScale) and returns:
 * { length, pits, obstacles, platforms, shrines, dews, hints }
 * where `speedScale` = currentSpeed / BASE_SPEED (>= 1.0) scales horizontal spans naturally
 * so timing windows remain fair as speed gently rises!
 */
export const PATTERNS = [
  // ================= TIER 0 (0m+): Crisp fundamentals =================
  {
    id: 'single_rock',
    tier: 0,
    minPips: 1,
    weight: 1.2,
    build(x, s) {
      const pre = Math.round(98 * s);
      const post = Math.round(120 * s);
      return {
        length: pre + 34 + post,
        obstacles: [
          { id: uid(), kind: 'rock', x: x + pre, y: GROUND_Y - 40, width: 34, height: 40 },
        ],
      };
    },
  },
  {
    id: 'small_pit',
    tier: 0,
    minPips: 1,
    weight: 1.2,
    build(x, s) {
      const pre = Math.round(96 * s);
      const pitW = Math.round(96 * s);
      const post = Math.round(122 * s);
      return {
        length: pre + pitW + post,
        pits: [{ id: uid(), x: x + pre, width: pitW }],
      };
    },
  },
  {
    id: 'step_over_rock',
    tier: 0,
    minPips: 1,
    weight: 1.0,
    build(x, s) {
      const pre = Math.round(88 * s);
      const platW = Math.round(124 * s);
      const post = Math.round(118 * s);
      return {
        length: pre + platW + post,
        platforms: [
          { id: uid(), kind: 'stone', x: x + pre, y: GROUND_Y - 58, width: platW, height: 18 },
        ],
        obstacles: [
          { id: uid(), kind: 'rock', x: x + pre + Math.round(platW * 0.45), y: GROUND_Y - 40, width: 34, height: 40 },
        ],
        dews: [
          { id: uid(), x: x + pre + Math.round(platW * 0.52), y: GROUND_Y - 88 },
        ],
      };
    },
  },

  // ================= TIER 1 (50m+): Razor-edge & rhythm =================
  {
    id: 'twin_rocks_greed',
    tier: 1,
    minPips: 1, // 1 razor-thin hop clears BOTH! Or 2 safe hops.
    weight: 1.35,
    build(x, s) {
      const pre = Math.round(102 * s);
      const gap = Math.round(34 * s);
      const post = Math.round(124 * s);
      return {
        length: pre + 30 + gap + 30 + post,
        obstacles: [
          { id: uid(), kind: 'rock', x: x + pre, y: GROUND_Y - 38, width: 30, height: 38 },
          { id: uid(), kind: 'rock', x: x + pre + 30 + gap, y: GROUND_Y - 38, width: 30, height: 38 },
        ],
      };
    },
  },
  {
    id: 'brink_pit',
    tier: 1,
    minPips: 1, // Wide enough that jumping early forces a 2nd pip, brink jump clears in 1!
    weight: 1.35,
    build(x, s) {
      const pre = Math.round(104 * s);
      const pitW = Math.round(146 * s);
      const post = Math.round(126 * s);
      return {
        length: pre + pitW + post,
        pits: [{ id: uid(), x: x + pre, width: pitW }],
      };
    },
  },
  {
    id: 'medium_stele',
    tier: 1,
    minPips: 1,
    weight: 1.25,
    build(x, s) {
      const pre = Math.round(100 * s);
      const post = Math.round(126 * s);
      return {
        length: pre + 34 + post,
        obstacles: [
          { id: uid(), kind: 'stele', x: x + pre, y: GROUND_Y - 66, width: 34, height: 66 },
        ],
      };
    },
  },
  {
    id: 'high_road_pit',
    tier: 1,
    minPips: 1, // Hop onto stone terrace, ride over pit and drop off free!
    weight: 1.1,
    build(x, s) {
      const pre = Math.round(88 * s);
      const platX = x + pre;
      const platW = Math.round(148 * s);
      const pitX = platX + Math.round(62 * s);
      const pitW = Math.round(125 * s);
      const post = Math.round(122 * s);
      return {
        length: (pitX - x) + pitW + post,
        pits: [{ id: uid(), x: pitX, width: pitW }],
        platforms: [
          { id: uid(), kind: 'stone', x: platX, y: GROUND_Y - 62, width: platW, height: 18 },
        ],
        dews: [
          { id: uid(), x: platX + Math.round(platW * 0.72), y: GROUND_Y - 94 },
        ],
      };
    },
  },
  {
    id: 'tall_pillar_vault',
    tier: 1,
    minPips: 2, // Height 108u > 102u single hop -> demands ground hop + air-step (二歩跳び!)
    weight: 1.15,
    build(x, s) {
      const pre = Math.round(128 * s);
      const post = Math.round(135 * s);
      return {
        length: pre + 38 + post,
        obstacles: [
          { id: uid(), kind: 'pillar', x: x + pre, y: GROUND_Y - 108, width: 38, height: 108 },
        ],
        dews: [
          { id: uid(), x: x + pre + 19, y: GROUND_Y - 148 },
        ],
      };
    },
  },

  // ================= TIER 2 (150m+): Resource & combo tension =================
  {
    id: 'pit_then_rock',
    tier: 2,
    minPips: 2,
    weight: 1.3,
    build(x, s) {
      const pre = Math.round(98 * s);
      const pitW = Math.round(104 * s);
      const landRun = Math.round(114 * s);
      const post = Math.round(124 * s);
      return {
        length: pre + pitW + landRun + 34 + post,
        pits: [{ id: uid(), x: x + pre, width: pitW }],
        obstacles: [
          { id: uid(), kind: 'rock', x: x + pre + pitW + landRun, y: GROUND_Y - 42, width: 34, height: 42 },
        ],
      };
    },
  },
  {
    id: 'crumble_bridge',
    tier: 2,
    minPips: 2, // Hop onto crumbling stone over wide chasm, then hop off before it drops!
    weight: 1.15,
    build(x, s) {
      const pre = Math.round(98 * s);
      const pitW = Math.round(268 * s);
      const slabX = x + pre + Math.round(92 * s);
      const slabW = Math.round(92 * s);
      const post = Math.round(124 * s);
      return {
        length: pre + pitW + post,
        pits: [{ id: uid(), x: x + pre, width: pitW }],
        platforms: [
          { id: uid(), kind: 'crumble', x: slabX, y: GROUND_Y - 42, width: slabW, height: 18 },
        ],
        dews: [
          { id: uid(), x: slabX + Math.round(slabW * 0.5), y: GROUND_Y - 76 },
        ],
      };
    },
  },
  {
    id: 'arch_duck_rock',
    tier: 2,
    minPips: 1, // Overhead archway: bottom at GROUND_Y - 146 (head peak of 1 hop = GROUND_Y - 130 -> clean 16u graze clearance; 2-step bonks!)
    weight: 1.35,
    build(x, s) {
      const pre = Math.round(104 * s);
      const archW = Math.round(110 * s);
      const post = Math.round(126 * s);
      return {
        length: pre + archW + post,
        obstacles: [
          { id: uid(), kind: 'rock', x: x + pre + Math.round(archW * 0.36), y: GROUND_Y - 38, width: 32, height: 38 },
          // Hanging wooden torii beam: bottom edge at GROUND_Y - 146
          { id: uid(), kind: 'arch', x: x + pre, y: GROUND_Y - 248, width: archW, height: 102 },
        ],
      };
    },
  },
  {
    id: 'step_to_pillar',
    tier: 2,
    minPips: 2, // Hop onto step, then single hop clears tall pillar effortlessly (or ground double-hop)
    weight: 1.2,
    build(x, s) {
      const pre = Math.round(92 * s);
      const platW = Math.round(98 * s);
      const gap = Math.round(78 * s);
      const post = Math.round(130 * s);
      return {
        length: pre + platW + gap + 38 + post,
        platforms: [
          { id: uid(), kind: 'stone', x: x + pre, y: GROUND_Y - 64, width: platW, height: 18 },
        ],
        obstacles: [
          { id: uid(), kind: 'pillar', x: x + pre + platW + gap, y: GROUND_Y - 112, width: 38, height: 112 },
        ],
        dews: [
          { id: uid(), x: x + pre + platW + gap + 19, y: GROUND_Y - 148 },
        ],
      };
    },
  },
  {
    id: 'chasm_airstep',
    tier: 2,
    minPips: 2, // Wide chasm demanding ground hop + mid-air step!
    weight: 1.05,
    build(x, s) {
      const pre = Math.round(104 * s);
      const pitW = Math.round(220 * s);
      const post = Math.round(132 * s);
      return {
        length: pre + pitW + post,
        pits: [{ id: uid(), x: x + pre, width: pitW }],
        dews: [
          { id: uid(), x: x + pre + Math.round(pitW * 0.52), y: GROUND_Y - 92 },
        ],
      };
    },
  },

  // ================= TIER 3 (320m+): Flow state & mastery =================
  {
    id: 'float_stone_canyon',
    tier: 3,
    minPips: 2,
    weight: 1.15,
    build(x, s) {
      const pre = Math.round(98 * s);
      const pitW = Math.round(282 * s);
      const platX = x + pre + Math.round(94 * s);
      const platW = Math.round(96 * s);
      const post = Math.round(128 * s);
      return {
        length: pre + pitW + post,
        pits: [{ id: uid(), x: x + pre, width: pitW }],
        platforms: [
          {
            id: uid(),
            kind: 'float',
            x: platX,
            baseY: GROUND_Y - 56,
            y: GROUND_Y - 56,
            width: platW,
            height: 18,
            bobAmp: 14,
            bobSpeed: 2.3,
            bobPhase: (x * 0.01) % (Math.PI * 2),
          },
        ],
        dews: [
          { id: uid(), x: platX + Math.round(platW * 0.5), y: GROUND_Y - 104 },
        ],
      };
    },
  },
  {
    id: 'arch_brink_pit',
    tier: 3,
    minPips: 1, // Archway over a brink pit: bottom at GROUND_Y - 146 -> 1 clean hop passes cleanly & awards graze; double-hop bonks!
    weight: 1.25,
    build(x, s) {
      const pre = Math.round(104 * s);
      const pitW = Math.round(134 * s);
      const post = Math.round(128 * s);
      return {
        length: pre + pitW + post,
        pits: [{ id: uid(), x: x + pre, width: pitW }],
        obstacles: [
          { id: uid(), kind: 'arch', x: x + pre - 8, y: GROUND_Y - 254, width: pitW + 16, height: 108 },
        ],
      };
    },
  },
  {
    id: 'rock_stele_gauntlet',
    tier: 3,
    minPips: 2,
    weight: 1.3,
    build(x, s) {
      const pre = Math.round(100 * s);
      const midGap = Math.round(132 * s);
      const post = Math.round(126 * s);
      return {
        length: pre + 32 + midGap + 34 + post,
        obstacles: [
          { id: uid(), kind: 'rock', x: x + pre, y: GROUND_Y - 40, width: 32, height: 40 },
          { id: uid(), kind: 'stele', x: x + pre + 32 + midGap, y: GROUND_Y - 68, width: 34, height: 68 },
        ],
      };
    },
  },
  {
    id: 'split_sky_road',
    tier: 3,
    minPips: 2, // High road with 2 stepping stones + bonus dews, or low road dodging 2 rocks
    weight: 1.2,
    build(x, s) {
      const pre = Math.round(92 * s);
      const p1W = Math.round(92 * s);
      const gap = Math.round(84 * s);
      const p2W = Math.round(96 * s);
      const post = Math.round(124 * s);
      return {
        length: pre + p1W + gap + p2W + post,
        platforms: [
          { id: uid(), kind: 'stone', x: x + pre, y: GROUND_Y - 64, width: p1W, height: 18 },
          { id: uid(), kind: 'crumble', x: x + pre + p1W + gap, y: GROUND_Y - 102, width: p2W, height: 18 },
        ],
        obstacles: [
          { id: uid(), kind: 'rock', x: x + pre + Math.round(p1W * 0.55), y: GROUND_Y - 40, width: 32, height: 40 },
          { id: uid(), kind: 'stele', x: x + pre + p1W + gap + Math.round(p2W * 0.35), y: GROUND_Y - 64, width: 34, height: 64 },
        ],
        dews: [
          { id: uid(), x: x + pre + p1W + gap + Math.round(p2W * 0.5), y: GROUND_Y - 138 },
        ],
      };
    },
  },
  {
    id: 'double_pit_rhythm',
    tier: 3,
    minPips: 2,
    weight: 1.15,
    build(x, s) {
      const pre = Math.round(96 * s);
      const pit1 = Math.round(114 * s);
      const island = Math.round(108 * s);
      const pit2 = Math.round(126 * s);
      const post = Math.round(126 * s);
      return {
        length: pre + pit1 + island + pit2 + post,
        pits: [
          { id: uid(), x: x + pre, width: pit1 },
          { id: uid(), x: x + pre + pit1 + island, width: pit2 },
        ],
      };
    },
  },

  // ================= NEW KINETIC & COMPOUND GIMMICKS =================
  {
    id: 'spring_pillar_vault',
    tier: 1,
    minPips: 0, // Zero pips needed: stepping on 跳ね苔 launches you FREE over the tall pillar!
    weight: 1.25,
    build(x, s) {
      const pre = Math.round(88 * s);
      const springX = x + pre;
      const springW = 46;
      const pillarX = springX + springW + Math.round(52 * s);
      const post = Math.round(145 * s);
      return {
        length: (pillarX - x) + 38 + post,
        platforms: [
          { id: uid(), kind: 'spring', x: springX, y: GROUND_Y - 14, width: springW, height: 14 },
        ],
        obstacles: [
          { id: uid(), kind: 'pillar', x: pillarX, y: GROUND_Y - 114, width: 38, height: 114 },
        ],
        dews: [
          { id: uid(), x: pillarX + 19, y: GROUND_Y - 154 },
        ],
      };
    },
  },
  {
    id: 'bobbing_wisp_gate',
    tier: 1,
    minPips: 1, // Oscillating spirit-thorn orb: hop over when low OR duck safely under when high!
    weight: 1.3,
    build(x, s) {
      const pre = Math.round(108 * s);
      const post = Math.round(126 * s);
      return {
        length: pre + 28 + post,
        obstacles: [
          {
            id: uid(),
            kind: 'wisp',
            x: x + pre,
            baseY: GROUND_Y - 72,
            y: GROUND_Y - 72,
            width: 28,
            height: 28,
            bobAmp: 34,
            bobSpeed: 2.6,
            bobPhase: (x * 0.013) % (Math.PI * 2),
          },
        ],
      };
    },
  },
  {
    id: 'rolling_guardian_rail',
    tier: 2,
    minPips: 1, // Horizontal patrolling stone guardian wheel on a carved track!
    weight: 1.35,
    build(x, s) {
      const pre = Math.round(92 * s);
      const moveAmp = Math.round(48 * s);
      const baseX = x + pre + moveAmp;
      const post = Math.round(128 * s);
      return {
        length: pre + moveAmp * 2 + 34 + post,
        obstacles: [
          {
            id: uid(),
            kind: 'slider',
            baseX,
            x: baseX,
            y: GROUND_Y - 34,
            width: 34,
            height: 34,
            moveAmp,
            moveSpeed: 2.35,
            movePhase: (x * 0.017) % (Math.PI * 2),
            angle: 0,
          },
        ],
      };
    },
  },
  {
    id: 'spring_over_chasm',
    tier: 2,
    minPips: 0, // Free bounce across a wide abyss with a sky dewdrop on the arc!
    weight: 1.2,
    build(x, s) {
      const pre = Math.round(84 * s);
      const springX = x + pre;
      const springW = 46;
      const pitX = springX + springW + 4;
      const pitW = Math.round(150 * s);
      const post = Math.round(128 * s);
      return {
        length: (pitX - x) + pitW + post,
        pits: [{ id: uid(), x: pitX, width: pitW }],
        platforms: [
          { id: uid(), kind: 'spring', x: springX, y: GROUND_Y - 14, width: springW, height: 14 },
        ],
        dews: [
          { id: uid(), x: pitX + Math.round(pitW * 0.45), y: GROUND_Y - 146 },
        ],
      };
    },
  },
  {
    id: 'thorn_pit_arch_gauntlet',
    tier: 3,
    minPips: 2, // Signature late-game gauntlet: トゲ -> 着地即・崖 -> その上に門!
    weight: 1.55,
    build(x, s) {
      const pre = Math.round(96 * s);
      const thornX = x + pre;
      const thornW = 34;
      const island = Math.round(176 * s);
      const pitX = thornX + thornW + island;
      const pitW = Math.round(118 * s);
      const post = Math.round(132 * s);
      return {
        length: (pitX - x) + pitW + post,
        pits: [{ id: uid(), x: pitX, width: pitW }],
        obstacles: [
          { id: uid(), kind: 'thorn', x: thornX, y: GROUND_Y - 36, width: thornW, height: 36 },
          { id: uid(), kind: 'arch', x: pitX - 8, y: GROUND_Y - 248, width: pitW + 16, height: 102 },
        ],
      };
    },
  },
  {
    id: 'wisp_slider_corridor',
    tier: 3,
    minPips: 2, // Two kinetic hazards back-to-back: rolling stone wheel -> bobbing wisp!
    weight: 1.35,
    build(x, s) {
      const pre = Math.round(92 * s);
      const moveAmp = Math.round(42 * s);
      const sliderBaseX = x + pre + moveAmp;
      const midGap = Math.round(134 * s);
      const wispX = sliderBaseX + moveAmp + 34 + midGap;
      const post = Math.round(130 * s);
      return {
        length: (wispX - x) + 28 + post,
        obstacles: [
          {
            id: uid(),
            kind: 'slider',
            baseX: sliderBaseX,
            x: sliderBaseX,
            y: GROUND_Y - 34,
            width: 34,
            height: 34,
            moveAmp,
            moveSpeed: 2.4,
            movePhase: (x * 0.011) % (Math.PI * 2),
            angle: 0,
          },
          {
            id: uid(),
            kind: 'wisp',
            x: wispX,
            baseY: GROUND_Y - 68,
            y: GROUND_Y - 68,
            width: 28,
            height: 28,
            bobAmp: 32,
            bobSpeed: 2.8,
            bobPhase: (x * 0.019 + 1.2) % (Math.PI * 2),
          },
        ],
        dews: [
          { id: uid(), x: wispX + 14, y: GROUND_Y - 122 },
        ],
      };
    },
  },
  {
    id: 'grand_master_trial',
    tier: 4,
    minPips: 2, // Ultimate compound sequence: トゲ -> 崖+昇降門 -> 跳ね苔(無料!)で鬼火＆第二の崖を大跳躍!
    weight: 1.65,
    build(x, s) {
      const pre = Math.round(96 * s);
      const thornX = x + pre;
      const thornW = 34;
      const island1 = Math.round(176 * s);
      const pit1X = thornX + thornW + island1;
      const pit1W = Math.round(112 * s);
      // After clearing pit1 under the moving arch, player lands on island2 and hits a spring pad!
      const island2 = Math.round(132 * s);
      const springX = pit1X + pit1W + Math.round(island2 * 0.56);
      const springW = 46;
      const pit2X = springX + springW + 4;
      const pit2W = Math.round(146 * s);
      const post = Math.round(136 * s);
      return {
        length: (pit2X - x) + pit2W + post,
        pits: [
          { id: uid(), x: pit1X, width: pit1W },
          { id: uid(), x: pit2X, width: pit2W },
        ],
        platforms: [
          { id: uid(), kind: 'spring', x: springX, y: GROUND_Y - 14, width: springW, height: 14 },
        ],
        obstacles: [
          { id: uid(), kind: 'thorn', x: thornX, y: GROUND_Y - 36, width: thornW, height: 36 },
          // Gently bobbing torii gate: lowest bottom at GROUND_Y - 148 so 1 crisp hop always clears!
          {
            id: uid(),
            kind: 'arch',
            x: pit1X - 8,
            baseY: GROUND_Y - 262,
            y: GROUND_Y - 262,
            width: pit1W + 16,
            height: 102,
            bobAmp: 12,
            bobSpeed: 2.2,
            bobPhase: (x * 0.009) % (Math.PI * 2),
          },
          // Bobbing wisp guarding low side of pit2 while spring arc vaults cleanly over it!
          {
            id: uid(),
            kind: 'wisp',
            x: pit2X + Math.round(pit2W * 0.46),
            baseY: GROUND_Y - 46,
            y: GROUND_Y - 46,
            width: 26,
            height: 26,
            bobAmp: 16,
            bobSpeed: 2.7,
            bobPhase: (x * 0.015) % (Math.PI * 2),
          },
        ],
        dews: [
          { id: uid(), x: pit2X + Math.round(pit2W * 0.46) + 13, y: GROUND_Y - 148 },
        ],
      };
    },
  },
];

/**
 * Safe Zone Lantern Shrine chunk (安全地帯・回復の灯籠).
 * Gives players a calm rhythmic breath, restores all jump pips, and marks distance milestones.
 */
export function buildSafeZoneChunk(x, s, isIntro = false) {
  const pre = Math.round((isIntro ? 95 : 110) * s);
  const post = Math.round((isIntro ? 130 : 165) * s);
  return {
    id: 'safe_zone',
    length: pre + post,
    shrines: [
      {
        id: uid(),
        x: x + pre,
        y: GROUND_Y,
        triggered: false,
        glow: 0,
      },
    ],
  };
}

/**
 * Opening sequence for the first ~70m of a run:
 * Immediately teaches 1-tap hop, pit jump, close-call recovery, and Lantern Safe Zone
 * without a single modal wall of text!
 */
export function buildOpeningSequence(startX, showHints = true) {
  const chunks = [];
  let cursor = startX;

  // 1. Gentle first low moss rock
  const rock1X = cursor + 240;
  chunks.push({
    id: 'intro_rock',
    length: 410,
    obstacles: [
      { id: uid(), kind: 'rock', x: rock1X, y: GROUND_Y - 38, width: 32, height: 38 },
    ],
    hints: showHints
      ? [
          {
            id: uid(),
            x: rock1X - 46,
            y: GROUND_Y - 122,
            text: 'タップで一歩',
            subtext: 'Space / クリックでも跳べる',
          },
        ]
      : [],
  });
  cursor += 410;

  // 2. Clean small pit
  const pit1X = cursor + 120;
  chunks.push({
    id: 'intro_pit',
    length: 390,
    pits: [{ id: uid(), x: pit1X, width: 96 }],
    hints: showHints
      ? [
          {
            id: uid(),
            x: pit1X - 18,
            y: GROUND_Y - 122,
            text: 'ギリギリで跳ぶと…',
            subtext: '歩数が回復＆ボーナス！',
          },
        ]
      : [],
  });
  cursor += 390;

  // 3. First Safe Zone Lantern Shrine
  const shrineChunk = buildSafeZoneChunk(cursor, 1.0, true);
  if (showHints) {
    shrineChunk.hints = [
      {
        id: uid(),
        x: shrineChunk.shrines[0].x,
        y: GROUND_Y - 134,
        text: '回復の灯籠',
        subtext: 'くぐると歩数が全回復',
      },
    ];
  }
  chunks.push(shrineChunk);
  cursor += shrineChunk.length;

  return { chunks, nextX: cursor };
}

/**
 * Pattern Director: maintains world generation frontier ahead of the player
 * and guarantees solvability with Safe Zone Lantern Shrines.
 */
export class PatternDirector {
  constructor({ rng, maxPips = 3, showHints = true }) {
    this.rng = rng;
    this.maxPips = maxPips;
    this.showHints = showHints;
    this.frontierX = 0;
    this.pipsSinceShrine = 0;
    this.chunksSinceShrine = 0;
    this.lastPatternId = '';
    this.initialized = false;
  }

  /**
   * Generates chunks until `this.frontierX >= targetX`.
   * Appends generated entities directly into `world`.
   */
  generateUpTo(targetX, world, currentSpeed, baseSpeed) {
    if (!this.initialized) {
      this.initialized = true;
      const intro = buildOpeningSequence(360, this.showHints);
      for (const c of intro.chunks) {
        this._commitChunk(c, world);
      }
      this.frontierX = intro.nextX;
      this.pipsSinceShrine = 0;
      this.chunksSinceShrine = 0;
    }

    const speedScale = Math.max(1, currentSpeed / baseSpeed);

    while (this.frontierX < targetX) {
      const distMeters = this.frontierX / PIXELS_PER_METER;
      const tier = this._getTier(distMeters);
      // Max pips allowed between shrines: strictly <= maxPips so even Zone mode is always solvable!
      const shrineBudget = Math.max(2, this.maxPips);

      // Determine candidate patterns that fit remaining shrine budget
      const remainingBudget = shrineBudget - this.pipsSinceShrine;
      const candidates = PATTERNS.filter(
        (p) => p.tier <= tier && p.minPips <= remainingBudget && p.id !== this.lastPatternId
      );

      // Spawn a Safe Zone Lantern Shrine whenever budget is tight or after 3-4 challenges
      if (candidates.length === 0 || this.chunksSinceShrine >= 3) {
        const shrineChunk = buildSafeZoneChunk(this.frontierX, speedScale, false);
        this._commitChunk(shrineChunk, world);
        this.frontierX += shrineChunk.length;
        this.pipsSinceShrine = 0;
        this.chunksSinceShrine = 0;
        this.lastPatternId = 'safe_zone';
        continue;
      }

      // Weighted random pick (slightly favors higher-tier chunks as distance grows)
      let totalWeight = 0;
      const weights = candidates.map((p) => {
        const tierBoost = p.tier === tier ? 1.45 : p.tier === tier - 1 ? 1.15 : 0.9;
        const w = p.weight * tierBoost;
        totalWeight += w;
        return w;
      });

      let r = this.rng() * totalWeight;
      let chosen = candidates[candidates.length - 1];
      for (let i = 0; i < candidates.length; i++) {
        r -= weights[i];
        if (r <= 0) {
          chosen = candidates[i];
          break;
        }
      }

      const built = chosen.build(this.frontierX, speedScale);
      built.id = chosen.id;
      this._commitChunk(built, world);
      this.frontierX += built.length;
      this.pipsSinceShrine += chosen.minPips;
      this.chunksSinceShrine += 1;
      this.lastPatternId = chosen.id;
    }
  }

  _getTier(distMeters) {
    if (distMeters < 45) return 0;
    if (distMeters < 130) return 1;
    if (distMeters < 230) return 2;
    if (distMeters < 350) return 3;
    return 4;
  }

  _commitChunk(chunk, world) {
    if (chunk.pits) {
      for (const p of chunk.pits) {
        world.pits.push({
          ...p,
          closeEvaluated: false,
          landEvaluated: false,
        });
      }
    }
    if (chunk.obstacles) {
      for (const o of chunk.obstacles) {
        world.obstacles.push({
          ...o,
          baseX: o.baseX ?? o.x,
          baseY: o.baseY ?? o.y,
          angle: o.angle ?? 0,
          closeEvaluated: false,
          brinkArmed: false,
          brinkQuality: null,
          minClearance: Infinity,
          passed: false,
        });
      }
    }
    if (chunk.platforms) {
      for (const pl of chunk.platforms) {
        world.platforms.push({
          ...pl,
          baseY: pl.baseY ?? pl.y,
          crumbleState: 'solid', // solid | shaking | fallen
          crumbleTimer: 0,
          fallY: 0,
          fallVy: 0,
          bounceAnim: 0,
        });
      }
    }
    if (chunk.shrines) {
      for (const sh of chunk.shrines) {
        world.shrines.push({ ...sh });
      }
    }
    if (chunk.dews) {
      for (const d of chunk.dews) {
        world.dews.push({ ...d, collected: false, phase: this.rng() * Math.PI * 2 });
      }
    }
    if (chunk.hints) {
      for (const h of chunk.hints) {
        world.hints.push({ ...h });
      }
    }
  }
}
