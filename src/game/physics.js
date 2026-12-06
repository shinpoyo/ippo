/**
 * Deterministic 120Hz Physics, Forgiving Hitbox Collision,
 * Razor-Thin Close-Call ("あと一歩") Detection, and Death Margin Diagnosis.
 */

import { GROUND_Y, PHYSICS, PIXELS_PER_METER, getSpeedAtDistance } from './constants.js';

/**
 * Checks whether a horizontal span overlaps any open pit.
 * Returns the pit object if the player's foot center is strictly inside the pit gap
 * (with tiny 4u edge forgiveness so tiptoeing right on the lip feels heroic!).
 */
export function getPitUnderFoot(x, pits) {
  const edgeForgive = 5;
  for (const pit of pits) {
    if (x > pit.x + edgeForgive && x < pit.x + pit.width - edgeForgive) {
      return pit;
    }
  }
  return null;
}

/**
 * Computes player's AABB hitbox (feet anchored at (x, y)).
 */
export function getPlayerHitbox(player) {
  const hw = PHYSICS.PLAYER_WIDTH * 0.5;
  return {
    left: player.x - hw,
    right: player.x + hw,
    top: player.y - PHYSICS.PLAYER_HEIGHT,
    bottom: player.y,
  };
}

/**
 * Checks AABB intersection with subtle forgiveness inset on obstacle edges.
 */
function intersectsObstacle(pBox, obs) {
  const insetX = obs.kind === 'arch' ? 4 : 3.5;
  const insetY = obs.kind === 'arch' ? 3 : 3.5;
  const oLeft = obs.x + insetX;
  const oRight = obs.x + obs.width - insetX;
  const oTop = obs.y + insetY;
  const oBottom = obs.y + obs.height - insetY;

  return (
    pBox.right > oLeft &&
    pBox.left < oRight &&
    pBox.bottom > oTop &&
    pBox.top < oBottom
  );
}

/**
 * Evaluates whether a jump pressed at the current moment qualifies as a
 * Brink Hop (直前ジャンプ) or Cliff Edge Hop (崖っぷちジャンプ).
 */
export function evaluateBrinkOnJump(player, world, isCoyote) {
  const result = { triggered: false, quality: null, reason: null, targetX: player.x, targetY: player.y };

  // 1. Check Cliff Edge Hop (pit immediately ahead OR jumped during coyote time!)
  for (const pit of world.pits) {
    if (pit.closeEvaluated) continue;
    const distToPitEdge = pit.x - player.x;
    if (isCoyote && Math.abs(distToPitEdge) < 42) {
      pit.closeEvaluated = true;
      return {
        triggered: true,
        quality: 'perfect',
        reason: 'cliff_perfect',
        targetX: pit.x,
        targetY: GROUND_Y,
      };
    }
    if (distToPitEdge >= -8 && distToPitEdge <= PHYSICS.CLOSE_PIT_EDGE_DIST) {
      pit.closeEvaluated = true;
      const isPerfect = distToPitEdge <= PHYSICS.PERFECT_PIT_EDGE_DIST;
      return {
        triggered: true,
        quality: isPerfect ? 'perfect' : 'close',
        reason: isPerfect ? 'cliff_perfect' : 'cliff_close',
        targetX: pit.x,
        targetY: GROUND_Y,
      };
    }
  }

  // 2. Check Ground Obstacle Brink Hop (arm the obstacle; reward triggers immediately on launch
  // if we want instant tactile gratification, OR verify safe clearance?
  // Wait: instant launch flash feels AMAZING — and if you actually hit it anyway, you die so it doesn't matter!
  // Wait: to avoid rewarding a doomed jump into a rock, check if obstacle is a jumpable rock/stele/pillar ahead!)
  const pRight = player.x + PHYSICS.PLAYER_WIDTH * 0.5;
  for (const obs of world.obstacles) {
    if (obs.closeEvaluated || obs.kind === 'arch') continue;
    const distToFront = obs.x - pRight;
    // Must be approaching ground-level obstacle closely
    if (distToFront >= -4 && distToFront <= PHYSICS.CLOSE_BRINK_DIST && player.y >= obs.y) {
      // Arm it so once the player clears it (or rises cleanly above), or immediately on crisp brink!
      // Actually: arming AND firing as soon as player clears its leading X guarantees zero false positives on death!
      obs.brinkArmed = true;
      obs.brinkQuality = distToFront <= PHYSICS.PERFECT_BRINK_DIST ? 'perfect' : 'close';
      obs.brinkJumpX = player.x;
      break;
    }
  }

  return result;
}

/**
 * Generates an empathetic, specific Japanese failure diagnosis ("あと○cm…!")
 * that feeds the "just one more try!" urge.
 */
export function diagnoseDeath(cause, player, world, hitObstacle, emptyTapRecent) {
  if (emptyTapRecent) {
    return {
      headline: '歩数が足りなかった…！',
      detail: 'あと一歩を温存できていれば超えられた',
      marginCm: null,
    };
  }

  if (cause === 'pit') {
    // Find nearest pit to measure how close they were to landing safely on the far ledge!
    let bestPit = null;
    let minD = Infinity;
    for (const pit of world.pits) {
      const center = pit.x + pit.width * 0.5;
      const d = Math.abs(player.x - center);
      if (d < minD) {
        minD = d;
        bestPit = pit;
      }
    }
    if (bestPit) {
      const farEdge = bestPit.x + bestPit.width;
      const gapUnits = Math.max(2, Math.round(farEdge - player.x));
      const cm = Math.max(3, Math.round(gapUnits * 1.4));
      if (gapUnits < 52) {
        return {
          headline: `あと ${cm}cm 届かなかった…！`,
          detail: '本当にあと一歩！崖ギリギリで跳べば届く',
          marginCm: cm,
        };
      }
      return {
        headline: '谷底へまっさかさま！',
        detail: '空中でさらにもう一歩跳ぶのも手',
        marginCm: cm,
      };
    }
  }

  if (cause === 'obstacle' && hitObstacle) {
    if (hitObstacle.kind === 'arch') {
      if (player.springFlight) {
        return {
          headline: '跳ね苔で門に激突…！',
          detail: '頭上に門がある時は、跳ね苔を飛び越えてくぐろう',
          marginCm: null,
        };
      }
      const overUnits = Math.max(2, Math.round((hitObstacle.y + hitObstacle.height) - (player.y - PHYSICS.PLAYER_HEIGHT)));
      const cm = Math.max(2, Math.round(overUnits * 1.3));
      return {
        headline: `頭上が ${cm}cm 高すぎた…！`,
        detail: '古木の門は低い一歩でくぐり抜けよう',
        marginCm: cm,
      };
    }
    if (hitObstacle.kind === 'wisp') {
      return {
        headline: '浮遊する鬼火に接触！',
        detail: '上がった瞬間に下をくぐるか、下がった時に飛び越えよう',
        marginCm: null,
      };
    }
    if (hitObstacle.kind === 'slider') {
      return {
        headline: '転がり石輪に激突！',
        detail: '軌道の動きを読んでタイミングよく飛び越えよう',
        marginCm: null,
      };
    }
    const shortHeight = Math.max(2, Math.round(player.y - hitObstacle.y));
    const cm = Math.max(2, Math.round(shortHeight * 1.3));
    if (hitObstacle.kind === 'thorn' && player.springFlight) {
      return {
        headline: '着地点の紅棘に落下…！',
        detail: '跳ね苔の降下中に空中ステップでトゲをかわそう',
        marginCm: cm,
      };
    }
    if (shortHeight <= 24) {
      return {
        headline: `あと ${cm}cm 高ければ…！`,
        detail: '紙一重！ほんの少し早く跳べば越えられた',
        marginCm: cm,
      };
    }
    if (hitObstacle.kind === 'thorn') {
      return {
        headline: '紅棘にかすってしまった…！',
        detail: 'トゲの先の地形も見据えて跳ぼう',
        marginCm: cm,
      };
    }
    if (hitObstacle.kind === 'pillar') {
      return {
        headline: '高い石柱に激突！',
        detail: '空中でもう一歩（二歩跳び）で越えよう',
        marginCm: cm,
      };
    }
    return {
      headline: `あと ${cm}cm で回避できた！`,
      detail: 'リズムを掴んで次こそギリギリ回避',
      marginCm: cm,
    };
  }

  return {
    headline: 'あと一歩及ばず…！',
    detail: 'すぐに再挑戦しよう',
    marginCm: null,
  };
}

/**
 * Advances simulation by a single fixed timestep `dt` (1/120s).
 * Emits structured events into `events` array so audio & renderer remain cleanly decoupled.
 */
export function stepPhysics(sim, dt, events) {
  const { player, world, mode } = sim;

  if (sim.phase !== 'playing') return;

  // Update elapsed time
  sim.elapsed += dt;
  const distMeters = Math.max(0, (player.x - sim.startX) / PIXELS_PER_METER);
  sim.distanceMeters = distMeters;

  // Combo decay timer
  if (sim.combo > 0) {
    sim.comboTimer -= dt;
    if (sim.comboTimer <= 0) {
      sim.combo = 0;
      sim.comboTimer = 0;
    }
  }

  // Track recent empty-pip tap for empathetic death diagnosis
  if (player.emptyTapTimer > 0) {
    player.emptyTapTimer = Math.max(0, player.emptyTapTimer - dt);
  }

  // Update dynamic platforms (bobbing floating stones, crumbling slabs, spring animations)
  for (const pl of world.platforms) {
    if (pl.kind === 'float') {
      pl.prevY = pl.y;
      pl.y = pl.baseY + Math.sin(sim.elapsed * pl.bobSpeed + pl.bobPhase) * pl.bobAmp;
    } else if (pl.kind === 'crumble') {
      if (pl.crumbleState === 'shaking') {
        pl.crumbleTimer += dt;
        if (pl.crumbleTimer >= 0.36) {
          pl.crumbleState = 'fallen';
          pl.fallVy = 90;
          events.push({ type: 'crumble_break', x: pl.x + pl.width * 0.5, y: pl.y });
        }
      } else if (pl.crumbleState === 'fallen') {
        pl.fallVy += 1100 * dt;
        pl.fallY += pl.fallVy * dt;
      }
    } else if (pl.kind === 'spring' && pl.bounceAnim > 0) {
      pl.bounceAnim = Math.max(0, pl.bounceAnim - dt * 4.5);
    }
  }

  // Update kinetic moving obstacles (bobbing wisps, horizontal stone wheels, moving arches)
  for (const obs of world.obstacles) {
    if (obs.kind === 'wisp' && obs.bobAmp) {
      obs.y = obs.baseY + Math.sin(sim.elapsed * obs.bobSpeed + obs.bobPhase) * obs.bobAmp;
    } else if (obs.kind === 'slider' && obs.moveAmp) {
      const prevObsX = obs.x;
      obs.x = obs.baseX + Math.sin(sim.elapsed * obs.moveSpeed + obs.movePhase) * obs.moveAmp;
      obs.angle = (obs.angle || 0) + (obs.x - prevObsX) / (obs.width * 0.5);
    } else if (obs.kind === 'arch' && obs.bobAmp) {
      obs.y = obs.baseY + Math.sin(sim.elapsed * obs.bobSpeed + obs.bobPhase) * obs.bobAmp;
    }
  }

  // Horizontal speed progression
  const speed = getSpeedAtDistance(distMeters);
  player.vx = speed;

  // Input timers
  if (player.jumpBuffer > 0) player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
  if (player.grounded) {
    player.coyoteTimer = PHYSICS.COYOTE_TIME;
    player.airJumpsUsed = 0;
  } else if (player.coyoteTimer > 0) {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  // Jump Resource passive recharge (if enabled by current mode)
  if (sim.pips < mode.maxPips && Number.isFinite(mode.rechargeSeconds)) {
    const canRecharge = mode.rechargeInAir || player.grounded;
    if (canRecharge) {
      sim.rechargeProgress += dt / mode.rechargeSeconds;
      if (sim.rechargeProgress >= 1) {
        sim.rechargeProgress -= 1;
        sim.pips = Math.min(mode.maxPips, sim.pips + 1);
        events.push({ type: 'pip_recharged', pips: sim.pips });
        if (sim.pips >= mode.maxPips) sim.rechargeProgress = 0;
      }
    }
  } else {
    sim.rechargeProgress = 0;
  }

  // Execute buffered jump if available!
  if (player.jumpBuffer > 0) {
    const canGroundJump = player.grounded || player.coyoteTimer > 0;
    const isAirStep = !canGroundJump;

    if (sim.pips > 0) {
      const wasCoyote = !player.grounded && player.coyoteTimer > 0;
      sim.pips -= 1;
      player.jumpBuffer = 0;
      player.grounded = false;
      player.coyoteTimer = 0;
      player.vy = isAirStep
        ? (player.vy < PHYSICS.AIR_JUMP_VY ? Math.max(-940, player.vy - 160) : PHYSICS.AIR_JUMP_VY)
        : PHYSICS.JUMP_VY;
      player.onPlatform = null;
      if (isAirStep) player.airJumpsUsed += 1;

      // Visual spring stretch
      player.scaleX = 0.72;
      player.scaleY = 1.32;
      player.jumpsMade += 1;

      events.push({
        type: 'jump',
        isAirStep,
        x: player.x,
        y: player.y,
        pipsLeft: sim.pips,
      });

      // Evaluate Brink / Cliff Edge close call on ground/coyote jumps
      if (!isAirStep) {
        const brink = evaluateBrinkOnJump(player, world, wasCoyote);
        if (brink.triggered) {
          triggerCloseCall(sim, brink.quality, brink.reason, brink.targetX, brink.targetY, events);
        }
      }
    } else if (player.emptyTapNotified === false) {
      // Player tapped with 0 pips -> immediate tactile feedback!
      player.emptyTapNotified = true;
      player.emptyTapTimer = 0.45;
      events.push({ type: 'jump_empty', x: player.x, y: player.y });
    }
  }

  // Integrate horizontal & vertical motion with asymmetric gravity
  const prevX = player.x;
  const prevY = player.y;
  player.x += player.vx * dt;

  if (!player.grounded) {
    let g = PHYSICS.GRAVITY_UP;
    if (Math.abs(player.vy) <= PHYSICS.APEX_VY_THRESHOLD) {
      g = PHYSICS.GRAVITY_APEX;
    } else if (player.vy > PHYSICS.APEX_VY_THRESHOLD) {
      g = PHYSICS.GRAVITY_DOWN;
    }
    player.vy = Math.min(PHYSICS.MAX_FALL_VY, player.vy + g * dt);
    player.y += player.vy * dt;
  }

  // Resolve landing & ground/platform support
  const wasGrounded = player.grounded;
  let landedNow = false;
  let supported = false;
  let bouncedSpring = false;

  // 1. Check spring bounce pads & one-way top landing on platforms
  if (player.vy >= 0) {
    const pHalf = PHYSICS.PLAYER_WIDTH * 0.45;
    for (const pl of world.platforms) {
      if (pl.crumbleState === 'fallen') continue;
      if (pl.kind === 'spring') {
        const withinSpringX = player.x + pHalf > pl.x - 2 && player.x - pHalf < pl.x + pl.width + 2;
        const onGroundSpring = pl.y >= GROUND_Y - 22 && player.y >= pl.y - 4 && player.y <= GROUND_Y + 4;
        const landedOnElevatedSpring = prevY <= pl.y + 8 && player.y >= pl.y - 4 && player.y <= pl.y + pl.height + 12;
        if (withinSpringX && (onGroundSpring || landedOnElevatedSpring)) {
          player.y = pl.y;
          player.vy = PHYSICS.SPRING_VY;
          player.grounded = false;
          player.onPlatform = null;
          player.coyoteTimer = 0;
          player.airJumpsUsed = 0;
          player.springFlight = true;
          player.springChain = (player.springChain || 0) + 1;
          player.scaleX = 0.64;
          player.scaleY = 1.44;
          pl.bounceAnim = 1;
          bouncedSpring = true;
          events.push({
            type: 'spring',
            x: pl.x + pl.width * 0.5,
            y: pl.y,
            chain: player.springChain,
          });
          break;
        }
        continue;
      }
      const withinX = player.x + pHalf > pl.x + 2 && player.x - pHalf < pl.x + pl.width - 2;
      const topY = pl.y;
      if (withinX) {
        const prevFoot = player.onPlatform === pl ? topY : prevY;
        if ((player.onPlatform === pl && Math.abs(player.y - topY) <= 10) ||
            (prevFoot <= topY + 6 && player.y >= topY - 2)) {
          player.y = topY;
          player.vy = 0;
          supported = true;
          if (!wasGrounded) landedNow = true;
          player.onPlatform = pl;
          if (pl.kind === 'crumble' && pl.crumbleState === 'solid') {
            pl.crumbleState = 'shaking';
            events.push({ type: 'crumble_shake', x: pl.x + pl.width * 0.5, y: pl.y });
          }
          break;
        }
      }
    }
  }

  // 2. Check main ground (when not over a pit and didn't just launch off a spring)
  if (!supported && !bouncedSpring) {
    player.onPlatform = null;
    const pit = getPitUnderFoot(player.x, world.pits);
    if (!pit && prevY <= GROUND_Y + 8 && player.y >= GROUND_Y) {
      player.y = GROUND_Y;
      player.vy = 0;
      supported = true;
      if (!wasGrounded) {
        landedNow = true;
        // Check razor-thin far-edge pit landing!
        for (const pt of world.pits) {
          if (pt.closeEvaluated || pt.landEvaluated) continue;
          const farEdge = pt.x + pt.width;
          const distPastEdge = player.x - farEdge;
          if (distPastEdge >= -5 && distPastEdge <= PHYSICS.CLOSE_LAND_MARGIN) {
            pt.landEvaluated = true;
            pt.closeEvaluated = true;
            triggerCloseCall(sim, 'close', 'cliff_land', farEdge, GROUND_Y, events);
          }
        }
      }
    }
  }

  player.grounded = supported;
  if (landedNow) {
    player.springFlight = false;
    player.springChain = 0;
    player.scaleX = 1.32;
    player.scaleY = 0.72;
    events.push({ type: 'land', x: player.x, y: player.y });
  }

  // Step dust & footstep audio cadence while grounded
  if (player.grounded) {
    player.runCycle += dt * (speed / 24);
    player.stepTimer += dt * (speed / 256);
    if (player.stepTimer >= 0.24) {
      player.stepTimer -= 0.24;
      events.push({ type: 'footstep', x: player.x, y: player.y });
    }
  } else {
    player.runCycle += dt * 4;
  }

  // Smooth spring recovery for squash & stretch
  player.scaleX += (1 - player.scaleX) * Math.min(1, dt * 14);
  player.scaleY += (1 - player.scaleY) * Math.min(1, dt * 14);

  // Check Safe Zone Lantern Shrines (安全地帯)
  for (const sh of world.shrines) {
    if (!sh.triggered && player.x >= sh.x - 16) {
      sh.triggered = true;
      const recovered = mode.safeZoneRefill ? Math.max(0, mode.maxPips - sim.pips) : 0;
      if (mode.safeZoneRefill) {
        sim.pips = mode.maxPips;
        sim.rechargeProgress = 0;
      }
      sim.shrinesPassed += 1;
      events.push({
        type: 'shrine',
        x: sh.x,
        y: sh.y - 44,
        recovered,
        distanceMeters: Math.floor(distMeters),
      });
    }
    if (sh.triggered && sh.glow < 1) {
      sh.glow = Math.min(1, sh.glow + dt * 3.5);
    }
  }

  // Check Step Dewdrops (歩み露)
  const pBox = getPlayerHitbox(player);
  const pCenterX = player.x;
  const pCenterY = player.y - PHYSICS.PLAYER_HEIGHT * 0.5;
  for (const dew of world.dews) {
    if (dew.collected) continue;
    const dx = pCenterX - dew.x;
    const dy = pCenterY - dew.y;
    if (dx * dx + dy * dy <= 28 * 28) {
      dew.collected = true;
      sim.bonusScore += 100;
      let pipGained = false;
      if (mode.id !== 'zone' && sim.pips < mode.maxPips) {
        sim.pips += 1;
        pipGained = true;
        if (sim.pips >= mode.maxPips) sim.rechargeProgress = 0;
      }
      events.push({ type: 'dew', x: dew.x, y: dew.y, pipGained });
    }
  }

  // Check Obstacle Collisions & Grazing Close-Calls!
  for (const obs of world.obstacles) {
    if (intersectsObstacle(pBox, obs)) {
      const diagnosis = diagnoseDeath('obstacle', player, world, obs, player.emptyTapTimer > 0);
      killPlayer(sim, 'obstacle', diagnosis, obs, events);
      return;
    }

    // Track airborne/ducking vertical skim clearance while overlapping obstacle horizontally
    const horizOverlap = pBox.right > obs.x - 4 && pBox.left < obs.x + obs.width + 4;
    if (horizOverlap && !obs.closeEvaluated) {
      if (obs.kind === 'arch') {
        const clearance = pBox.top - (obs.y + obs.height);
        if (clearance >= 0 && clearance < obs.minClearance) {
          obs.minClearance = clearance;
          obs.grazeUnder = true;
        }
      } else if (obs.kind === 'wisp') {
        const overClear = obs.y - pBox.bottom;
        const underClear = pBox.top - (obs.y + obs.height);
        if (overClear >= 0 && overClear < obs.minClearance) {
          obs.minClearance = overClear;
          obs.grazeUnder = false;
        }
        if (underClear >= 0 && underClear < obs.minClearance) {
          obs.minClearance = underClear;
          obs.grazeUnder = true;
        }
      } else {
        const clearance = obs.y - pBox.bottom;
        if (clearance >= 0 && clearance < obs.minClearance) {
          obs.minClearance = clearance;
        }
      }

      // If Brink Hop was armed and player safely cleared the front lip without dying, FIRE IT NOW!
      if (obs.brinkArmed && (pBox.left >= obs.x - 2 || (pBox.right >= obs.x + 8 && pBox.bottom <= obs.y))) {
        obs.closeEvaluated = true;
        triggerCloseCall(
          sim,
          obs.brinkQuality,
          obs.brinkQuality === 'perfect' ? 'brink_perfect' : 'brink_close',
          obs.x,
          obs.y,
          events
        );
      }
    }

    // Once player cleanly passes the obstacle's trailing edge, award Graze Close-Call if razor close!
    if (!obs.passed && pBox.left > obs.x + obs.width + 2) {
      obs.passed = true;
      if (!obs.closeEvaluated) {
        if (obs.brinkArmed) {
          obs.closeEvaluated = true;
          triggerCloseCall(
            sim,
            obs.brinkQuality,
            obs.brinkQuality === 'perfect' ? 'brink_perfect' : 'brink_close',
            obs.x + obs.width * 0.5,
            obs.y,
            events
          );
        } else {
          const isArch = obs.kind === 'arch';
          const grazeLimit = isArch ? PHYSICS.CLOSE_ARCH_GRAZE_MARGIN : PHYSICS.CLOSE_GRAZE_MARGIN;
          const perfectLimit = isArch ? PHYSICS.PERFECT_ARCH_GRAZE_MARGIN : 5;
          if (obs.minClearance <= grazeLimit) {
            obs.closeEvaluated = true;
            const isPerfect = obs.minClearance <= perfectLimit;
            const isUnder = isArch || obs.grazeUnder === true;
            triggerCloseCall(
              sim,
              isPerfect ? 'perfect' : 'close',
              isUnder ? 'arch_graze' : 'graze',
              obs.x + obs.width * 0.5,
              isUnder ? obs.y + obs.height : obs.y,
              events
            );
          }
        }
      }
    }
  }

  // Check falling into a pit
  if (player.y > GROUND_Y + 96) {
    const diagnosis = diagnoseDeath('pit', player, world, null, player.emptyTapTimer > 0);
    killPlayer(sim, 'pit', diagnosis, null, events);
    return;
  }

  // Check passing Personal Best monument mid-run!
  if (sim.bestDistanceAtStart >= 25 && !sim.passedBestFlag && distMeters >= sim.bestDistanceAtStart) {
    sim.passedBestFlag = true;
    events.push({ type: 'new_best_passed', x: player.x, y: player.y - 40, meters: Math.floor(distMeters) });
  }

  // Record ghost sample every 16 world units
  if (player.x - sim.lastGhostSampleX >= 16 && sim.currentGhost.length < 4000) {
    sim.lastGhostSampleX = player.x;
    sim.currentGhost.push([Math.round(player.x - sim.startX), Math.round(player.y)]);
  }

  // Update score = distance * 10 + bonusScore
  sim.score = Math.floor(distMeters * 10) + sim.bonusScore;

  // Prune far-behind entities to keep memory O(1) on infinite runs
  if (Math.floor(prevX / 400) !== Math.floor(player.x / 400)) {
    const cullX = player.x - 650;
    world.pits = world.pits.filter((p) => p.x + p.width > cullX);
    world.obstacles = world.obstacles.filter((o) => o.x + o.width > cullX);
    world.platforms = world.platforms.filter((p) => p.x + p.width > cullX);
    world.shrines = world.shrines.filter((s) => s.x > cullX);
    world.dews = world.dews.filter((d) => d.x > cullX);
    world.hints = world.hints.filter((h) => h.x > cullX - 200);
  }
}

function triggerCloseCall(sim, quality, reason, fxX, fxY, events) {
  sim.combo += 1;
  sim.comboTimer = PHYSICS.COMBO_WINDOW;
  sim.closeCalls += 1;
  if (quality === 'perfect') sim.perfectCloseCalls += 1;
  if (sim.combo > sim.maxCombo) sim.maxCombo = sim.combo;

  const basePts = quality === 'perfect' ? 220 : 120;
  let points = basePts * sim.combo;

  let refundedPip = false;
  let fullPipBonus = false;
  if (sim.mode.closeCallRefund) {
    if (sim.pips < sim.mode.maxPips) {
      sim.pips += 1;
      refundedPip = true;
      if (sim.pips >= sim.mode.maxPips) sim.rechargeProgress = 0;
    } else {
      fullPipBonus = true;
      points += 80;
    }
  }

  sim.bonusScore += points;

  const labels = {
    cliff_perfect: '崖っぷち神回避!!',
    cliff_close: 'ギリギリ！',
    cliff_land: 'ギリギリ着地！',
    brink_perfect: '神回避!!',
    brink_close: 'ギリギリ！',
    arch_graze: '紙一重くぐり！',
    graze: sim.player.springFlight ? (quality === 'perfect' ? '空中神回避!!' : '空中紙一重！') : '紙一重！',
  };

  events.push({
    type: 'close_call',
    quality,
    reason,
    label: labels[reason] || 'ギリギリ！',
    combo: sim.combo,
    points,
    refundedPip,
    fullPipBonus,
    x: fxX,
    y: fxY,
    playerX: sim.player.x,
    playerY: sim.player.y,
  });
}

function killPlayer(sim, cause, diagnosis, hitObstacle, events) {
  sim.phase = 'gameover';
  sim.deathCause = cause;
  sim.deathDiagnosis = diagnosis;
  sim.deathTimer = 0;
  sim.score = Math.floor(sim.distanceMeters * 10) + sim.bonusScore;
  events.push({
    type: 'death',
    cause,
    diagnosis,
    x: sim.player.x,
    y: sim.player.y,
    hitObstacle,
  });
}
