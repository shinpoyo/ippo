/**
 * HiDPI Canvas 2D Master Renderer for 「あと一歩」.
 * Layered atmospheric parallax, volumetric sunbeams, dynamic swaying grass,
 * organic carved stone & moss cliffs, Verlet ribbon scarf, expressive spirit creature
 * with 5 unlockable skins, orbiting jump-pip fireflies, ethereal ghost runner,
 * and crisp close-call ink-light VFX.
 */

import { GROUND_Y, PIXELS_PER_METER, VIRTUAL_HEIGHT } from '../game/constants.js';
import { rgb, sampleBiome } from './biomes.js';

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.dpr = 1;
    this.viewW = 960;
    this.viewH = 540;
    this.worldScale = 1;
    this.worldViewW = 960;
    this.worldViewH = VIRTUAL_HEIGHT;
    this.playerScreenFrac = 0.25;

    // Pre-seeded deterministic stars, clouds, ambient motes, and foreground bokeh leaves
    this.stars = Array.from({ length: 65 }, (_, i) => ({
      x: ((i * 197.3) % 1000) / 1000,
      y: ((i * 83.7) % 520) / 1000,
      r: 0.7 + ((i * 37) % 16) / 10,
      phase: i * 1.13,
    }));

    this.clouds = Array.from({ length: 8 }, (_, i) => ({
      x: i * 240 + (i % 3) * 45,
      y: 52 + ((i * 47) % 130),
      w: 110 + ((i * 31) % 95),
      h: 22 + ((i * 13) % 18),
      speed: 6 + (i % 4) * 3.5,
    }));

    this.motes = Array.from({ length: 34 }, (_, i) => ({
      x: ((i * 131.7) % 1000) / 1000,
      y: ((i * 211.3) % 1000) / 1000,
      r: 1.2 + ((i * 19) % 24) / 10,
      speedX: 10 + (i % 5) * 6,
      phase: i * 0.85,
    }));
  }

  resize(cssWidth, cssHeight, dpr = window.devicePixelRatio || 1) {
    this.dpr = Math.min(2, Math.max(1, dpr));
    this.viewW = Math.max(300, cssWidth);
    this.viewH = Math.max(260, cssHeight);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);

    // Ensure comfortable horizontal sightline even on narrow portrait phones!
    const isNarrow = this.viewW < 640;
    this.playerScreenFrac = isNarrow ? 0.21 : 0.25;
    const minWorldWidth = isNarrow ? 540 : 760;
    const scaleByH = this.viewH / VIRTUAL_HEIGHT;
    const scaleByW = this.viewW / minWorldWidth;
    this.worldScale = Math.min(scaleByH, scaleByW);
    this.worldViewW = this.viewW / this.worldScale;
    this.worldViewH = this.viewH / this.worldScale;
  }

  render(engine) {
    const ctx = this.ctx;
    const sim = engine.sim;
    const cam = engine.camera;
    const t = engine.idleTime;
    const distMeters = sim.phase === 'title' ? (sim.player.x - sim.startX) / (PIXELS_PER_METER * 2.5) : sim.distanceMeters;
    const biome = sampleBiome(distMeters);

    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Atmospheric Sky & Celestial Bodies (screen space)
    this._drawSky(ctx, biome, t, cam.x);

    // 2. Parallax Distant Ridges, Ancient Aqueducts & Misty Forest (screen space)
    this._drawParallaxLayers(ctx, biome, cam.x, t);

    // 3. World Space Transform (with camera zoom punch & crisp impact shake)
    const shakeX = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 1.4 : 0;
    const shakeY = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 1.2 : 0;

    // Anchor GROUND_Y comfortably near lower 76% of screen, gently panning skyward on high spring launches
    const groundScreenY = this.viewH * 0.77;
    const originY = groundScreenY - (GROUND_Y - (cam.y || 0)) * this.worldScale;
    const playerScreenX = this.viewW * this.playerScreenFrac;

    ctx.save();
    // Apply subtle zoom centered near player for dramatic ギリギリ punch
    const zoomAnchorX = playerScreenX + 55;
    const zoomAnchorY = groundScreenY - 45;
    ctx.translate(zoomAnchorX + shakeX, zoomAnchorY + shakeY);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-zoomAnchorX, -zoomAnchorY);

    ctx.translate(playerScreenX - cam.x * this.worldScale, originY);
    ctx.scale(this.worldScale, this.worldScale);

    const viewLeft = cam.x - this.worldViewW * this.playerScreenFrac - 120;
    const viewRight = cam.x + this.worldViewW * (1 - this.playerScreenFrac) + 140;

    // 4. World Hints (first few runs)
    this._drawHints(ctx, sim.world.hints, viewLeft, viewRight, t, biome);

    // 5. Personal Best Monument Flag
    if (sim.phase !== 'title' && sim.bestDistanceAtStart >= 20) {
      const flagX = sim.startX + sim.bestDistanceAtStart * PIXELS_PER_METER;
      if (flagX > viewLeft - 60 && flagX < viewRight + 60) {
        this._drawBestMonument(ctx, flagX, sim.bestDistanceAtStart, sim.passedBestFlag, t);
      }
    }

    // 6. Safe Zone Lantern Shrines (behind player)
    for (const sh of sim.world.shrines) {
      if (sh.x < viewLeft - 80 || sh.x > viewRight + 80) continue;
      this._drawShrine(ctx, sh, biome, t);
    }

    // 7. Continuous Mossy Cliff Ground & Pits + Interactive Grass
    this._drawGroundAndPits(ctx, sim, biome, viewLeft, viewRight, t);

    // 8. Stepping Platforms (solid, crumble, floating spirit stones)
    for (const pl of sim.world.platforms) {
      if (pl.x + pl.width < viewLeft || pl.x > viewRight) continue;
      this._drawPlatform(ctx, pl, biome, t);
    }

    // 9. Obstacles (moss boulders, thorns, wisps, rolling stone wheels, steles, tall pillars, overhead torii arches)
    for (const obs of sim.world.obstacles) {
      const pad = (obs.moveAmp || 0) + 30;
      if (obs.x + obs.width + pad < viewLeft || obs.x - pad > viewRight) continue;
      this._drawObstacle(ctx, obs, biome, t);
    }

    // 10. Step Dewdrops (歩み露)
    for (const dew of sim.world.dews) {
      if (dew.collected || dew.x < viewLeft || dew.x > viewRight) continue;
      this._drawDew(ctx, dew, t);
    }

    // 11. Best-Run Ethereal Ghost
    const ghostPos = engine.getGhostPosition();
    if (ghostPos) {
      this._drawGhost(ctx, ghostPos, engine.skin, t);
    }

    // 12. Orbiting Jump-Pip Fireflies & Protagonist Creature
    this._drawOrbitingOrbs(ctx, engine, biome, t);
    this._drawCreature(ctx, engine, biome, t);

    // 13. Slash Arcs, Mid-Air Rings & Particles
    this._drawSlashEffects(ctx, engine.slashEffects);
    this._drawParticles(ctx, engine.particles);

    // 14. World-Space Floating Japanese Callouts (clamped safely inside visible viewport & below top HUD!)
    const screenLeftWorld = cam.x - this.worldViewW * this.playerScreenFrac;
    const screenRightWorld = cam.x + this.worldViewW * (1 - this.playerScreenFrac);
    const screenTopWorld = (88 - originY) / this.worldScale;
    const screenBottomWorld = (this.viewH - 42 - originY) / this.worldScale;
    this._drawCallouts(ctx, engine.callouts, screenLeftWorld, screenRightWorld, screenTopWorld, screenBottomWorld);

    ctx.restore(); // Exit world space

    // 15. Pip Refund Sparks flying from player toward top-center HUD pips
    this._drawPipSparks(ctx, engine.pipSparks, cam, playerScreenX, originY);

    // 16. Ambient Drifting Spores / Fireflies & Foreground Silhouette Bokeh
    this._drawAmbientMotes(ctx, biome, cam.x, t);
    this._drawForegroundBokeh(ctx, biome, cam.x);

    // 17. Soft Screen Vignette + Impact/Close-Call Flash
    this._drawVignetteAndFlash(ctx, cam, biome, sim.combo);

    ctx.restore();
    return biome;
  }

  _drawSky(ctx, biome, t, camX) {
    const w = this.viewW;
    const h = this.viewH;
    const grad = ctx.createLinearGradient(0, 0, 0, h * 0.85);
    grad.addColorStop(0, rgb(biome.skyTop));
    grad.addColorStop(0.55, rgb(biome.skyMid));
    grad.addColorStop(1, rgb(biome.skyBottom));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Stars & occasional shooting star in dusk/night biomes
    if (biome.starAlpha > 0.02) {
      ctx.save();
      for (const st of this.stars) {
        const twinkle = 0.55 + 0.45 * Math.sin(t * 2.2 + st.phase);
        ctx.fillStyle = `rgba(255, 250, 232, ${biome.starAlpha * twinkle * 0.9})`;
        ctx.beginPath();
        ctx.arc(st.x * w, st.y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle shooting star cycle
      const shootCycle = t % 9;
      if (biome.starAlpha > 0.55 && shootCycle < 0.7) {
        const p = shootCycle / 0.7;
        const sx = w * 0.82 - p * 220;
        const sy = h * 0.12 + p * 85;
        const sg = ctx.createLinearGradient(sx, sy, sx + 75, sy - 28);
        sg.addColorStop(0, `rgba(255,250,230,${(1 - p) * biome.starAlpha * 0.85})`);
        sg.addColorStop(1, 'rgba(255,250,230,0)');
        ctx.strokeStyle = sg;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 75, sy - 28);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Sun / Moon disc & radiant soft halo
    const sunX = w * 0.74;
    const sunY = h * biome.sunY;
    const r = biome.sunRadius * (this.viewW < 640 ? 0.78 : 1);

    const halo = ctx.createRadialGradient(sunX, sunY, r * 0.25, sunX, sunY, r * 3.8);
    halo.addColorStop(0, rgb(biome.sunGlow, 0.45));
    halo.addColorStop(0.45, rgb(biome.sunGlow, 0.14));
    halo.addColorStop(1, rgb(biome.sunGlow, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(sunX, sunY, r * 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = rgb(biome.sunColor, 0.95);
    ctx.beginPath();
    ctx.arc(sunX, sunY, r, 0, Math.PI * 2);
    ctx.fill();

    // Soft drifting watercolor clouds
    ctx.save();
    for (const c of this.clouds) {
      const cx = (((c.x - camX * 0.03 - t * c.speed) % (w + 340)) + (w + 340)) % (w + 340) - 170;
      const cy = c.y * (h / 540);
      ctx.fillStyle = rgb(biome.fogColor, biome.nightFactor > 0.5 ? 0.1 : 0.26);
      ctx.beginPath();
      ctx.ellipse(cx, cy, c.w * 0.5, c.h * 0.5, 0, 0, Math.PI * 2);
      ctx.ellipse(cx - c.w * 0.26, cy + 4, c.w * 0.32, c.h * 0.4, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + c.w * 0.28, cy + 5, c.w * 0.34, c.h * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Volumetric soft-feathered diagonal sunbeams / god-rays
    if (biome.sunbeamAlpha > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        const bx = w * (0.28 + i * 0.24) + Math.sin(t * 0.35 + i) * 26;
        const bw = 96 + i * 32;
        ctx.save();
        ctx.translate(bx + 70, -20);
        ctx.rotate(0.27);
        const bg = ctx.createLinearGradient(-bw * 0.5, 0, bw * 0.5, 0);
        const peakA = biome.sunbeamAlpha * 0.62;
        bg.addColorStop(0, rgb(biome.sunGlow, 0));
        bg.addColorStop(0.5, rgb(biome.sunGlow, peakA));
        bg.addColorStop(1, rgb(biome.sunGlow, 0));
        ctx.fillStyle = bg;
        ctx.fillRect(-bw * 0.5, 0, bw, h * 0.96);
        ctx.restore();
      }
      ctx.restore();
    }
  }

  _drawParallaxLayers(ctx, biome, camX, t) {
    const w = this.viewW;
    const h = this.viewH;
    const horizonY = h * 0.77;

    // Layer 1: Far misty mountain peaks (0.06x)
    this._drawRidge(ctx, w, horizonY - 22, camX * 0.06, 88, 0.0042, 1.3, rgb(biome.farHill, 0.72), h);

    // Layer 2: Mid-ground hills + ancient ruined stone aqueduct arches (0.15x)
    this._drawAqueducts(ctx, w, horizonY - 12, camX * 0.12, biome);
    this._drawRidge(ctx, w, horizonY + 2, camX * 0.16, 56, 0.0068, 3.7, rgb(biome.midHill, 0.88), h);

    // Atmospheric fog band separating midground from near trees
    const fog = ctx.createLinearGradient(0, horizonY - 120, 0, horizonY + 18);
    fog.addColorStop(0, rgb(biome.fogColor, 0));
    fog.addColorStop(0.75, rgb(biome.fogColor, biome.fogAlpha));
    fog.addColorStop(1, rgb(biome.fogColor, biome.fogAlpha * 1.25));
    ctx.fillStyle = fog;
    ctx.fillRect(0, horizonY - 120, w, 140);

    // Layer 3: Near cedar / forest tree silhouettes (0.34x)
    this._drawNearTrees(ctx, w, horizonY + 12, camX * 0.34, biome, t);
  }

  _drawRidge(ctx, w, baseY, offset, amp, freq, seed, color, fullH) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, fullH);
    const step = 22;
    for (let sx = 0; sx <= w + step; sx += step) {
      const wx = sx + offset;
      const y =
        baseY -
        Math.sin(wx * freq + seed) * amp * 0.55 -
        Math.sin(wx * freq * 2.17 + seed * 2) * amp * 0.28 -
        Math.cos(wx * freq * 0.48) * amp * 0.22;
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(w, fullH);
    ctx.closePath();
    ctx.fill();
  }

  _drawAqueducts(ctx, w, baseY, offset, biome) {
    const span = 148;
    const first = Math.floor(offset / span) - 1;
    const count = Math.ceil(w / span) + 3;
    ctx.fillStyle = rgb(biome.farHill, 0.55);

    for (let i = 0; i < count; i++) {
      const idx = first + i;
      // Only place clusters of ruins occasionally so skyline stays poetic
      if (((idx * 7) & 7) > 3) continue;
      const sx = idx * span - offset;
      const topY = baseY - 104 - (Math.abs(idx * 19) % 28);
      // Pillar & graceful arch bridge
      ctx.fillRect(sx, topY, 16, 130);
      ctx.fillRect(sx + span - 16, topY, 16, 130);
      ctx.beginPath();
      ctx.moveTo(sx, topY);
      ctx.lineTo(sx + span, topY);
      ctx.lineTo(sx + span, topY + 26);
      ctx.arc(sx + span * 0.5, topY + 34, span * 0.5 - 16, 0, Math.PI, true);
      ctx.lineTo(sx, topY + 26);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawNearTrees(ctx, w, baseY, offset, biome, t) {
    const spacing = 86;
    const first = Math.floor(offset / spacing) - 1;
    const count = Math.ceil(w / spacing) + 3;
    ctx.fillStyle = rgb(biome.nearSil, 0.72);

    for (let i = 0; i < count; i++) {
      const idx = first + i;
      const hash = Math.abs(Math.sin(idx * 12.9898) * 43758.5453) % 1;
      if (hash < 0.22) continue;
      const sx = idx * spacing - offset + (hash - 0.5) * 32;
      const treeH = 54 + hash * 68;
      const sway = Math.sin(t * 1.4 + idx) * 3;
      const tw = 16 + hash * 16;

      // Stylized Japanese cedar silhouette (layered soft tiers)
      ctx.beginPath();
      ctx.moveTo(sx + sway, baseY - treeH);
      ctx.lineTo(sx - tw * 0.65, baseY - treeH * 0.55);
      ctx.lineTo(sx - tw * 0.3, baseY - treeH * 0.55);
      ctx.lineTo(sx - tw, baseY - treeH * 0.16);
      ctx.lineTo(sx - 4, baseY - treeH * 0.16);
      ctx.lineTo(sx - 4, baseY + 35);
      ctx.lineTo(sx + 4, baseY + 35);
      ctx.lineTo(sx + 4, baseY - treeH * 0.16);
      ctx.lineTo(sx + tw, baseY - treeH * 0.16);
      ctx.lineTo(sx + tw * 0.3, baseY - treeH * 0.55);
      ctx.lineTo(sx + tw * 0.65, baseY - treeH * 0.55);
      ctx.closePath();
      ctx.fill();
    }
  }

  _drawGroundAndPits(ctx, sim, biome, viewLeft, viewRight, t) {
    const pits = sim.world.pits
      .filter((p) => p.x + p.width > viewLeft - 40 && p.x < viewRight + 40)
      .sort((a, b) => a.x - b.x);

    // Draw subtle deep mist rising from each pit
    for (const pit of pits) {
      const pg = ctx.createLinearGradient(0, GROUND_Y + 6, 0, GROUND_Y + 190);
      pg.addColorStop(0, rgb(biome.fogColor, 0.02));
      pg.addColorStop(0.5, rgb(biome.fogColor, 0.16));
      pg.addColorStop(1, rgb(biome.groundDeep, 0.65));
      ctx.fillStyle = pg;
      ctx.fillRect(pit.x, GROUND_Y + 6, pit.width, 200);
    }

    // Build continuous ground slices between pits
    const segments = [];
    let cursor = viewLeft - 60;
    for (const pit of pits) {
      if (pit.x > cursor) {
        segments.push({ start: cursor, end: pit.x, hasRightEdge: true, hasLeftEdge: cursor > viewLeft - 50 });
      }
      cursor = Math.max(cursor, pit.x + pit.width);
    }
    segments.push({ start: cursor, end: viewRight + 80, hasRightEdge: false, hasLeftEdge: cursor > viewLeft - 50 });

    const deepH = 260;

    for (const seg of segments) {
      const segW = seg.end - seg.start;
      if (segW <= 1) continue;

      // Main deep earth / carved stone cliff body
      const bodyGrad = ctx.createLinearGradient(0, GROUND_Y, 0, GROUND_Y + deepH);
      bodyGrad.addColorStop(0, rgb(biome.groundBody));
      bodyGrad.addColorStop(0.5, rgb(biome.groundDeep));
      bodyGrad.addColorStop(1, 'rgb(14,19,21)');
      ctx.fillStyle = bodyGrad;

      this._roundTopRect(ctx, seg.start, GROUND_Y + 4, segW, deepH, seg.hasLeftEdge ? 8 : 0, seg.hasRightEdge ? 8 : 0);
      ctx.fill();

      // Subtle carved stone strata details inside cliff
      ctx.save();
      ctx.beginPath();
      this._roundTopRect(ctx, seg.start, GROUND_Y + 4, segW, deepH, seg.hasLeftEdge ? 8 : 0, seg.hasRightEdge ? 8 : 0);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.lineWidth = 1.5;
      const firstBlock = Math.floor(seg.start / 58) * 58;
      for (let bx = firstBlock; bx < seg.end; bx += 58) {
        ctx.beginPath();
        ctx.moveTo(bx, GROUND_Y + 24);
        ctx.lineTo(bx + 44, GROUND_Y + 24);
        ctx.moveTo(bx + 26, GROUND_Y + 52);
        ctx.lineTo(bx + 72, GROUND_Y + 52);
        ctx.stroke();
      }
      ctx.restore();

      // Lush moss turf top cap
      const turfGrad = ctx.createLinearGradient(0, GROUND_Y - 2, 0, GROUND_Y + 15);
      turfGrad.addColorStop(0, rgb(biome.groundHighlight));
      turfGrad.addColorStop(1, rgb(biome.groundTop));
      ctx.fillStyle = turfGrad;
      this._roundTopRect(ctx, seg.start, GROUND_Y - 1, segW, 14, seg.hasLeftEdge ? 6 : 0, seg.hasRightEdge ? 6 : 0);
      ctx.fill();

      // Crisp warm sunlit rim line
      ctx.fillStyle = 'rgba(255, 252, 232, 0.25)';
      ctx.fillRect(seg.start + (seg.hasLeftEdge ? 5 : 0), GROUND_Y - 1, Math.max(0, segW - 10), 2);

      // Subtle brink edge gleam matching the 22u cliff close-call lip!
      if (seg.hasRightEdge) {
        const brinkW = Math.min(22, segW);
        const bg = ctx.createLinearGradient(seg.end - brinkW, 0, seg.end, 0);
        bg.addColorStop(0, 'rgba(255, 224, 130, 0)');
        bg.addColorStop(1, 'rgba(255, 224, 130, 0.55)');
        ctx.fillStyle = bg;
        ctx.fillRect(seg.end - brinkW, GROUND_Y - 2, brinkW, 3.5);

        // Dangling mossy vine at cliff edge
        this._drawCliffVine(ctx, seg.end - 3, GROUND_Y + 12, biome, t, 1);
      }
      if (seg.hasLeftEdge) {
        this._drawCliffVine(ctx, seg.start + 3, GROUND_Y + 12, biome, t, -1);
      }

      // Interactive wind-swaying grass tufts along ground surface
      const grassStep = 22;
      const gStart = Math.ceil((seg.start + 6) / grassStep) * grassStep;
      const px = sim.player.x;
      const py = sim.player.y;
      ctx.strokeStyle = rgb(biome.groundHighlight, 0.85);
      ctx.lineWidth = 1.7;
      ctx.lineCap = 'round';
      for (let gx = gStart; gx < seg.end - 6; gx += grassStep) {
        const hash = Math.abs(Math.sin(gx * 0.137)) % 1;
        if (hash < 0.28) continue;
        const hBlade = 5 + hash * 6.5;
        let bend = Math.sin(t * 2.8 + gx * 0.04) * 2.6;
        // Bend away dynamically when creature runs right over the blade!
        const dx = gx - px;
        if (Math.abs(dx) < 26 && Math.abs(py - GROUND_Y) < 22) {
          bend += (dx >= 0 ? 1 : -1) * (1 - Math.abs(dx) / 26) * 7;
        }
        ctx.beginPath();
        ctx.moveTo(gx, GROUND_Y);
        ctx.quadraticCurveTo(gx + bend * 0.5, GROUND_Y - hBlade * 0.6, gx + bend, GROUND_Y - hBlade);
        ctx.stroke();
      }
    }
  }

  _drawCliffVine(ctx, x, y, biome, t, dir) {
    const sway = Math.sin(t * 2.1 + x * 0.05) * 3.5;
    ctx.strokeStyle = rgb(biome.groundTop, 0.85);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + dir * 4 + sway * 0.5, y + 16, x + dir * 2 + sway, y + 32);
    ctx.stroke();
  }

  _roundTopRect(ctx, x, y, w, h, rL, rR) {
    ctx.beginPath();
    ctx.moveTo(x + rL, y);
    ctx.lineTo(x + w - rR, y);
    if (rR > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + rR);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + rL);
    if (rL > 0) ctx.quadraticCurveTo(x, y, x + rL, y);
    ctx.closePath();
  }

  _drawPlatform(ctx, pl, biome, t) {
    const drawY = pl.y + (pl.fallY || 0);
    if (drawY > GROUND_Y + 200) return;

    const shakeX = pl.crumbleState === 'shaking' ? Math.sin(t * 68) * 2.8 : 0;
    const x = pl.x + shakeX;
    const y = drawY;

    ctx.save();

    // Springy luminous forest moss pad (跳ね苔・高空バウンスきのこ) — works on both ground and elevated stone platforms!
    if (pl.kind === 'spring') {
      const cx = x + pl.width * 0.5;
      const baseY = y + pl.height;
      const anim = pl.bounceAnim || 0;
      const stretchY = 1 + Math.sin(anim * Math.PI) * 0.65;
      const stretchX = 1 - Math.sin(anim * Math.PI) * 0.24;
      const pulse = 0.72 + 0.28 * Math.sin(t * 5.6 + x * 0.03);

      // Soft emerald upward aura telegraphing high vertical lift!
      const glow = ctx.createRadialGradient(cx, y + 2, 4, cx, y - 4, pl.width * 0.95);
      glow.addColorStop(0, `rgba(124, 240, 174, ${0.48 * pulse})`);
      glow.addColorStop(1, 'rgba(124, 240, 174, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(cx, y + 2, pl.width * 0.85, 22, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.translate(cx, baseY);
      ctx.scale(stretchX, stretchY);

      // Stem cushion
      ctx.fillStyle = '#E8DFC5';
      this._roundedRectPath(ctx, -pl.width * 0.28, -9, pl.width * 0.56, 9, 3);
      ctx.fill();

      // Plump emerald moss-cap dome
      ctx.fillStyle = '#33A871';
      ctx.beginPath();
      ctx.ellipse(0, -10, pl.width * 0.5, 9, 0, Math.PI, Math.PI * 2);
      ctx.lineTo(pl.width * 0.5, -6);
      ctx.quadraticCurveTo(0, -2.5, -pl.width * 0.5, -6);
      ctx.closePath();
      ctx.fill();

      // Sunlit jade rim & glowing cream dots
      ctx.fillStyle = '#92F7BC';
      ctx.beginPath();
      ctx.ellipse(0, -13, pl.width * 0.37, 3.8, 0, Math.PI, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFF7D4';
      ctx.beginPath();
      ctx.arc(-10, -11, 2.2, 0, Math.PI * 2);
      ctx.arc(0, -14.5, 2.6, 0, Math.PI * 2);
      ctx.arc(10, -11, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Double animated upward chevron jet signaling super-high sky launch (vermilion-amber warning when under a low trap gate!)
      const isTrap = pl.trapWarning === true;
      if (isTrap) {
        // Subtle vertical vermilion hazard shimmer rising toward the overhead gate beam!
        const warnGrad = ctx.createLinearGradient(0, -18, 0, -118);
        warnGrad.addColorStop(0, `rgba(235, 96, 68, ${0.34 * pulse})`);
        warnGrad.addColorStop(1, 'rgba(235, 96, 68, 0)');
        ctx.fillStyle = warnGrad;
        ctx.fillRect(-10, -118, 20, 100);
      }
      for (let ci = 0; ci < 2; ci++) {
        const phase = ((t * 1.9 + ci * 0.5) % 1);
        const arrowY = -20 - phase * 24;
        const arrowA = Math.sin(phase * Math.PI) * 0.82;
        ctx.strokeStyle = isTrap
          ? (ci === 0 ? `rgba(246, 124, 86, ${arrowA})` : `rgba(255, 224, 138, ${arrowA * 0.9})`)
          : (ci === 0 ? `rgba(176, 255, 208, ${arrowA})` : `rgba(255, 240, 168, ${arrowA * 0.85})`);
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-6, arrowY + 4.5);
        ctx.lineTo(0, arrowY);
        ctx.lineTo(6, arrowY + 4.5);
        ctx.stroke();
      }

      ctx.restore();
      return;
    }

    // Floating spirit-stone underside aura
    if (pl.kind === 'float') {
      const glow = ctx.createRadialGradient(x + pl.width * 0.5, y + pl.height + 6, 4, x + pl.width * 0.5, y + pl.height + 6, pl.width * 0.65);
      glow.addColorStop(0, rgb(biome.lanternGlow, 0.45));
      glow.addColorStop(1, rgb(biome.lanternGlow, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(x + pl.width * 0.5, y + pl.height + 4, pl.width * 0.6, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Main carved stone slab body
    ctx.fillStyle = pl.kind === 'crumble' ? rgb(biome.stoneColor, 0.92) : rgb(biome.stoneColor);
    this._roundedRectPath(ctx, x, y + 3, pl.width, pl.height - 2, 6);
    ctx.fill();

    // Crisp underside bevel shadow
    ctx.fillStyle = rgb(biome.groundDeep, 0.65);
    this._roundedRectPath(ctx, x + 2, y + pl.height - 5, pl.width - 4, 6, 3);
    ctx.fill();

    // Moss / glowing top cap
    ctx.fillStyle = pl.kind === 'float' ? rgb(biome.lanternGlow, 0.85) : rgb(biome.groundHighlight);
    this._roundedRectPath(ctx, x - 1, y, pl.width + 2, 7, 4);
    ctx.fill();

    // Visible fracture cracks on crumbling stones so player recognizes them at a glance!
    if (pl.kind === 'crumble') {
      ctx.strokeStyle = 'rgba(26, 22, 20, 0.72)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x + pl.width * 0.34, y + 2);
      ctx.lineTo(x + pl.width * 0.42, y + 10);
      ctx.lineTo(x + pl.width * 0.38, y + pl.height);
      ctx.moveTo(x + pl.width * 0.68, y + 2);
      ctx.lineTo(x + pl.width * 0.62, y + 12);
      ctx.lineTo(x + pl.width * 0.66, y + pl.height);
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawObstacle(ctx, obs, biome, t) {
    ctx.save();
    const { x, y, width: w, height: h } = obs;

    if (obs.kind === 'rock') {
      // Faceted organic mossy boulder with crisp danger-vermilion crystal/thorn accent on top!
      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.ellipse(x + w * 0.5, y + h + 1, w * 0.56, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Main silhouette
      ctx.fillStyle = rgb(biome.stoneColor);
      ctx.beginPath();
      ctx.moveTo(x + 2, y + h);
      ctx.lineTo(x, y + h * 0.52);
      ctx.lineTo(x + w * 0.24, y + 6);
      ctx.lineTo(x + w * 0.56, y);
      ctx.lineTo(x + w * 0.88, y + 10);
      ctx.lineTo(x + w, y + h * 0.6);
      ctx.lineTo(x + w - 2, y + h);
      ctx.closePath();
      ctx.fill();

      // Sunlit left facet highlight
      ctx.fillStyle = rgb(biome.stoneHighlight, 0.75);
      ctx.beginPath();
      ctx.moveTo(x + 2, y + h);
      ctx.lineTo(x, y + h * 0.52);
      ctx.lineTo(x + w * 0.24, y + 6);
      ctx.lineTo(x + w * 0.56, y);
      ctx.lineTo(x + w * 0.44, y + h * 0.55);
      ctx.lineTo(x + w * 0.35, y + h);
      ctx.closePath();
      ctx.fill();

      // Vermilion thorn / hazard tip (unmistakable instant visual read!)
      ctx.fillStyle = rgb(biome.dangerTint);
      ctx.beginPath();
      ctx.moveTo(x + w * 0.34, y + 8);
      ctx.lineTo(x + w * 0.54, y - 4);
      ctx.lineTo(x + w * 0.7, y + 9);
      ctx.closePath();
      ctx.fill();
    } else if (obs.kind === 'thorn') {
      // Razor-sharp crimson bramble cluster (紅棘) — unmistakable spike silhouette!
      ctx.fillStyle = 'rgba(0,0,0,0.26)';
      ctx.beginPath();
      ctx.ellipse(x + w * 0.5, y + h + 1, w * 0.58, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      const spikes = [
        { ox: 0.0, topX: 0.18, topY: 0.24, endX: 0.38 },
        { ox: 0.24, topX: 0.50, topY: 0.0, endX: 0.76 },
        { ox: 0.62, topX: 0.84, topY: 0.26, endX: 1.0 },
      ];
      for (const sp of spikes) {
        ctx.fillStyle = '#2B1A1D';
        ctx.beginPath();
        ctx.moveTo(x + w * sp.ox, y + h);
        ctx.lineTo(x + w * sp.topX, y + h * sp.topY);
        ctx.lineTo(x + w * sp.endX, y + h);
        ctx.closePath();
        ctx.fill();

        // Crimson-vermilion razor blade tip highlight
        ctx.fillStyle = rgb(biome.dangerTint);
        ctx.beginPath();
        ctx.moveTo(x + w * (sp.ox * 0.45 + sp.topX * 0.55), y + h * (0.45 + sp.topY * 0.55));
        ctx.lineTo(x + w * sp.topX, y + h * sp.topY - 2);
        ctx.lineTo(x + w * (sp.endX * 0.45 + sp.topX * 0.55), y + h * (0.45 + sp.topY * 0.55));
        ctx.closePath();
        ctx.fill();
      }
    } else if (obs.kind === 'wisp') {
      // Bobbing thorny spirit-lantern orb (浮遊する鬼火棘玉) with vertical range tether!
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const r = w * 0.48;

      if (obs.bobAmp) {
        const minY = obs.baseY - obs.bobAmp + h * 0.5;
        const maxY = obs.baseY + obs.bobAmp + h * 0.5;
        ctx.save();
        ctx.setLineDash([3, 5]);
        ctx.strokeStyle = rgb(biome.dangerTint, 0.34);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx, minY);
        ctx.lineTo(cx, maxY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = rgb(biome.dangerTint, 0.45);
        ctx.beginPath();
        ctx.arc(cx, minY, 2.3, 0, Math.PI * 2);
        ctx.arc(cx, maxY, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Radiant fiery aura
      const aura = ctx.createRadialGradient(cx, cy, 3, cx, cy, r * 2.4);
      aura.addColorStop(0, rgb(biome.dangerTint, 0.58));
      aura.addColorStop(1, rgb(biome.dangerTint, 0));
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Rotating thorny star silhouette
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 2.4 + (obs.bobPhase || 0));
      ctx.fillStyle = '#2B191B';
      const teeth = 8;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const rad = i % 2 === 0 ? r * 1.15 : r * 0.72;
        const a = (i / (teeth * 2)) * Math.PI * 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
        else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();

      // Glowing ember core
      ctx.fillStyle = rgb(biome.dangerTint);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.56, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFF2C6';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (obs.kind === 'slider') {
      // Horizontal patrolling stone guardian wheel (転がり石輪) + recessed ground track!
      const cx = x + w * 0.5;
      const cy = y + h * 0.5;
      const r = w * 0.5;

      if (obs.moveAmp) {
        const trackLeft = obs.baseX - obs.moveAmp + 4;
        const trackRight = obs.baseX + obs.moveAmp + w - 4;
        ctx.fillStyle = 'rgba(18, 22, 24, 0.55)';
        this._roundedRectPath(ctx, trackLeft, GROUND_Y - 3, trackRight - trackLeft, 5, 2);
        ctx.fill();
        ctx.fillStyle = rgb(biome.dangerTint, 0.7);
        ctx.beginPath();
        ctx.arc(trackLeft + 2, GROUND_Y - 0.5, 2.5, 0, Math.PI * 2);
        ctx.arc(trackRight - 2, GROUND_Y - 0.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.ellipse(cx, GROUND_Y + 1, r * 0.95, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rotating carved stone wheel with crimson spokes
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(obs.angle || 0);

      ctx.fillStyle = rgb(biome.stoneColor);
      ctx.strokeStyle = '#201819';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Outer crimson warning ring
      ctx.strokeStyle = rgb(biome.dangerTint);
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      // 4 carved wheel spokes so rotation reads crisply!
      ctx.strokeStyle = rgb(biome.stoneHighlight);
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * 3, Math.sin(a) * 3);
        ctx.lineTo(Math.cos(a) * (r * 0.9), Math.sin(a) * (r * 0.9));
        ctx.stroke();
      }

      ctx.fillStyle = '#FFF0C2';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (obs.kind === 'stele') {
      // Carved ancient stone stele with glowing vermilion-amber rune
      ctx.fillStyle = rgb(biome.stoneColor);
      this._roundedRectPath(ctx, x, y, w, h, 5);
      ctx.fill();

      ctx.fillStyle = rgb(biome.stoneHighlight, 0.65);
      this._roundedRectPath(ctx, x + 2, y + 2, w * 0.42, h - 4, 3);
      ctx.fill();

      // Top vermilion band + vertical rune glow
      ctx.fillStyle = rgb(biome.dangerTint, 0.92);
      ctx.fillRect(x + 3, y + 5, w - 6, 4.5);
      const pulse = 0.65 + 0.35 * Math.sin(t * 4 + x * 0.02);
      ctx.fillStyle = rgb(biome.dangerTint, pulse * 0.85);
      ctx.fillRect(x + w * 0.5 - 2, y + 16, 4, h - 28);
    } else if (obs.kind === 'pillar') {
      // Tall temple monolith — clearly signals 2-step vault!
      ctx.fillStyle = rgb(biome.stoneColor);
      this._roundedRectPath(ctx, x, y, w, h, 4);
      ctx.fill();

      // Left highlight & stone joints
      ctx.fillStyle = rgb(biome.stoneHighlight, 0.55);
      ctx.fillRect(x + 2, y + 4, w * 0.36, h - 8);
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 1.5;
      for (let sy = y + 32; sy < y + h - 10; sy += 32) {
        ctx.beginPath();
        ctx.moveTo(x + 2, sy);
        ctx.lineTo(x + w - 2, sy);
        ctx.stroke();
      }

      // Traditional Japanese crimson rope & talisman top cap
      ctx.fillStyle = rgb(biome.dangerTint);
      this._roundedRectPath(ctx, x - 4, y - 2, w + 8, 12, 4);
      ctx.fill();
      ctx.fillStyle = '#FAF2DE';
      ctx.fillRect(x + w * 0.5 - 4, y + 10, 8, 18);
      ctx.fillStyle = rgb(biome.dangerTint);
      ctx.fillRect(x + w * 0.5 - 1.5, y + 13, 3, 12);
    } else if (obs.kind === 'arch') {
      // Overhead suspended wooden torii / mossy archway (static or kinetic bobbing!)
      const bottomY = y + h;
      // Vertical support posts / kinetic spirit chains fading up toward sky
      ctx.fillStyle = rgb(biome.groundDeep, 0.85);
      ctx.fillRect(x + 6, y - 80, 10, h + 80);
      ctx.fillRect(x + w - 16, y - 80, 10, h + 80);
      if (obs.bobAmp) {
        // Golden kinetic chain links signaling vertical motion!
        ctx.fillStyle = rgb(biome.lanternGlow, 0.78);
        for (let cy = bottomY - 36; cy > y - 60; cy -= 14) {
          ctx.fillRect(x + 9, cy, 4, 7);
          ctx.fillRect(x + w - 13, cy, 4, 7);
        }
      }

      // Main crimson-lacquer & weathered timber crossbeam
      ctx.fillStyle = rgb(biome.groundDeep);
      this._roundedRectPath(ctx, x - 4, bottomY - 26, w + 8, 26, 4);
      ctx.fill();

      // Distinct vermilion underside warning trim so clearance line is crystal clear!
      ctx.fillStyle = rgb(biome.dangerTint);
      ctx.fillRect(x - 2, bottomY - 6, w + 4, 6);

      // Swaying white paper shide ornaments along the bottom
      ctx.fillStyle = 'rgba(252, 248, 236, 0.9)';
      const shideCount = Math.max(2, Math.floor(w / 42));
      for (let i = 0; i < shideCount; i++) {
        const sx = x + ((i + 0.5) / shideCount) * w;
        const sway = Math.sin(t * 3.5 + i * 1.4) * 2.5;
        ctx.beginPath();
        ctx.moveTo(sx - 3, bottomY);
        ctx.lineTo(sx + 3, bottomY);
        ctx.lineTo(sx + 2 + sway, bottomY + 7);
        ctx.lineTo(sx - 2 + sway, bottomY + 7);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.restore();
  }

  _drawShrine(ctx, sh, biome, t) {
    const x = sh.x;
    const y = sh.y;
    const lit = sh.glow;

    ctx.save();

    // Warm radiant bloom when ignited (or gentle inviting ember beforehand)
    const bloomRadius = 36 + lit * 68 + Math.sin(t * 4) * 4;
    const bloomAlpha = 0.16 + lit * 0.45;
    const glow = ctx.createRadialGradient(x, y - 46, 3, x, y - 46, bloomRadius);
    glow.addColorStop(0, rgb(biome.lanternGlow, bloomAlpha));
    glow.addColorStop(0.5, rgb(biome.lanternGlow, bloomAlpha * 0.3));
    glow.addColorStop(1, rgb(biome.lanternGlow, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y - 46, bloomRadius, 0, Math.PI * 2);
    ctx.fill();

    // Carved Japanese stone lantern (石灯籠)
    ctx.fillStyle = rgb(biome.stoneColor);
    // Base pedestal
    this._roundedRectPath(ctx, x - 14, y - 8, 28, 8, 3);
    ctx.fill();
    // Pillar shaft
    ctx.fillRect(x - 5, y - 36, 10, 28);
    // Lantern chamber pedestal
    this._roundedRectPath(ctx, x - 12, y - 40, 24, 6, 2);
    ctx.fill();

    // Lantern firebox (glows warmly!)
    ctx.fillStyle = lit > 0.1 ? '#FFF4C4' : rgb(biome.lanternGlow, 0.55);
    ctx.fillRect(x - 8, y - 54, 16, 14);
    ctx.strokeStyle = rgb(biome.groundDeep, 0.85);
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 8, y - 54, 16, 14);

    // Swept traditional stone pagoda roof
    ctx.fillStyle = rgb(biome.stoneHighlight);
    ctx.beginPath();
    ctx.moveTo(x - 19, y - 53);
    ctx.quadraticCurveTo(x, y - 68, x + 19, y - 53);
    ctx.lineTo(x + 15, y - 51);
    ctx.lineTo(x - 15, y - 51);
    ctx.closePath();
    ctx.fill();
    // Roof finial jewel
    ctx.beginPath();
    ctx.arc(x, y - 64, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  _drawDew(ctx, dew, t) {
    const bob = Math.sin(t * 4.2 + dew.phase) * 4.5;
    const x = dew.x;
    const y = dew.y + bob;

    ctx.save();
    const g = ctx.createRadialGradient(x, y, 2, x, y, 22);
    g.addColorStop(0, 'rgba(156, 245, 230, 0.72)');
    g.addColorStop(1, 'rgba(156, 245, 230, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();

    // Teardrop crystal silhouette
    ctx.fillStyle = '#DDFCF6';
    ctx.strokeStyle = '#49BFB2';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x, y - 10);
    ctx.bezierCurveTo(x + 8, y - 1, x + 8, y + 8, x, y + 9);
    ctx.bezierCurveTo(x - 8, y + 8, x - 8, y - 1, x, y - 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner specular gleam
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(x - 2.2, y + 1, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawBestMonument(ctx, x, bestMeters, passed, t) {
    ctx.save();
    // Bamboo flag pole
    ctx.strokeStyle = passed ? '#F5C451' : 'rgba(250, 245, 232, 0.85)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y);
    ctx.lineTo(x, GROUND_Y - 72);
    ctx.stroke();

    // Fluttering vermilion pennant
    const wave = Math.sin(t * 6.5) * 4;
    ctx.fillStyle = passed ? '#F5C451' : '#E55B44';
    ctx.beginPath();
    ctx.moveTo(x, GROUND_Y - 70);
    ctx.quadraticCurveTo(x + 22, GROUND_Y - 73 + wave, x + 44, GROUND_Y - 62 + wave * 0.8);
    ctx.quadraticCurveTo(x + 22, GROUND_Y - 54 + wave, x, GROUND_Y - 52);
    ctx.closePath();
    ctx.fill();

    ctx.font = '700 10px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,250,238,0.92)';
    ctx.textAlign = 'center';
    ctx.fillText(`BEST ${bestMeters}m`, x + 16, GROUND_Y - 78);
    ctx.restore();
  }

  _drawHints(ctx, hints, viewLeft, viewRight, t, biome) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const h of hints) {
      if (h.x < viewLeft - 80 || h.x > viewRight + 80) continue;
      const bob = Math.sin(t * 2.5 + h.x * 0.02) * 3;
      const y = h.y + bob;

      // Soft warm pill backdrop for maximum contrast across skies
      ctx.fillStyle = biome.nightFactor > 0.4 ? 'rgba(14, 24, 30, 0.56)' : 'rgba(28, 37, 36, 0.48)';
      this._roundedRectPath(ctx, h.x - 76, y - 22, 152, h.subtext ? 44 : 28, 12);
      ctx.fill();

      ctx.font = '700 14px "Hiragino Mincho ProN", "Yu Mincho", serif';
      ctx.fillStyle = '#FFF9EC';
      ctx.fillText(h.text, h.x, y - 3);

      if (h.subtext) {
        ctx.font = '500 10.5px "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
        ctx.fillStyle = 'rgba(255, 232, 174, 0.92)';
        ctx.fillText(h.subtext, h.x, y + 14);
      }
    }
    ctx.restore();
  }

  _drawGhost(ctx, pos, skin, t) {
    ctx.save();
    ctx.translate(pos.x, pos.y);
    const isExact = pos.isExact !== false;
    ctx.globalAlpha = (isExact ? 0.38 : 0.24) + 0.08 * Math.sin(t * 5);
    ctx.fillStyle = isExact ? '#E8F7F4' : '#FFF3D1';
    ctx.beginPath();
    ctx.ellipse(0, -14, isExact ? 14 : 11, isExact ? 13 : 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isExact ? 'rgba(255,255,255,0.82)' : 'rgba(255,232,168,0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '700 9px system-ui, sans-serif';
    ctx.fillStyle = isExact ? 'rgba(255,255,255,0.9)' : 'rgba(255,236,178,0.82)';
    ctx.textAlign = 'center';
    ctx.fillText(isExact ? 'BEST' : 'PACE', 0, -32);
    ctx.restore();
  }

  _drawOrbitingOrbs(ctx, engine, biome, t) {
    const sim = engine.sim;
    const orbs = engine.orbs;
    const skin = engine.skin;

    ctx.save();
    for (let i = 0; i < orbs.length; i++) {
      const orb = orbs[i];
      const active = i < sim.pips;
      const isRecharging = i === sim.pips && sim.rechargeProgress > 0;
      const r = 4.6 * orb.scale;

      if (active) {
        const g = ctx.createRadialGradient(orb.x, orb.y, 1, orb.x, orb.y, r * 3.1);
        g.addColorStop(0, skin.glowColor);
        g.addColorStop(1, 'rgba(255,220,120,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, r * 3.1, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFDF5';
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Faint translucent empty slot ring (+ recharge arc if refilling!)
        ctx.strokeStyle = 'rgba(255, 250, 236, 0.35)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(orb.x, orb.y, 3.8, 0, Math.PI * 2);
        ctx.stroke();

        if (isRecharging) {
          ctx.strokeStyle = skin.glowColor;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(
            orb.x,
            orb.y,
            4.2,
            -Math.PI / 2,
            -Math.PI / 2 + Math.PI * 2 * sim.rechargeProgress
          );
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  _drawCreature(ctx, engine, biome, t) {
    const sim = engine.sim;
    const p = sim.player;
    const skin = engine.skin;
    const isDead = sim.phase === 'gameover';

    ctx.save();

    // 1. Dynamic ground contact shadow (shrinks softly with jump altitude)
    const altitude = Math.max(0, GROUND_Y - p.y);
    if (altitude < 185 && p.y <= GROUND_Y + 6) {
      const shadowScale = Math.max(0.25, 1 - altitude / 190);
      ctx.fillStyle = `rgba(14, 20, 22, ${0.28 * shadowScale})`;
      ctx.beginPath();
      ctx.ellipse(p.x, GROUND_Y + 1, 15 * shadowScale, 4 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Flowing Verlet Ribbon Scarf!
    if (engine.scarf.length >= 2) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < engine.scarf.length - 1; i++) {
        const a = engine.scarf[i];
        const b = engine.scarf[i + 1];
        const frac = 1 - i / engine.scarf.length;
        ctx.strokeStyle = skin.accentColor;
        ctx.lineWidth = 1.6 + frac * 5.2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2.5 Luminous emerald-gold updraft aura during super-high spring flight!
    if (p.springFlight && !isDead) {
      const auraR = p.springChain >= 2 ? 32 : 25;
      const ag = ctx.createRadialGradient(p.x, p.y - 14, 4, p.x, p.y - 14, auraR);
      ag.addColorStop(0, p.springChain >= 2 ? 'rgba(255, 232, 130, 0.44)' : 'rgba(130, 245, 180, 0.36)');
      ag.addColorStop(1, 'rgba(130, 245, 180, 0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 14, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Flow-state golden aura when holding x3+ close-call combo!
    if (sim.combo >= 3 && !isDead) {
      const auraR = 26 + Math.sin(t * 10) * 3;
      const ag = ctx.createRadialGradient(p.x, p.y - 15, 6, p.x, p.y - 15, auraR);
      ag.addColorStop(0, sim.combo >= 5 ? 'rgba(255, 224, 102, 0.45)' : 'rgba(245, 152, 86, 0.35)');
      ag.addColorStop(1, 'rgba(255, 200, 100, 0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(p.x, p.y - 15, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Creature local transform (anchored at feet for crisp squash & stretch)
    ctx.translate(p.x, p.y);
    const tilt = p.grounded ? Math.sin(p.runCycle) * 0.06 : Math.max(-0.24, Math.min(0.28, p.vy * 0.00045));
    ctx.rotate(tilt);
    ctx.scale(p.scaleX, p.scaleY);

    // Expressive little animated feet
    const legSwing = p.grounded ? Math.sin(p.runCycle * 1.45) * 5.5 : 3.5;
    ctx.strokeStyle = skin.outlineColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, -5);
    ctx.lineTo(-4 - legSwing, 0);
    ctx.moveTo(4, -5);
    ctx.lineTo(4 + legSwing, 0);
    ctx.stroke();

    // Soft rounded spirit body
    ctx.fillStyle = skin.bodyColor;
    ctx.strokeStyle = skin.outlineColor;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    ctx.ellipse(0, -15, 15.5, 13.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Subtle warm belly shading
    ctx.fillStyle = skin.bellyColor;
    ctx.beginPath();
    ctx.ellipse(1.5, -10.5, 10.5, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Collar knot of the flowing scarf
    ctx.fillStyle = skin.accentColor;
    ctx.beginPath();
    ctx.ellipse(-2, -10.5, 11.5, 3.2, -0.06, 0, Math.PI * 2);
    ctx.fill();

    // Unique Skin Headpiece (Sprout / Flame / Drop / Moonhare / Sunfox)
    this._drawSkinCrest(ctx, skin, t, p.vy);

    // Expressive eyes + rosy cheek blush
    ctx.fillStyle = 'rgba(235, 118, 96, 0.38)';
    ctx.beginPath();
    ctx.ellipse(9.5, -14.2, 3.1, 1.8, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isDead) {
      // Comedic startled X eyes
      ctx.strokeStyle = skin.eyeColor;
      ctx.lineWidth = 2;
      for (const ex of [3.5, 10.2]) {
        ctx.beginPath();
        ctx.moveTo(ex - 2.3, -20.3);
        ctx.lineTo(ex + 2.3, -15.7);
        ctx.moveTo(ex + 2.3, -20.3);
        ctx.lineTo(ex - 2.3, -15.7);
        ctx.stroke();
      }
    } else if (p.blinking) {
      ctx.strokeStyle = skin.eyeColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(2, -18);
      ctx.lineTo(6.2, -18);
      ctx.moveTo(8.8, -18);
      ctx.lineTo(12.6, -18);
      ctx.stroke();
    } else {
      // Bright alert eyes looking forward!
      ctx.fillStyle = skin.eyeColor;
      ctx.beginPath();
      ctx.ellipse(4.4, -18.2, 2.2, 2.8, 0, 0, Math.PI * 2);
      ctx.ellipse(10.6, -18.2, 2.1, 2.7, 0, 0, Math.PI * 2);
      ctx.fill();
      // Twinkling eye highlights
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(5.1, -19.2, 0.9, 0, Math.PI * 2);
      ctx.arc(11.2, -19.2, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  _drawSkinCrest(ctx, skin, t, vy) {
    const sway = Math.sin(t * 7) * 2.2 - Math.max(-4, Math.min(4, vy * 0.008));
    ctx.save();
    if (skin.earStyle === 'sprout') {
      // Two lively forest sprout leaves on top!
      ctx.strokeStyle = skin.outlineColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -28);
      ctx.quadraticCurveTo(-2 + sway * 0.4, -34, -1 + sway, -38);
      ctx.stroke();

      ctx.fillStyle = skin.sproutColor;
      ctx.beginPath();
      ctx.ellipse(-6 + sway, -38, 6.2, 3.1, -0.45, 0, Math.PI * 2);
      ctx.ellipse(4 + sway, -37, 5.2, 2.7, 0.4, 0, Math.PI * 2);
      ctx.fill();
    } else if (skin.earStyle === 'flame') {
      // Glowing lantern ember tuft
      ctx.fillStyle = skin.accentColor;
      ctx.beginPath();
      ctx.moveTo(-5, -27);
      ctx.quadraticCurveTo(-1 + sway, -44, 5, -27);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = skin.sproutColor;
      ctx.beginPath();
      ctx.moveTo(-2.5, -27);
      ctx.quadraticCurveTo(0 + sway * 0.7, -38, 3, -27);
      ctx.closePath();
      ctx.fill();
    } else if (skin.earStyle === 'drop') {
      // Translucent dewdrop top point
      ctx.fillStyle = skin.sproutColor;
      ctx.beginPath();
      ctx.moveTo(-6, -26);
      ctx.quadraticCurveTo(0 + sway * 0.5, -42, 6, -26);
      ctx.closePath();
      ctx.fill();
    } else if (skin.earStyle === 'hare') {
      // Tall moon-hare ears + golden crescent on forehead
      ctx.fillStyle = skin.bodyColor;
      ctx.strokeStyle = skin.outlineColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(-5 + sway * 0.6, -34, 3.6, 9.5, -0.22, 0, Math.PI * 2);
      ctx.ellipse(2 + sway * 0.5, -34, 3.4, 9.2, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Golden crescent
      ctx.fillStyle = skin.accentColor;
      ctx.beginPath();
      ctx.arc(6.5, -23.5, 2.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (skin.earStyle === 'fox') {
      // Pointed shrine-fox ears
      ctx.fillStyle = skin.bodyColor;
      ctx.strokeStyle = skin.outlineColor;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(-10, -24);
      ctx.lineTo(-11 + sway * 0.4, -37);
      ctx.lineTo(-2, -28);
      ctx.closePath();
      ctx.moveTo(-1, -28);
      ctx.lineTo(4 + sway * 0.4, -37);
      ctx.lineTo(8, -25);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = skin.accentColor;
      ctx.beginPath();
      ctx.moveTo(-9, -26);
      ctx.lineTo(-9.5 + sway * 0.3, -33);
      ctx.lineTo(-4.5, -27.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  _drawSlashEffects(ctx, effects) {
    for (const s of effects) {
      const p = s.life / s.maxLife;
      const alpha = Math.max(0, 1 - p);
      ctx.save();
      if (s.kind === 'air_ring') {
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = alpha * 0.85;
        ctx.lineWidth = 2.6 * (1 - p * 0.6);
        ctx.beginPath();
        ctx.ellipse(s.x, s.y, 12 + p * 28, 4.5 + p * 9, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.kind === 'shrine_ring') {
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = alpha * 0.7;
        ctx.lineWidth = 3 * (1 - p * 0.5);
        ctx.beginPath();
        ctx.arc(s.x, s.y, 16 + p * 82, 0, Math.PI * 2);
        ctx.stroke();
      } else if (s.kind === 'close_slash') {
        // Dramatic razor-thin light arc between player and hazard!
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = (s.isPerfect ? 4.2 : 2.8) * (1 - p * 0.5);
        ctx.beginPath();
        ctx.arc(s.playerX, s.playerY, 22 + p * (s.isPerfect ? 52 : 34), -0.9, 1.35);
        ctx.stroke();

        // Crisp diagonal wind-slash streak
        ctx.beginPath();
        ctx.moveTo(s.x - 16 - p * 18, s.y + 12);
        ctx.lineTo(s.playerX + 18 + p * 26, s.playerY - 18 - p * 12);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawParticles(ctx, particles) {
    for (const pt of particles) {
      const p = pt.life / pt.maxLife;
      const alpha = Math.max(0, 1 - p);
      ctx.save();
      if (pt.glow) ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (1 - p * 0.45), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawCallouts(ctx, callouts, screenLeftWorld, screenRightWorld, screenTopWorld = -Infinity, screenBottomWorld = Infinity) {
    ctx.save();
    ctx.textAlign = 'center';
    const minX = screenLeftWorld + 114;
    const maxX = Math.max(minX, screenRightWorld - 114);
    const minY = screenTopWorld;
    const maxY = Math.max(minY, screenBottomWorld);
    for (const c of callouts) {
      const p = c.life / c.maxLife;
      const pop = p < 0.14 ? 0.6 + (p / 0.14) * 0.52 : p < 0.25 ? 1.12 - ((p - 0.14) / 0.11) * 0.12 : 1;
      const alpha = p > 0.72 ? Math.max(0, 1 - (p - 0.72) / 0.28) : 1;
      const clampedX = Math.max(minX, Math.min(maxX, c.x));
      const clampedY = Math.max(minY, Math.min(maxY, c.y));

      ctx.save();
      ctx.translate(clampedX, clampedY);
      ctx.scale(c.scale * pop, c.scale * pop);
      ctx.globalAlpha = alpha;

      ctx.font = '800 18px "Hiragino Mincho ProN", "Yu Mincho", serif';
      ctx.lineWidth = 4.2;
      ctx.strokeStyle = 'rgba(20, 26, 28, 0.82)';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);

      if (c.subtext) {
        ctx.font = '700 11px "Hiragino Kaku Gothic ProN", system-ui, sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(20, 26, 28, 0.8)';
        ctx.strokeText(c.subtext, 0, 16);
        ctx.fillStyle = '#FFE9B2';
        ctx.fillText(c.subtext, 0, 16);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _drawPipSparks(ctx, sparks, cam, playerScreenX, originY) {
    if (sparks.length === 0) return;
    const targetX = this.viewW * 0.5;
    const targetY = 34;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sp of sparks) {
      const t = sp.life / sp.maxLife;
      const ease = 1 - Math.pow(1 - t, 3);
      const sx = playerScreenX + (sp.startX - cam.x) * this.worldScale;
      const sy = originY + sp.startY * this.worldScale;
      // Graceful curved arc straight into top-center step pip HUD!
      const ctrlX = (sx + targetX) * 0.5 - 45;
      const ctrlY = Math.min(sy, targetY) - 60;
      const inv = 1 - ease;
      const x = inv * inv * sx + 2 * inv * ease * ctrlX + ease * ease * targetX;
      const y = inv * inv * sy + 2 * inv * ease * ctrlY + ease * ease * targetY;

      const g = ctx.createRadialGradient(x, y, 1, x, y, 16);
      g.addColorStop(0, '#FFF8D6');
      g.addColorStop(0.5, 'rgba(245, 196, 81, 0.7)');
      g.addColorStop(1, 'rgba(245, 196, 81, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawAmbientMotes(ctx, biome, camX, t) {
    const w = this.viewW;
    const h = this.viewH;
    ctx.save();
    if (biome.nightFactor > 0.4) ctx.globalCompositeOperation = 'lighter';
    for (const m of this.motes) {
      const mx = (((m.x * w - camX * 0.25 - t * m.speedX) % w) + w) % w;
      const my = (m.y * h * 0.82) + Math.sin(t * 1.8 + m.phase) * 14;
      const pulse = 0.4 + 0.6 * Math.sin(t * 2.6 + m.phase);
      const alpha = (biome.nightFactor > 0.4 ? 0.68 : 0.34) * pulse;
      ctx.fillStyle = rgb(biome.ambientParticle, alpha);
      ctx.beginPath();
      ctx.arc(mx, my, m.r * (biome.nightFactor > 0.4 ? 1.35 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawForegroundBokeh(ctx, biome, camX) {
    const w = this.viewW;
    const h = this.viewH;
    const span = 520;
    const offset = camX * 1.35;
    const first = Math.floor(offset / span) - 1;
    const count = Math.ceil(w / span) + 2;

    ctx.save();
    ctx.fillStyle = rgb(biome.groundDeep, 0.52);
    for (let i = 0; i < count; i++) {
      const idx = first + i;
      const sx = idx * span - offset;
      const size = 28 + (Math.abs(idx * 23) % 24);
      ctx.beginPath();
      ctx.ellipse(sx, h + 6, size * 1.4, size * 0.72, -0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawVignetteAndFlash(ctx, cam, biome, combo) {
    const w = this.viewW;
    const h = this.viewH;

    // Gentle framing vignette
    const vig = ctx.createRadialGradient(w * 0.5, h * 0.48, Math.min(w, h) * 0.38, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(12, 18, 22, ${0.22 + biome.nightFactor * 0.16})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // Subtle warm edge energy glow at x3+ Flow Combo!
    if (combo >= 3) {
      const flowGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, Math.min(w, h) * 0.42, w * 0.5, h * 0.5, Math.max(w, h) * 0.74);
      flowGrad.addColorStop(0, 'rgba(245, 196, 81, 0)');
      flowGrad.addColorStop(1, combo >= 5 ? 'rgba(245, 196, 81, 0.18)' : 'rgba(232, 114, 72, 0.12)');
      ctx.fillStyle = flowGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // Impact / close-call screen flash
    if (cam.flashAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = cam.flashAlpha;
      ctx.fillStyle = cam.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  _roundedRectPath(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }
}
