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
      if (NS.AssetLoader && typeof NS.AssetLoader.init === "function") NS.AssetLoader.init();
      this.postFX = NS.WebGLPostFX
        ? new NS.WebGLPostFX(this.canvas, document.getElementById("fxCanvas"))
        : null;
      if (this.postFX) {
        this.postFX.setEnabled(this.saveData.gfxQuality !== "light");
      }

      this.width = window.innerWidth;
      this.height = window.innerHeight;
      this.viewScale = 1.0;
      this.rawW = window.innerWidth;
      this.rawH = window.innerHeight;
      // 真实触控能力（不含“窄窗口桌面”）：以指针是否 coarse 为主，避免桌面 Chrome 误判
      this.isTouchDevice =
        (typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) ||
        ("ontouchstart" in window && navigator.maxTouchPoints > 0);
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
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);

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
        companionX: spawnX - 22,
        companionY: spawnY - 44,
        scarf: Array.from({ length: 7 }, () => ({ x: spawnX, y: spawnY - 28 }))
      };

      this.camera = {
        x: Math.max(-120, spawnX - this.width * 0.34),
        y: spawnY - this.height * 0.56,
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
      const demoBtn = document.getElementById("demoUnlockBtn");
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

      demoBtn.textContent = s.demoUnlockAll ? "✓ 全章试玩已开" : "试玩全章";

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
          const chUnlocked = s.demoUnlockAll || cIdx <= s.maxUnlockedChapter;
          const isDone = Boolean(m[ch.id]);
          const maxAct = s.demoUnlockAll ? ch.acts.length - 1 : cIdx < s.maxUnlockedChapter ? ch.acts.length - 1 : s.maxUnlockedActs[cIdx] || 0;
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

    resize() {
      const rawW = window.innerWidth;
      const rawH = window.innerHeight;
      const isCompact = rawW < 860 || rawH < 500;
      this.rawW = rawW;
      this.rawH = rawH;
      this.viewScale = isCompact ? clamp(Math.min(rawW / 780, rawH / 460), 0.56, 1.0) : 1.0;
      this.width = rawW / this.viewScale;
      this.height = rawH / this.viewScale;
      this.canvas.width = Math.floor(rawW * this.dpr);
      this.canvas.height = Math.floor(rawH * this.dpr);
      this.ctx.setTransform(this.dpr * this.viewScale, 0, 0, this.dpr * this.viewScale, 0, 0);
      if (this.postFX) this.postFX.resize(this.rawW, this.rawH);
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

    // 触屏设备竖屏时，除封面与长文阅读器外一律锁入「请横屏」门帘并冻结物理
    _shouldLockPortrait() {
      if (!this.isTouchDevice) return false;
      if (this.state === "menu" || this.state === "article") return false;
      return window.innerHeight > window.innerWidth;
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

    // 触控按键显隐的唯一真源：仅游玩态且非竖屏门帘时出现（暂停/对话/演出/指南自动收起）
    _syncTouchUi() {
      const el = document.getElementById("touchControls");
      if (!el) return;
      const wantTouch = this.isTouchDevice || this.rawW < 860;
      const show = this.state === "playing" && wantTouch && !this.rotateLocked;
      if (show === this._touchUiVisible) return;
      this._touchUiVisible = show;
      el.classList.toggle("active", show);
      if (!show && typeof this._clearTouchVisuals === "function") this._clearTouchVisuals();
    }

    /* ================= 输入绑定（含 E 键短按/长按零延迟防冲突） ================= */
    _handleSkillPress(slot) {
      if (this.state !== "playing") return;
      if (this.diegetic && this.diegetic.isWatchingLandmark()) return;
      this.sound.init();
      // 若处于破茧子弹时间且按键匹配，破茧后立即顺势打出该技能！
      this.diegetic.tryBreakCocoon(slot);
      if (typeof this.currentChapter.onSkillAction === "function") {
        this.currentChapter.onSkillAction(this, slot, true);
      }
    }

    _handleSkillRelease(slot) {
      if (this.diegetic && this.diegetic.isWatchingLandmark()) return;
      if (typeof this.currentChapter.onSkillAction === "function") {
        this.currentChapter.onSkillAction(this, slot, false);
      }
    }

    _handleInteractDown() {
      if (this.state !== "playing") return;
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
      // iOS Safari 旋屏后 innerWidth / innerHeight 存在延迟，补两次延迟校正
      window.addEventListener("orientationchange", () => {
        this._scheduleResize();
        setTimeout(() => this.resize(), 140);
        setTimeout(() => this.resize(), 420);
      });

      const unlockOnce = () => {
        this.sound.init();
      };
      window.addEventListener("pointerdown", unlockOnce, { once: true, passive: true });
      window.addEventListener("keydown", unlockOnce, { once: true, passive: true });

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

      this.canvas.addEventListener("pointerdown", () => {
        if (this.state !== "article") this._focusGameSurface();
      });
      this.canvas.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        this.keys.skill1 = true;
        this._handleSkillPress("skill1");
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
      });

      window.addEventListener("keydown", (e) => {
        const ae = document.activeElement;
        if (ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable)) {
          if (e.code === "Escape") ae.blur();
          return;
        }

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
        if (e.code === "KeyR" && !e.repeat) {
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

      // 序幕故事卡、回响继续按钮与竖屏提示
      document.getElementById("actCurtain").addEventListener("click", () => {
        this.sound.init();
        this.dismissActCurtain();
      });
      document.getElementById("choiceOverlay").addEventListener("click", (e) => {
        if (e.target.closest(".choice-btn") || e.target.closest("#choiceContinueBtn")) return;
        if (this.diegetic.isTyping()) {
          this.diegetic.finishTypewriter();
        }
      });
      document.getElementById("choiceContinueBtn").addEventListener("click", () => {
        this.diegetic.handleChoiceAdvance();
      });
      document.getElementById("openLetterBtn").addEventListener("click", () => {
        this.openArticle();
      });
      const touchControlsEl = document.getElementById("touchControls");
      touchControlsEl.addEventListener("contextmenu", (e) => e.preventDefault());

      const clearAllTouchVisuals = () => {
        const pad = document.getElementById("touchMovePad");
        if (pad) pad.classList.remove("active-left", "active-right");
        document.querySelectorAll(".touch-btn.pressed").forEach((b) => b.classList.remove("pressed"));
      };
      this._clearTouchVisuals = clearAllTouchVisuals;

      window.addEventListener("blur", () => {
        Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
        clearAllTouchVisuals();
      });

      // 左手一体式滑动方向垫（Pointer Events + setPointerCapture，不离屏无缝切换左右）
      const movePad = document.getElementById("touchMovePad");
      let movePointerId = null;
      const updateMovePad = (clientX) => {
        const rect = movePad.getBoundingClientRect();
        const mid = rect.left + rect.width * 0.5;
        const goLeft = clientX < mid;
        this.keys.left = goLeft;
        this.keys.right = !goLeft;
        movePad.classList.toggle("active-left", goLeft);
        movePad.classList.toggle("active-right", !goLeft);
      };
      const releaseMovePad = (e) => {
        if (movePointerId === null || (e && e.pointerId !== movePointerId)) return;
        movePointerId = null;
        this.keys.left = false;
        this.keys.right = false;
        movePad.classList.remove("active-left", "active-right");
      };
      movePad.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        this.sound.init();
        if (movePointerId !== null) return;
        movePointerId = e.pointerId;
        if (typeof movePad.setPointerCapture === "function") {
          try { movePad.setPointerCapture(e.pointerId); } catch (err) {}
        }
        updateMovePad(e.clientX);
      });
      movePad.addEventListener("pointermove", (e) => {
        if (e.pointerId !== movePointerId) return;
        e.preventDefault();
        updateMovePad(e.clientX);
      });
      movePad.addEventListener("pointerup", releaseMovePad);
      movePad.addEventListener("pointercancel", releaseMovePad);
      movePad.addEventListener("lostpointercapture", releaseMovePad);

      // 右手独立多点触控动作按键（每键独立追踪 pointerId，互不打断）
      const bindPointerButton = (id, onDown, onUp) => {
        const el = document.getElementById(id);
        let activePointerId = null;
        const end = (e) => {
          if (activePointerId === null || (e && e.pointerId !== activePointerId)) return;
          activePointerId = null;
          el.classList.remove("pressed");
          if (onUp) onUp();
        };
        el.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          this.sound.init();
          if (activePointerId !== null) return;
          activePointerId = e.pointerId;
          if (typeof el.setPointerCapture === "function") {
            try { el.setPointerCapture(e.pointerId); } catch (err) {}
          }
          el.classList.add("pressed");
          onDown();
        });
        el.addEventListener("pointerup", end);
        el.addEventListener("pointercancel", end);
        el.addEventListener("lostpointercapture", end);
      };

      bindPointerButton(
        "btnJump",
        () => {
          if (!this.keys.jump) this.jumpJustPressed = true;
          this.keys.jump = true;
        },
        () => (this.keys.jump = false)
      );
      bindPointerButton(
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
      bindPointerButton(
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
      bindPointerButton("btnInteract", () => this._handleInteractDown(), () => (this.keys.interact = false));

      // 封面按钮
      document.getElementById("continueBtn").addEventListener("click", () => {
        this.sound.init();
        this.loadStage(this.saveData.currentChapter, this.saveData.currentAct, true, true);
        this.startGame();
      });

      document.getElementById("newGameBtn").addEventListener("click", () => {
        this.sound.init();
        const keepDemo = this.saveData.demoUnlockAll;
        this.saveData = NS.SaveManager.getDefault();
        this.saveData.demoUnlockAll = keepDemo;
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
        prologueOverlay.addEventListener("click", () => {
          this.sound.init();
          this.prologue.handleAdvance();
        });
      }
      const prologueSkipBtn = document.getElementById("prologueSkipBtn");
      if (prologueSkipBtn) {
        prologueSkipBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          this.sound.init();
          this.prologue.skip();
        });
      }

      document.getElementById("demoUnlockBtn").addEventListener("click", () => {
        this.saveData.demoUnlockAll = !this.saveData.demoUnlockAll;
        NS.SaveManager.save(this.saveData, true);
        this.refreshTitleScreen();
        this.showToast(this.saveData.demoUnlockAll ? "✦ 已解锁三章全部幕次，点击卡片任意幕即可试玩" : "已恢复自然探索进度");
      });

      document.getElementById("resetSaveBtn").addEventListener("click", () => {
        NS.SaveManager.reset();
        this.saveData = NS.SaveManager.getDefault();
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
        const syncGfxLabel = () => {
          if (!this.postFX || !this.postFX.supported) {
            gfxBtn.textContent = "画质：轻量模式 (2D)";
          } else {
            gfxBtn.textContent = this.postFX.enabled ? "画质：电影光影" : "画质：轻量模式";
          }
        };
        syncGfxLabel();
        gfxBtn.addEventListener("click", () => {
          if (!this.postFX || !this.postFX.supported) {
            this.showToast("当前环境不支持 WebGL2，已自动使用轻量 2D 模式");
            return;
          }
          const next = this.postFX.enabled ? "light" : "cinematic";
          this.saveData.gfxQuality = next;
          this.postFX.setEnabled(next === "cinematic");
          if (next === "cinematic") this.postFX.resize(this.rawW, this.rawH);
          NS.SaveManager.save(this.saveData, true);
          syncGfxLabel();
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

    openSculptModal() {
      this.state = "sculpt";
      Object.keys(this.keys).forEach((k) => (this.keys[k] = false));
      this._updateSculptPreview(this.saveData.selfWord || "当下");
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
      this.respawnAnim = {
        active: true,
        elapsed: 0,
        duration: 0.3,
        startX: this.player.x,
        startY: this.player.y,
        targetX: target.x,
        targetY: target.y
      };
      this.player.vx = 0;
      this.player.vy = 0;
      this.player.swinging = false;
      if (this.camera) {
        this.camera.speedZoomOffset = 0;
        this.camera.lookX = this.player.facing * 44;
      }
      this.spawnParticles(this.player.x, this.player.y - 18, 16, "#7be0e8", 3.6, 0.45);
      this.sound.playCheckpoint();
    }

    _spawnFootDust(count = 5, spreadVx = 52, upVy = 48, dirBias = 0) {
      const p = this.player;
      if (!p) return;
      let palette;
      if (this.currentChapterIndex === 0) palette = ["#c8dff5", "#96bee6"];
      else if (this.currentChapterIndex === 1) palette = ["#ffd8a2", "#f5b878"];
      else palette = p.onWater ? ["#9beeff", "#7be0e8"] : ["#e2d2ff", "#c8b2f8"];

      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: p.x + (Math.random() - 0.5) * 10,
          y: p.y - 1.5,
          vx: dirBias + (Math.random() - 0.5) * spreadVx,
          vy: -(16 + Math.random() * upVy),
          size: 1.5 + Math.random() * 1.6,
          color: palette[i % palette.length],
          life: 0.30 + Math.random() * 0.16,
          maxLife: 0.46,
          noGravity: false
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
      if (this.saveData.insights.length === 0) {
        list.innerHTML = `<p style="color:var(--text-muted);text-align:center;padding:24px 0;">靠近标志性建筑长按 E 共鸣并做出选择，即可收录旅途拾遗。</p>`;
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
      if (!this.isTouchDevice) return tip;
      const tc = (this.currentChapter && this.currentChapter.touchConfig) || {};
      const mainLabel = tc.skill1 || "主技能";
      const subLabel = tc.skill2 || "副技能";
      const interLabel = tc.interact || "共鸣";
      return tip
        .replace(/F\s*\/\s*Shift\s*\/\s*右键/g, `「${mainLabel}」键`)
        .replace(/Shift\s*\/\s*K\s*\/\s*右键/g, `「${mainLabel}」键`)
        .replace(/F\s*\/\s*J/g, `「${subLabel}」键`)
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

      if (this.level.portal) {
        this.spawnParticles(this.level.portal.x, this.level.portal.y - 140, 64, "#f5d28c", 4.2, 2.0, true);
      }
      document.getElementById("hud").classList.remove("visible");
      document.getElementById("touchControls").classList.remove("active");
      const openLetterBtn = document.getElementById("openLetterBtn");
      if (openLetterBtn) openLetterBtn.classList.remove("visible");
    }

    openArticle() {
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
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => this.showToast("✦ 星湖印记已复制"));
        }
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
      const tx = p.x - (p.facing || 1) * 22 + Math.cos(t * 1.9) * 4.5;
      const ty = p.y - baseH + Math.sin(t * 2.8) * 5.0;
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

      // 0.30s 轻柔重生协程
      if (this.respawnAnim.active) {
        const ra = this.respawnAnim;
        ra.elapsed += rawDt;
        const t = clamp(ra.elapsed / ra.duration, 0, 1);
        const ease = 1 - Math.pow(1 - t, 3);
        this.player.x = lerp(ra.startX, ra.targetX, ease);
        this.player.y = lerp(ra.startY, ra.targetY, ease);
        if (t >= 1) {
          ra.active = false;
          this.player.vx = 0;
          this.player.vy = 0;
          this.player.grounded = false;
          if (typeof this.currentChapter.onRespawn === "function") {
            this.currentChapter.onRespawn(this);
          }
          this._updateCompanionOrb(rawDt, true);
          this.spawnParticles(this.player.x, this.player.y - 18, 16, "#f5d28c", 3.2, 0.5);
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

        const speedMult = chResult.speedMult || 1;
        const jumpMult = chResult.jumpMult || 1;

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

      // 跨章留痕 #1：过第一章后围巾尾端持续飘散水彩菱形星火
      if (this.saveData.completedChapters.ch1) {
        this._emberTick++;
        if (this._emberTick % (Math.abs(p.vx) > 40 ? 4 : 11) === 0) {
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
      }

      // 纯视觉奔跑微倾平滑插值（零物理介入）
      const targetLean = p.sitting || p.swinging || p.embracing ? 0 : clamp(p.vx / MOVE_SPEED, -1, 1) * 0.09;
      p.runLean = lerp(p.runLean || 0, targetLean, Math.min(1, rawDt * 12));

      // 跌落 / 暗潮重生判定
      const deathY = chResult.deathY !== undefined ? chResult.deathY : (this.level.deathY || 620);
      if (p.y > deathY) {
        this.triggerSoftRespawn();
      }

      // 物理围巾更新（贴合手绘 ling_sheet 脖颈起位）
      p.scarf[0].x = p.x - p.facing * 4;
      p.scarf[0].y = p.y - (p.sitting ? 18 : 28);
      for (let i = 1; i < p.scarf.length; i++) {
        const prev = p.scarf[i - 1];
        const curr = p.scarf[i];
        const pull = -p.facing * 5.8;
        const lift = 0.7;
        curr.x = lerp(curr.x, prev.x + pull, 0.34);
        curr.y = lerp(curr.y, prev.y + lift + Math.sin(this.actClock * 6.5 + i) * 1.4, 0.34);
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
          for (let i = 0; i < 16; i++) {
            const sy = cp.y - 6 - Math.random() * 28;
            this.particles.push({
              x: cp.x + (Math.random() - 0.5) * 14,
              y: sy,
              vx: (p.x - cp.x) * 2.2 + (Math.random() - 0.5) * 30,
              vy: (p.y - 20 - sy) * 2.2 - 18,
              size: 1.8 + Math.random() * 2,
              color: i % 2 === 0 ? "#ffe6a6" : "#8ef0ff",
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

      // 相机平滑追踪（平滑前瞻消除转身硬拽，支持垂直高塔追逐与水平横版）
      const desiredLookX = p.facing * 44;
      this.camera.lookX = lerp(
        this.camera.lookX !== undefined ? this.camera.lookX : desiredLookX,
        desiredLookX,
        Math.min(1, rawDt * 4.2)
      );
      const lookX = this.camera.lookX;
      const targetCamX = clamp(
        p.x + lookX + this.camera.focusBiasX - this.width * 0.38,
        this.level.camMinX !== undefined ? this.level.camMinX : -120,
        Math.max(this.level.camMinX !== undefined ? this.level.camMinX : -120, this.level.worldWidth - this.width + 120)
      );
      let targetCamY = p.y + this.camera.focusBiasY - this.height * 0.56;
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
          const dy = (this.height - 1080 * s) * 0.5;
          const coverWaterY = clamp((dy + 1080 * s * 0.682) / h, 0.0, 1.0);
          return {
            uWaterY: coverWaterY,
            waterStrength: 0.48,
            waterSafeLeft: 0.38,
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
        waterStrength: 0.92,
        bloomIntensity: 0.48,
        bloomThreshold: 0.82,
        bloomTint: [1.0, 0.95, 0.86],
        vignetteStrength: 0.30
      };
    }

    draw(time) {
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
      this.renderer.draw(this.ctx, time);
      if (this.postFX && this.postFX.isActive()) {
        this.postFX.render(time, this._computePostFXParams());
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
        game.draw(now);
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
