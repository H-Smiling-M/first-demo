/* ============================================================================
   通用核心引擎 (CoreEngine) · 60Hz 严格定步长 + 章节插件调度器
   ----------------------------------------------------------------------------
   - 插件注册表：NS.registerChapter(plugin)
   - 严守 60Hz 定步长循环 (FIXED_DT = 1/60) + 顿帧 (Hitstop) + 慢动作时间膨胀
   - 0.30s 轻柔飘回最近星灯检查点重生机制
   - 零延迟 E 键防冲突：叙事节点范围内长按 0.8s 共鸣；范围外立即触发章内指令
   - 顶部 HUD 3 秒无操作自动淡隐至 opacity: 0.22，悬停或事件触发时渐显
   - 三章总入口封面、跨章进度衔接、星徽命名仪式弹窗、博客级长文阅读器
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const FIXED_DT = 1 / 60;
  const MOVE_SPEED = 310;
  const GRAVITY = 1700;
  const JUMP_VY = -715;
  const MAX_FALL_VY = 780;
  const GROUND_ACCEL = 2400;
  const GROUND_DECEL = 2200;
  const GROUND_TURN = 3400;
  const AIR_ACCEL = 1650;
  const AIR_DECEL = 550;
  const AIR_TURN = 1950;

  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  const moveToward = (curr, target, maxDelta) => {
    if (Math.abs(target - curr) <= maxDelta) return target;
    return curr + Math.sign(target - curr) * maxDelta;
  };

  NS.chapters = NS.chapters || [];
  if (typeof NS.registerChapter !== "function") {
    NS.registerChapter = function (plugin) {
      NS.chapters[plugin.index] = plugin;
    };
  }

  class TrilogyGame {
    constructor() {
      this.canvas = document.getElementById("gameCanvas");
      this.ctx = this.canvas.getContext("2d");
      this.sound = new NS.SoundEngine();
      this.saveData = NS.SaveManager.load();
      this.diegetic = new NS.DiegeticSystem(this);
      this.renderer = new NS.CoreRenderer(this);
      this.prologue = new NS.ProloguePlayer(this);
      // 智能输入模式检测：触屏 Windows 笔记本（同时具备 hover + fine pointer）默认走键鼠，运行时按实际输入实时切换
      const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
      const fineHover = typeof window.matchMedia === "function" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      this._isTouchOnlyDevice = coarse && !fineHover;
      this.inputMode = this._isTouchOnlyDevice ? "touch" : "keyboard";
      this.isTouchDevice = this.inputMode === "touch";
      if (NS.AssetLoader && typeof NS.AssetLoader.init === "function") NS.AssetLoader.init();
      this.postFX = NS.WebGLPostFX
        ? new NS.WebGLPostFX(this.canvas, document.getElementById("fxCanvas"))
        : null;
      const wantCinematic = this.saveData.gfxQualityManual
        ? this.saveData.gfxQuality !== "light"
        : !this.isTouchDevice && this.saveData.gfxQuality !== "light";
      if (this.postFX) {
        this.postFX.setEnabled(wantCinematic);
      }

      const initVv = window.visualViewport;
      const initW = Math.max(1, Math.round((initVv && initVv.width) || window.innerWidth));
      const initH = Math.max(1, Math.round((initVv && initVv.height) || window.innerHeight));
      document.documentElement.style.setProperty("--app-w", `${initW}px`);
      document.documentElement.style.setProperty("--app-h", `${initH}px`);
      this.width = initW;
      this.height = initH;
      this.viewScale = 1.0;
      this.rawW = initW;
      this.rawH = initH;
      this._lastFxMaxDpr = this.isTouchDevice ? 1.25 : 2.0;
      this.rotateLocked = false;
      this._rotateLockState = false;
      this._touchUiVisible = false;
      this._resizeRaf = 0;
      this._clearTouchVisuals = null;
      this.finaleClock = 0;
      this.finaleCaptionShown = false;
      this.finaleButtonShown = false;
      this.finaleLetterReceived = false;
      this._finaleRippleClock = 0;
      this.dpr = Math.min(window.devicePixelRatio || 1, this.isTouchDevice ? 1.5 : 2.0);

      if (this.isTouchDevice) {
        document.body.classList.add("is-touch");
        const curtainBtn = document.getElementById("curtainContinueBtn");
        if (curtainBtn) curtainBtn.textContent = "点击画面继续旅程 →";
        const choiceContBtn = document.getElementById("choiceContinueBtn");
        if (choiceContBtn) choiceContBtn.textContent = "点击继续前行 →";
      }

      // menu | curtain | playing | choice | sculpt | merging | embrace | help | finale | article
      this.state = "menu";
      this._quoteObserver = null;
      this.previewTraitColor = null;
      this.keys = {
        left: false,
        right: false,
        jump: false,
        interact: false,
        skill1: false,
        skill2: false
      };
      this.jumpJustPressed = false;

      // 时间与镜头控制
      this.hitstopTimer = 0;
      this.slowMoTimer = 0;
      this.slowMoScale = 1;
      this.cocoonTimeScale = 1;
      this.shakeTime = 0;
      this.shakeDuration = 0.25;
      this.shakeIntensity = 0;

      // HUD 3 秒自动淡隐
      this.hudIdleTimer = 0;
      this.hudHovered = false;

      // 通用视觉特效
      this.ripples = [];
      this.particles = [];
      this.actClock = 0;
      this.stepCooldown = 0;
      this.bumpCooldown = 0;
      this._skidDustCooldown = 0;
      this._emberTick = 0;
      this._shardGuidePingTimer = 0;
      this._chapterTargetZoom = null;
      this.activeCheckpoint = null;
      this.respawnAnim = { active: false, elapsed: 0, duration: 0.3, startX: 0, startY: 0, targetX: 0, targetY: 0 };

      // 兼容第三章状态挂接（由 ch3 插件读写）
      this.isMirrorWorld = false;
      this.worldBlend = 0;
      this.mergeAnim = { active: false, progress: 0, shadowStartX: 0, shadowStartY: 0 };

      this.currentChapterIndex = clamp(this.saveData.currentChapter || 0, 0, NS.chapters.length - 1);
      this.currentChapter = NS.chapters[this.currentChapterIndex];
      this.currentAct = this.saveData.currentAct || 0;

      this.loadStage(this.currentChapterIndex, this.currentAct, false, true);
      this.resize();
      this.bindEvents();
      this.applyReaderPrefs();
      this.refreshTitleScreen();
    }

    /* ================= 主题色 ================= */
    applyChapterTheme(chIdx) {
      const idx = clamp(chIdx, 0, 3);
      document.body.classList.remove("theme-ch0", "theme-ch1", "theme-ch2", "theme-ch3");
      document.body.classList.add(`theme-ch${idx}`);
    }

    /* ================= 关卡加载与切换 ================= */
    loadStage(chapterIdx, actIdx, showCurtain = true, restoreCheckpoint = false) {
      this.currentChapterIndex = clamp(chapterIdx, 0, NS.chapters.length - 1);
      this.currentChapter = NS.chapters[this.currentChapterIndex];
      const chCfg = NS.STORY_CONFIG.chapters[this.currentChapterIndex];
      this.currentAct = clamp(actIdx, 0, chCfg.acts.length - 1);
      this.applyChapterTheme(this.currentChapterIndex);

      this.saveData.currentChapter = this.currentChapterIndex;
      this.saveData.currentAct = this.currentAct;

      this.level = this.currentChapter.buildAct(this.currentAct, this.saveData);
      this.ripples = [];
      this.particles = [];
      this.actClock = 0;
      this.hitstopTimer = 0;
      this.slowMoTimer = 0;
      this.slowMoScale = 1;
      this.cocoonTimeScale = 1;
      this._shardGuidePingTimer = 0;
      this._chapterTargetZoom = null;
      this.isMirrorWorld = false;
      this.worldBlend = 0;
      this.respawnAnim.active = false;

      let spawnX = this.level.spawn.x;
      let spawnY = this.level.spawn.y;
      this.activeCheckpoint = { x: spawnX, y: spawnY, id: null };

      if (restoreCheckpoint && this.saveData.checkpointId) {
        const cp = (this.level.checkpoints || []).find((c) => c.id === this.saveData.checkpointId);
        if (cp) {
          cp.active = true;
          cp.textAlpha = 0;
          spawnX = cp.x;
          spawnY = cp.y;
          this.activeCheckpoint = { x: cp.x, y: cp.y, id: cp.id };
        }
      }

      this.player = {
        x: spawnX,
        y: spawnY,
        prevX: spawnX,
        prevY: spawnY,
        vx: 0,
        vy: 0,
        w: 22,
        h: 38,
        facing: 1,
        grounded: false,
        onWater: false,
        swinging: false,
        sitting: false,
        meditating: false,
        holdingLetter: false,
        tilt: 0,
        runLean: 0,
        standingPlatform: null,
        embracing: false,
        embraceCalm: false,
        coyote: 0,
        jumpBuffer: 0,
        runCycle: 0,
        scaleX: 1,
        scaleY: 1,
        traitFlash: 0,
        emberRunTimer: 0,
        companionGuiding: false,
        companionX: spawnX - 22,
        companionY: spawnY - 44,
        scarf: Array.from({ length: 7 }, () => ({ x: spawnX, y: spawnY - 28 }))
      };

      let initCamY = spawnY - this.height * 0.56;
      if (this.level.camMaxY !== undefined) initCamY = Math.min(this.level.camMaxY, initCamY);
      if (this.level.camMinY !== undefined) initCamY = Math.max(this.level.camMinY, initCamY);
      this.camera = {
        x: Math.max(-120, spawnX - this.width * 0.34),
        y: initCamY,
        prevX: Math.max(-120, spawnX - this.width * 0.34),
        prevY: initCamY,
        prevZoom: 1,
        anchorY: spawnY,
        zoom: 1,
        targetZoom: 1,
        lookX: 44,
        speedZoomOffset: 0,
        focusBiasX: 0,
        focusBiasY: 0
      };

      this.diegetic.reset(this.level);

      if (typeof this.currentChapter.onActLoad === "function") {
        this.currentChapter.onActLoad(this, this.level, restoreCheckpoint);
      }

      this.updateTouchLabels();
      this.updateHUD();
      this.wakeHUD();
      this._snapRenderPrev();

      if (showCurtain) {
        const actInfo = chCfg.acts[this.currentAct];
        document.getElementById("curtainSub").textContent = actInfo.sub;
        document.getElementById("curtainTitle").textContent = actInfo.name;
        document.getElementById("curtainStory").textContent = actInfo.story || actInfo.desc || "";
        const qEl = document.getElementById("curtainQuestion");
        if (qEl) {
          qEl.textContent = actInfo.question ? `“ ${actInfo.question} ”` : "";
          qEl.style.display = actInfo.question ? "" : "none";
        }
        document.getElementById("actCurtain").classList.add("show");
        this.state = "curtain";
        Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
        this.jumpJustPressed = false;
        document.getElementById("hud").classList.remove("visible");
        document.getElementById("touchControls").classList.remove("active");
      }
    }

    dismissActCurtain() {
      if (this.state !== "curtain") return;
      document.getElementById("actCurtain").classList.remove("show");
      Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
      this.jumpJustPressed = false;
      this.state = "playing";
      document.getElementById("hud").classList.add("visible");
      this.updateHUD();
      this.wakeHUD();
      this.resize();
      this._snapRenderPrev();
      this._focusGameSurface();
    }

    advanceStage() {
      const chCfg = NS.STORY_CONFIG.chapters[this.currentChapterIndex];
      const nextAct = this.currentAct + 1;

      if (nextAct < chCfg.acts.length) {
        this.saveData.maxUnlockedActs[this.currentChapterIndex] = Math.max(
          this.saveData.maxUnlockedActs[this.currentChapterIndex] || 0,
          nextAct
        );
        this.saveData.checkpointId = null;
        NS.SaveManager.save(this.saveData);
        this.sound.playGateOpen();
        this.loadStage(this.currentChapterIndex, nextAct, true, false);
        return;
      }

      // 章节通关 -> 标记跨章留痕
      const chId = chCfg.id;
      this.saveData.completedChapters[chId] = true;
      this.saveData.checkpointId = null;

      if (this.currentChapterIndex + 1 < NS.chapters.length) {
        const nextCh = this.currentChapterIndex + 1;
        this.saveData.maxUnlockedChapter = Math.max(this.saveData.maxUnlockedChapter, nextCh);
        this.saveData.maxUnlockedActs[nextCh] = Math.max(this.saveData.maxUnlockedActs[nextCh] || 0, 0);
        NS.SaveManager.save(this.saveData);
        this.sound.playFinale();
        const finishToasts = {
          ch1: "✦ 走出冷雨 · 围巾尾端燃起一缕余烬",
          ch2: "✦ 渡过暮海 · 一束暖光静静停在肩旁",
          ch3: "✦ 离开星湖 · 脚下映出淡淡星涟"
        };
        this.showToast(finishToasts[chId] || `✦ ${chCfg.name}已渡过`);
        this.loadStage(nextCh, 0, true, false);
      } else {
        this.triggerFinale();
      }
    }

    /* ================= 三章总入口封面 ================= */
    refreshTitleScreen() {
      const contBtn = document.getElementById("continueBtn");
      const newBtn = document.getElementById("newGameBtn");
      const resetBtn = document.getElementById("resetSaveBtn");
      const marksRow = document.getElementById("startMarksRow");
      const grid = document.getElementById("chapterGrid");
      const s = this.saveData;
      const cfg = NS.STORY_CONFIG;

      if (s.hasSave) {
        const curCh = cfg.chapters[s.currentChapter] || cfg.chapters[0];
        const curAct = curCh.acts[s.currentAct] || curCh.acts[0];
        contBtn.style.display = "block";
        contBtn.textContent = `继续旅程（${curCh.name} · ${curAct.shortName}）`;
        newBtn.className = "btn-secondary";
        newBtn.textContent = "从序章重开";
        resetBtn.style.display = "inline-block";
      } else {
        contBtn.style.display = "none";
        newBtn.className = "btn-primary";
        newBtn.textContent = "开启旅程";
        resetBtn.style.display = "none";
      }

      const m = s.completedChapters;
      marksRow.innerHTML = `
        <span class="meta-pill ${m.ch1 ? "earned-ch1" : ""}">${m.ch1 ? "✦ 余烬围巾" : "○ 余烬围巾"}</span>
        <span class="meta-pill ${m.ch2 ? "earned-ch2" : ""}">${m.ch2 ? "◈ 随身微光" : "○ 随身微光"}</span>
        <span class="meta-pill ${m.ch3 ? "earned-ch3" : ""}">${m.ch3 ? "✧ 星光倒影" : "○ 星光倒影"}</span>
        <span class="meta-pill">✦ 星屑 ${s.collectedShards.length} / ${cfg.totalShards}</span>
        <span class="meta-pill">✧ 拾遗 ${s.insights.length}</span>
      `;

      // 节点 0：序章电影短片条目
      const prologueNodeHTML = `
        <div class="timeline-node node-prologue unlocked" style="--node-color:#e8d4a6;">
          <span class="timeline-dot" aria-hidden="true"></span>
          <div class="timeline-body">
            <div class="timeline-head">
              <span class="timeline-kicker">PROLOGUE · 序章</span>
              <span class="timeline-badge">${s.prologueSeen ? "✓ 已观影" : "电影短片"}</span>
            </div>
            <div class="timeline-title">《白银纪元的黄昏》</div>
            <div class="timeline-theme">来日方长 · 卸甲入雨</div>
          </div>
          <div class="timeline-acts">
            <button type="button" class="act-pill unlocked prologue-node-btn">${s.prologueSeen ? "重温" : "观影"}</button>
          </div>
        </div>
      `;

      // 节点 1–4：前三章 + 独立终章
      const chapterNodesHTML = cfg.chapters
        .map((ch, cIdx) => {
          const chUnlocked = cIdx <= s.maxUnlockedChapter;
          const isDone = Boolean(m[ch.id]);
          const maxAct = cIdx < s.maxUnlockedChapter ? ch.acts.length - 1 : s.maxUnlockedActs[cIdx] || 0;
          const isEpi = Boolean(ch.isEpilogue);
          const accent = ch.accent || "#f5d28c";

          const pills = ch.acts
            .map((a, aIdx) => {
              const unlocked = chUnlocked && aIdx <= maxAct;
              return `<button type="button" class="act-pill ${unlocked ? "unlocked" : "locked"}" data-ch="${cIdx}" data-act="${aIdx}" ${unlocked ? "" : "disabled"}>${a.shortName}</button>`;
            })
            .join("");

          return `
            <div class="timeline-node ch-${cIdx} ${isEpi ? "node-epilogue" : ""} ${chUnlocked ? "unlocked" : "locked"}" style="--node-color:${accent};">
              <span class="timeline-dot" aria-hidden="true"></span>
              <div class="timeline-body">
                <div class="timeline-head">
                  <span class="timeline-kicker">${ch.kicker}</span>
                  ${isDone ? `<span class="timeline-badge done">✓ 已完成</span>` : ""}
                </div>
                <div class="timeline-title">${ch.name}</div>
                <div class="timeline-theme">${ch.theme}</div>
              </div>
              <div class="timeline-acts">${pills}</div>
            </div>
          `;
        })
        .join("");

      grid.innerHTML = prologueNodeHTML + chapterNodesHTML;

      const prologueNodeBtn = grid.querySelector(".prologue-node-btn");
      if (prologueNodeBtn) {
        prologueNodeBtn.addEventListener("click", () => {
          this.sound.init();
          this.startPrologue("rewatch");
        });
      }

      grid.querySelectorAll(".act-pill.unlocked[data-ch]").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.sound.init();
          const cIdx = Number(btn.dataset.ch);
          const aIdx = Number(btn.dataset.act);
          this.saveData.checkpointId = null;
          if (cIdx === 3) this.saveData.unlockedSkills.merged = false;
          NS.SaveManager.save(this.saveData, true);
          this.loadStage(cIdx, aIdx, true, false);
          this.startGame();
        });
      });
    }

    updateTouchLabels() {
      const tc = this.currentChapter.touchConfig || { skill1: "技能", skill2: null, interact: "共鸣" };
      const b1 = document.getElementById("btnSkill1");
      const b2 = document.getElementById("btnSkill2");
      const bi = document.getElementById("btnInteract");
      if (tc.skill1) {
        b1.style.display = "flex";
        b1.textContent = tc.skill1;
      } else {
        b1.style.display = "none";
      }
      bi.textContent = tc.interact || "共鸣";
      if (tc.skill2) {
        b2.style.display = "flex";
        b2.textContent = tc.skill2;
      } else {
        b2.style.display = "none";
      }
    }

    _snapRenderPrev() {
      if (this.player) {
        this.player.prevX = this.player.x;
        this.player.prevY = this.player.y;
      }
      if (this.camera) {
        this.camera.prevX = this.camera.x;
        this.camera.prevY = this.camera.y;
        this.camera.prevZoom = this.camera.zoom || 1;
      }
    }

    _syncGfxQualityLabel() {
      const gfxBtn = document.getElementById("gfxQualityBtn");
      if (!gfxBtn) return;
      if (!this.postFX || !this.postFX.supported) {
        gfxBtn.textContent = "画质：轻量模式 (2D)";
      } else {
        gfxBtn.textContent = this.postFX.enabled ? "画质：电影光影" : "画质：轻量模式";
      }
    }

    _bindFastTap(el, handler, ignoreSelector) {
      if (!el || typeof handler !== "function") return;
      let tapStartX = 0;
      let tapStartY = 0;
      let tapTracking = false;
      el._lastFastTapAt = 0;

      el.addEventListener("touchstart", (e) => {
        if (ignoreSelector && e.target && e.target.closest && e.target.closest(ignoreSelector)) {
          tapTracking = false;
          return;
        }
        if (e.touches && e.touches.length === 1) {
          tapTracking = true;
          tapStartX = e.touches[0].clientX;
          tapStartY = e.touches[0].clientY;
        } else {
          tapTracking = false;
        }
      }, { passive: true });

      el.addEventListener("touchend", (e) => {
        if (!tapTracking) return;
        tapTracking = false;
        if (ignoreSelector && e.target && e.target.closest && e.target.closest(ignoreSelector)) return;
        const ct = e.changedTouches && e.changedTouches[0];
        if (!ct) return;
        if (Math.hypot(ct.clientX - tapStartX, ct.clientY - tapStartY) < 22) {
          el._lastFastTapAt = typeof performance !== "undefined" ? performance.now() : Date.now();
          e.preventDefault();
          handler(e);
        }
      }, { passive: false });

      el.addEventListener("touchcancel", () => {
        tapTracking = false;
      }, { passive: true });

      el.addEventListener("click", (e) => {
        if (ignoreSelector && e.target && e.target.closest && e.target.closest(ignoreSelector)) return;
        const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
        if (nowMs - (el._lastFastTapAt || 0) < 480) return;
        handler(e);
      });
    }

    setInputMode(mode) {
      if (mode !== "touch" && mode !== "keyboard") return;
      if (mode === this.inputMode) return;
      this.inputMode = mode;
      this.isTouchDevice = mode === "touch";
      document.body.classList.toggle("is-touch", this.isTouchDevice);

      if (this.isTouchDevice && !this.saveData.gfxQualityManual && this.postFX && this.postFX.enabled) {
        this.postFX.setEnabled(false);
        this._syncGfxQualityLabel();
      }

      const curtainBtn = document.getElementById("curtainContinueBtn");
      if (curtainBtn) curtainBtn.textContent = this.isTouchDevice ? "点击画面继续旅程 →" : "按 Space / Enter 或点击继续 →";
      const choiceContBtn = document.getElementById("choiceContinueBtn");
      if (choiceContBtn) choiceContBtn.textContent = this.isTouchDevice ? "点击继续前行 →" : "按 Space / Enter 继续 →";

      if (this.state === "help") {
        const chCfg = NS.STORY_CONFIG.chapters[this.currentChapterIndex];
        const tipEl = document.getElementById("helpChapterTip");
        if (tipEl && chCfg) tipEl.innerHTML = `<strong>本章核心：</strong>${this.getHelpTipText(chCfg)}`;
      }

      const nextDpr = Math.min(window.devicePixelRatio || 1, this.isTouchDevice ? 1.5 : 2.0);
      const nextFxMaxDpr = this.isTouchDevice ? 1.25 : 2.0;
      const needResize = nextDpr !== this.dpr || nextFxMaxDpr !== this._lastFxMaxDpr;
      this._syncRotateGate();
      this._syncTouchUi();
      if (needResize) {
        this.dpr = nextDpr;
        this._lastFxMaxDpr = nextFxMaxDpr;
        this.resize(true);
      }
    }

    resize(force = false) {
      const ae = document.activeElement;
      const typingInField = ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable);
      if (!force && this.inputMode === "touch" && typingInField) {
        this._syncRotateGate();
        return;
      }

      const vv = window.visualViewport;
      const rawW = Math.max(1, Math.round((vv && vv.width) || window.innerWidth));
      const rawH = Math.max(1, Math.round((vv && vv.height) || window.innerHeight));
      document.documentElement.style.setProperty("--app-w", `${rawW}px`);
      document.documentElement.style.setProperty("--app-h", `${rawH}px`);
      const isPortrait = rawH > rawW;
      const isCompact = !isPortrait && (rawW < 860 || rawH < 500);
      this.rawW = rawW;
      this.rawH = rawH;
      this.isPortrait = isPortrait;
      document.body.classList.toggle("is-portrait", isPortrait);

      // 触屏端收敛 DPR 减轻微信 XWeb / 手机 GPU 压力；桌面端保持 2.0× 超清渲染
      const maxDpr = this.isTouchDevice ? 1.5 : 2.0;
      this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      this._lastFxMaxDpr = this.isTouchDevice ? 1.25 : 2.0;

      if (isPortrait) {
        this.viewScale = clamp(rawW / 600, 0.56, 0.85);
      } else if (isCompact) {
        this.viewScale = clamp(Math.min(rawW / 780, rawH / 520), 0.56, 1.0);
      } else if (rawH > 820) {
        const scaleByH = clamp(rawH / 760, 1.0, 1.65);
        const maxScaleByW = Math.max(1.0, rawW / 980);
        this.viewScale = Math.min(scaleByH, maxScaleByW);
      } else {
        this.viewScale = 1.0;
      }
      this.width = rawW / this.viewScale;
      this.height = rawH / this.viewScale;
      this.canvas.width = Math.floor(rawW * this.dpr);
      this.canvas.height = Math.floor(rawH * this.dpr);
      this.ctx.setTransform(this.dpr * this.viewScale, 0, 0, this.dpr * this.viewScale, 0, 0);
      if (this.postFX) this.postFX.resize(this.rawW, this.rawH, this._lastFxMaxDpr);
      this._syncRotateGate();
      this._syncTouchUi();
    }

    // 合帧调度 resize：避免移动端地址栏收放 / 旋屏瞬间反复重建画布缓冲
    _scheduleResize() {
      if (this._resizeRaf) return;
      this._resizeRaf = requestAnimationFrame(() => {
        this._resizeRaf = 0;
        this.resize();
      });
    }

    // 已全面开放竖屏体验：不再以门帘锁死任何界面
    _shouldLockPortrait() {
      return false;
    }

    _syncRotateGate() {
      const locked = this._shouldLockPortrait();
      if (locked === this._rotateLockState) return;
      this._rotateLockState = locked;
      this.rotateLocked = locked;
      const gate = document.getElementById("rotateGate");
      if (gate) gate.classList.toggle("show", locked);
      if (locked) {
        Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
        this.jumpJustPressed = false;
        if (typeof this._clearTouchVisuals === "function") this._clearTouchVisuals();
      }
      this._syncTouchUi();
    }

    // 触控按键显隐的唯一真源：仅游玩态、实际处于触控模式且非竖屏门帘时出现（杜绝桌面窄窗/iframe 误弹）
    _syncTouchUi() {
      const el = document.getElementById("touchControls");
      if (!el) return;
      const wantTouch = this.inputMode === "touch";
      const show = this.state === "playing" && wantTouch && !this.rotateLocked;
      if (show === this._touchUiVisible) return;
      this._touchUiVisible = show;
      el.classList.toggle("active", show);
      if (!show && typeof this._clearTouchVisuals === "function") this._clearTouchVisuals();
    }

    /* ================= 输入绑定（含 E 键短按/长按零延迟防冲突） ================= */
    _handleSkillPress(slot) {
      if (this.state !== "playing" || this.respawnAnim.active) return;
      if (this.diegetic && this.diegetic.isWatchingLandmark()) return;
      this.sound.init();
      // 若处于破茧子弹时间且按键匹配，破茧后立即顺势打出该技能！
      this.diegetic.tryBreakCocoon(slot);
      if (typeof this.currentChapter.onSkillAction === "function") {
        this.currentChapter.onSkillAction(this, slot, true);
      }
    }

    _handleSkillRelease(slot) {
      if (this.respawnAnim.active) return;
      if (this.diegetic && this.diegetic.isWatchingLandmark()) return;
      if (typeof this.currentChapter.onSkillAction === "function") {
        this.currentChapter.onSkillAction(this, slot, false);
      }
    }

    _handleInteractDown() {
      if (this.state !== "playing" || this.respawnAnim.active) return;
      if (this.diegetic && this.diegetic.isWatchingLandmark()) return;
      this.sound.init();
      // 靠近标志性建筑时恢复长按 E 0.8s 蓄力共鸣；范围外立即零延迟触发章内指令（二章派发光灵 / 三章里世界击碎影怪）
      const nearLandmark = this.diegetic.getNearestResonanceNode(this.player);
      if (nearLandmark) {
        this.keys.interact = true;
      } else if (typeof this.currentChapter.onSkillAction === "function") {
        this.currentChapter.onSkillAction(this, "interactTap", true);
      }
    }

    bindEvents() {
      window.addEventListener("resize", () => this._scheduleResize());
      if (window.visualViewport && typeof window.visualViewport.addEventListener === "function") {
        window.visualViewport.addEventListener("resize", () => this._scheduleResize());
      }
      // iOS Safari / 微信旋屏后视口存在延迟，补两次延迟校正
      window.addEventListener("orientationchange", () => {
        this._scheduleResize();
        setTimeout(() => this.resize(), 140);
        setTimeout(() => this.resize(), 420);
      });

      // 持续轻量解锁音频，直到 AudioContext 真正进入 running 状态（解决 iOS / 微信首次交互未解锁）
      const tryUnlockAudio = () => {
        this.sound.init();
        if (this.sound.ctx && this.sound.ctx.state === "running") {
          window.removeEventListener("touchstart", tryUnlockAudio);
          window.removeEventListener("touchend", tryUnlockAudio);
          window.removeEventListener("pointerdown", tryUnlockAudio);
          window.removeEventListener("keydown", tryUnlockAudio);
        }
      };
      window.addEventListener("touchstart", tryUnlockAudio, { passive: true });
      window.addEventListener("touchend", tryUnlockAudio, { passive: true });
      window.addEventListener("pointerdown", tryUnlockAudio, { passive: true });
      window.addEventListener("keydown", tryUnlockAudio, { passive: true });

      window.addEventListener("touchstart", () => this.setInputMode("touch"), { passive: true });
      window.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "touch") {
          this.setInputMode("touch");
        } else if (e.pointerType === "mouse" && !this._isTouchOnlyDevice) {
          // 纯触控设备上忽略安卓微信兼容派发的合成 mouse 事件，防止误藏触控键
          this.setInputMode("keyboard");
        }
      }, { passive: true });

      // 游玩 / 序章 / 演出态拦截非滚动区 touchmove，屏蔽微信下拉露底、双指缩放与边缘误触
      document.addEventListener("touchmove", (e) => {
        if (!["playing", "prologue", "embrace", "merging", "finale"].includes(this.state)) return;
        const tgt = e.target;
        if (tgt && tgt.closest && tgt.closest("#articleView, #startOverlay, #insightsModal, #helpModal, #sculptModal, #choiceOverlay, #actCurtain, #hud")) {
          return;
        }
        e.preventDefault();
      }, { passive: false });

      const hud = document.getElementById("hud");
      hud.addEventListener("mouseenter", () => {
        this.hudHovered = true;
        this.wakeHUD();
      });
      hud.addEventListener("mouseleave", () => {
        this.hudHovered = false;
      });
      // 触屏没有悬停：点一下 HUD 即从淡隐态唤醒（并重置 3 秒淡隐计时）
      hud.addEventListener("pointerdown", () => {
        this.wakeHUD();
      });
      // 顶部 HUD 按钮点击后主动失焦，防止焦点滞留干扰 Space / Enter 游玩
      hud.addEventListener("click", (e) => {
        const btn = e.target && e.target.closest ? e.target.closest("button") : null;
        if (btn && typeof btn.blur === "function") btn.blur();
      });

      this.canvas.addEventListener("pointerdown", (e) => {
        // 触屏端严禁调用 canvas.focus()，防止 iOS / 微信 WKWebView 切焦点掐断多指触控
        if (e.pointerType === "touch" || this.inputMode === "touch") return;
        if (this.state !== "article") this._focusGameSurface();
      });
      this.canvas.addEventListener("contextmenu", (e) => {
        if (this.state !== "article") e.preventDefault();
        if (this.state === "playing" && !this.respawnAnim.active) {
          this.keys.skill1 = true;
          this._handleSkillPress("skill1");
        }
      });
      window.addEventListener("mouseup", (e) => {
        if (e.button === 2 && this.keys.skill1) {
          this.keys.skill1 = false;
          this._handleSkillRelease("skill1");
        }
      });

      window.addEventListener("blur", () => {
        Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
        this.jumpJustPressed = false;
        if (typeof this._clearTouchVisuals === "function") this._clearTouchVisuals();
      });

      window.addEventListener("keydown", (e) => {
        const ae = document.activeElement;
        if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable)) {
          if (e.code === "Escape") ae.blur();
          return;
        }
        if (e.key !== "Unidentified") this.setInputMode("keyboard");

        // 防止在博客 iframe 中按方向键或空格导致外层页面滚动穿透（保留长文阅读器正常滚动）
        if (this.state !== "article" && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) {
          e.preventDefault();
        }

        if (e.code === "Escape") {
          const insModal = document.getElementById("insightsModal");
          if (insModal.classList.contains("visible")) {
            this.closeInsightsModal();
            return;
          }
          if (this.state === "help") {
            this.closeHelpModal();
            return;
          }
          if (this.state === "playing") {
            this.openHelpModal();
            return;
          }
        }

        if (this.state === "prologue") {
          if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
            e.preventDefault();
            this.sound.init();
            this.prologue.handleAdvance();
          } else if (e.code === "Escape" && !e.repeat) {
            e.preventDefault();
            this.prologue.skip();
          }
          return;
        }

        if (this.state === "curtain") {
          if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
            e.preventDefault();
            this.sound.init();
            this.dismissActCurtain();
          }
          return;
        }

        if (this.state === "finale" && this.finaleButtonShown) {
          if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
            e.preventDefault();
            this.openArticle();
          }
          return;
        }

        if (this.state === "choice") {
          if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
            e.preventDefault();
            this.diegetic.handleChoiceAdvance();
          } else if (!this.diegetic.isTyping() && this.diegetic.choiceStage === "picking") {
            if (e.code === "Digit1" || e.code === "Numpad1") {
              e.preventDefault();
              this.diegetic.selectChoiceIndex(0);
            } else if (e.code === "Digit2" || e.code === "Numpad2") {
              e.preventDefault();
              this.diegetic.selectChoiceIndex(1);
            }
          }
          return;
        }

        if (this.state !== "playing") return;
        if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
        // 重生飞行期间拦截移动/跳跃/技能/归位键，同时放行下方 keyup 清空按键防止落地粘键
        if (this.respawnAnim.active) return;

        // 观赏期按 Space / Enter 提前进入抉择，拦截返回防止误跳或吞掉打字机首帧
        if ((e.code === "Space" || e.code === "Enter") && !e.repeat && this.diegetic.isWatchingLandmark()) {
          e.preventDefault();
          this.diegetic.skipLandmarkWatch();
          return;
        }

        if (e.code === "ArrowLeft" || e.code === "KeyA") this.keys.left = true;
        if (e.code === "ArrowRight" || e.code === "KeyD") this.keys.right = true;
        // 仅 Space 负责跳跃；左右移动由 A/D 或左右方向键控制
        if (e.code === "Space" && !e.repeat) {
          this.jumpJustPressed = true;
          this.keys.jump = true;
        }

        if ((e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyK") && !e.repeat) {
          this.keys.skill1 = true;
          this._handleSkillPress("skill1");
        }
        if ((e.code === "KeyF" || e.code === "KeyJ") && !e.repeat) {
          this.keys.skill2 = true;
          this._handleSkillPress("skill2");
        }
        if (e.code === "KeyE" && !e.repeat) {
          this._handleInteractDown();
        }
        if (e.code === "KeyR" && !e.repeat && !(this.diegetic && this.diegetic.isWatchingLandmark())) {
          this.triggerSoftRespawn();
        }
      });

      window.addEventListener("keyup", (e) => {
        if (e.code === "ArrowLeft" || e.code === "KeyA") this.keys.left = false;
        if (e.code === "ArrowRight" || e.code === "KeyD") this.keys.right = false;
        if (e.code === "Space") this.keys.jump = false;
        if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.code === "KeyK") {
          this.keys.skill1 = false;
          this._handleSkillRelease("skill1");
        }
        if (e.code === "KeyF" || e.code === "KeyJ") {
          this.keys.skill2 = false;
          this._handleSkillRelease("skill2");
        }
        if (e.code === "KeyE") this.keys.interact = false;
      });

      // 序幕故事卡、回响继续按钮与竖屏/微信低延迟轻触
      this.canvas.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "touch") return;
        if (this.state === "playing" && this.diegetic && this.diegetic.isWatchingLandmark()) {
          e.preventDefault();
          this.diegetic.skipLandmarkWatch();
        }
      });

      this._bindFastTap(document.getElementById("actCurtain"), () => {
        this.sound.init();
        this.dismissActCurtain();
      });
      this._bindFastTap(
        document.getElementById("choiceOverlay"),
        () => {
          if (this.diegetic.isTyping()) {
            this.diegetic.finishTypewriter();
          }
        },
        ".choice-btn, #choiceContinueBtn"
      );
      this._bindFastTap(document.getElementById("choiceContinueBtn"), () => {
        this.diegetic.handleChoiceAdvance();
      });
      this._bindFastTap(document.getElementById("openLetterBtn"), () => {
        this.openArticle();
      });
      const touchControlsEl = document.getElementById("touchControls");
      touchControlsEl.addEventListener("contextmenu", (e) => e.preventDefault());

      const movePad = document.getElementById("touchMovePad");
      const actionBtnEls = {
        jump: document.getElementById("btnJump"),
        skill1: document.getElementById("btnSkill1"),
        skill2: document.getElementById("btnSkill2"),
        interact: document.getElementById("btnInteract")
      };

      // 原生多点 Touch Events 全量对账引擎（零 setPointerCapture，彻底根治微信断触与卡键）
      const touchBindings = new Map();
      const touchHeld = {
        left: false,
        right: false,
        jump: false,
        skill1: false,
        skill2: false,
        interact: false
      };

      const applyTouchRoleEdge = (role, pressed) => {
        if (role === "jump") {
          if (pressed && !touchHeld.jump) {
            if (this.state === "playing" && !this.respawnAnim.active) {
              if (!this.keys.jump) this.jumpJustPressed = true;
              this.keys.jump = true;
            }
          } else if (!pressed && touchHeld.jump) {
            this.keys.jump = false;
          }
          touchHeld.jump = pressed;
          if (actionBtnEls.jump) actionBtnEls.jump.classList.toggle("pressed", pressed);
        } else if (role === "skill1") {
          if (pressed && !touchHeld.skill1) {
            this.keys.skill1 = true;
            this._handleSkillPress("skill1");
          } else if (!pressed && touchHeld.skill1) {
            this.keys.skill1 = false;
            this._handleSkillRelease("skill1");
          }
          touchHeld.skill1 = pressed;
          if (actionBtnEls.skill1) actionBtnEls.skill1.classList.toggle("pressed", pressed);
        } else if (role === "skill2") {
          if (pressed && !touchHeld.skill2) {
            this.keys.skill2 = true;
            this._handleSkillPress("skill2");
          } else if (!pressed && touchHeld.skill2) {
            this.keys.skill2 = false;
            this._handleSkillRelease("skill2");
          }
          touchHeld.skill2 = pressed;
          if (actionBtnEls.skill2) actionBtnEls.skill2.classList.toggle("pressed", pressed);
        } else if (role === "interact") {
          if (pressed && !touchHeld.interact) {
            this._handleInteractDown();
          } else if (!pressed && touchHeld.interact) {
            this.keys.interact = false;
          }
          touchHeld.interact = pressed;
          if (actionBtnEls.interact) actionBtnEls.interact.classList.toggle("pressed", pressed);
        }
      };

      const releaseAllTouchKeys = () => {
        touchBindings.clear();
        if (touchHeld.left || touchHeld.right) {
          this.keys.left = false;
          this.keys.right = false;
          touchHeld.left = false;
          touchHeld.right = false;
        }
        applyTouchRoleEdge("jump", false);
        applyTouchRoleEdge("skill1", false);
        applyTouchRoleEdge("skill2", false);
        applyTouchRoleEdge("interact", false);
        if (movePad) movePad.classList.remove("active-left", "active-right");
        document.querySelectorAll(".touch-btn.pressed").forEach((b) => b.classList.remove("pressed"));
      };
      this._clearTouchVisuals = releaseAllTouchKeys;

      const matchActionButton = (x, y) => {
        let bestRole = null;
        let bestDist = Infinity;
        const padHalo = 22;
        ["jump", "skill1", "skill2", "interact"].forEach((role) => {
          const el = actionBtnEls[role];
          if (!el || el.offsetParent === null || el.style.display === "none") return;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return;
          const cx = r.left + r.width * 0.5;
          const cy = r.top + r.height * 0.5;
          const radius = Math.max(r.width, r.height) * 0.5 + padHalo;
          const d = Math.hypot(x - cx, y - cy);
          if (d <= radius && d < bestDist) {
            bestDist = d;
            bestRole = role;
          }
        });
        return bestRole;
      };

      const getMovePadMidX = () => {
        if (!movePad) return this.rawW * 0.2;
        const r = movePad.getBoundingClientRect();
        if (r.width > 0) return r.left + r.width * 0.5;
        return 92;
      };

      const isInMoveZone = (x, y) => {
        if (movePad) {
          const r = movePad.getBoundingClientRect();
          if (r.width > 0 && x >= r.left - 36 && x <= r.right + 36 && y >= r.top - 36 && y <= r.bottom + 36) {
            return true;
          }
        }
        const minY = this.rawH * (this.isPortrait ? 0.52 : 0.34);
        return x <= this.rawW * 0.46 && y >= minY;
      };

      const reconcileTouches = (touchList) => {
        if (this.state !== "playing" || this.inputMode !== "touch") {
          releaseAllTouchKeys();
          return;
        }
        const liveIds = new Set();
        const midX = getMovePadMidX();
        for (let i = 0; i < touchList.length; i++) {
          const t = touchList[i];
          liveIds.add(t.identifier);
          if (!touchBindings.has(t.identifier)) {
            const btnRole = matchActionButton(t.clientX, t.clientY);
            if (btnRole) {
              touchBindings.set(t.identifier, { role: btnRole, anchorX: t.clientX, lastDir: 0 });
            } else if (isInMoveZone(t.clientX, t.clientY)) {
              const initDir = t.clientX < midX ? -1 : 1;
              touchBindings.set(t.identifier, { role: "move", anchorX: midX, lastDir: initDir });
            }
          }
        }

        // 实时删除已消失的触点（杜绝微信丢事件导致的永久卡键）
        for (const id of Array.from(touchBindings.keys())) {
          if (!liveIds.has(id)) touchBindings.delete(id);
        }

        const nextHeld = { left: false, right: false, jump: false, skill1: false, skill2: false, interact: false };
        let activeMoveTouch = null;
        let activeMoveBind = null;

        for (let i = 0; i < touchList.length; i++) {
          const t = touchList[i];
          const b = touchBindings.get(t.identifier);
          if (!b) continue;
          if (b.role === "move") {
            activeMoveTouch = t;
            activeMoveBind = b;
          } else {
            nextHeld[b.role] = true;
          }
        }

        if (activeMoveTouch && activeMoveBind) {
          const dx = activeMoveTouch.clientX - midX;
          let dir = activeMoveBind.lastDir || (dx < 0 ? -1 : 1);
          // ±10px 中心迟滞防抖，滑过中线无缝换向
          if (dx < -10) dir = -1;
          else if (dx > 10) dir = 1;
          activeMoveBind.lastDir = dir;
          nextHeld.left = dir < 0;
          nextHeld.right = dir > 0;
        }

        if (nextHeld.left !== touchHeld.left || nextHeld.right !== touchHeld.right) {
          touchHeld.left = nextHeld.left;
          touchHeld.right = nextHeld.right;
          this.keys.left = nextHeld.left;
          this.keys.right = nextHeld.right;
          if (movePad) {
            movePad.classList.toggle("active-left", nextHeld.left);
            movePad.classList.toggle("active-right", nextHeld.right);
          }
        }
        applyTouchRoleEdge("jump", nextHeld.jump);
        applyTouchRoleEdge("skill1", nextHeld.skill1);
        applyTouchRoleEdge("skill2", nextHeld.skill2);
        applyTouchRoleEdge("interact", nextHeld.interact);
      };

      window.addEventListener("touchstart", (e) => {
        if (this.state !== "playing") return;
        const tgt = e.target;
        if (tgt && tgt.closest && tgt.closest("#hud, #helpModal, #insightsModal, #sculptModal, #choiceOverlay, #actCurtain, #articleView")) {
          return;
        }
        if (this.diegetic && this.diegetic.isWatchingLandmark()) {
          e.preventDefault();
          this.diegetic.skipLandmarkWatch();
          return;
        }
        let hitControl = false;
        const inTouchWrap = tgt && tgt.closest && tgt.closest("#touchControls");
        if (inTouchWrap) {
          hitControl = true;
        } else if (e.changedTouches) {
          for (let i = 0; i < e.changedTouches.length; i++) {
            const ct = e.changedTouches[i];
            if (matchActionButton(ct.clientX, ct.clientY) || isInMoveZone(ct.clientX, ct.clientY)) {
              hitControl = true;
              break;
            }
          }
        }
        if (hitControl) {
          e.preventDefault();
          this.sound.init();
          this.setInputMode("touch");
          reconcileTouches(e.touches);
        }
      }, { passive: false });

      window.addEventListener("touchmove", (e) => {
        if (touchBindings.size === 0) return;
        e.preventDefault();
        reconcileTouches(e.touches);
      }, { passive: false });

      window.addEventListener("touchend", (e) => {
        if (touchBindings.size === 0) return;
        reconcileTouches(e.touches);
      }, { passive: false });

      window.addEventListener("touchcancel", (e) => {
        if (touchBindings.size === 0) return;
        reconcileTouches(e.touches);
      }, { passive: false });

      // 桌面非触屏鼠标 / 手写笔兼容回退（无 setPointerCapture，严禁拦截 touch 事件以免重复触发）
      let mouseMoveActive = false;
      const updateMouseMovePad = (clientX) => {
        const mid = getMovePadMidX();
        const goLeft = clientX < mid;
        this.keys.left = goLeft;
        this.keys.right = !goLeft;
        movePad.classList.toggle("active-left", goLeft);
        movePad.classList.toggle("active-right", !goLeft);
      };
      movePad.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "touch") return;
        e.preventDefault();
        this.sound.init();
        mouseMoveActive = true;
        updateMouseMovePad(e.clientX);
      });
      movePad.addEventListener("pointermove", (e) => {
        if (!mouseMoveActive || e.pointerType === "touch") return;
        updateMouseMovePad(e.clientX);
      });
      const endMouseMove = (e) => {
        if (!mouseMoveActive || (e && e.pointerType === "touch")) return;
        mouseMoveActive = false;
        this.keys.left = false;
        this.keys.right = false;
        movePad.classList.remove("active-left", "active-right");
      };
      window.addEventListener("pointerup", endMouseMove);
      window.addEventListener("pointercancel", endMouseMove);

      const bindMouseButton = (id, onDown, onUp) => {
        const el = document.getElementById(id);
        if (!el) return;
        let held = false;
        const end = (e) => {
          if (!held || (e && e.pointerType === "touch")) return;
          held = false;
          el.classList.remove("pressed");
          if (onUp) onUp();
        };
        el.addEventListener("pointerdown", (e) => {
          if (e.pointerType === "touch") return;
          e.preventDefault();
          this.sound.init();
          held = true;
          el.classList.add("pressed");
          onDown();
        });
        window.addEventListener("pointerup", end);
        window.addEventListener("pointercancel", end);
      };

      bindMouseButton(
        "btnJump",
        () => {
          if (this.state !== "playing" || this.respawnAnim.active) return;
          if (!this.keys.jump) this.jumpJustPressed = true;
          this.keys.jump = true;
        },
        () => (this.keys.jump = false)
      );
      bindMouseButton(
        "btnSkill1",
        () => {
          this.keys.skill1 = true;
          this._handleSkillPress("skill1");
        },
        () => {
          this.keys.skill1 = false;
          this._handleSkillRelease("skill1");
        }
      );
      bindMouseButton(
        "btnSkill2",
        () => {
          this.keys.skill2 = true;
          this._handleSkillPress("skill2");
        },
        () => {
          this.keys.skill2 = false;
          this._handleSkillRelease("skill2");
        }
      );
      bindMouseButton("btnInteract", () => this._handleInteractDown(), () => (this.keys.interact = false));

      // 封面按钮
      document.getElementById("continueBtn").addEventListener("click", () => {
        this.sound.init();
        this.loadStage(this.saveData.currentChapter, this.saveData.currentAct, true, true);
        this.startGame();
      });

      document.getElementById("newGameBtn").addEventListener("click", () => {
        this.sound.init();
        this._resetSavePreservingPrefs();
        NS.SaveManager.save(this.saveData, true);
        this.startPrologue("new");
      });

      const rewatchBtn = document.getElementById("rewatchPrologueBtn");
      if (rewatchBtn) {
        rewatchBtn.addEventListener("click", () => {
          this.sound.init();
          this.startPrologue("rewatch");
        });
      }

      const prologueOverlay = document.getElementById("prologueOverlay");
      if (prologueOverlay) {
        this._bindFastTap(
          prologueOverlay,
          () => {
            this.sound.init();
            this.prologue.handleAdvance();
          },
          "#prologueSkipBtn"
        );
      }
      const prologueSkipBtn = document.getElementById("prologueSkipBtn");
      if (prologueSkipBtn) {
        this._bindFastTap(prologueSkipBtn, (e) => {
          e.stopPropagation();
          this.sound.init();
          this.prologue.skip();
        });
      }

      document.getElementById("resetSaveBtn").addEventListener("click", () => {
        NS.SaveManager.reset();
        this._resetSavePreservingPrefs();
        this.refreshTitleScreen();
        this.showToast("本地存档已清空");
      });

      document.getElementById("startSkipBtn").addEventListener("click", () => {
        this.sound.init();
        this.openArticle();
      });

      // HUD 按钮
      document.getElementById("skipBtn").addEventListener("click", () => this.openArticle());
      document.getElementById("muteBtn").addEventListener("click", (e) => {
        this.sound.init();
        const muted = this.sound.toggleMute();
        e.target.textContent = muted ? "× 静音" : "♪ 音景";
        this.wakeHUD();
      });
      document.getElementById("insightsBtn").addEventListener("click", () => this.openInsightsModal());
      document.getElementById("closeInsightsBtn").addEventListener("click", () => this.closeInsightsModal());

      document.getElementById("helpBtn").addEventListener("click", () => this.openHelpModal());
      document.getElementById("closeHelpBtn").addEventListener("click", () => this.closeHelpModal());
      const gfxBtn = document.getElementById("gfxQualityBtn");
      if (gfxBtn) {
        this._syncGfxQualityLabel();
        gfxBtn.addEventListener("click", () => {
          if (!this.postFX || !this.postFX.supported) {
            this.showToast("当前环境不支持 WebGL2，已自动使用轻量 2D 模式");
            return;
          }
          const next = this.postFX.enabled ? "light" : "cinematic";
          this.saveData.gfxQuality = next;
          this.saveData.gfxQualityManual = true;
          this.postFX.setEnabled(next === "cinematic");
          if (next === "cinematic") this.postFX.resize(this.rawW, this.rawH, this._lastFxMaxDpr);
          NS.SaveManager.save(this.saveData, true);
          this._syncGfxQualityLabel();
          this.showToast(next === "cinematic" ? "✦ 已切换为电影光影 (WebGL2)" : "已切换为轻量模式 (2D)");
        });
      }
      document.getElementById("helpRespawnBtn").addEventListener("click", () => {
        this.closeHelpModal();
        this.triggerSoftRespawn();
      });
      document.getElementById("helpBackTitleBtn").addEventListener("click", () => {
        this.closeHelpModal();
        this.returnToTitle();
      });

      // 阅读器控制（返回时清理 IntersectionObserver 并关闭阅读器）
      const closeReaderToTitle = () => {
        if (this._quoteObserver) {
          this._quoteObserver.disconnect();
          this._quoteObserver = null;
        }
        document.getElementById("articleView").classList.remove("visible");
        this.returnToTitle();
      };
      document.getElementById("backToMenuBtn").addEventListener("click", closeReaderToTitle);
      document.querySelectorAll(".theme-switcher .theme-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.saveData.readerTheme = btn.dataset.theme;
          NS.SaveManager.save(this.saveData, true);
          this.applyReaderPrefs();
        });
      });
      document.querySelectorAll(".font-switcher .theme-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          this.saveData.readerFontSize = btn.dataset.size;
          NS.SaveManager.save(this.saveData, true);
          this.applyReaderPrefs();
        });
      });
      const articleView = document.getElementById("articleView");
      articleView.addEventListener("scroll", () => {
        const maxScroll = Math.max(1, articleView.scrollHeight - articleView.clientHeight);
        const pct = clamp(articleView.scrollTop / maxScroll, 0, 1);
        document.getElementById("readerProgressBar").style.width = `${(pct * 100).toFixed(1)}%`;

        // 阅读器随滚动进度演变的柔和氛围光晕色（余烬暖金 -> 落日橘 -> 星湖紫 -> 破晓暖白）
        const stops = [
          [0.0, [255, 185, 110]],
          [0.34, [245, 165, 105]],
          [0.68, [185, 155, 255]],
          [1.0, [255, 238, 200]]
        ];
        let cA = stops[0];
        let cB = stops[stops.length - 1];
        for (let i = 0; i < stops.length - 1; i++) {
          if (pct >= stops[i][0] && pct <= stops[i + 1][0]) {
            cA = stops[i];
            cB = stops[i + 1];
            break;
          }
        }
        const span = Math.max(0.001, cB[0] - cA[0]);
        const t = (pct - cA[0]) / span;
        const rr = Math.round(lerp(cA[1][0], cB[1][0], t));
        const gg = Math.round(lerp(cA[1][1], cB[1][1], t));
        const bb = Math.round(lerp(cA[1][2], cB[1][2], t));
        articleView.style.setProperty("--reader-glow-rgb", `${rr}, ${gg}, ${bb}`);
      });

      this.bindSculptModal();
    }

    bindSculptModal() {
      const chipsEl = document.getElementById("sculptChips");
      const inputEl = document.getElementById("sculptCustomInput");
      const previewWord = document.getElementById("sculptWordPreview");
      const previewSvg = document.getElementById("sculptConstellationSvg");

      const updatePreview = (word) => {
        const clean = (word || "").trim() || "当下";
        this._pendingSelfWord = clean;
        previewWord.textContent = clean;
        previewSvg.innerHTML = NS.renderConstellationSVG(clean, this.saveData.insights.length, 220, 140);
      };

      chipsEl.innerHTML = NS.STORY_CONFIG.sculptPresets
        .map((p, idx) => `<button type="button" class="sculpt-chip ${idx === 0 ? "active" : ""}" data-word="${p.word}">${p.word}</button>`)
        .join("");

      chipsEl.querySelectorAll(".sculpt-chip").forEach((chip) => {
        chip.addEventListener("click", () => {
          this.sound.playPlate(0);
          chipsEl.querySelectorAll(".sculpt-chip").forEach((c) => c.classList.remove("active"));
          chip.classList.add("active");
          inputEl.value = "";
          updatePreview(chip.dataset.word);
        });
      });

      inputEl.addEventListener("input", () => {
        const val = inputEl.value.trim();
        if (val) {
          chipsEl.querySelectorAll(".sculpt-chip").forEach((c) => c.classList.remove("active"));
          updatePreview(val);
        }
      });

      document.getElementById("confirmSculptBtn").addEventListener("click", () => {
        this.saveData.selfWord = this._pendingSelfWord || "当下";
        NS.SaveManager.save(this.saveData);
        document.getElementById("sculptModal").classList.remove("visible");
        if (typeof this.currentChapter.beginThreeWayMerge === "function") {
          this.currentChapter.beginThreeWayMerge(this);
        } else {
          this.state = "playing";
        }
      });

      this._updateSculptPreview = updatePreview;
    }

    _closeAllModals() {
      if (this.diegetic && typeof this.diegetic.closeChoiceOverlay === "function") {
        this.diegetic.closeChoiceOverlay(true);
      }
      ["sculptModal", "helpModal", "insightsModal"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.classList.remove("visible");
      });
      const curtain = document.getElementById("actCurtain");
      if (curtain) curtain.classList.remove("show");
    }

    _resetSavePreservingPrefs() {
      const prev = this.saveData || {};
      const next = NS.SaveManager.getDefault();
      if (prev.gfxQuality) next.gfxQuality = prev.gfxQuality;
      if (prev.gfxQualityManual) next.gfxQualityManual = prev.gfxQualityManual;
      if (prev.readerTheme) next.readerTheme = prev.readerTheme;
      if (prev.readerFontSize) next.readerFontSize = prev.readerFontSize;
      this.saveData = next;
      const wantCinematic = next.gfxQualityManual
        ? next.gfxQuality !== "light"
        : !this.isTouchDevice && next.gfxQuality !== "light";
      if (this.postFX) {
        this.postFX.setEnabled(wantCinematic);
        if (wantCinematic) this.postFX.resize(this.rawW, this.rawH, this._lastFxMaxDpr);
      }
      this._syncGfxQualityLabel();
      this.applyReaderPrefs();
    }

    _copyTextSafe(text) {
      const fallbackCopy = () => {
        try {
          const ta = document.createElement("textarea");
          ta.value = text;
          ta.setAttribute("readonly", "");
          ta.style.position = "fixed";
          ta.style.top = "-9999px";
          ta.style.left = "-9999px";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          const ok = document.execCommand && document.execCommand("copy");
          document.body.removeChild(ta);
          if (ok) {
            this.showToast("✦ 星湖印记已复制");
          } else {
            this.showToast("当前环境受限，请手动截屏或选中文字留存印记");
          }
        } catch (e) {
          this.showToast("当前环境受限，请手动截屏或选中文字留存印记");
        }
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        navigator.clipboard.writeText(text).then(
          () => this.showToast("✦ 星湖印记已复制"),
          () => fallbackCopy()
        );
      } else {
        fallbackCopy();
      }
    }

    openSculptModal() {
      this.state = "sculpt";
      Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
      const curWord = this.saveData.selfWord || "当下";
      this._updateSculptPreview(curWord);
      const inputEl = document.getElementById("sculptCustomInput");
      if (inputEl) inputEl.value = "";
      document.querySelectorAll("#sculptChips .sculpt-chip").forEach((c) => {
        c.classList.toggle("active", c.dataset.word === curWord);
      });
      document.getElementById("sculptModal").classList.add("visible");
    }

    /* ================= HUD 与状态方法 ================= */
    wakeHUD() {
      this.hudIdleTimer = 0;
      document.getElementById("hud").classList.remove("faded");
    }

    updateHUD() {
      const chCfg = NS.STORY_CONFIG.chapters[this.currentChapterIndex];
      const actCfg = chCfg.acts[this.currentAct];
      document.getElementById("chapterActBadge").textContent = `${chCfg.name} · ${actCfg.shortName}`;
      document.getElementById("shardCount").textContent = `${this.saveData.collectedShards.length} / ${NS.STORY_CONFIG.totalShards}`;
      document.getElementById("insightsBtn").textContent = `旅途拾遗 (${this.saveData.insights.length})`;

      const b1 = document.getElementById("chapterStateBadge");
      const d1 = document.getElementById("chapterStateDot");
      const t1 = document.getElementById("chapterStateText");
      const b2 = document.getElementById("chapterSubBadge");
      const d2 = document.getElementById("chapterSubDot");
      const t2 = document.getElementById("chapterSubText");

      const badges = typeof this.currentChapter.getHudBadges === "function"
        ? this.currentChapter.getHudBadges(this)
        : { primary: null, secondary: null };

      if (badges.primary) {
        b1.style.display = "flex";
        d1.className = `state-dot ${badges.primary.dot || ""}`;
        t1.textContent = badges.primary.text;
      } else {
        b1.style.display = "none";
      }

      if (badges.secondary) {
        b2.style.display = "flex";
        d2.className = `state-dot ${badges.secondary.dot || ""}`;
        t2.textContent = badges.secondary.text;
      } else {
        b2.style.display = "none";
      }
    }

    showToast(text) {
      const el = document.getElementById("toast");
      el.textContent = text;
      el.classList.add("show");
      this.wakeHUD();
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => el.classList.remove("show"), 3100);
    }

    triggerShake(intensity, duration = 0.22) {
      this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
      this.shakeDuration = duration;
      this.shakeTime = duration;
    }

    triggerSlowMo(duration, scale = 0.25) {
      this.slowMoTimer = Math.max(this.slowMoTimer, duration);
      this.slowMoScale = scale;
    }

    triggerSoftRespawn() {
      if (this.respawnAnim.active) return;
      const target = this.activeCheckpoint || this.level.spawn;
      if (this.diegetic) this.diegetic.activeCocoon = null;
      this.cocoonTimeScale = 1.0;
      if (this.camera) this.camera.targetZoom = 1.0;
      this.jumpJustPressed = false;
      if (this.player) this.player.jumpBuffer = 0;
      this.respawnAnim = {
        active: true,
        elapsed: 0,
        duration: 0.36,
        startX: this.player.x,
        startY: this.player.y,
        targetX: target.x,
        targetY: target.y
      };
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.swinging = false;
      this.player.emberRunTimer = 0;
      if (this.camera) {
        this.camera.speedZoomOffset = 0;
        this.camera.lookX = this.player.facing * 44;
      }
      // 墨韵星尘散落：深靛 + 淡金 + 浅青星芒混排
      const burstCols = ["#3e4c78", "#ffe4ad", "#9fd4f2"];
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (0.32 + Math.random() * 0.72) * 3.8 * 60;
        this.particles.push({
          x: this.player.x + (Math.random() - 0.5) * 10,
          y: this.player.y - 18 + (Math.random() - 0.5) * 14,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 24,
          size: 1.9 + Math.random() * 2.2,
          color: burstCols[i % burstCols.length],
          shape: i % 2 === 0 ? "diamond" : "star4",
          angle: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 3.6,
          phase: Math.random() * Math.PI * 2,
          life: 0.42 + Math.random() * 0.22,
          maxLife: 0.64,
          noGravity: true
        });
      }
      this.sound.playRespawn();
    }

    _spawnFootDust(count = 5, spreadVx = 52, upVy = 48, dirBias = 0) {
      const p = this.player;
      if (!p) return;
      const isWet = this.currentChapterIndex === 0 || Boolean(p.onWater);

      if (isWet) {
        const wetPalette = this.currentChapterIndex === 0
          ? ["#d4e6f8", "#9fc6eb"]
          : ["#a8f0ff", "#dfccff"];
        const dropCount = Math.max(2, count);
        for (let i = 0; i < dropCount; i++) {
          const vx = dirBias + (Math.random() - 0.5) * (spreadVx * 1.15);
          const vy = -(34 + Math.random() * Math.max(36, upVy * 1.25));
          this.particles.push({
            x: p.x + (Math.random() - 0.5) * 10,
            y: p.y - 1.5,
            vx,
            vy,
            size: 1.7 + Math.random() * 1.5,
            color: wetPalette[i % wetPalette.length],
            shape: "droplet",
            life: 0.28 + Math.random() * 0.16,
            maxLife: 0.44,
            noGravity: false
          });
        }
        const arcCount = count >= 6 ? 2 : 1;
        for (let i = 0; i < arcCount; i++) {
          const arcDir = i === 0 ? -1 : 1;
          this.particles.push({
            x: p.x + arcDir * (3 + Math.random() * 3),
            y: p.y - 0.5,
            vx: arcDir * (14 + Math.random() * 16),
            vy: -12,
            size: 5.5 + Math.random() * 3.5,
            arcDir,
            color: wetPalette[i % wetPalette.length],
            shape: "splashArc",
            life: 0.24,
            maxLife: 0.24,
            noGravity: true
          });
        }
        return;
      }

      const dryPalette = this.currentChapterIndex === 1
        ? ["#ffd8a2", "#f5b878"]
        : ["#e2d2ff", "#c8b2f8"];
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 10,
          y: p.y - 1.5,
          vx: dirBias + (Math.random() - 0.5) * spreadVx,
          vy: -(12 + Math.random() * Math.max(18, upVy * 0.65)),
          size: 2.2 + Math.random() * 1.8,
          color: dryPalette[i % dryPalette.length],
          shape: "dust",
          life: 0.34 + Math.random() * 0.18,
          maxLife: 0.52,
          noGravity: true
        });
      }
    }

    spawnParticles(x, y, count, color, speed = 4, life = 0.75, noGravity = false) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = (0.28 + Math.random() * 0.72) * speed;
        this.particles.push({
          x,
          y,
          vx: Math.cos(a) * s * 60,
          vy: (Math.sin(a) * s - (noGravity ? 0 : 0.45)) * 60,
          size: 1.8 + Math.random() * 2.8,
          color,
          life,
          maxLife: life,
          noGravity
        });
      }
    }

    startPrologue(mode = "new") {
      this.state = "prologue";
      Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
      this.jumpJustPressed = false;
      document.getElementById("startOverlay").classList.add("hidden");
      document.getElementById("actCurtain").classList.remove("show");
      document.getElementById("hud").classList.remove("visible", "faded");
      document.getElementById("touchControls").classList.remove("active");
      this._chapterTargetZoom = null;
      if (this.diegetic) {
        this.diegetic.clearCaption();
        this.diegetic.clearPendingChoice();
      }
      this.prologue.start(mode);
    }

    preparePrologueOutroStage() {
      this.saveData.prologueSeen = true;
      NS.SaveManager.save(this.saveData, true);
      this.loadStage(0, 0, false, false);
      this.state = "prologue";
      document.getElementById("hud").classList.remove("visible", "faded");
      document.getElementById("touchControls").classList.remove("active");
    }

    finishPrologue(mode) {
      Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
      this.jumpJustPressed = false;
      this.sound.updateAmbient({ prologueScene: null });

      if (mode === "new") {
        this.saveData.prologueSeen = true;
        NS.SaveManager.save(this.saveData, true);
        this.state = "playing";
        document.getElementById("hud").classList.add("visible");
        this.updateHUD();
        this.wakeHUD();
        this.resize();
        this._snapRenderPrev();
        if (this.diegetic && typeof this.diegetic.spawnSkyCaption === "function") {
          this.diegetic.spawnSkyCaption("✦ 暴雨浇透了生锈的白银圣城，玲落进了没有图纸的雨夜。", 7.2, "#ffbd82");
        }
      } else {
        this.returnToTitle();
      }
    }

    _focusGameSurface() {
      try {
        const ae = document.activeElement;
        if (ae && ae !== this.canvas && ae.tagName === "BUTTON" && typeof ae.blur === "function") {
          ae.blur();
        }
        if (this.canvas && typeof this.canvas.focus === "function") {
          this.canvas.focus({ preventScroll: true });
        }
      } catch (e) {}
    }

    startGame() {
      document.getElementById("startOverlay").classList.add("hidden");
      if (this.state !== "curtain") {
        this.state = "playing";
        document.getElementById("hud").classList.add("visible");
        this.wakeHUD();
      }
      this.updateHUD();
      this.resize();
      this._focusGameSurface();
    }

    returnToTitle() {
      this._closeAllModals();
      this.state = "menu";
      this._chapterTargetZoom = null;
      if (this.diegetic) {
        this.diegetic.clearCaption();
        this.diegetic.clearPendingChoice();
      }
      if (this.player) {
        this.player.sitting = false;
        this.player.meditating = false;
        this.player.holdingLetter = false;
        this.player.embracing = false;
        this.player.embraceCalm = false;
        this._updateCompanionOrb(0, true);
      }
      if (this.camera) {
        this.camera.targetZoom = 1;
        this.camera.lookX = 44;
        this.camera.anchorY = undefined;
        this.camera.speedZoomOffset = 0;
        this.camera.focusBiasY = 0;
        this.camera.focusBiasX = 0;
      }
      const openLetterBtn = document.getElementById("openLetterBtn");
      if (openLetterBtn) openLetterBtn.classList.remove("visible");
      document.getElementById("actCurtain").classList.remove("show");
      Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
      document.getElementById("hud").classList.remove("visible");
      document.getElementById("hud").classList.remove("faded");
      document.getElementById("touchControls").classList.remove("active");
      this.refreshTitleScreen();
      this._snapRenderPrev();
      document.getElementById("startOverlay").classList.remove("hidden");
    }

    openInsightsModal() {
      this.wakeHUD();
      // 翻看拾遗时暂停物理，避免手机端阅读期间被暗潮/机关误伤
      if (this.state === "playing") {
        this.state = "insights";
        Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
        this.jumpJustPressed = false;
      }
      const list = document.getElementById("insightsList");
      const subEl = document.querySelector("#insightsModal .modal-sub");
      const isTouch = this.inputMode === "touch";
      if (subEl) {
        subEl.textContent = isTouch
          ? "靠近沿途地标建筑按住「共鸣」并做出回应即可收录"
          : "靠近沿途地标建筑长按 E 共鸣并做出回应即可收录";
      }
      if (this.saveData.insights.length === 0) {
        list.innerHTML = `<p style="color:var(--text-muted);text-align:center;padding:24px 0;">${isTouch ? "靠近标志性建筑按住「共鸣」并做出选择，即可收录旅途拾遗。" : "靠近标志性建筑长按 E 共鸣并做出选择，即可收录旅途拾遗。"}</p>`;
      } else {
        list.innerHTML = this.saveData.insights
          .map(
            (ins) => `
            <div class="insight-item">
              <div class="insight-item-title">${ins.title}</div>
              <div class="insight-item-text">${ins.text}</div>
            </div>`
          )
          .join("");
      }
      document.getElementById("insightsModal").classList.add("visible");
    }

    closeInsightsModal() {
      document.getElementById("insightsModal").classList.remove("visible");
      if (this.state === "insights") this.state = "playing";
    }

    openHelpModal() {
      if (this.state !== "playing") return;
      this.state = "help";
      this.wakeHUD();
      Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
      const chCfg = NS.STORY_CONFIG.chapters[this.currentChapterIndex];
      document.getElementById("helpChapterLabel").textContent = `${chCfg.kicker} · 《${chCfg.name}》`;
      document.getElementById("helpChapterTip").innerHTML = `<strong>本章核心：</strong>${this.getHelpTipText(chCfg)}`;
      document.getElementById("helpModal").classList.add("visible");
    }

    // 触屏设备把「本章核心」里的键位说明映射为屏幕按键名
    getHelpTipText(chCfg) {
      const tip = chCfg.helpTip || "";
      if (this.inputMode !== "touch") return tip;
      const tc = (this.currentChapter && this.currentChapter.touchConfig) || {};
      const mainLabel = tc.skill1 || "主技能";
      const subLabel = tc.skill2 || "副技能";
      const interLabel = tc.interact || "共鸣";
      return tip
        .replace(/F\s*\/\s*Shift\s*\/\s*右键/g, `「${mainLabel}」键`)
        .replace(/Shift\s*\/\s*K\s*\/\s*右键/g, `「${mainLabel}」键`)
        .replace(/F\s*\/\s*J/g, `「${subLabel}」键`)
        .replace(/长按\s*E\s*共鸣/g, "按住「共鸣」")
        .replace(/长按\s*E/g, `按住「${interLabel}」`)
        .replace(/日常按\s*E/g, `点按「${interLabel}」`)
        .replace(/按\s*E/g, `点按「${interLabel}」`)
        .replace(/松手或按空格抛射/g, "松手或点按「跳」抛射")
        .replace(/按空格/g, "点按「跳」");
    }

    closeHelpModal() {
      document.getElementById("helpModal").classList.remove("visible");
      if (this.state === "help") this.state = "playing";
    }

    applyReaderPrefs() {
      const view = document.getElementById("articleView");
      const container = document.getElementById("articleContainer");
      view.classList.remove("theme-night", "theme-paper", "theme-day");
      view.classList.add(this.saveData.readerTheme || "theme-night");
      container.classList.remove("size-sm", "size-md", "size-lg");
      container.classList.add(this.saveData.readerFontSize || "size-md");
      document.querySelectorAll(".theme-switcher .theme-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.theme === (this.saveData.readerTheme || "theme-night"));
      });
      document.querySelectorAll(".font-switcher .theme-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.size === (this.saveData.readerFontSize || "size-md"));
      });
    }

    triggerFinale() {
      if (this.state === "finale") return;
      this.state = "finale";
      this.saveData.completedChapters.ch3 = true;
      this.saveData.completedChapters.epilogue = true;
      this.saveData.completed = true;
      NS.SaveManager.save(this.saveData);
      this.sound.playFinale();

      this.player.sitting = false;
      this.player.meditating = false;
      this.player.holdingLetter = false;
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.facing = 1;
      this.player.swinging = false;
      this.finaleSeatX = this.level.portal ? this.level.portal.x - 106 : this.player.x;
      this.finaleSeatY = this.level.portal ? this.level.portal.y : this.player.y;
      this.finaleClock = 0;
      this.finaleCaptionShown = false;
      this.finaleButtonShown = false;
      this.finaleLetterReceived = false;
      this._finaleRippleClock = 0;
      this.camera.targetZoom = 1.48;
      this.camera.focusBiasX = 28;
      this.camera.focusBiasY = -12;
      this._snapRenderPrev();

      if (this.level.portal) {
        this.spawnParticles(this.level.portal.x, this.level.portal.y - 140, 64, "#f5d28c", 4.2, 2.0, true);
      }
      document.getElementById("hud").classList.remove("visible");
      document.getElementById("touchControls").classList.remove("active");
      const openLetterBtn = document.getElementById("openLetterBtn");
      if (openLetterBtn) openLetterBtn.classList.remove("visible");
    }

    openArticle() {
      this._closeAllModals();
      this.sound.init();
      if (typeof this.sound.playLetterOpen === "function") {
        this.sound.playLetterOpen();
      }
      this.state = "article";
      this._chapterTargetZoom = null;
      if (this.diegetic) {
        this.diegetic.clearCaption();
        this.diegetic.clearPendingChoice();
      }
      if (this._quoteObserver) {
        this._quoteObserver.disconnect();
        this._quoteObserver = null;
      }
      const openLetterBtn = document.getElementById("openLetterBtn");
      if (openLetterBtn) openLetterBtn.classList.remove("visible");
      document.getElementById("startOverlay").classList.add("hidden");
      document.getElementById("hud").classList.remove("visible");
      document.getElementById("touchControls").classList.remove("active");

      const art = NS.STORY_CONFIG.article;
      const total = NS.STORY_CONFIG.totalShards;
      const sc = this.saveData.collectedShards.length;
      const mins = Math.max(1, Math.round(this.saveData.playTimeSec / 60));

      const constellationCardHTML = `
        <div class="constellation-card">
          <svg viewBox="0 0 220 140" class="constellation-svg">
            ${NS.renderConstellationSVG(this.saveData.selfWord, this.saveData.insights.length, 220, 140)}
          </svg>
          <div>
            <div class="constellation-card-kicker">2026 · 星湖留痕印记</div>
            <div class="constellation-card-word">「${this.saveData.selfWord || "当下"}」</div>
            <div class="constellation-card-stats">
              星屑 ${sc} / ${total} · 拾遗 ${this.saveData.insights.length} 条 · 漫游约 ${mins} 分钟
            </div>
          </div>
        </div>
      `;

      const insightsHTML =
        this.saveData.insights.length > 0
          ? `<div class="reader-insights-box">
              <div class="reader-insights-title">✦ 属于你的年度回响</div>
              <div class="reader-insights-sub">你在旅途中留下的每一次驻足与回应，都已夹进这封冬夜来信的扉页。</div>
              ${this.saveData.insights.map((i) => `<div class="reader-insight-line"><strong>${i.title}：</strong>${i.text}</div>`).join("")}
            </div>`
          : "";

      const getDividerSVG = (kind) => {
        if (kind === 1) {
          return `<svg viewBox="0 0 240 32" class="stationery-divider-svg" aria-hidden="true">
            <line x1="10" y1="16" x2="96" y2="16" stroke="currentColor" stroke-opacity="0.22" stroke-width="0.9" />
            <circle cx="120" cy="16" r="4" fill="none" stroke="var(--reader-accent)" stroke-opacity="0.72" stroke-width="1" />
            <circle cx="120" cy="16" r="1.4" fill="var(--reader-accent)" />
            <line x1="144" y1="16" x2="230" y2="16" stroke="currentColor" stroke-opacity="0.22" stroke-width="0.9" />
          </svg>`;
        }
        return `<svg viewBox="0 0 240 32" class="stationery-divider-svg" aria-hidden="true">
          <line x1="10" y1="16" x2="92" y2="16" stroke="currentColor" stroke-opacity="0.22" stroke-width="0.9" />
          <path d="M120 9 L122 14 L127 16 L122 18 L120 23 L118 18 L113 16 L118 14 Z" fill="var(--reader-accent)" fill-opacity="0.68" />
          <line x1="148" y1="16" x2="230" y2="16" stroke="currentColor" stroke-opacity="0.22" stroke-width="0.9" />
        </svg>`;
      };

      const sectionsHTML = art.sections
        .map((sec, idx) => {
          const divider = !sec.heading && idx > 0 ? `<div class="article-divider">${getDividerSVG(idx)}</div>` : "";
          const headingHTML = sec.heading ? `<h2>${sec.heading}</h2>` : "";
          return `${divider}<section class="article-section">${headingHTML}${sec.paragraphs.map((p) => `<p>${p}</p>`).join("")}</section>`;
        })
        .join("");

      const secretHTML =
        sc >= total
          ? `<div class="secret-card"><div class="secret-title">${art.secretPostscript.title}</div><div>${art.secretPostscript.text}</div></div>`
          : `<div class="secret-card locked"><div class="secret-title">✦ 隐藏后记未解锁（星屑 ${sc} / ${total}）</div><div style="color:var(--reader-muted);font-size:13.5px;">集齐三章全部 ${total} 颗星屑解锁。</div></div>`;

      const postmarkWaxHTML = `
        <div class="article-wax-envelope-wrap" id="articleWaxEnvelopeWrap">
          <img src="assets/art/ch4_wax_letter.webp" alt="来自星湖灯塔的火漆来信" class="article-wax-envelope" id="articleWaxEnvelopeImg" />
        </div>
        <div class="stationery-stamp-row">
          <div class="stationery-postmark">POSTMARK · 2026 · 致此刻的你</div>
          <svg class="stationery-wax-seal" viewBox="0 0 48 48" aria-hidden="true">
            <circle cx="24" cy="24" r="20" fill="rgba(196, 86, 82, 0.88)" stroke="rgba(255, 224, 168, 0.65)" stroke-width="1.4" />
            <circle cx="24" cy="24" r="14.5" fill="none" stroke="rgba(255, 238, 198, 0.45)" stroke-width="1" stroke-dasharray="2 2" />
            <path d="M24 12 L26.5 21 L36 24 L26.5 27 L24 36 L21.5 27 L12 24 L21.5 21 Z" fill="#fff2d2" />
          </svg>
        </div>
      `;

      const container = document.getElementById("articleContainer");
      container.innerHTML = `
        <div class="letter-crease crease-1" aria-hidden="true"></div>
        <div class="letter-crease crease-2" aria-hidden="true"></div>
        <header class="article-header">
          ${postmarkWaxHTML}
          <div class="article-meta">${art.meta}</div>
          <h1 class="article-title">${art.title}</h1>
          <p class="article-subtitle">${art.subtitle}</p>
        </header>
        ${constellationCardHTML}
        ${insightsHTML}
        <div class="article-body">
          ${sectionsHTML}
          ${secretHTML}
          <section class="private-note-card" id="privateNoteCard" aria-label="仅自己可见的回信便签"></section>
        </div>
        <footer class="article-footer">
          <button type="button" class="btn-secondary" id="copyStampBtn">复制星湖印记</button>
          <button type="button" class="btn-primary" id="replayAllBtn">返回星湖封面</button>
        </footer>
      `;

      // 手绘火漆信封加载成功时隐藏重复的红色 SVG 火漆印；缺失/离线失败则静默回退
      const envWrap = document.getElementById("articleWaxEnvelopeWrap");
      const envImg = document.getElementById("articleWaxEnvelopeImg");
      const headerEl = container.querySelector(".article-header");
      if (envImg && envWrap && headerEl) {
        const markLoaded = () => {
          if (envImg.naturalWidth > 0) headerEl.classList.add("has-art-envelope");
        };
        const markFallback = () => {
          envWrap.style.display = "none";
          headerEl.classList.remove("has-art-envelope");
        };
        if (envImg.complete) {
          if (envImg.naturalWidth > 0) markLoaded();
          else markFallback();
        } else {
          envImg.addEventListener("load", markLoaded, { once: true });
          envImg.addEventListener("error", markFallback, { once: true });
        }
      }

      document.getElementById("copyStampBtn").addEventListener("click", () => {
        const text = `✦ 《星湖来信 · 划痕与潮汐》 · 2026\n星徽：「${this.saveData.selfWord || "当下"}」· 星屑 ${sc}/${total} · 拾遗 ${this.saveData.insights.length} 条`;
        this._copyTextSafe(text);
      });
      document.getElementById("replayAllBtn").addEventListener("click", () => {
        if (this._quoteObserver) {
          this._quoteObserver.disconnect();
          this._quoteObserver = null;
        }
        document.getElementById("articleView").classList.remove("visible");
        this.returnToTitle();
      });

      this.renderPrivateNoteSection(false);

      const view = document.getElementById("articleView");
      view.style.setProperty("--reader-glow-rgb", "255, 185, 110");
      view.classList.add("visible");
      view.scrollTop = 0;
      document.getElementById("readerProgressBar").style.width = "0%";

      // 注入轻量浮金微尘层（仅创建一次，pointer-events: none）
      if (!document.getElementById("readerGoldDust")) {
        const dust = document.createElement("div");
        dust.id = "readerGoldDust";
        dust.setAttribute("aria-hidden", "true");
        for (let i = 0; i < 18; i++) {
          const sp = document.createElement("span");
          sp.className = "gold-dust-dot";
          sp.style.left = `${(i * 5.8 + 3) % 96}%`;
          sp.style.top = `${(i * 11.3 + 6) % 92}%`;
          sp.style.animationDelay = `${(i * 0.45).toFixed(2)}s`;
          sp.style.animationDuration = `${(6 + (i % 5) * 1.4).toFixed(1)}s`;
          dust.appendChild(sp);
        }
        view.appendChild(dust);
      }

      // 金句滚动微光显影（每次打开阅读器前已在上方 disconnect 旧实例）
      if (typeof IntersectionObserver !== "undefined") {
        this._quoteObserver = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (entry.isIntersecting) {
                entry.target.classList.add("quote-shimmer");
              }
            });
          },
          { root: view, threshold: 0.35 }
        );
        container.querySelectorAll(".article-body strong").forEach((el) => {
          this._quoteObserver.observe(el);
        });
      }
    }

    renderPrivateNoteSection(forceEdit = false) {
      const card = document.getElementById("privateNoteCard");
      if (!card) return;
      const saved = NS.SaveManager.loadPrivateNote();
      const escHtml = (str) =>
        String(str || "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");

      const formatSealDate = (iso) => {
        if (!iso) return "灯塔下";
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return "灯塔下";
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `封存于 ${y}.${m}.${day} · 灯塔下`;
      };

      const headerHTML = `
        <div class="private-note-title">✦ 回信便签 · 给此刻的自己</div>
        <div class="private-note-privacy">🔒 夹在信笺尾页 · 仅保存在当前设备本地浏览器，不上传任何服务器，只有你自己可见。</div>
      `;

      if (saved && saved.text && !forceEdit) {
        card.innerHTML = `
          ${headerHTML}
          <div class="private-note-letter">
            <div class="private-note-body">${escHtml(saved.text)}</div>
            <div class="private-note-meta-row">
              <span class="private-note-date">${formatSealDate(saved.updatedAt)}</span>
              <div class="private-note-actions">
                <button type="button" class="note-link-btn" id="editPrivateNoteBtn">重新编辑</button>
                <button type="button" class="note-link-btn danger" id="clearPrivateNoteBtn">清除</button>
              </div>
            </div>
          </div>
        `;
        document.getElementById("editPrivateNoteBtn").addEventListener("click", () => {
          this.renderPrivateNoteSection(true);
        });
        document.getElementById("clearPrivateNoteBtn").addEventListener("click", () => {
          NS.SaveManager.clearPrivateNote();
          this.renderPrivateNoteSection(true);
          this.showToast("已清除本地私密留言");
        });
      } else {
        card.innerHTML = `
          ${headerHTML}
          <textarea
            id="privateNoteInput"
            class="private-note-input"
            rows="4"
            placeholder="写下此刻想对自己说的话——不必宏大，也不必向谁交代……"
          >${escHtml(saved ? saved.text : "")}</textarea>
          <div class="private-note-edit-bar">
            ${saved && saved.text ? `<button type="button" class="note-link-btn" id="cancelPrivateNoteBtn">取消</button>` : `<span></span>`}
            <button type="button" class="btn-primary private-note-save-btn" id="savePrivateNoteBtn">封存此刻</button>
          </div>
        `;
        const textarea = document.getElementById("privateNoteInput");
        const autoGrow = () => {
          textarea.style.height = "auto";
          textarea.style.height = `${Math.max(106, textarea.scrollHeight)}px`;
        };
        textarea.addEventListener("input", autoGrow);
        autoGrow();

        const cancelBtn = document.getElementById("cancelPrivateNoteBtn");
        if (cancelBtn) {
          cancelBtn.addEventListener("click", () => this.renderPrivateNoteSection(false));
        }
        document.getElementById("savePrivateNoteBtn").addEventListener("click", () => {
          const val = textarea.value.trim();
          if (!val) {
            this.showToast("写下一句话后再封存吧");
            textarea.focus();
            return;
          }
          NS.SaveManager.savePrivateNote(val);
          this.renderPrivateNoteSection(false);
          this.showToast("✦ 已为你封存此刻的话语");
        });
      }
    }

    _updateCompanionOrb(rawDt, snap = false) {
      const p = this.player;
      if (!p) return;
      const t = this.actClock || 0;
      const baseH = p.sitting ? 34 : 44;
      let tx = p.x - (p.facing || 1) * 22 + Math.cos(t * 1.9) * 4.5;
      let ty = p.y - baseH + Math.sin(t * 2.8) * 5.0;
      // 跨章留痕 #2：第三章中进入未收集星屑 360px 内时，肩旁迷你光灵朝星屑方向偏飞示意并轻鸣
      let guiding = false;
      if (
        !snap &&
        this.state === "playing" &&
        this.currentChapterIndex === 2 &&
        this.saveData.completedChapters.ch2 &&
        this.level &&
        Array.isArray(this.level.shards)
      ) {
        let nearest = null;
        let bestD = 360;
        for (let i = 0; i < this.level.shards.length; i++) {
          const s = this.level.shards[i];
          if (this.saveData.collectedShards.includes(s.id)) continue;
          const d = Math.hypot(s.x - p.x, s.y - (p.y - 20));
          if (d < bestD) {
            bestD = d;
            nearest = s;
          }
        }
        if (nearest) {
          guiding = true;
          const dx = nearest.x - p.x;
          const dy = nearest.y - (p.y - 20);
          const len = Math.hypot(dx, dy) || 1;
          tx = p.x + (dx / len) * 44;
          ty = p.y - 32 + (dy / len) * 44;
          this._shardGuidePingTimer = (this._shardGuidePingTimer || 0) - rawDt;
          if (this._shardGuidePingTimer <= 0) {
            this._shardGuidePingTimer = 1.8;
            this.ripples.push({ x: p.companionX, y: p.companionY, r: 6, alpha: 0.72, color: "#ffe29e", lineWidth: 1.8 });
            if (this.sound && typeof this.sound.playCelesta === "function") {
              this.sound.playCelesta(1174.66, 0.9, 0.018, null, false);
            }
          }
        }
      }
      p.companionGuiding = guiding;
      if (
        snap ||
        !Number.isFinite(p.companionX) ||
        !Number.isFinite(p.companionY) ||
        Math.hypot(tx - p.companionX, ty - p.companionY) > 220
      ) {
        p.companionX = tx;
        p.companionY = ty;
        return;
      }
      const k = Math.min(1, Math.max(0.01, rawDt) * 5.2);
      p.companionX = lerp(p.companionX, tx, k);
      p.companionY = lerp(p.companionY, ty, k);
    }

    /* ================= 60Hz 定步长主更新 ================= */
    step(rawDt) {
      // 每帧校准竖屏门帘与触控按键显隐（仅在状态变化时触碰 DOM），竖屏锁定时冻结物理与计时
      this._syncRotateGate();
      this._syncTouchUi();
      if (this.rotateLocked) return;
      this._snapRenderPrev();

      if (this.state === "prologue") {
        this.prologue.update(rawDt);
        return;
      }

      // 震屏衰减
      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - rawDt);

      // 50ms 顿帧冻结（物理停顿，画面保留震屏与高亮）
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
        return;
      }

      // 慢动作 / 破茧 0.2x 子弹时间
      if (this.slowMoTimer > 0) {
        this.slowMoTimer = Math.max(0, this.slowMoTimer - rawDt);
        if (this.slowMoTimer <= 0) this.slowMoScale = 1;
      }
      const effScale = this.state === "finale" ? 0.35 : Math.min(this.slowMoScale, this.cocoonTimeScale);
      const dt = rawDt * effScale;
      const fxDt = this.state === "finale" ? rawDt * 0.35 : rawDt;
      this.actClock += dt;

      if (this.stepCooldown > 0) this.stepCooldown = Math.max(0, this.stepCooldown - dt);
      if (this.bumpCooldown > 0) this.bumpCooldown = Math.max(0, this.bumpCooldown - rawDt);
      if (this._skidDustCooldown > 0) this._skidDustCooldown = Math.max(0, this._skidDustCooldown - rawDt);

      // 通用涟漪（支持扩散与破茧收缩）
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        if (rp.shrink) {
          rp.r -= fxDt * 220;
          rp.alpha -= fxDt * 1.6;
          if (rp.r <= 12 || rp.alpha <= 0) this.ripples.splice(i, 1);
        } else {
          rp.r += fxDt * 1080;
          rp.alpha -= fxDt * 1.4;
          if (rp.alpha <= 0) this.ripples.splice(i, 1);
        }
      }

      // 通用粒子
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        const pdt = pt.noGravity ? fxDt : dt;
        pt.x += pt.vx * pdt;
        pt.y += pt.vy * pdt;
        if (!pt.noGravity) pt.vy += 90 * dt;
        if (pt.spin) pt.angle = (pt.angle || 0) + pt.spin * pdt;
        pt.life -= pdt;
        if (pt.life <= 0) this.particles.splice(i, 1);
      }

      // 场景内交互系统更新
      const chargeBoost = this.diegetic.update(rawDt, dt);

      // 镜头动态缩放平滑过渡 + 角色心境光晕褪色（独立 speedZoomOffset 不抢占剧情镜头）
      if (this.state !== "playing") {
        this.camera.speedZoomOffset = lerp(this.camera.speedZoomOffset || 0, 0, Math.min(1, rawDt * 6));
      }
      const effectiveTargetZoom = (this.camera.targetZoom || 1) + (this.camera.speedZoomOffset || 0);
      this.camera.zoom = lerp(this.camera.zoom, effectiveTargetZoom, Math.min(1, rawDt * 6.5));
      if (this.player.traitFlash > 0) {
        this.player.traitFlash = Math.max(0, this.player.traitFlash - rawDt * 0.45);
      }

      // 0.36s 墨韵星尘重生演出
      if (this.respawnAnim.active) {
        const ra = this.respawnAnim;
        ra.elapsed += rawDt;
        const t = clamp(ra.elapsed / ra.duration, 0, 1);
        const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        const arcY = -Math.sin(t * Math.PI) * 32;
        this.player.x = lerp(ra.startX, ra.targetX, ease);
        this.player.y = lerp(ra.startY, ra.targetY, ease) + arcY;

        // 沿途播撒淡金 / 靛蓝星尘尾迹
        const trailCols = ["#ffe4ad", "#9fd4f2", "#5a6da6"];
        const moteCount = Math.random() < 0.55 ? 2 : 1;
        for (let i = 0; i < moteCount; i++) {
          this.particles.push({
            x: this.player.x + (Math.random() - 0.5) * 12,
            y: this.player.y - 18 + (Math.random() - 0.5) * 16,
            vx: (Math.random() - 0.5) * 24,
            vy: -12 - Math.random() * 20,
            size: 1.5 + Math.random() * 1.4,
            color: trailCols[(i + Math.floor(ra.elapsed * 30)) % trailCols.length],
            shape: i === 0 ? "star4" : "diamond",
            angle: Math.random() * Math.PI,
            spin: (Math.random() - 0.5) * 2.4,
            phase: Math.random() * Math.PI * 2,
            life: 0.32,
            maxLife: 0.32,
            noGravity: true
          });
        }

        // 平滑引导相机向重生点靠拢，消除落地瞬跳
        if (this.camera && this.level) {
          const minX = this.level.camMinX !== undefined ? this.level.camMinX : -120;
          const maxX = Math.max(minX, this.level.worldWidth - this.width + 120);
          const tx = clamp(ra.targetX + (this.camera.lookX || 0) - this.width * 0.38, minX, maxX);
          let ty = ra.targetY + (this.camera.focusBiasY || 0) - this.height * 0.56;
          if (this.level.camMaxY !== undefined) ty = Math.min(this.level.camMaxY, ty);
          if (this.level.camMinY !== undefined) ty = Math.max(this.level.camMinY, ty);
          this.camera.x = lerp(this.camera.x, tx, Math.min(1, rawDt * 8.5));
          this.camera.y = lerp(this.camera.y, ty, Math.min(1, rawDt * 8.5));
        }

        if (t >= 1) {
          ra.active = false;
          this.player.x = ra.targetX;
          this.player.y = ra.targetY;
          this.player.vx = 0;
          this.player.vy = 0;
          this.jumpJustPressed = false;
          this.player.jumpBuffer = 0;
          this.player.grounded = false;
          this.player.scaleX = 0.88;
          this.player.scaleY = 1.14;
          if (this.player.scarf) {
            for (let i = 0; i < this.player.scarf.length; i++) {
              this.player.scarf[i].x = this.player.x;
              this.player.scarf[i].y = this.player.y - 28;
            }
          }
          if (this.camera) {
            this.camera.anchorY = this.player.y;
          }
          if (typeof this.currentChapter.onRespawn === "function") {
            this.currentChapter.onRespawn(this);
          }
          this._updateCompanionOrb(rawDt, true);
          this._snapRenderPrev();
          this.spawnParticles(this.player.x, this.player.y - 18, 16, "#ffe4ad", 3.0, 0.48, true);
          this.spawnParticles(this.player.x, this.player.y - 18, 8, "#9fd4f2", 2.2, 0.42, true);
        }
        return;
      }

      // 第三章幕三山顶「拥抱过去的自己」4.6s 慢动作和解演出
      if (this.state === "embrace") {
        if (typeof this.currentChapter.updateEmbrace === "function") {
          this.currentChapter.updateEmbrace(this, rawDt);
        }
        if (this.player && this.level) {
          const minX = this.level.camMinX !== undefined ? this.level.camMinX : -120;
          const maxX = Math.max(minX, this.level.worldWidth - this.width + 120);
          const targetCamX = clamp(this.player.x + (this.camera.focusBiasX || 0) - this.width * 0.5, minX, maxX);
          let targetCamY = this.player.y + (this.camera.focusBiasY || 0) - this.height * 0.54;
          if (this.level.camMaxY !== undefined) targetCamY = Math.min(this.level.camMaxY, targetCamY);
          if (this.level.camMinY !== undefined) targetCamY = Math.max(this.level.camMinY, targetCamY);
          this.camera.x = lerp(this.camera.x, targetCamX, Math.min(1, rawDt * 4.2));
          this.camera.y = lerp(this.camera.y, targetCamY, Math.min(1, rawDt * 4.2));
        }
        this.sound.updateAmbient({
          chapterIndex: this.currentChapterIndex,
          actIndex: this.currentAct,
          worldBlend: this.worldBlend,
          harmony: true,
          chargeBoost: 0.4,
          windIntensity: 0.12,
          tideIntensity: 0,
          inEmbrace: true,
          inMenu: false,
          playing: true,
          readerDim: true
        });
        this._updateCompanionOrb(rawDt, false);
        return;
      }

      // 第三章/终章合并演出态（平滑聚焦居中）
      if (this.state === "merging") {
        if (typeof this.currentChapter.updateMerging === "function") {
          this.currentChapter.updateMerging(this, rawDt);
        }
        if (this.player && this.level) {
          const minX = this.level.camMinX !== undefined ? this.level.camMinX : -120;
          const maxX = Math.max(minX, this.level.worldWidth - this.width + 120);
          const targetCamX = clamp(this.player.x + (this.camera.focusBiasX || 0) - this.width * 0.5, minX, maxX);
          let targetCamY = this.player.y + (this.camera.focusBiasY || 0) - this.height * 0.54;
          if (this.level.camMaxY !== undefined) targetCamY = Math.min(this.level.camMaxY, targetCamY);
          if (this.level.camMinY !== undefined) targetCamY = Math.max(this.level.camMinY, targetCamY);
          this.camera.x = lerp(this.camera.x, targetCamX, Math.min(1, rawDt * 4.5));
          this.camera.y = lerp(this.camera.y, targetCamY, Math.min(1, rawDt * 4.5));
        }
        this._updateCompanionOrb(rawDt, false);
        return;
      }

      // 终章灯塔「未来交接信件 + 打坐慢动作特写」三段式演出 / 活夜空阅读器
      if (this.state === "finale" || this.state === "article") {
        const p = this.player;
        const simDt = this.state === "finale" ? rawDt * 0.35 : rawDt * 0.7;
        const portal = this.level && this.level.portal;

        if (this.state === "finale") {
          this.finaleClock += rawDt;

          // 0.0~1.6s 交接特写：火漆信弧线落入主角怀中
          if (this.finaleClock >= 1.48 && !this.finaleLetterReceived) {
            this.finaleLetterReceived = true;
            if (p) p.holdingLetter = true;
            this.sound.playCollect();
            if (p) {
              this.ripples.push({ x: p.x, y: p.y - 18, r: 10, alpha: 0.95, color: "#ffe6a6", lineWidth: 3 });
              this.spawnParticles(p.x, p.y - 18, 28, "#ffe6a6", 4.4, 1.4, true);
            }
          }

          // 1.6~2.8s 未来的自己化作上升星尘归入星图，主角安静盘膝打坐怀抱信件
          if (this.finaleClock >= 1.6 && p && !p.sitting) {
            p.sitting = true;
            p.meditating = true;
          }
          if (this.finaleClock >= 1.6 && this.finaleClock < 2.9 && portal && Math.random() < 0.72) {
            this.particles.push({
              x: portal.x - 54 + (Math.random() - 0.5) * 18,
              y: portal.y - 10 - Math.random() * 28,
              vx: (Math.random() - 0.5) * 18,
              vy: -62 - Math.random() * 58,
              size: 1.8 + Math.random() * 2.2,
              color: Math.random() > 0.35 ? "#fff4cf" : "#c69dff",
              life: 1.3,
              maxLife: 1.3,
              noGravity: true
            });
          }

          // 慢动作金色湖面涟漪
          this._finaleRippleClock += rawDt;
          if (this._finaleRippleClock >= 0.9 && this.currentChapter.waterRipples && p) {
            this._finaleRippleClock = 0;
            this.currentChapter.waterRipples.push({
              x: p.x,
              rx: 8,
              alpha: 0.85,
              color: "rgba(245, 210, 140, 0.78)"
            });
          }

          if (this.finaleClock < 2.8) {
            this.camera.targetZoom = 1.48;
            this.camera.focusBiasX = 28;
            this.camera.focusBiasY = -12;
          } else {
            this.camera.targetZoom = 0.92;
            this.camera.focusBiasX = 0;
            this.camera.focusBiasY = -65;
          }

          if (this.finaleClock >= 2.8 && !this.finaleCaptionShown) {
            this.finaleCaptionShown = true;
            this.diegetic.spawnSkyCaption("风停了。潮水已退，此刻归你。", 6.5, "#ffe8b8");
          }
          if (this.finaleClock >= 3.6 && !this.finaleButtonShown) {
            this.finaleButtonShown = true;
            const openLetterBtn = document.getElementById("openLetterBtn");
            if (openLetterBtn) openLetterBtn.classList.add("visible");
          }
        }
        if (p) {
          p.x = lerp(p.x, this.finaleSeatX !== undefined ? this.finaleSeatX : p.x, Math.min(1, rawDt * 4.5));
          p.y = lerp(p.y, this.finaleSeatY !== undefined ? this.finaleSeatY : p.y, Math.min(1, rawDt * 6));
          if (p.scarf && p.scarf.length > 0) {
            p.scarf[0].x = p.x - p.facing * 4;
            p.scarf[0].y = p.y - (p.sitting ? 18 : 28);
            for (let i = 1; i < p.scarf.length; i++) {
              const prev = p.scarf[i - 1];
              const curr = p.scarf[i];
              curr.x = lerp(curr.x, prev.x - p.facing * 5.2, Math.min(1, simDt * 12));
              curr.y = lerp(curr.y, prev.y + 0.6 + Math.sin(this.actClock * 2.2 + i) * 1.6, Math.min(1, simDt * 12));
            }
          }
          this._updateCompanionOrb(rawDt, false);
        }
        if (p && this.level) {
          const minX = this.level.camMinX !== undefined ? this.level.camMinX : -120;
          const maxX = Math.max(minX, this.level.worldWidth - this.width + 120);
          const isClose = this.state === "finale" && this.finaleClock < 2.8;
          const targetCamX = clamp(
            isClose ? p.x + 28 - this.width * 0.5 : p.x + 56 - this.width * 0.46,
            minX,
            maxX
          );
          let targetCamY = isClose
            ? p.y - 18 - this.height * 0.54
            : p.y + (this.camera.focusBiasY || 0) - this.height * 0.56;
          if (this.level.camMaxY !== undefined) targetCamY = Math.min(this.level.camMaxY, targetCamY);
          if (this.level.camMinY !== undefined) targetCamY = Math.max(this.level.camMinY, targetCamY);
          this.camera.x = lerp(this.camera.x, targetCamX, Math.min(1, rawDt * (isClose ? 3.8 : 2.2)));
          this.camera.y = lerp(this.camera.y, targetCamY, Math.min(1, rawDt * (isClose ? 3.8 : 2.2)));
        }
        if (typeof this.currentChapter.updateAmbientVisuals === "function") {
          this.currentChapter.updateAmbientVisuals(this, simDt);
        }
        this.sound.updateAmbient({
          chapterIndex: this.currentChapterIndex,
          actIndex: this.currentAct,
          worldBlend: this.worldBlend,
          harmony: true,
          chargeBoost: 0,
          windIntensity: 0.08,
          tideIntensity: 0,
          inMenu: false,
          playing: true,
          readerDim: true
        });
        return;
      }

      // 序幕故事卡 / 二选一停顿：保持柔和星空氛围与音景，暂停物理与暗潮
      if (this.state === "curtain" || this.state === "choice") {
        if (typeof this.currentChapter.updateAmbientVisuals === "function") {
          this.currentChapter.updateAmbientVisuals(this, rawDt);
        }
        this.sound.updateAmbient({
          chapterIndex: this.currentChapterIndex,
          actIndex: this.currentAct,
          worldBlend: this.worldBlend,
          harmony: Boolean(this.saveData.unlockedSkills.harmony),
          chargeBoost: 0,
          windIntensity: 0.05,
          tideIntensity: 0,
          inMenu: false,
          playing: true,
          readerDim: true
        });
        return;
      }

      if (this.state !== "playing") {
        this.sound.updateAmbient({
          prologueScene: null,
          chapterIndex: this.currentChapterIndex,
          actIndex: this.currentAct,
          worldBlend: this.worldBlend,
          chargeBoost: 0,
          windIntensity: 0,
          tideIntensity: 0,
          inMenu: this.state === "menu",
          playing: false
        });
        return;
      }

      this.saveData.playTimeSec += rawDt;

      // HUD 3 秒自动淡隐
      if (!this.hudHovered) {
        this.hudIdleTimer += rawDt;
        if (this.hudIdleTimer >= 3.0) {
          document.getElementById("hud").classList.add("faded");
        }
      }

      // 移动平台更新
      (this.level.platforms || []).forEach((plat) => {
        if (plat.style !== "moving") return;
        const prevX = plat.x;
        const prevY = plat.y;
        const phase = this.actClock * plat.moveSpeed + (plat.movePhase || 0);
        if (plat.moveAxis === "y") plat.y = plat.baseY + Math.sin(phase) * plat.moveAmp;
        else plat.x = plat.baseX + Math.sin(phase) * plat.moveAmp;
        plat._dx = plat.x - prevX;
        plat._dy = plat.y - prevY;
      });

      const p = this.player;
      if (p.grounded && p.standingPlatform && p.standingPlatform.style === "moving") {
        p.x += p.standingPlatform._dx || 0;
        p.y += p.standingPlatform._dy || 0;
      }

      // 插件主更新（可返回物理覆写参数）
      const chResult = (typeof this.currentChapter.update === "function"
        ? this.currentChapter.update(this, dt, rawDt)
        : null) || {};

      // 统一章节镜头通道（破晓拉远 0.86 / 光桥拉阔 0.90），不抢占蓄力/破茧/观赏镜头
      this._chapterTargetZoom = chResult.targetZoom || null;
      if (
        this._chapterTargetZoom &&
        !this.diegetic.chargingNode &&
        !this.diegetic.activeCocoon &&
        !this.diegetic.isWatchingLandmark()
      ) {
        this.camera.targetZoom = this._chapterTargetZoom;
      }

      // 速度联动极微弱动态视野缩放（奔跑/冲刺平滑微拉远至 0.97，停步或演出态回 0）
      const cineCamLocked = Boolean(
        this._chapterTargetZoom ||
        this.diegetic.chargingNode ||
        this.diegetic.activeCocoon ||
        this.diegetic.isWatchingLandmark()
      );
      const targetSpeedOffset = cineCamLocked
        ? 0
        : -clamp((Math.abs(p.vx) - 120) / 360, 0, 1) * 0.03;
      this.camera.speedZoomOffset = lerp(
        this.camera.speedZoomOffset || 0,
        targetSpeedOffset,
        Math.min(1, rawDt * (targetSpeedOffset < (this.camera.speedZoomOffset || 0) ? 2.8 : 4.2))
      );

      p.scaleX = lerp(p.scaleX, 1, Math.min(1, rawDt * 13));
      p.scaleY = lerp(p.scaleY, 1, Math.min(1, rawDt * 13));

      const watchingLandmark = this.diegetic.isWatchingLandmark();
      if (!chResult.overridePhysics) {
        if (p.grounded) p.coyote = 0.13;
        else p.coyote = Math.max(0, p.coyote - dt);

        if (!watchingLandmark && this.jumpJustPressed) p.jumpBuffer = 0.13;
        else p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);

        let speedMult = chResult.speedMult || 1;
        const jumpMult = chResult.jumpMult || 1;

        // 跨章留痕 #1（余烬迅步）：二、三章连续地面奔跑满 1.1s 后柔和提速 +7%（不改 MOVE_SPEED 常量）
        const emberMarkActive =
          (this.currentChapterIndex === 1 || this.currentChapterIndex === 2) &&
          this.saveData.completedChapters.ch1;
        if (emberMarkActive && !watchingLandmark) {
          if (p.grounded && Math.abs(p.vx) > MOVE_SPEED * 0.72 && (this.keys.left || this.keys.right)) {
            p.emberRunTimer = Math.min(2.0, (p.emberRunTimer || 0) + dt);
          } else if (!p.grounded && Math.abs(p.vx) > 200) {
            p.emberRunTimer = Math.max(0, (p.emberRunTimer || 0) - dt * 0.6);
          } else {
            p.emberRunTimer = Math.max(0, (p.emberRunTimer || 0) - dt * 3.5);
          }
          if (p.emberRunTimer >= 1.1) speedMult *= 1.07;
        } else {
          p.emberRunTimer = 0;
        }

        let targetVx = 0;
        if (!watchingLandmark) {
          if (this.keys.left) {
            targetVx = -MOVE_SPEED * speedMult;
            p.facing = -1;
          }
          if (this.keys.right) {
            targetVx = MOVE_SPEED * speedMult;
            p.facing = 1;
          }
        }

        // 水平移动 + 跳跃顶点微滞空 (Apex Hang Time)
        const apexFactor = !p.grounded && Math.abs(p.vy) < 95 ? 0.62 : 1.0;
        p.vy += GRAVITY * apexFactor * dt;

        // 基于加速度的丝滑移动曲线（消除 lerp 顿挫与碎裂感）
        let accelRate;
        if (p.grounded) {
          if (targetVx === 0) accelRate = GROUND_DECEL;
          else if (p.vx !== 0 && Math.sign(targetVx) !== Math.sign(p.vx)) {
            accelRate = GROUND_TURN;
            if (Math.abs(p.vx) > 125 && this._skidDustCooldown <= 0) {
              this._skidDustCooldown = 0.14;
              this._spawnFootDust(4, 34, 36, Math.sign(p.vx) * 44);
            }
          } else accelRate = GROUND_ACCEL;
        } else {
          if (targetVx === 0) accelRate = AIR_DECEL;
          else if (p.vx !== 0 && Math.sign(targetVx) !== Math.sign(p.vx)) accelRate = AIR_TURN;
          else accelRate = AIR_ACCEL;
        }
        p.vx = moveToward(p.vx, targetVx, accelRate * dt);

        if (p.vy > MAX_FALL_VY) {
          p.vy = moveToward(p.vy, MAX_FALL_VY, 3200 * dt);
        }

        // 跳跃
        if (p.jumpBuffer > 0 && p.coyote > 0) {
          p.vy = JUMP_VY * jumpMult;
          p.grounded = false;
          p.standingPlatform = null;
          p.coyote = 0;
          p.jumpBuffer = 0;
          p.scaleX = 0.78;
          p.scaleY = 1.24;
          this.sound.playJump();
          this._spawnFootDust(5, 62, 42, 0);
          if (typeof this.currentChapter.onJump === "function") this.currentChapter.onJump(this);
        }

        // 可变跳高
        if (!this.keys.jump && p.vy < -280) {
          p.vy *= 0.87;
        }
      }

      // 脚步声与踏水/星光留痕粒子
      if (Math.abs(p.vx) > 35 && p.grounded) {
        p.runCycle += dt * 13;
        if (this.stepCooldown <= 0) {
          this.stepCooldown = 0.27;
          this.sound.playStep(p.onWater);
          if (typeof this.currentChapter.onFootstep === "function") {
            this.currentChapter.onFootstep(this, p);
          }
          if (this.saveData.completedChapters.ch3) {
            const starCnt = Math.random() > 0.45 ? 2 : 1;
            for (let si = 0; si < starCnt; si++) {
              const sLife = 0.55 + Math.random() * 0.20;
              this.particles.push({
                x: p.x + (Math.random() - 0.5) * 12,
                y: p.y - 2 - Math.random() * 3,
                vx: (Math.random() - 0.5) * 18,
                vy: -(12 + Math.random() * 14),
                size: 2.3 + Math.random() * 1.2,
                color: Math.random() > 0.42 ? "#e6d4ff" : "#ffe8b8",
                shape: "star4",
                phase: Math.random() * Math.PI * 2,
                life: sLife,
                maxLife: sLife,
                noGravity: true
              });
            }
          }
        }
      }

      // 跨章留痕 #1：过第一章后围巾尾端持续飘散水彩菱形星火（余烬迅步态加密）
      if (this.saveData.completedChapters.ch1) {
        this._emberTick++;
        const emberStride = (p.emberRunTimer || 0) >= 1.1;
        const rate = emberStride ? 2 : Math.abs(p.vx) > 40 ? 4 : 11;
        if (this._emberTick % rate === 0) {
          const tail = p.scarf[p.scarf.length - 1];
          this.particles.push({
            x: tail.x + (Math.random() - 0.5) * 4,
            y: tail.y + (Math.random() - 0.5) * 4,
            vx: (Math.random() - 0.5) * 18,
            vy: -22 - Math.random() * 24,
            size: 1.7 + Math.random() * 1.4,
            color: Math.random() > 0.42 ? "#ffae6b" : "#ffe4b2",
            shape: "diamond",
            angle: (Math.random() - 0.5) * 1.1,
            spin: (Math.random() - 0.5) * 2.4,
            life: 0.52,
            maxLife: 0.52,
            noGravity: true
          });
        }
      }

      // X 轴移动与屏障/闸门碰撞
      p.x += p.vx * dt;
      if (this.level.minX !== undefined) p.x = Math.max(this.level.minX, p.x);
      p.x = Math.min(this.level.worldWidth - 20, p.x);

      if (!chResult.skipSolidBarriers && typeof this.currentChapter.resolveCollisionsX === "function") {
        this.currentChapter.resolveCollisionsX(this, p, dt);
      }

      // Y 轴移动与平台落地
      const prevY = p.y;
      const wasGrounded = p.grounded;
      p.y += p.vy * dt;
      p.grounded = false;
      p.onWater = false;
      p.standingPlatform = null;

      if (!chResult.skipPlatforms) {
        const plats = this.currentChapter.getSolidPlatforms
          ? this.currentChapter.getSolidPlatforms(this)
          : this.level.platforms || [];

        for (let i = 0; i < plats.length; i++) {
          const plat = plats[i];
          if (plat.broken) continue;
          const pad = p.w * 0.48;
          if (p.x + pad > plat.x && p.x - pad < plat.x + plat.w && p.vy >= 0) {
            const tol = plat.style === "moving" ? 16 : 13;
            if (prevY <= plat.y + tol && p.y >= plat.y) {
              const impactVy = Math.max(0, p.vy);
              p.y = plat.y;
              p.vy = 0;
              p.grounded = true;
              p.onWater = plat.style === "water";
              p.standingPlatform = plat;
              if (!wasGrounded) {
                const impact = clamp((impactVy - 160) / 560, 0, 1);
                p.scaleX = lerp(1.09, 1.30, impact);
                p.scaleY = lerp(0.92, 0.72, impact);
                this.sound.playLand(p.onWater, impact);
                this._spawnFootDust(
                  Math.round(lerp(3, 9, impact)),
                  lerp(52, 108, impact),
                  lerp(24, 54, impact),
                  0
                );
                if (typeof this.currentChapter.onLand === "function") {
                  this.currentChapter.onLand(this, plat);
                }
              }
              break;
            }
          }
        }

        // 轻度攀边容错（严格复用 getSolidPlatforms 过滤后的 plats，防第三章误吸虚态晶台）
        if (!p.grounded && !p.swinging && !p.sitting && p.vy >= -120 && p.vy <= 260 && Math.abs(p.vx) > 20) {
          const pad = p.w * 0.48;
          for (let i = 0; i < plats.length; i++) {
            const plat = plats[i];
            if (plat.broken || plat.style === "water") continue;
            if (p.y < plat.y + 1 || p.y > plat.y + 14) continue;
            const nearLeftEdge = p.vx > 20 && p.x + pad >= plat.x - 2 && p.x - pad < plat.x + 10;
            const nearRightEdge = p.vx < -20 && p.x - pad <= plat.x + plat.w + 2 && p.x + pad > plat.x + plat.w - 10;
            if (!nearLeftEdge && !nearRightEdge) continue;
            p.y = plat.y;
            if (nearLeftEdge && p.x < plat.x + 2) p.x = Math.min(plat.x + 2, p.x + 4);
            else if (nearRightEdge && p.x > plat.x + plat.w - 2) p.x = Math.max(plat.x + plat.w - 2, p.x - 4);
            p.vy = 0;
            p.grounded = true;
            p.onWater = false;
            p.standingPlatform = plat;
            p.scaleX = 1.08;
            p.scaleY = 0.92;
            this.sound.playLand(false, 0.15);
            this._spawnFootDust(3, 42, 22, 0);
            if (typeof this.currentChapter.onLand === "function") {
              this.currentChapter.onLand(this, plat);
            }
            break;
          }
        }
      }

      // 纯视觉奔跑微倾平滑插值（零物理介入）
      const targetLean = p.sitting || p.swinging || p.embracing ? 0 : clamp(p.vx / MOVE_SPEED, -1, 1) * 0.09;
      p.runLean = lerp(p.runLean || 0, targetLean, Math.min(1, rawDt * 12));

      // 跌落 / 暗潮重生判定
      const deathY = chResult.deathY !== undefined ? chResult.deathY : (this.level.deathY || 620);
      if (p.y > deathY) {
        this.triggerSoftRespawn();
      }

      // 物理围巾更新（贴合手绘 ling_sheet 脖颈起位；摆荡态沿切向速度反方向弧线曳风）
      p.scarf[0].x = p.x - p.facing * 4;
      p.scarf[0].y = p.y - (p.sitting ? 18 : 28);
      const vLen = Math.hypot(p.vx, p.vy);
      const pullX = (p.swinging && vLen > 30) ? (-p.vx / vLen) * 6.8 : -p.facing * 5.8;
      const pullY = (p.swinging && vLen > 30) ? (-p.vy / vLen) * 6.8 : 0.7;
      for (let i = 1; i < p.scarf.length; i++) {
        const prev = p.scarf[i - 1];
        const curr = p.scarf[i];
        curr.x = lerp(curr.x, prev.x + pullX, 0.34);
        curr.y = lerp(curr.y, prev.y + pullY + Math.sin(this.actClock * 6.5 + i) * 1.4, 0.34);
      }
      this._updateCompanionOrb(rawDt, false);

      // 检查点激活（「未来的自己」化作光流汇入主角，原地留金色星火脚印与世界空间短诗）
      (this.level.checkpoints || []).forEach((cp) => {
        if (cp.active) {
          if (cp.absorbAnim > 0 && cp.absorbAnim < 1) {
            cp.absorbAnim = Math.min(1, cp.absorbAnim + rawDt / 0.65);
          }
          const distToCp = Math.hypot(p.x - cp.x, p.y - cp.y);
          const targetAlpha = distToCp <= 380 ? 1.0 : 0.18;
          cp.textAlpha = lerp(
            cp.textAlpha == null ? 0 : cp.textAlpha,
            targetAlpha,
            Math.min(1, rawDt * (distToCp <= 380 ? 3.2 : 1.6))
          );
          return;
        }
        if (Math.hypot(p.x - cp.x, p.y - cp.y) < 46) {
          cp.active = true;
          cp.absorbAnim = 0.01;
          cp.textAlpha = 0.01;
          this.activeCheckpoint = { x: cp.x, y: cp.y, id: cp.id };
          this.saveData.checkpointId = cp.id;
          this.sound.playCheckpoint();
          const traitCol = (this.saveData.playerTrait && this.saveData.playerTrait.color) || "#8ef0ff";
          this.ripples.push({ x: cp.x, y: cp.y - 16, r: 10, alpha: 0.78, color: traitCol, lineWidth: 2.2 });
          for (let i = 0; i < 16; i++) {
            const sy = cp.y - 6 - Math.random() * 28;
            this.particles.push({
              x: cp.x + (Math.random() - 0.5) * 14,
              y: sy,
              vx: (p.x - cp.x) * 2.2 + (Math.random() - 0.5) * 30,
              vy: (p.y - 20 - sy) * 2.2 - 18,
              size: 1.8 + Math.random() * 2,
              color: i % 2 === 0 ? "#ffe6a6" : traitCol,
              life: 0.58,
              maxLife: 0.58,
              noGravity: true
            });
          }
          NS.SaveManager.save(this.saveData);
          this.wakeHUD();
        }
      });

      // 隐藏星屑收集
      (this.level.shards || []).forEach((s) => {
        if (this.saveData.collectedShards.includes(s.id)) return;
        if (Math.hypot(p.x - s.x, p.y - 20 - s.y) < 34) {
          this.saveData.collectedShards.push(s.id);
          this.sound.playCollect();
          this.spawnParticles(s.x, s.y, 32, "#f5d28c", 5.2, 0.95);
          NS.SaveManager.save(this.saveData);
          this.updateHUD();
          this.showToast(`✦ 拾得一枚星屑（${this.saveData.collectedShards.length} / ${NS.STORY_CONFIG.totalShards}）`);
          if (s.id === "ch2_s3") {
            this.diegetic.spawnSkyCaption("✦ 拾得一枚褪色的旧车票，背面模糊着一句未赴的看海约定", 5.2, "#ffe4ad");
          }
        }
      });

      // 传送门 / 终章灯塔
      const portal = this.level.portal;
      if (portal && (!portal.hiddenUntilReady || portal.ready)) {
        if (portal.type === "lighthouse") {
          if (this.saveData.unlockedSkills.merged && (p.x >= portal.x - 118 || Math.hypot(p.x - portal.x, p.y - portal.y) < 118)) {
            this.triggerFinale();
          }
        } else if (Math.hypot(p.x - portal.x, p.y - portal.y) < 58) {
          this.advanceStage();
        }
      }

      // 插件后置更新（用于 2.2s 影子记录、踏板判定等）
      if (typeof this.currentChapter.postUpdate === "function") {
        this.currentChapter.postUpdate(this, dt, rawDt);
      }

      // 相机平滑追踪（平滑前瞻消除转身硬拽，适配竖屏 / 矮横屏构图与垂直高塔追逐）
      const isPortraitCam = this.rawH > this.rawW;
      const isCompactLandscape = !isPortraitCam && this.rawH < 500;
      const camXRatio = isPortraitCam ? 0.34 : 0.38;
      const camYRatio = isPortraitCam ? 0.44 : (isCompactLandscape ? 0.52 : 0.56);
      const desiredLookX = p.facing * (isPortraitCam ? 36 : 44);
      this.camera.lookX = lerp(
        this.camera.lookX !== undefined ? this.camera.lookX : desiredLookX,
        desiredLookX,
        Math.min(1, rawDt * 4.2)
      );
      const lookX = this.camera.lookX;
      const targetCamX = clamp(
        p.x + lookX + this.camera.focusBiasX - this.width * camXRatio,
        this.level.camMinX !== undefined ? this.level.camMinX : -120,
        Math.max(this.level.camMinX !== undefined ? this.level.camMinX : -120, this.level.worldWidth - this.width + 120)
      );
      let targetCamY;
      if (this.level.verticalCam) {
        this.camera.anchorY = p.y;
        targetCamY = p.y + this.camera.focusBiasY - this.height * camYRatio;
      } else {
        if (this.camera.anchorY === undefined) this.camera.anchorY = p.y;
        if (p.grounded) {
          this.camera.anchorY = lerp(this.camera.anchorY, p.y, Math.min(1, rawDt * 7.2));
        } else {
          if (p.y < this.camera.anchorY - 115) this.camera.anchorY = p.y + 115;
          else if (p.y > this.camera.anchorY + 58) this.camera.anchorY = p.y - 58;
        }
        targetCamY = this.camera.anchorY + this.camera.focusBiasY - this.height * camYRatio;
      }
      if (this.level.camMaxY !== undefined) targetCamY = Math.min(this.level.camMaxY, targetCamY);
      if (this.level.camMinY !== undefined) targetCamY = Math.max(this.level.camMinY, targetCamY);

      this.camera.x = lerp(this.camera.x, targetCamX, Math.min(1, rawDt * 5.6));
      this.camera.y = lerp(this.camera.y, targetCamY, Math.min(1, rawDt * (this.level.verticalCam ? 6.5 : 4.4)));

      this.sound.updateAmbient({
        chapterIndex: this.currentChapterIndex,
        actIndex: this.currentAct,
        worldBlend: this.worldBlend,
        harmony: Boolean(this.saveData.unlockedSkills.harmony),
        chargeBoost,
        windIntensity: chResult.windIntensity || 0,
        tideIntensity: chResult.tideIntensity || 0,
        dawnBlend: chResult.dawnBlend || 0,
        coastWarmth: chResult.coastWarmth || 0,
        inEmbrace: false,
        inMenu: false,
        playing: true
      });

      this.jumpJustPressed = false;
    }

    _computePostFXParams() {
      const chIdx = this.currentChapterIndex || 0;
      const zoom = (this.camera && this.camera.zoom) || 1;
      const camY = (this.camera && this.camera.y) || 0;
      const h = Math.max(1, this.height || 1);
      const mapWorldWaterY = (worldY) => {
        if (typeof worldY !== "number") return 1.2;
        const screenY = ((worldY - camY) - h * 0.5) * zoom + h * 0.5;
        return clamp(screenY / h, 0.0, 1.0);
      };

      if (this.state === "menu") {
        const hasCoverBg = Boolean(
          NS.AssetLoader && typeof NS.AssetLoader.getImage === "function" && NS.AssetLoader.getImage("cover_bg")
        );
        if (hasCoverBg) {
          const s = Math.max(this.width / 1920, this.height / 1080) * 1.015;
          const dx = (this.width - 1920 * s) * 0.5;
          const dy = (this.height - 1080 * s) * 0.5;
          const rockX = dx + 1920 * s * 0.215;
          const rockY = dy + 1080 * s * 0.885;
          const rockVisible = rockX >= -36 && rockX <= this.width + 36 && rockY <= this.height + 20;
          const coverWaterY = clamp((dy + 1080 * s * 0.682) / h, 0.0, 1.0);
          return {
            uWaterY: coverWaterY,
            waterStrength: 0.48,
            waterSafeLeft: rockVisible ? 0.38 : 0.0,
            bloomIntensity: 0.44,
            bloomThreshold: 0.83,
            bloomTint: [1.0, 0.96, 0.90],
            vignetteStrength: 0.32
          };
        }
        return {
          uWaterY: 0.76,
          waterStrength: 0.85,
          bloomIntensity: 0.52,
          bloomThreshold: 0.80,
          bloomTint: [1.0, 0.96, 0.90],
          vignetteStrength: 0.34
        };
      }
      if (this.state === "prologue") {
        const titan = this.prologue && this.prologue.scene === 3;
        return {
          uWaterY: 1.2,
          waterStrength: 0.0,
          bloomIntensity: titan ? 0.48 : 0.42,
          bloomThreshold: 0.84,
          bloomTint: titan ? [0.90, 0.95, 1.0] : [1.0, 0.95, 0.86],
          vignetteStrength: 0.36
        };
      }
      if (chIdx === 0) {
        const dawn = (this.currentChapter && this.currentChapter.dawnBlend) || 0;
        return {
          uWaterY: 1.2,
          waterStrength: 0.0,
          bloomIntensity: lerp(0.36, 0.56, dawn),
          bloomThreshold: lerp(0.84, 0.79, dawn),
          bloomTint: [lerp(0.92, 1.0, dawn), lerp(0.94, 0.95, dawn), lerp(1.0, 0.84, dawn)],
          vignetteStrength: 0.40
        };
      }
      if (chIdx === 1) {
        const seaY = this.level && this.level.seaY;
        return {
          uWaterY: mapWorldWaterY(seaY),
          waterStrength: 0.95,
          bloomIntensity: 0.48,
          bloomThreshold: 0.82,
          bloomTint: [1.0, 0.93, 0.82],
          vignetteStrength: 0.32
        };
      }
      if (chIdx === 2) {
        const lakeY = this.level && this.level.lakeY;
        return {
          uWaterY: mapWorldWaterY(lakeY),
          waterStrength: 1.0,
          bloomIntensity: 0.54,
          bloomThreshold: 0.80,
          bloomTint: [0.94, 0.90, 1.0],
          vignetteStrength: 0.34
        };
      }
      const lakeY = this.level && this.level.lakeY;
      return {
        uWaterY: mapWorldWaterY(lakeY),
        waterStrength: 0.78,
        bloomIntensity: 0.48,
        bloomThreshold: 0.82,
        bloomTint: [1.0, 0.95, 0.86],
        vignetteStrength: 0.30
      };
    }

    draw(time, alpha = 1) {
      if (this.state === "prologue") {
        if (this.prologue.phase === "outro" && this.prologue.mode === "new") {
          this.renderer.draw(this.ctx, time);
        }
        this.prologue.draw(this.ctx, time);
        this.renderer.drawPaperGrain(this.ctx, this.width, this.height);
        if (this.postFX && this.postFX.isActive()) {
          this.postFX.render(time, this._computePostFXParams());
        }
        return;
      }

      const canInterp =
        this.player &&
        this.camera &&
        this.hitstopTimer <= 0 &&
        !this.rotateLocked &&
        ["playing", "embrace", "merging", "finale", "article"].includes(this.state);

      if (!canInterp) {
        this.renderer.draw(this.ctx, time);
        if (this.postFX && this.postFX.isActive()) {
          this.postFX.render(time, this._computePostFXParams());
        }
        return;
      }

      const t = clamp(alpha, 0, 1);
      const p = this.player;
      const c = this.camera;
      const savedPX = p.x;
      const savedPY = p.y;
      const savedCX = c.x;
      const savedCY = c.y;
      const savedCZ = c.zoom;
      const ix = lerp(p.prevX !== undefined ? p.prevX : savedPX, savedPX, t);
      const iy = lerp(p.prevY !== undefined ? p.prevY : savedPY, savedPY, t);
      const dx = ix - savedPX;
      const dy = iy - savedPY;
      const scarf = p.scarf;

      p.x = ix;
      p.y = iy;
      if (Array.isArray(scarf)) {
        for (let i = 0; i < scarf.length; i++) {
          scarf[i].x += dx;
          scarf[i].y += dy;
        }
      }
      c.x = lerp(c.prevX !== undefined ? c.prevX : savedCX, savedCX, t);
      c.y = lerp(c.prevY !== undefined ? c.prevY : savedCY, savedCY, t);
      c.zoom = lerp(c.prevZoom !== undefined ? c.prevZoom : savedCZ, savedCZ, t);

      try {
        this.renderer.draw(this.ctx, time);
        if (this.postFX && this.postFX.isActive()) {
          this.postFX.render(time, this._computePostFXParams());
        }
      } finally {
        p.x = savedPX;
        p.y = savedPY;
        if (Array.isArray(scarf)) {
          for (let i = 0; i < scarf.length; i++) {
            scarf[i].x -= dx;
            scarf[i].y -= dy;
          }
        }
        c.x = savedCX;
        c.y = savedCY;
        c.zoom = savedCZ;
      }
    }
  }

  /* ================= 启动定步长主循环 ================= */
  window.addEventListener("DOMContentLoaded", () => {
    const game = new TrilogyGame();
    window.__trilogyGame = game;

    let last = performance.now();
    let accumulator = 0;
    let lastLoopErrAt = 0;

    function loop(now) {
      requestAnimationFrame(loop);
      try {
        const frameDt = Math.min((now - last) / 1000, 0.05);
        last = now;
        accumulator += frameDt;
        while (accumulator >= FIXED_DT) {
          game.step(FIXED_DT);
          accumulator -= FIXED_DT;
        }
        const alpha = clamp(accumulator / FIXED_DT, 0, 1);
        game.draw(now, alpha);
      } catch (err) {
        if (now - lastLoopErrAt > 2000) {
          lastLoopErrAt = now;
          console.error("[TrilogyGame loop error]", err);
        }
      }
    }
    requestAnimationFrame(loop);
  });
})(window.MirrorStarlake);
