/**
 * UI & HUD Controller for 「あと一歩」.
 * Keeps DOM updates lightweight (dirty-checked), manages Title / Pause / Game Over overlays,
 * Skins Wardrobe modal, and the GDD 4-Mode Rule Verification Lab modal.
 */

import { PHYSICS, RESOURCE_MODES, SKINS } from '../game/constants.js';

const RING_RADIUS = 9.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export class HudController {
  constructor(engine, sound) {
    this.engine = engine;
    this.sound = sound;
    this.openModalId = null;

    // Cache DOM references
    this.el = {
      hud: document.getElementById('hud'),
      distance: document.getElementById('hud-distance'),
      bestBadge: document.getElementById('hud-best-badge'),
      biome: document.getElementById('hud-biome'),
      modeTag: document.getElementById('hud-mode-tag'),
      comboBox: document.getElementById('hud-combo'),
      comboLabel: document.getElementById('hud-combo-label'),
      comboFill: document.getElementById('hud-combo-fill'),
      pips: document.getElementById('hud-pips'),
      score: document.getElementById('hud-score'),
      iconSoundOn: document.getElementById('icon-sound-on'),
      iconSoundOff: document.getElementById('icon-sound-off'),

      screenTitle: document.getElementById('screen-title'),
      titleBestDist: document.getElementById('title-best-dist'),
      titleBestScore: document.getElementById('title-best-score'),
      titleModeName: document.getElementById('title-mode-name'),
      titleSkinCount: document.getElementById('title-skin-count'),
      titleMuteLabel: document.getElementById('title-mute-label'),

      screenPause: document.getElementById('screen-pause'),
      screenGameover: document.getElementById('screen-gameover'),
      goHeadline: document.getElementById('go-headline'),
      goDetail: document.getElementById('go-detail'),
      goDistance: document.getElementById('go-distance'),
      goNewBest: document.getElementById('go-new-best'),
      goRankBadge: document.getElementById('go-rank-badge'),
      goRankGrade: document.getElementById('go-rank-grade'),
      goRankLabel: document.getElementById('go-rank-label'),
      goScore: document.getElementById('go-score'),
      goCloseCalls: document.getElementById('go-close-calls'),
      goMaxCombo: document.getElementById('go-max-combo'),
      goBestDist: document.getElementById('go-best-dist'),
      goUnlockBanner: document.getElementById('go-unlock-banner'),
      goUnlockName: document.getElementById('go-unlock-name'),
      btnEquipUnlock: document.getElementById('btn-equip-unlock'),
      btnRetry: document.getElementById('btn-retry'),

      modalSkins: document.getElementById('modal-skins'),
      skinsGrid: document.getElementById('skins-grid'),
      modalRules: document.getElementById('modal-rules'),
      modesList: document.getElementById('modes-list'),
      modalHowto: document.getElementById('modal-howto'),
      toggleBgm: document.getElementById('toggle-bgm'),
      toggleGhost: document.getElementById('toggle-ghost'),
    };

    // Cached render state to avoid unnecessary DOM thrash
    this._lastPhase = null;
    this._lastDist = -1;
    this._lastScore = -1;
    this._lastBiome = '';
    this._lastMaxPips = -1;
    this._lastPips = -1;
    this._lastCombo = -1;
    this._pipNodes = [];
    this._pendingUnlockSkinId = null;
    this._gameoverShown = false;

    this._bindEvents();
    this.syncStaticUI();
  }

  _bindEvents() {
    const startAction = () => {
      this.sound.unlock();
      this.closeAllModals();
      this.engine.startRun();
    };

    document.getElementById('btn-start').addEventListener('click', startAction);
    this.el.btnRetry.addEventListener('click', () => {
      if (!this.engine.canRetry()) return;
      startAction();
    });
    document.getElementById('btn-pause-retry').addEventListener('click', startAction);
    document.getElementById('btn-resume').addEventListener('click', () => {
      this.sound.unlock();
      this.engine.togglePause();
    });

    const toTitle = () => {
      this.closeAllModals();
      this.engine.returnToTitle();
      this.sound.stopAmbient();
      this.syncStaticUI();
    };
    document.getElementById('btn-pause-title').addEventListener('click', toTitle);
    document.getElementById('btn-go-title').addEventListener('click', toTitle);

    document.getElementById('btn-hud-pause').addEventListener('click', (e) => {
      e.stopPropagation();
      this.engine.togglePause();
    });

    const toggleMute = (e) => {
      if (e) e.stopPropagation();
      this.sound.unlock();
      const muted = this.engine.toggleMute();
      this.sound.setMuted(muted);
      this._syncSoundUI();
    };
    document.getElementById('btn-hud-mute').addEventListener('click', toggleMute);
    document.getElementById('btn-title-mute').addEventListener('click', toggleMute);

    // Modals
    document.getElementById('btn-open-skins').addEventListener('click', () => this.openModal('modal-skins'));
    document.getElementById('btn-go-skins').addEventListener('click', () => this.openModal('modal-skins'));
    document.getElementById('btn-open-rules').addEventListener('click', () => this.openModal('modal-rules'));
    document.getElementById('btn-go-rules').addEventListener('click', () => this.openModal('modal-rules'));
    document.getElementById('btn-open-howto').addEventListener('click', () => this.openModal('modal-howto'));

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => this.closeAllModals());
    });

    // Click backdrop to close modals
    [this.el.modalSkins, this.el.modalRules, this.el.modalHowto].forEach((modal) => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) this.closeAllModals();
      });
    });

    // Quick-equip newly unlocked skin right from Game Over
    this.el.btnEquipUnlock.addEventListener('click', () => {
      if (this._pendingUnlockSkinId) {
        this.engine.setSkin(this._pendingUnlockSkinId);
        this.el.btnEquipUnlock.textContent = '装備中 ✓';
        this.el.btnEquipUnlock.disabled = true;
      }
    });

    // Settings toggles
    this.el.toggleBgm.addEventListener('change', () => {
      this.sound.unlock();
      const on = this.engine.toggleBgm();
      this.sound.setBgmEnabled(on);
    });
    this.el.toggleGhost.addEventListener('change', () => {
      this.engine.toggleGhost();
    });
  }

  openModal(modalId) {
    this.sound.unlock();
    this.closeAllModals();
    this.openModalId = modalId;
    if (modalId === 'modal-skins') this._renderSkinsModal();
    if (modalId === 'modal-rules') this._renderRulesModal();
    const el = document.getElementById(modalId);
    if (el) el.classList.remove('hidden');
  }

  closeAllModals() {
    this.openModalId = null;
    this.el.modalSkins.classList.add('hidden');
    this.el.modalRules.classList.add('hidden');
    this.el.modalHowto.classList.add('hidden');
  }

  hasOpenModal() {
    return this.openModalId !== null;
  }

  syncStaticUI() {
    const rec = this.engine.modeRecord;
    this.el.titleBestDist.textContent = `${rec.bestDistance}m`;
    this.el.titleBestScore.textContent = rec.bestScore.toLocaleString();
    this.el.titleModeName.textContent = this.engine.mode.shortName;
    this.el.titleSkinCount.textContent = `${this.engine.save.unlockedSkins.length}/${SKINS.length}`;
    this.el.toggleBgm.checked = this.engine.save.bgmEnabled;
    this.el.toggleGhost.checked = this.engine.save.ghostEnabled;
    this._syncSoundUI();
  }

  _syncSoundUI() {
    const muted = this.engine.save.muted;
    this.el.iconSoundOn.classList.toggle('hidden', muted);
    this.el.iconSoundOff.classList.toggle('hidden', !muted);
    this.el.titleMuteLabel.textContent = muted ? '音声 OFF' : '音声 ON';
  }

  _ensurePipSlots(maxPips) {
    if (this._lastMaxPips === maxPips) return;
    this._lastMaxPips = maxPips;
    this.el.pips.innerHTML = '';
    this._pipNodes = [];

    for (let i = 0; i < maxPips; i++) {
      const slot = document.createElement('div');
      slot.className = 'pip-slot';
      slot.innerHTML = `
        <svg class="pip-ring" viewBox="0 0 22 22">
          <circle cx="11" cy="11" r="${RING_RADIUS}" stroke-dasharray="${RING_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="${RING_CIRCUMFERENCE.toFixed(2)}"></circle>
        </svg>
        <span class="pip-core"></span>
      `;
      this.el.pips.appendChild(slot);
      this._pipNodes.push({
        slot,
        ringCircle: slot.querySelector('circle'),
      });
    }
  }

  triggerEmptyPipShake() {
    this.el.pips.classList.remove('shake');
    // Force reflow for crisp repeated shake
    void this.el.pips.offsetWidth;
    this.el.pips.classList.add('shake');
  }

  update(biome) {
    const sim = this.engine.sim;
    const phase = sim.phase;

    // Phase screen visibility transitions
    if (phase !== this._lastPhase) {
      this._lastPhase = phase;
      this.el.screenTitle.classList.toggle('hidden', phase !== 'title');
      this.el.hud.classList.toggle('hidden', phase === 'title');
      this.el.screenPause.classList.toggle('hidden', phase !== 'paused');

      if (phase !== 'gameover') {
        this._gameoverShown = false;
        this.el.screenGameover.classList.add('hidden');
      }

      if (phase === 'title') {
        this.syncStaticUI();
      } else if (phase === 'playing') {
        this._lastDist = -1;
        this._lastScore = -1;
        this._lastPips = -1;
        this.el.modeTag.textContent = sim.mode.shortName;
        this.el.bestBadge.textContent = `BEST ${sim.bestDistanceAtStart}m`;
      } else if (phase === 'gameover') {
        this._gameoverShown = false;
        this.el.btnRetry.disabled = true;
        this._populateGameOver();
      }
    }

    if (phase === 'gameover') {
      if (!this._gameoverShown && sim.deathTimer >= PHYSICS.GAMEOVER_CARD_DELAY) {
        this._gameoverShown = true;
        this.el.screenGameover.classList.remove('hidden');
      }
      const ready = this.engine.canRetry();
      if (this.el.btnRetry.disabled === ready) {
        this.el.btnRetry.disabled = !ready;
      }
      return;
    }

    if (phase !== 'playing') return;

    // Update Distance
    const dist = Math.floor(sim.distanceMeters);
    if (dist !== this._lastDist) {
      this._lastDist = dist;
      this.el.distance.textContent = String(dist);
    }

    // Update Score
    if (sim.score !== this._lastScore) {
      this._lastScore = sim.score;
      this.el.score.textContent = sim.score.toLocaleString();
    }

    // Update Biome label
    if (biome && biome.name !== this._lastBiome) {
      this._lastBiome = biome.name;
      this.el.biome.textContent = biome.name;
    }

    // Update Step Pips & Recharge Ring
    this._ensurePipSlots(sim.mode.maxPips);
    for (let i = 0; i < this._pipNodes.length; i++) {
      const node = this._pipNodes[i];
      const active = i < sim.pips;
      node.slot.classList.toggle('active', active);

      const isRecharging = i === sim.pips && sim.rechargeProgress > 0;
      const offset = isRecharging
        ? RING_CIRCUMFERENCE * (1 - sim.rechargeProgress)
        : RING_CIRCUMFERENCE;
      node.ringCircle.setAttribute('stroke-dashoffset', offset.toFixed(2));
    }

    // Update Combo Indicator
    if (sim.combo > 0) {
      this.el.comboBox.classList.remove('hidden');
      if (sim.combo !== this._lastCombo) {
        this._lastCombo = sim.combo;
        const prefix =
          sim.combo >= 20 ? '無双' :
          sim.combo >= 10 ? '神域' :
          sim.combo >= 5 ? '見切り' : 'ギリギリ';
        this.el.comboLabel.textContent = `${prefix} ×${sim.combo}`;
      }
      const pct = Math.max(0, Math.min(100, (sim.comboTimer / PHYSICS.COMBO_WINDOW) * 100));
      this.el.comboFill.style.width = `${pct.toFixed(1)}%`;
    } else if (this._lastCombo !== 0) {
      this._lastCombo = 0;
      this.el.comboBox.classList.add('hidden');
    }
  }

  _populateGameOver() {
    const sum = this.engine.lastRunSummary;
    if (!sum) return;

    this.el.distance.textContent = String(sum.distance);
    this.el.score.textContent = sum.score.toLocaleString();
    this.el.goHeadline.textContent = sum.diagnosis?.headline || 'あと一歩及ばず…！';
    this.el.goDetail.textContent = sum.diagnosis?.detail || '';
    this.el.goDistance.textContent = String(sum.distance);
    this.el.goNewBest.classList.toggle('hidden', !sum.isNewBestDistance);

    this.el.goRankGrade.textContent = sum.rank.grade;
    this.el.goRankGrade.style.color = sum.rank.color;
    this.el.goRankLabel.textContent = sum.rank.label;

    this.el.goScore.textContent = sum.score.toLocaleString();
    this.el.goCloseCalls.textContent = `${sum.closeCalls}回`;
    this.el.goMaxCombo.textContent = `×${sum.maxCombo}`;
    this.el.goBestDist.textContent = `${sum.bestDistance}m`;

    if (sum.newlyUnlockedSkins && sum.newlyUnlockedSkins.length > 0) {
      const unlocked = sum.newlyUnlockedSkins[0];
      this._pendingUnlockSkinId = unlocked.id;
      this.el.goUnlockName.textContent = `${unlocked.name}（${unlocked.subtitle}）`;
      this.el.btnEquipUnlock.textContent = '着替える';
      this.el.btnEquipUnlock.disabled = false;
      this.el.goUnlockBanner.classList.remove('hidden');
    } else {
      this._pendingUnlockSkinId = null;
      this.el.goUnlockBanner.classList.add('hidden');
    }

    this.syncStaticUI();
  }

  _renderSkinsModal() {
    const unlocked = this.engine.save.unlockedSkins;
    const selected = this.engine.save.selectedSkinId;
    this.el.skinsGrid.innerHTML = '';

    for (const sk of SKINS) {
      const isUnlocked = unlocked.includes(sk.id);
      const isSelected = sk.id === selected;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `skin-card${isSelected ? ' selected' : ''}${!isUnlocked ? ' locked' : ''}`;
      card.disabled = !isUnlocked;

      card.innerHTML = `
        <div class="skin-swatch-row">
          <span class="skin-avatar" style="background:${sk.bodyColor};border-color:${sk.outlineColor};">
            <span class="skin-avatar-accent" style="background:${sk.accentColor};"></span>
          </span>
          <span class="skin-status">${isSelected ? '使用中' : isUnlocked ? '解放済' : '未解放'}</span>
        </div>
        <div class="skin-name">${sk.name}</div>
        <div class="skin-sub">${sk.subtitle}</div>
        <div class="skin-unlock">${isUnlocked ? 'クリックで選択' : `条件: ${sk.unlockHint}`}</div>
      `;

      if (isUnlocked) {
        card.addEventListener('click', () => {
          this.engine.setSkin(sk.id);
          this._renderSkinsModal();
        });
      }
      this.el.skinsGrid.appendChild(card);
    }
  }

  _renderRulesModal() {
    const selectedId = this.engine.save.selectedModeId;
    this.el.modesList.innerHTML = '';

    for (const mode of Object.values(RESOURCE_MODES)) {
      const rec = this.engine.save.modes[mode.id] || { bestDistance: 0, bestScore: 0 };
      const isSelected = mode.id === selectedId;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `mode-card${isSelected ? ' selected' : ''}`;

      card.innerHTML = `
        <div class="mode-top">
          <div class="mode-title-group">
            <span class="mode-name">${mode.name}</span>
            <span class="mode-badge">${mode.badge}</span>
          </div>
          <span class="mode-record">BEST ${rec.bestDistance}m</span>
        </div>
        <p class="mode-desc">${mode.description}</p>
      `;

      card.addEventListener('click', () => {
        this.engine.setMode(mode.id);
        this.syncStaticUI();
        this._renderRulesModal();
      });

      this.el.modesList.appendChild(card);
    }
  }
}
