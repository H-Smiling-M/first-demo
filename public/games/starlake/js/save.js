/* ============================================================================
   三章独立游戏存档管理器 & 自我星徽星座生成器 (SaveManager v3)
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const SAVE_KEY = "mirror_starlake_trilogy_v3";
  const PRIVATE_NOTE_KEY = "rebuilding_now_private_note_v1";

  class SaveManager {
    static getDefault() {
      return {
        hasSave: false,
        currentChapter: 0, // 0=逆流之塔, 1=同频之海, 2=镜面星湖, 3=终章
        currentAct: 0,
        checkpointId: null,
        maxUnlockedChapter: 0,
        maxUnlockedActs: [0, 0, 0, 0],
        completedChapters: { ch1: false, ch2: false, ch3: false, epilogue: false },
        unlockedSkills: {
          dash: false,
          tether: false,
          refract: false,
          flip: false,
          shadow: false,
          harmony: false,
          glide: false,
          merged: false
        },
        collectedShards: [],
        insights: [],
        resolvedChoices: [],
        playerTrait: null,
        selfWord: "当下",
        playTimeSec: 0,
        prologueSeen: false,
        completed: false,
        readerTheme: "theme-night",
        readerFontSize: "size-md",
        gfxQuality: "cinematic",
        gfxQualityManual: false
      };
    }

    static load() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return this.getDefault();
        const parsed = JSON.parse(raw);
        const def = this.getDefault();
        const rawActs = Array.isArray(parsed.maxUnlockedActs) ? parsed.maxUnlockedActs : [0, 0, 0, 0];
        const migratedActs = rawActs.length >= 4
          ? [rawActs[0] || 0, rawActs[1] || 0, Math.min(2, rawActs[2] || 0), rawActs[3] || 0]
          : [rawActs[0] || 0, rawActs[1] || 0, Math.min(2, rawActs[2] || 0), 0];

        let curChapter = typeof parsed.currentChapter === "number" ? parsed.currentChapter : 0;
        let curAct = typeof parsed.currentAct === "number" ? parsed.currentAct : 0;
        let maxChapter = typeof parsed.maxUnlockedChapter === "number" ? parsed.maxUnlockedChapter : 0;
        // 向下兼容旧版 3 章存档（旧版 第三章第四幕 -> 独立终章）
        if (curChapter === 2 && curAct >= 3) {
          curChapter = 3;
          curAct = 0;
          maxChapter = Math.max(maxChapter, 3);
        } else if (curChapter >= 3) {
          curChapter = 3;
          curAct = 0;
          maxChapter = Math.max(maxChapter, 3);
        }

        return {
          ...def,
          ...parsed,
          currentChapter: curChapter,
          currentAct: curAct,
          maxUnlockedChapter: maxChapter,
          maxUnlockedActs: migratedActs,
          completedChapters: { ...def.completedChapters, ...(parsed.completedChapters || {}) },
          unlockedSkills: { ...def.unlockedSkills, ...(parsed.unlockedSkills || {}) },
          collectedShards: Array.isArray(parsed.collectedShards) ? parsed.collectedShards : [],
          insights: Array.isArray(parsed.insights) ? parsed.insights : [],
          resolvedChoices: Array.isArray(parsed.resolvedChoices) ? parsed.resolvedChoices : [],
          playerTrait: parsed.playerTrait && parsed.playerTrait.color ? parsed.playerTrait : null,
          hasSave: true
        };
      } catch (e) {
        return this.getDefault();
      }
    }

    static save(data, silent = false) {
      try {
        const payload = { ...data, hasSave: true };
        localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
        if (!silent) {
          const el = document.getElementById("saveIndicator");
          if (el) {
            el.classList.add("show");
            clearTimeout(this._timer);
            this._timer = setTimeout(() => el.classList.remove("show"), 1800);
          }
        }
      } catch (e) {}
    }

    static reset() {
      try {
        localStorage.removeItem(SAVE_KEY);
      } catch (e) {}
    }

    static loadPrivateNote() {
      try {
        const raw = localStorage.getItem(PRIVATE_NOTE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed.text !== "string" || !parsed.text.trim()) return null;
        return { text: parsed.text, updatedAt: parsed.updatedAt || null };
      } catch (e) {
        return null;
      }
    }

    static savePrivateNote(text) {
      const payload = { text: String(text || "").trim(), updatedAt: new Date().toISOString() };
      try {
        localStorage.setItem(PRIVATE_NOTE_KEY, JSON.stringify(payload));
      } catch (e) {}
      return payload;
    }

    static clearPrivateNote() {
      try {
        localStorage.removeItem(PRIVATE_NOTE_KEY);
      } catch (e) {}
    }
  }

  // 生成唯一对称星座点阵（用于第四幕星徽命名卡、夜空星座与长文扉页）
  function generateConstellation(word, insightCount = 0) {
    const text = (word && word.trim()) || "当下";
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    hash ^= insightCount * 97;

    function rand() {
      hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
      return hash / 4294967296;
    }

    const count = 7 + (hash % 2);
    const stars = [{ x: 0.5, y: 0.48, r: 4.2, major: true }];
    for (let i = 0; i < count - 1; i++) {
      const baseAngle = (i / (count - 1)) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      const dist = 0.22 + rand() * 0.22;
      stars.push({
        x: 0.5 + Math.cos(baseAngle) * dist * 1.15,
        y: 0.5 + Math.sin(baseAngle) * dist * 0.78,
        r: 2.1 + rand() * 1.8,
        major: i % 2 === 0
      });
    }

    const edges = [];
    for (let i = 1; i < stars.length; i++) {
      if (i % 2 === 1 || rand() > 0.55) edges.push([0, i]);
      const next = i === stars.length - 1 ? 1 : i + 1;
      if (rand() > 0.22) edges.push([i, next]);
    }
    return { word: text, stars, edges };
  }

  function renderConstellationSVG(word, insightCount = 0, w = 220, h = 140) {
    const data = generateConstellation(word, insightCount);
    const padX = 20;
    const padY = 16;
    const innerW = w - padX * 2;
    const innerH = h - padY * 2;

    const lines = data.edges
      .map(([a, b]) => {
        const s1 = data.stars[a];
        const s2 = data.stars[b];
        return `<line x1="${(padX + s1.x * innerW).toFixed(1)}" y1="${(padY + s1.y * innerH).toFixed(1)}" x2="${(padX + s2.x * innerW).toFixed(1)}" y2="${(padY + s2.y * innerH).toFixed(1)}" stroke="url(#constLineGrad)" stroke-width="1.2" stroke-opacity="0.72" />`;
      })
      .join("");

    const dots = data.stars
      .map((s) => {
        const cx = (padX + s.x * innerW).toFixed(1);
        const cy = (padY + s.y * innerH).toFixed(1);
        const halo = s.major
          ? `<circle cx="${cx}" cy="${cy}" r="${(s.r * 3.1).toFixed(1)}" fill="rgba(245, 210, 140, 0.16)" />`
          : "";
        return `${halo}<circle cx="${cx}" cy="${cy}" r="${s.r.toFixed(1)}" fill="${s.major ? "#fff8df" : "#c69dff"}" />`;
      })
      .join("");

    return `
      <defs>
        <linearGradient id="constLineGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#7be0e8" />
          <stop offset="50%" stop-color="#f5d28c" />
          <stop offset="100%" stop-color="#c69dff" />
        </linearGradient>
      </defs>
      <circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) * 0.42}" fill="none" stroke="rgba(255,255,255,0.08)" stroke-dasharray="3 5" />
      ${lines}
      ${dots}
    `;
  }

  NS.SaveManager = SaveManager;
  NS.generateConstellation = generateConstellation;
  NS.renderConstellationSVG = renderConstellationSVG;
})(window.MirrorStarlake);
