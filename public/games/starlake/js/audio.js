/* ============================================================================
   混合母带与多声部情绪配乐引擎 (assets/bgm/*.mp3 + Web Audio API 兜底)
   ----------------------------------------------------------------------------
   - 优先播放全套 10 首精修无缝循环母带（http:// 走 Web Audio 双轨 0.9s/1.4s 交叉淡入，file:// 离线双击走原生 HTML5 <audio> 零跨域交叉淡入并自动复位回 0:00）
   - 缺失母带时无缝回退 Lookahead 节拍音序器 (50ms / 140ms)
   - 5 种表现力纯代码乐器：温暖毡音钢琴 / 暖弦乐垫 / 水晶钟琴 / 柔和拨弦 / 低音脉冲
   - 2.2s 立体声暖大厅卷积混响 (ConvolverNode) + 母带防破音压缩器 (DynamicsCompressorNode)
   - 叙事微拟音：打字机轻点 / 低语影怪气息 / 终章展信沙沙声 + 切后台防堆积静音恢复兜底
   ============================================================================ */

window.MirrorStarlake = window.MirrorStarlake || {};

(function (NS) {
  const LOOKAHEAD_MS = 50;
  const SCHEDULE_AHEAD_SEC = 0.14;

  // 音高频率表 (C2 ~ D6)
  const N = {
    C2: 65.41, Cs2: 69.30, D2: 73.42, Eb2: 77.78, E2: 82.41, F2: 87.31, Fs2: 92.50,
    G2: 98.00, Gs2: 103.83, A2: 110.00, Bb2: 116.54, B2: 123.47,
    C3: 130.81, Cs3: 138.59, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Fs3: 185.00,
    G3: 196.00, Gs3: 207.65, A3: 220.00, Bb3: 233.08, B3: 246.94,
    C4: 261.63, Cs4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Fs4: 369.99,
    G4: 392.00, Gs4: 415.30, A4: 440.00, Bb4: 466.16, B4: 493.88,
    C5: 523.25, Cs5: 554.37, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Fs5: 739.99,
    G5: 783.99, Gs5: 830.61, A5: 880.00, Bb5: 932.33, B5: 987.77,
    C6: 1046.50, Cs6: 1108.73, D6: 1174.66
  };

  /* -------------------- 6 阶段 · 8 乐章编排乐谱 (每段 32 步 = 4 小节八分音符) -------------------- */
  const THEMES = {
    // 1. 封面《星湖来信》 · 76 BPM · D 大调 · Dmaj7 -> Bm7 -> Gmaj7 -> A6
    menu: {
      bpm: 76,
      padVol: 0.068,
      padCutoff: 1120,
      bars: [
        [
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.Cs4], arp: [N.D3, N.A3, N.Cs4, N.Fs4, N.A4, N.Fs4, N.Cs4, N.A3] },
          { bass: N.B2, pad: [N.B2, N.D3, N.Fs3, N.A3], arp: [N.B2, N.Fs3, N.A3, N.D4, N.Fs4, N.D4, N.A3, N.Fs3] },
          { bass: N.G2, pad: [N.G2, N.B2, N.D3, N.Fs3], arp: [N.G2, N.D3, N.Fs3, N.B3, N.D4, N.B3, N.Fs3, N.D3] },
          { bass: N.A2, pad: [N.A2, N.Cs3, N.E3, N.Fs3], arp: [N.A2, N.E3, N.Fs3, N.Cs4, N.E4, N.Cs4, N.A3, N.E3] }
        ],
        [
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.Cs4], arp: [N.D3, N.A3, N.E4, N.Fs4, N.A4, N.Fs4, N.E4, N.A3] },
          { bass: N.B2, pad: [N.B2, N.D3, N.Fs3, N.A3], arp: [N.B2, N.Fs3, N.A3, N.D4, N.E4, N.D4, N.A3, N.Fs3] },
          { bass: N.G2, pad: [N.G2, N.B2, N.D3, N.Fs3], arp: [N.G2, N.D3, N.A3, N.B3, N.D4, N.B3, N.A3, N.D3] },
          { bass: N.A2, pad: [N.A2, N.Cs3, N.E3, N.Fs3], arp: [N.A2, N.E3, N.A3, N.Cs4, N.Fs4, N.E4, N.Cs4, N.A3] }
        ]
      ],
      // 星湖主题动机（主旋律）
      melody: [
        [
          [0, N.Fs5, 3, 0.092], [4, N.E5, 2, 0.085], [6, N.D5, 2, 0.082],
          [8, N.A4, 3, 0.086], [12, N.B4, 2, 0.082], [14, N.D5, 2, 0.086],
          [16, N.Fs5, 3, 0.094], [20, N.E5, 2, 0.088], [22, N.D5, 2, 0.084],
          [24, N.E5, 4, 0.090], [28, N.Cs5, 4, 0.080]
        ],
        [
          [0, N.A5, 3, 0.094], [4, N.Fs5, 2, 0.088], [6, N.E5, 2, 0.084],
          [8, N.D5, 3, 0.088], [12, N.E5, 2, 0.086], [14, N.Fs5, 2, 0.090],
          [16, N.B4, 2, 0.086], [18, N.D5, 2, 0.088], [20, N.Fs5, 4, 0.092],
          [24, N.E5, 5, 0.088], [30, N.Cs5, 2, 0.076]
        ]
      ],
      celesta: [
        [[0, N.A5, 0.036], [16, N.B5, 0.034], [24, N.A5, 0.032]],
        [[4, N.D6, 0.036], [16, N.Fs5, 0.034], [28, N.E5, 0.030]]
      ]
    },

    // 2a. 序章 0–2 · 72 BPM · 史诗温暖 · D -> A/C# -> Bm -> G
    prologue_gold: {
      bpm: 72,
      padVol: 0.082,
      padCutoff: 820,
      bars: [
        [
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.D4], arp: [N.D3, null, N.A3, null, N.D4, null, N.A3, null] },
          { bass: N.Cs2, pad: [N.Cs3, N.E3, N.A3, N.E4], arp: [N.Cs3, null, N.A3, null, N.E4, null, N.A3, null] },
          { bass: N.B2, pad: [N.B2, N.D3, N.Fs3, N.B3], arp: [N.B2, null, N.Fs3, null, N.B3, null, N.Fs3, null] },
          { bass: N.G2, pad: [N.G2, N.B2, N.D3, N.G3], arp: [N.G2, null, N.D3, null, N.G3, null, N.D3, null] }
        ],
        [
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.D4], arp: [N.D3, N.A3, null, N.D4, null, N.A3, N.Fs3, null] },
          { bass: N.Cs2, pad: [N.Cs3, N.E3, N.A3, N.Cs4], arp: [N.Cs3, N.E3, null, N.A3, null, N.E3, N.A3, null] },
          { bass: N.B2, pad: [N.B2, N.D3, N.Fs3, N.A3], arp: [N.B2, N.Fs3, null, N.A3, null, N.D4, N.A3, null] },
          { bass: N.G2, pad: [N.G2, N.B2, N.D3, N.A3], arp: [N.G2, N.D3, null, N.G3, null, N.A3, N.B3, null] }
        ]
      ],
      melody: [
        [
          [0, N.A4, 4, 0.088], [4, N.D5, 4, 0.095],
          [8, N.E5, 4, 0.094], [12, N.Cs5, 4, 0.086],
          [16, N.D5, 4, 0.092], [20, N.Fs5, 4, 0.098],
          [24, N.D5, 4, 0.088], [28, N.B4, 4, 0.082]
        ],
        [
          [0, N.Fs5, 4, 0.096], [4, N.A5, 4, 0.100],
          [8, N.E5, 4, 0.094], [12, N.Cs5, 4, 0.086],
          [16, N.D5, 4, 0.094], [20, N.B4, 4, 0.088],
          [24, N.A4, 8, 0.090]
        ]
      ],
      celesta: [
        [[4, N.A5, 0.032], [20, N.D6, 0.034]],
        [[4, N.D6, 0.036], [24, N.A5, 0.032]]
      ]
    },

    // 2b. 序章 3 · 泰坦降临 · 68 BPM · 压迫感低音脉冲 + 冰冷不协和钟琴长音
    prologue_titan: {
      bpm: 68,
      padVol: 0.068,
      padCutoff: 440,
      bars: [
        [
          { bass: N.D2, pad: [N.D2, N.Eb3, N.Gs3], pulseSteps: [0, 3, 6] },
          { bass: N.Eb2, pad: [N.Eb2, N.A2, N.E3], pulseSteps: [0, 4, 6] },
          { bass: N.D2, pad: [N.D2, N.Gs2, N.Eb3], pulseSteps: [0, 3, 6] },
          { bass: N.Cs2, pad: [N.Cs2, N.G2, N.D3], pulseSteps: [0, 2, 4, 6] }
        ],
        [
          { bass: N.D2, pad: [N.D2, N.Bb2, N.E3], pulseSteps: [0, 3, 6] },
          { bass: N.Eb2, pad: [N.Eb2, N.A2, N.D3], pulseSteps: [0, 3, 5, 7] },
          { bass: N.Cs2, pad: [N.Cs2, N.G2, N.Eb3], pulseSteps: [0, 4, 6] },
          { bass: N.D2, pad: [N.D2, N.Gs2, N.E3], pulseSteps: [0, 2, 4, 6] }
        ]
      ],
      melody: [[], []],
      celesta: [
        [[0, N.Bb5, 0.038, 2.8], [10, N.Fs5, 0.036, 2.6], [18, N.Cs6, 0.042, 3.0], [26, N.Eb5, 0.034, 2.4]],
        [[2, N.Gs5, 0.038, 2.8], [12, N.Cs6, 0.040, 2.9], [20, N.Bb5, 0.036, 2.6], [28, N.F5, 0.034, 2.4]]
      ]
    },

    // 2c. 序章 4 · 卸甲入雨 · 64 BPM · 稀疏孤寂的 D 小调钢琴
    prologue_rain: {
      bpm: 64,
      padVol: 0.042,
      padCutoff: 520,
      bars: [
        [
          { bass: null, pad: [N.D3, N.A3] },
          { bass: null, pad: [N.Bb2, N.F3] },
          { bass: null, pad: [N.G2, N.D3] },
          { bass: null, pad: [N.A2, N.E3] }
        ],
        [
          { bass: null, pad: [N.D3, N.F3] },
          { bass: null, pad: [N.C3, N.G3] },
          { bass: null, pad: [N.Bb2, N.D3] },
          { bass: null, pad: [N.A2, N.E3] }
        ]
      ],
      melody: [
        [
          [0, N.A4, 5, 0.076], [8, N.F4, 5, 0.074],
          [16, N.E4, 5, 0.072], [24, N.D4, 6, 0.070]
        ],
        [
          [2, N.D5, 5, 0.078], [10, N.C5, 5, 0.072],
          [18, N.Bb4, 5, 0.074], [26, N.A4, 6, 0.070]
        ]
      ],
      celesta: [[], []]
    },

    // 3. 第一章《逆流之塔》 · 92 BPM · D 小调 · Dm -> Bbmaj7 -> Gm7 -> A7
    ch1_tower: {
      bpm: 92,
      padVol: 0.060,
      padCutoff: 880,
      bars: [
        [
          { bass: N.D2, pad: [N.D3, N.F3, N.A3], arp: [N.D3, N.A3, N.F3, N.D4, N.A3, N.F3, N.A3, N.D4] },
          { bass: N.Bb2, pad: [N.Bb2, N.D3, N.F3, N.A3], arp: [N.Bb2, N.F3, N.D3, N.A3, N.F3, N.D3, N.F3, N.A3] },
          { bass: N.G2, pad: [N.G2, N.Bb2, N.D3, N.F3], arp: [N.G2, N.D3, N.Bb2, N.F3, N.D3, N.Bb2, N.D3, N.G3] },
          { bass: N.A2, pad: [N.A2, N.Cs3, N.E3, N.G3], arp: [N.A2, N.E3, N.Cs3, N.G3, N.E3, N.Cs3, N.E3, N.A3] }
        ],
        [
          { bass: N.D2, pad: [N.D3, N.F3, N.A3], arp: [N.D3, N.A3, N.D4, N.F4, N.D4, N.A3, N.F3, N.A3] },
          { bass: N.Bb2, pad: [N.Bb2, N.D3, N.F3, N.A3], arp: [N.Bb2, N.F3, N.A3, N.D4, N.A3, N.F3, N.D3, N.F3] },
          { bass: N.G2, pad: [N.G2, N.Bb2, N.D3, N.F3], arp: [N.G2, N.D3, N.G3, N.Bb3, N.G3, N.D3, N.Bb2, N.D3] },
          { bass: N.A2, pad: [N.A2, N.Cs3, N.E3, N.G3], arp: [N.A2, N.E3, N.A3, N.Cs4, N.Bb3, N.A3, N.G3, N.E3] }
        ]
      ],
      melody: [
        [
          [0, N.D4, 2, 0.095], [2, N.F4, 2, 0.092], [4, N.A4, 3, 0.102], [7, N.G4, 1, 0.084],
          [8, N.F4, 2, 0.092], [10, N.G4, 2, 0.094], [12, N.A4, 4, 0.100],
          [16, N.Bb4, 2, 0.098], [18, N.A4, 2, 0.094], [20, N.G4, 2, 0.092], [22, N.F4, 2, 0.088],
          [24, N.E4, 3, 0.094], [28, N.A4, 2, 0.102], [30, N.G4, 2, 0.090]
        ],
        [
          [0, N.A4, 2, 0.100], [2, N.D5, 2, 0.104], [4, N.F5, 3, 0.106], [7, N.E5, 1, 0.092],
          [8, N.D5, 2, 0.098], [10, N.C5, 2, 0.096], [12, N.D5, 4, 0.102],
          [16, N.Bb4, 2, 0.096], [18, N.C5, 2, 0.098], [20, N.D5, 2, 0.102], [22, N.G4, 2, 0.092],
          [24, N.A4, 4, 0.100], [28, N.Cs5, 2, 0.098], [30, N.E5, 2, 0.096]
        ]
      ],
      celesta: [[], []]
    },

    // 4. 第二章《同频之海》 · 82 BPM · G 大调 · Gmaj7 -> Em9 -> Cmaj7 -> D6
    ch2_sea: {
      bpm: 82,
      padVol: 0.072,
      padCutoff: 1200,
      bars: [
        [
          { bass: N.G2, pad: [N.G3, N.B3, N.D4, N.Fs4], arp: [N.G3, N.D4, N.Fs4, N.B4, N.D4, N.Fs4], pluck: [N.G3, N.B3, N.D4, N.Fs4] },
          { bass: N.E2, pad: [N.E3, N.G3, N.B3, N.Fs4], arp: [N.E3, N.B3, N.Fs4, N.G4, N.B3, N.D4], pluck: [N.E3, N.G3, N.B3, N.D4] },
          { bass: N.C3, pad: [N.C3, N.E3, N.G3, N.B3], arp: [N.C3, N.G3, N.B3, N.E4, N.G3, N.B3], pluck: [N.C3, N.E3, N.G3, N.B3] },
          { bass: N.D3, pad: [N.D3, N.Fs3, N.A3, N.B3], arp: [N.D3, N.A3, N.B3, N.Fs4, N.A3, N.D4], pluck: [N.D3, N.Fs3, N.A3, N.B3] }
        ],
        [
          { bass: N.G2, pad: [N.G3, N.B3, N.D4, N.Fs4], arp: [N.G3, N.B3, N.D4, N.G4, N.Fs4, N.D4], pluck: [N.G3, N.D4, N.B3, N.Fs4] },
          { bass: N.E2, pad: [N.E3, N.G3, N.B3, N.Fs4], arp: [N.E3, N.B3, N.D4, N.Fs4, N.G4, N.B3], pluck: [N.E3, N.B3, N.G3, N.Fs4] },
          { bass: N.C3, pad: [N.C3, N.E3, N.G3, N.B3], arp: [N.C3, N.G3, N.D4, N.E4, N.B3, N.G3], pluck: [N.C3, N.G3, N.E3, N.B3] },
          { bass: N.D3, pad: [N.D3, N.Fs3, N.A3, N.B3], arp: [N.D3, N.A3, N.Fs4, N.E4, N.D4, N.A3], pluck: [N.D3, N.A3, N.Fs3, N.B3] }
        ]
      ],
      melody: [
        [
          [0, N.B4, 3, 0.094], [4, N.D5, 2, 0.090], [6, N.E5, 2, 0.092],
          [8, N.G5, 3, 0.098], [12, N.Fs5, 2, 0.092], [14, N.D5, 2, 0.088],
          [16, N.E5, 3, 0.094], [20, N.D5, 2, 0.088], [22, N.B4, 2, 0.085],
          [24, N.A4, 5, 0.090], [30, N.B4, 2, 0.084]
        ],
        [
          [0, N.D5, 3, 0.096], [4, N.G5, 3, 0.100], [7, N.Fs5, 1, 0.088],
          [8, N.E5, 4, 0.094], [12, N.B4, 4, 0.088],
          [16, N.C5, 2, 0.090], [18, N.E5, 2, 0.094], [20, N.G5, 4, 0.098],
          [24, N.Fs5, 5, 0.095], [30, N.D5, 2, 0.086]
        ]
      ],
      celesta: [
        [[0, N.B5, 0.032], [16, N.G5, 0.032]],
        [[4, N.B5, 0.034], [24, N.A5, 0.032]]
      ]
    },

    // 5. 第三章《镜面星湖》 · 74 BPM · Dmaj9 -> F#m7 -> Gmaj7 -> A7sus4
    ch3_lake: {
      bpm: 74,
      padVol: 0.068,
      padCutoff: 1180,
      bars: [
        [
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.E4], arp: [N.D3, N.A3, N.E4, N.Fs4, N.A4, N.Fs4, N.E4, N.A3] },
          { bass: N.Fs2, pad: [N.Fs2, N.A2, N.Cs3, N.E3], arp: [N.Fs2, N.Cs3, N.E3, N.A3, N.Cs4, N.A3, N.E3, N.Cs3] },
          { bass: N.G2, pad: [N.G2, N.B2, N.D3, N.Fs3], arp: [N.G2, N.D3, N.Fs3, N.B3, N.D4, N.B3, N.Fs3, N.D3] },
          { bass: N.A2, pad: [N.A2, N.D3, N.E3, N.G3], arp: [N.A2, N.E3, N.G3, N.D4, N.E4, N.D4, N.A3, N.E3] }
        ],
        [
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.Cs4], arp: [N.D3, N.A3, N.Cs4, N.Fs4, N.E4, N.Cs4, N.A3, N.Fs3] },
          { bass: N.Fs2, pad: [N.Fs2, N.A2, N.Cs3, N.E3], arp: [N.Fs2, N.Cs3, N.E3, N.A3, N.B3, N.A3, N.E3, N.Cs3] },
          { bass: N.G2, pad: [N.G2, N.B2, N.D3, N.Fs3], arp: [N.G2, N.D3, N.A3, N.B3, N.Fs4, N.D4, N.B3, N.D3] },
          { bass: N.A2, pad: [N.A2, N.D3, N.E3, N.G3], arp: [N.A2, N.E3, N.A3, N.D4, N.Cs4, N.A3, N.G3, N.E3] }
        ]
      ],
      melody: [
        [
          [0, N.E5, 3, 0.088], [4, N.Fs5, 2, 0.092], [6, N.A5, 2, 0.094],
          [8, N.Cs5, 3, 0.086], [12, N.E5, 4, 0.090],
          [16, N.D5, 3, 0.088], [20, N.B4, 2, 0.084], [22, N.Fs5, 2, 0.092],
          [24, N.E5, 4, 0.090], [28, N.D5, 4, 0.084]
        ],
        [
          [0, N.Fs5, 3, 0.092], [4, N.E5, 2, 0.088], [6, N.D5, 2, 0.086],
          [8, N.A4, 3, 0.084], [12, N.Cs5, 2, 0.086], [14, N.E5, 2, 0.090],
          [16, N.Fs5, 3, 0.094], [20, N.A5, 2, 0.096], [22, N.Fs5, 2, 0.090],
          [24, N.E5, 6, 0.090], [30, N.D5, 2, 0.082]
        ]
      ],
      celesta: [
        [[2, N.A5, 0.042], [14, N.Fs5, 0.040], [22, N.B5, 0.044]],
        [[4, N.Cs6, 0.042], [16, N.A5, 0.044], [26, N.E5, 0.038]]
      ],
      // 里世界叠加高八度空灵水晶钟琴副旋律
      mirrorCelesta: [
        [[0, N.E5, 0.046], [4, N.A5, 0.048], [8, N.Cs6, 0.046], [16, N.Fs5, 0.048], [20, N.B5, 0.048], [24, N.D6, 0.044]],
        [[0, N.Fs5, 0.046], [4, N.D6, 0.048], [10, N.A5, 0.046], [16, N.B5, 0.048], [22, N.A5, 0.046], [28, N.Cs6, 0.044]]
      ]
    },

    // 6. 独立终章 & 长信阅读 · 66 BPM · 完整「星湖主题曲」二重奏
    epilogue: {
      bpm: 66,
      padVol: 0.088,
      padCutoff: 1280,
      bars: [
        [
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.Cs4, N.E4], arp: [N.D3, N.A3, N.Cs4, N.Fs4, N.A4, N.Fs4, N.E4, N.A3] },
          { bass: N.Cs2, pad: [N.Cs3, N.E3, N.A3, N.E4], arp: [N.Cs3, N.A3, N.E4, N.A4, N.E4, N.Cs4, N.A3, N.E3] },
          { bass: N.B2, pad: [N.B2, N.D3, N.Fs3, N.A3], arp: [N.B2, N.Fs3, N.A3, N.D4, N.Fs4, N.D4, N.A3, N.Fs3] },
          { bass: N.G2, pad: [N.G2, N.B2, N.D3, N.Fs3], arp: [N.G2, N.D3, N.Fs3, N.B3, N.D4, N.B3, N.Fs3, N.D3] }
        ],
        [
          { bass: N.E2, pad: [N.E3, N.G3, N.B3, N.D4], arp: [N.E3, N.B3, N.D4, N.G4, N.B4, N.G4, N.D4, N.B3] },
          { bass: N.A2, pad: [N.A2, N.D3, N.E3, N.G3], arp: [N.A2, N.E3, N.G3, N.D4, N.Cs4, N.A3, N.E3, N.Cs3] },
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.Cs4, N.E4], arp: [N.D3, N.A3, N.E4, N.Fs4, N.A4, N.Fs4, N.E4, N.A3] },
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.E4], arp: [N.D3, N.A3, N.Fs4, null, N.A4, null, null, null] }
        ]
      ],
      melody: [
        [
          [0, N.Fs5, 3, 0.102], [4, N.E5, 2, 0.095], [6, N.D5, 2, 0.092],
          [8, N.A4, 3, 0.094], [12, N.Cs5, 2, 0.092], [14, N.E5, 2, 0.096],
          [16, N.Fs5, 3, 0.102], [20, N.A5, 2, 0.106], [22, N.Fs5, 2, 0.098],
          [24, N.D5, 5, 0.096], [30, N.B4, 2, 0.088]
        ],
        [
          [0, N.G5, 3, 0.102], [4, N.Fs5, 2, 0.096], [6, N.E5, 2, 0.092],
          [8, N.D5, 3, 0.096], [12, N.E5, 2, 0.096], [14, N.Cs5, 2, 0.090],
          [16, N.D5, 4, 0.100], [20, N.Fs5, 4, 0.104],
          [24, N.A5, 6, 0.102], [30, N.Fs5, 2, 0.086]
        ]
      ],
      celesta: [
        [[0, N.A5, 0.038], [16, N.D6, 0.038], [24, N.Fs5, 0.034]],
        [[4, N.B5, 0.036], [16, N.A5, 0.038], [24, N.D6, 0.040]]
      ]
    },

    // 7. 第一章破云见晓 · 74 BPM · 明亮释然 D 大调 (Dmaj7 -> Gmaj7 -> Bm7 -> A6)
    ch1_dawn: {
      bpm: 74,
      padVol: 0.082,
      padCutoff: 1320,
      bars: [
        [
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.Cs4], arp: [N.D3, N.A3, N.Cs4, N.Fs4, N.A4, N.Fs4, N.Cs4, N.A3] },
          { bass: N.G2, pad: [N.G2, N.B2, N.D3, N.Fs3], arp: [N.G2, N.D3, N.Fs3, N.B3, N.D4, N.B3, N.Fs3, N.D3] },
          { bass: N.B2, pad: [N.B2, N.D3, N.Fs3, N.A3], arp: [N.B2, N.Fs3, N.A3, N.D4, N.Fs4, N.D4, N.A3, N.Fs3] },
          { bass: N.A2, pad: [N.A2, N.Cs3, N.E3, N.Fs3], arp: [N.A2, N.E3, N.Fs3, N.Cs4, N.E4, N.Cs4, N.A3, N.E3] }
        ],
        [
          { bass: N.D2, pad: [N.D3, N.Fs3, N.A3, N.E4], arp: [N.D3, N.A3, N.E4, N.Fs4, N.A4, N.Fs4, N.E4, N.A3] },
          { bass: N.G2, pad: [N.G2, N.B2, N.D3, N.Fs3], arp: [N.G2, N.D3, N.A3, N.B3, N.D4, N.B3, N.Fs3, N.D3] },
          { bass: N.B2, pad: [N.B2, N.D3, N.Fs3, N.A3], arp: [N.B2, N.Fs3, N.A3, N.D4, N.E4, N.D4, N.A3, N.Fs3] },
          { bass: N.A2, pad: [N.A2, N.Cs3, N.E3, N.Fs3], arp: [N.A2, N.E3, N.A3, N.Cs4, N.Fs4, N.E4, N.Cs4, N.A3] }
        ]
      ],
      melody: [
        [
          [0, N.A4, 3, 0.094], [4, N.D5, 2, 0.096], [6, N.Fs5, 2, 0.100],
          [8, N.G5, 3, 0.102], [12, N.Fs5, 2, 0.096], [14, N.D5, 2, 0.092],
          [16, N.Fs5, 3, 0.100], [20, N.E5, 2, 0.094], [22, N.D5, 2, 0.092],
          [24, N.E5, 6, 0.096], [30, N.Cs5, 2, 0.084]
        ],
        [
          [0, N.Fs5, 3, 0.100], [4, N.A5, 3, 0.104], [7, N.G5, 1, 0.092],
          [8, N.Fs5, 4, 0.098], [12, N.D5, 4, 0.092],
          [16, N.E5, 2, 0.094], [18, N.Fs5, 2, 0.098], [20, N.A5, 4, 0.102],
          [24, N.Fs5, 6, 0.100], [30, N.E5, 2, 0.086]
        ]
      ],
      celesta: [
        [[0, N.A5, 0.040], [16, N.D6, 0.040]],
        [[4, N.D6, 0.042], [20, N.A5, 0.040]]
      ]
    },

    // 8. 第三章山顶相拥 · 62 BPM · 极简澄澈单钢琴 + 水晶钟琴轻和
    ch3_embrace: {
      bpm: 62,
      padVol: 0.045,
      padCutoff: 780,
      bars: [
        [
          { bass: null, pad: [N.D3, N.Fs3, N.A3, N.E4] },
          { bass: null, pad: [N.B2, N.Fs3, N.A3] },
          { bass: null, pad: [N.G2, N.D3, N.Fs3] },
          { bass: null, pad: [N.A2, N.E3, N.Fs3] }
        ],
        [
          { bass: null, pad: [N.D3, N.A3, N.Cs4] },
          { bass: null, pad: [N.B2, N.D3, N.A3] },
          { bass: null, pad: [N.G2, N.B2, N.Fs3] },
          { bass: null, pad: [N.D3, N.Fs3, N.A3] }
        ]
      ],
      melody: [
        [
          [0, N.Fs5, 4, 0.094], [4, N.E5, 4, 0.088],
          [8, N.D5, 4, 0.090], [12, N.A4, 4, 0.086],
          [16, N.B4, 4, 0.088], [20, N.D5, 4, 0.092],
          [24, N.E5, 6, 0.090]
        ],
        [
          [0, N.A5, 4, 0.096], [4, N.Fs5, 4, 0.090],
          [8, N.E5, 4, 0.088], [12, N.D5, 4, 0.088],
          [16, N.Fs5, 4, 0.092], [20, N.E5, 4, 0.088],
          [24, N.D5, 8, 0.094]
        ]
      ],
      celesta: [
        [[0, N.A5, 0.042, 2.4], [12, N.Fs5, 0.038, 2.2], [24, N.A5, 0.040, 2.5]],
        [[0, N.D6, 0.044, 2.6], [16, N.A5, 0.042, 2.4], [24, N.Fs5, 0.042, 2.8]]
      ]
    }
  };

  const BRIDGE_MELODY = [
    // A 段（前 16 砖：暮海起程，温柔铺展）
    N.G4, N.A4, N.B4, N.D5, N.E5, N.D5, N.B4, N.A4,
    N.B4, N.D5, N.E5, N.G5, N.E5, N.D5, N.B4, N.D5,
    // B 段（后 16 砖：海心托举，攀升至高潮再温柔落岸）
    N.E5, N.G5, N.A5, N.B5, N.A5, N.G5, N.E5, N.D5,
    N.E5, N.G5, N.B5, N.D6, N.B5, N.A5, N.G5, N.G5
  ];

  const DRAMATIC_THEMES = new Set(["prologue_titan", "prologue_rain", "ch1_dawn", "ch3_embrace"]);

  // 全套 10 首真实母带音轨槽位（放入 assets/bgm/<key>.mp3 或 .ogg 后自动启用，缺失时自动回退合成乐章）
  const BGM_TRACKS = {
    menu: "assets/bgm/menu",
    ch1_tower: "assets/bgm/ch1_tower",
    ch1_dawn: "assets/bgm/ch1_dawn",
    ch2_sea: "assets/bgm/ch2_sea",
    ch3_lake: "assets/bgm/ch3_lake",
    epilogue: "assets/bgm/epilogue",
    prologue_gold: "assets/bgm/prologue_gold",
    prologue_titan: "assets/bgm/prologue_titan",
    prologue_rain: "assets/bgm/prologue_rain",
    ch3_embrace: "assets/bgm/ch3_embrace"
  };

  const NEXT_TRACK_MAP = {
    menu: "prologue_gold",
    prologue_gold: "prologue_titan",
    prologue_titan: "prologue_rain",
    prologue_rain: "ch1_tower",
    ch1_tower: "ch1_dawn",
    ch1_dawn: "ch2_sea",
    ch2_sea: "ch3_lake",
    ch3_lake: "ch3_embrace",
    ch3_embrace: "epilogue",
    epilogue: "menu"
  };

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.startedAmbient = false;
      this.masterGain = null;
      this.compressor = null;
      this.convolver = null;
      this.fxInput = null;
      this.bgmFilter = null;
      this.bgmGain = null;
      this.bgmReverbSend = null;
      this.windGain = null;
      this.windFilter = null;
      this.rainGain = null;
      this.rainFilter = null;
      this.seqInterval = null;
      this._nextStepTime = 0;
      this._currentStep = 0;
      this._phraseIdx = 0;
      this._activeThemeKey = null;
      this._pendingThemeKey = null;
      this._bgmDuckUntil = 0;
      this._bgmFadeUntil = 0;
      this._melodyDuckUntil = 0;
      this._lastChargeTick = 0;
      this._lastTypewriterTick = 0;
      this._sfxNoteIdx = 0;
      this._trackBuffers = {};
      this._trackState = {};
      this._trackLoadAt = {};
      this._activeTrack = null;
      this._usingRealTrack = false;
      this._bgmFileProtocol = typeof location !== "undefined" && location.protocol === "file:";
      this._htmlTracks = {};
      this._activeHtmlTrack = null;
      this._fadingHtmlTracks = [];
      this.trackFilter = null;
      this.trackMasterGain = null;
      this.ambientState = {
        prologueScene: null,
        chapterIndex: 0,
        actIndex: 0,
        worldBlend: 0,
        harmony: true,
        chargeBoost: 0,
        windIntensity: 0,
        rainIntensity: 0,
        tideIntensity: 0,
        dawnBlend: 0,
        coastWarmth: 0,
        inEmbrace: false,
        readerDim: false,
        inMenu: false,
        playing: false
      };

      this._isMobileAudio =
        typeof window !== "undefined" &&
        ((typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches) ||
          /MicroMessenger|Android|iPhone|iPad|iPod/i.test((navigator && navigator.userAgent) || ""));

      // 移动端 / 标签页切后台自动静音并清空前瞻排程，回前台恢复（兼容 iOS Safari / 微信 interrupted）
      if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
        document.addEventListener("visibilitychange", () => this._handleVisibilityChange());
        document.addEventListener("WeixinJSBridgeReady", () => {
          this.init();
        }, false);
      }
      if (typeof window !== "undefined" && window.WeixinJSBridge && typeof window.WeixinJSBridge.invoke === "function") {
        try {
          window.WeixinJSBridge.invoke("getNetworkType", {}, () => this.init());
        } catch (e) {}
      }
      if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
        window.addEventListener("touchend", () => {
          if (!this.ctx || (typeof document !== "undefined" && document.hidden)) return;
          if (this.ctx.state !== "running") {
            this.ctx.resume().catch(() => {});
          }
          if (this._bgmFileProtocol && this._activeHtmlTrack && this._activeHtmlTrack.audio.paused && !this.muted) {
            const pr = this._activeHtmlTrack.audio.play();
            if (pr && pr.catch) pr.catch(() => {});
          }
        }, { passive: true });
      }
    }

    _handleVisibilityChange() {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      if (document.hidden) {
        this._nextStepTime = 0;
        this.masterGain.gain.setTargetAtTime(0, now, 0.06);
        if (this._activeHtmlTrack && this._activeHtmlTrack.audio) {
          try { this._activeHtmlTrack.audio.pause(); } catch (e) {}
        }
        this._fadingHtmlTracks.forEach((item) => {
          try { item.audio.pause(); } catch (e) {}
        });
      } else {
        this._nextStepTime = 0;
        if (this.ctx.state !== "running") {
          this.ctx.resume().catch(() => {});
        }
        this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.72, now, 0.14);
        if (this._bgmFileProtocol && this._activeHtmlTrack && !this.muted) {
          const pr = this._activeHtmlTrack.audio.play();
          if (pr && pr.catch) pr.catch(() => {});
        }
      }
      this._syncHtmlTrackVolumes();
    }

    _createReverbIR(ctx, duration = 2.2) {
      const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
      const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const data = buffer.getChannelData(ch);
        const alpha = ch === 0 ? 0.22 : 0.20;
        let lp = 0;
        for (let i = 0; i < length; i++) {
          const t = i / length;
          const white = Math.random() * 2 - 1;
          lp += alpha * (white - lp);
          const fadeIn = t < 0.008 ? t / 0.008 : 1;
          const decay = Math.pow(1 - t, 2.8);
          data[i] = lp * fadeIn * decay;
        }
      }
      return buffer;
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this._buildGraph();
      }
      if (this.ctx && this.ctx.state !== "running") {
        this.ctx.resume().catch(() => {});
      }
      if (!this.startedAmbient && this.ctx) {
        this._startAmbientBeds();
        this._startSequencer();
        this.startedAmbient = true;
        const firstKey = this._resolveThemeKey() || "menu";
        this._ensureTrackLoaded(firstKey);
        if (this._isMobileAudio) {
          const nextKey = NEXT_TRACK_MAP[firstKey];
          if (nextKey) {
            setTimeout(() => this._ensureTrackLoaded(nextKey), 450);
          }
        } else {
          const preloadQueue = [
            "menu", "prologue_gold", "prologue_titan", "prologue_rain",
            "ch1_tower", "ch1_dawn", "ch2_sea", "ch3_lake", "ch3_embrace", "epilogue"
          ].filter((k) => k !== firstKey);
          preloadQueue.forEach((k, idx) => {
            setTimeout(() => this._ensureTrackLoaded(k), 260 + idx * 280);
          });
        }
      }
      if (this._bgmFileProtocol && this._activeHtmlTrack && this._activeHtmlTrack.audio.paused && !this.muted) {
        const pr = this._activeHtmlTrack.audio.play();
        if (pr && pr.catch) pr.catch(() => {});
      }
    }

    _buildGraph() {
      const ctx = this.ctx;
      const isHidden = typeof document !== "undefined" && document.hidden;

      // 母带轻度压缩器，防止多音叠加与手机外放破音
      this.compressor = ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -14;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 3.5;
      this.compressor.attack.value = 0.015;
      this.compressor.release.value = 0.22;
      this.compressor.connect(ctx.destination);

      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = (this.muted || isHidden) ? 0 : 0.72;
      this.masterGain.connect(this.compressor);

      this.fxInput = ctx.createGain();
      this.fxInput.gain.value = 0.52;

      // 2.2s 立体声暖大厅卷积混响总线（替代双抽头延迟回路）
      this.convolver = ctx.createConvolver();
      this.convolver.buffer = this._createReverbIR(ctx, 2.2);

      const reverbTone = ctx.createBiquadFilter();
      reverbTone.type = "lowpass";
      reverbTone.frequency.value = 3200;

      const wetGain = ctx.createGain();
      wetGain.gain.value = 0.40;

      this.fxInput.connect(this.convolver);
      this.convolver.connect(reverbTone);
      reverbTone.connect(wetGain);
      wetGain.connect(this.masterGain);

      // 独立 BGM 总线：动态低通 -> 音量衰减(readerDim / 乐章过渡) -> 干声 + 暖大厅混响
      this.bgmFilter = ctx.createBiquadFilter();
      this.bgmFilter.type = "lowpass";
      this.bgmFilter.frequency.value = 4600;
      this.bgmFilter.Q.value = 0.7;

      this.bgmGain = ctx.createGain();
      this.bgmGain.gain.value = 1.0;

      this.bgmReverbSend = ctx.createGain();
      this.bgmReverbSend.gain.value = 0.45;

      this.bgmFilter.connect(this.bgmGain);
      this.bgmGain.connect(this.masterGain);
      this.bgmGain.connect(this.bgmReverbSend);
      this.bgmReverbSend.connect(this.fxInput);

      // 真实母带音轨双轨交叉淡入总线（共用 masterGain / compressor / visibilitychange 静音）
      this.trackFilter = ctx.createBiquadFilter();
      this.trackFilter.type = "lowpass";
      this.trackFilter.frequency.value = 18000;
      this.trackFilter.Q.value = 0.65;

      this.trackMasterGain = ctx.createGain();
      this.trackMasterGain.gain.value = 0.85;

      this.trackFilter.connect(this.trackMasterGain);
      this.trackMasterGain.connect(this.masterGain);

      // 共享噪声缓冲
      const bufferSize = ctx.sampleRate * 2;
      this.noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const out = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) out[i] = Math.random() * 2 - 1;
    }

    _startAmbientBeds() {
      const ctx = this.ctx;

      // 风声/极光气流通道（静态 5 振荡器长音已由动态和声垫替代）
      const windSrc = ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;
      this.windFilter = ctx.createBiquadFilter();
      this.windFilter.type = "bandpass";
      this.windFilter.frequency.value = 620;
      this.windFilter.Q.value = 1.8;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0.0001;
      windSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windSrc.start();

      // 雨幕/海浪氛围噪声通道
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = this.noiseBuffer;
      rainSrc.loop = true;
      this.rainFilter = ctx.createBiquadFilter();
      this.rainFilter.type = "lowpass";
      this.rainFilter.frequency.value = 900;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = 0.0001;
      rainSrc.connect(this.rainFilter);
      this.rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainSrc.start();
    }

    /* ---------- 前瞻节拍音序器 (Lookahead Step Sequencer) ---------- */
    _startSequencer() {
      clearInterval(this.seqInterval);
      this._nextStepTime = 0;
      this.seqInterval = setInterval(() => this._tickSequencer(), LOOKAHEAD_MS);
    }

    _resolveThemeKey() {
      if (typeof document !== "undefined") {
        const av = document.getElementById("articleView");
        if (av && av.classList && av.classList.contains("visible")) return "epilogue";
      }
      const s = this.ambientState;
      if (s.prologueScene !== null && s.prologueScene !== undefined) {
        if (s.prologueScene <= 2) return "prologue_gold";
        if (s.prologueScene === 3) return "prologue_titan";
        return "prologue_rain";
      }
      if (!s.playing && s.inMenu) return "menu";
      if (!s.playing) return null;
      if (s.inEmbrace) return "ch3_embrace";
      if (s.chapterIndex === 0 && (s.dawnBlend || 0) > 0.35) return "ch1_dawn";
      if (s.chapterIndex === 0) return "ch1_tower";
      if (s.chapterIndex === 1) return "ch2_sea";
      if (s.chapterIndex === 2) return "ch3_lake";
      return "epilogue";
    }

    _ensureTrackLoaded(key) {
      if (!key || !BGM_TRACKS[key] || !this.ctx) return;
      if (this._bgmFileProtocol) {
        if (this._htmlTracks[key]) return;
        const base = BGM_TRACKS[key];
        const audio = new Audio();
        audio.preload = "auto";
        audio.loop = true;
        audio.volume = 0;
        const rec = { key, audio, state: "loading", fade: 0, triedOgg: false };
        this._htmlTracks[key] = rec;
        const markReady = () => {
          if (rec.state !== "missing") rec.state = "ready";
        };
        audio.addEventListener("canplay", markReady, { once: true });
        audio.addEventListener("loadeddata", markReady, { once: true });
        audio.addEventListener("error", () => {
          if (!rec.triedOgg) {
            rec.triedOgg = true;
            audio.src = `${base}.ogg`;
          } else {
            rec.state = "missing";
          }
        });
        audio.src = `${base}.mp3`;
        return;
      }
      const st = this._trackState[key];
      if (st === "loading" || st === "ready" || st === "missing") return;
      this._trackState[key] = "loading";
      this._trackLoadAt[key] = typeof performance !== "undefined" ? performance.now() : Date.now();
      const base = BGM_TRACKS[key];

      const tryLoad = (url, fallbackUrl) => {
        fetch(url)
          .then((res) => {
            if (!res.ok) throw new Error("not found");
            return res.arrayBuffer();
          })
          .then((buf) => this.ctx.decodeAudioData(buf))
          .then((audioBuf) => {
            this._trackBuffers[key] = audioBuf;
            this._trackState[key] = "ready";
          })
          .catch(() => {
            if (fallbackUrl) {
              tryLoad(fallbackUrl, null);
            } else {
              this._trackState[key] = "missing";
            }
          });
      };
      tryLoad(`${base}.mp3`, `${base}.ogg`);
    }

    _fadeOutTrack(track, duration = 1.4) {
      if (!track || !this.ctx) return;
      const now = this.ctx.currentTime;
      try {
        track.gain.gain.cancelScheduledValues(now);
        const cur = Math.max(0.0001, track.gain.gain.value || 0.0001);
        track.gain.gain.setValueAtTime(cur, now);
        track.gain.gain.linearRampToValueAtTime(0.0001, now + duration);
        track.src.stop(now + duration + 0.06);
      } catch (e) {}
    }

    _computeHtmlTrackVolume() {
      const hidden = typeof document !== "undefined" && document.hidden;
      if (this.muted || hidden || !this.ctx) return 0;
      const s = this.ambientState;
      const now = this.ctx.currentTime;
      const melodyMult = now < this._melodyDuckUntil ? 0.62 : 1.0;
      const baseTrack = (s.readerDim ? 0.62 : 0.85) + (s.chargeBoost || 0) * 0.08;
      return Math.max(0, Math.min(1, baseTrack * melodyMult * 0.72));
    }

    _syncHtmlTrackVolumes() {
      if (!this._bgmFileProtocol) return;
      const targetVol = this._computeHtmlTrackVolume();
      if (this._activeHtmlTrack && this._activeHtmlTrack.audio) {
        this._activeHtmlTrack.audio.volume = Math.max(0, Math.min(1, this._activeHtmlTrack.fade * targetVol));
      }
      for (let i = 0; i < this._fadingHtmlTracks.length; i++) {
        const item = this._fadingHtmlTracks[i];
        if (item && item.audio) {
          item.audio.volume = Math.max(0, Math.min(1, item.fade * targetVol));
        }
      }
    }

    _syncHtmlTrack(desiredKey) {
      const targetVol = this._computeHtmlTrackVolume();
      const fadeSec = desiredKey && DRAMATIC_THEMES.has(desiredKey) ? 0.9 : 1.4;
      const stepFade = (LOOKAHEAD_MS / 1000) / fadeSec;

      for (let i = this._fadingHtmlTracks.length - 1; i >= 0; i--) {
        const item = this._fadingHtmlTracks[i];
        item.fade = Math.max(0, item.fade - stepFade);
        item.audio.volume = Math.max(0, Math.min(1, item.fade * targetVol));
        if (item.fade <= 0.005) {
          try { item.audio.pause(); } catch (e) {}
          try { item.audio.currentTime = 0; } catch (e) {}
          item.fade = 0;
          this._fadingHtmlTracks.splice(i, 1);
        }
      }

      if (desiredKey && BGM_TRACKS[desiredKey]) {
        this._ensureTrackLoaded(desiredKey);
        const rec = this._htmlTracks[desiredKey];
        if (rec && rec.state !== "missing") {
          if (this._activeHtmlTrack !== rec) {
            if (this._activeHtmlTrack && !this._fadingHtmlTracks.includes(this._activeHtmlTrack)) {
              this._fadingHtmlTracks.push(this._activeHtmlTrack);
            }
            const fIdx = this._fadingHtmlTracks.indexOf(rec);
            if (fIdx >= 0) this._fadingHtmlTracks.splice(fIdx, 1);
            this._activeHtmlTrack = rec;
            rec.fade = Math.max(rec.fade, 0.02);
          }
          rec.fade = Math.min(1, rec.fade + stepFade);
          rec.audio.volume = Math.max(0, Math.min(1, rec.fade * targetVol));
          const hidden = typeof document !== "undefined" && document.hidden;
          if (rec.audio.paused && !this.muted && !hidden) {
            const pr = rec.audio.play();
            if (pr && pr.catch) pr.catch(() => {});
          }
          this._usingRealTrack = true;
          return true;
        }
      }

      if (this._activeHtmlTrack) {
        if (!this._fadingHtmlTracks.includes(this._activeHtmlTrack)) {
          this._fadingHtmlTracks.push(this._activeHtmlTrack);
        }
        this._activeHtmlTrack = null;
      }
      this._usingRealTrack = false;
      return false;
    }

    _pruneMobileTrackCache(desiredKey) {
      if (!this._isMobileAudio) return;
      const keys = Object.keys(this._trackBuffers);
      if (keys.length <= 3) return;
      const keep = new Set([desiredKey]);
      const nextKey = NEXT_TRACK_MAP[desiredKey];
      if (nextKey) keep.add(nextKey);
      if (this._activeTrack && this._activeTrack.key) keep.add(this._activeTrack.key);
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (Object.keys(this._trackBuffers).length <= 3) break;
        if (!keep.has(k)) {
          delete this._trackBuffers[k];
          this._trackState[k] = undefined;
          delete this._trackLoadAt[k];
        }
      }
    }

    _syncRealTrack(desiredKey) {
      if (this._bgmFileProtocol) return this._syncHtmlTrack(desiredKey);
      if (!this.ctx || !this.trackFilter) return false;
      if (desiredKey && BGM_TRACKS[desiredKey]) {
        this._ensureTrackLoaded(desiredKey);
      }
      const ready = Boolean(desiredKey && this._trackState[desiredKey] === "ready" && this._trackBuffers[desiredKey]);
      if (ready) {
        this._usingRealTrack = true;
        if (!this._activeTrack || this._activeTrack.key !== desiredKey) {
          const fadeSec = DRAMATIC_THEMES.has(desiredKey) ? 0.9 : 1.4;
          const prev = this._activeTrack;
          if (prev) this._fadeOutTrack(prev, fadeSec);
          try {
            const now = this.ctx.currentTime;
            const src = this.ctx.createBufferSource();
            src.buffer = this._trackBuffers[desiredKey];
            src.loop = true;
            const gain = this.ctx.createGain();
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(1.0, now + fadeSec);
            src.connect(gain);
            gain.connect(this.trackFilter);
            src.start(now);
            this._activeTrack = { key: desiredKey, src, gain };
            if (this._isMobileAudio) {
              const nextKey = NEXT_TRACK_MAP[desiredKey];
              this._pruneMobileTrackCache(desiredKey);
              if (nextKey && !this._trackState[nextKey]) {
                setTimeout(() => {
                  this._ensureTrackLoaded(nextKey);
                  this._pruneMobileTrackCache(desiredKey);
                }, 600);
              }
            }
          } catch (e) {
            this._activeTrack = null;
            this._usingRealTrack = false;
            return false;
          }
        }
        return true;
      }

      if (this._activeTrack) {
        this._fadeOutTrack(this._activeTrack, 1.4);
        this._activeTrack = null;
      }
      this._usingRealTrack = false;
      return false;
    }

    _tickSequencer() {
      const hidden = typeof document !== "undefined" && document.hidden;
      if (!this.ctx || this.muted || hidden || this.ctx.state !== "running") {
        this._nextStepTime = 0;
        this._syncHtmlTrackVolumes();
        return;
      }

      const desiredKey = this._resolveThemeKey();
      if (!desiredKey) {
        if (this._bgmFileProtocol) {
          this._syncHtmlTrack(null);
        }
        if (this._activeTrack) {
          this._fadeOutTrack(this._activeTrack, 0.8);
          this._activeTrack = null;
        }
        this._usingRealTrack = false;
        this._activeThemeKey = null;
        this._pendingThemeKey = null;
        this._nextStepTime = 0;
        return;
      }

      // 若对应真实母带音轨已就绪，执行双轨 0.9s/1.4s 交叉淡入并静音合成 BGM 排程
      const wasUsingReal = this._usingRealTrack;
      if (this._syncRealTrack(desiredKey)) {
        const nowReal = this.ctx.currentTime;
        if (!wasUsingReal && this._usingRealTrack && this.bgmGain) {
          this._bgmFadeUntil = nowReal + 0.36;
          this.bgmGain.gain.cancelScheduledValues(nowReal);
          const curBgm = Math.max(0.0001, this.bgmGain.gain.value || 0.0001);
          this.bgmGain.gain.setValueAtTime(curBgm, nowReal);
          this.bgmGain.gain.linearRampToValueAtTime(0.0001, nowReal + 0.35);
        }
        this._activeThemeKey = desiredKey;
        this._pendingThemeKey = null;
        this._nextStepTime = 0;
        this._applyMusicGains(nowReal, false);
        return;
      }

      // http:// 模式下目标母带仍在 1.6s 解码窗内时暂缓启用合成兜底，避免母带落定瞬间撞音
      if (!this._bgmFileProtocol && BGM_TRACKS[desiredKey] && this._trackState[desiredKey] === "loading") {
        const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
        const loadAt = this._trackLoadAt[desiredKey] || nowMs;
        if (nowMs - loadAt < 1600) {
          this._nextStepTime = 0;
          return;
        }
      }

      const now = this.ctx.currentTime;
      // 真母带切回合成乐章时施加 1.4s 柔滑淡入，并用 _bgmFadeUntil 防止 _applyMusicGains / isImmediateCue 提前覆盖
      if (wasUsingReal && !this._usingRealTrack && this.bgmGain) {
        this._bgmFadeUntil = now + 1.4;
        const s = this.ambientState;
        const melodyMult = now < this._melodyDuckUntil ? 0.62 : 1.0;
        const targetBgm = ((s.readerDim ? 0.75 : 1.0) + (s.chargeBoost || 0) * 0.10) * melodyMult;
        this.bgmGain.gain.cancelScheduledValues(now);
        this.bgmGain.gain.setValueAtTime(0.0001, now);
        this.bgmGain.gain.linearRampToValueAtTime(Math.max(0.0002, targetBgm), now + 1.4);
        this._activeThemeKey = desiredKey;
        this._pendingThemeKey = null;
        this._currentStep = 0;
        this._phraseIdx = 0;
        this._nextStepTime = now + 0.06;
      }
      this._applyMusicGains(now, false);
      if (!this._activeThemeKey) {
        this._activeThemeKey = desiredKey;
        this._pendingThemeKey = null;
        this._currentStep = 0;
        this._phraseIdx = 0;
        this._nextStepTime = now + 0.06;
      } else if (desiredKey !== this._activeThemeKey) {
        this._pendingThemeKey = desiredKey;
      }

      // 防止切后台或长时间卡顿导致音符堆积
      if (this._nextStepTime === 0 || this._nextStepTime < now - 0.1) {
        this._nextStepTime = now + 0.05;
      }

      while (this._nextStepTime < now + SCHEDULE_AHEAD_SEC) {
        if (this._pendingThemeKey) {
          const isImmediateCue =
            DRAMATIC_THEMES.has(this._pendingThemeKey) ||
            DRAMATIC_THEMES.has(this._activeThemeKey) ||
            (this._pendingThemeKey === "menu" && this._activeThemeKey !== "menu") ||
            (this._pendingThemeKey === "epilogue" && this._activeThemeKey === "menu");
          const onBeat = this._currentStep % 2 === 0;
          const onBar = this._currentStep % 8 === 0;
          if ((isImmediateCue && onBeat) || onBar) {
            if (isImmediateCue && this.bgmGain && now >= (this._bgmFadeUntil || 0)) {
              const target = this.ambientState.readerDim ? 0.75 : 1.0;
              this._bgmDuckUntil = now + 0.22;
              this.bgmGain.gain.cancelScheduledValues(now);
              this.bgmGain.gain.setTargetAtTime(0.18, now, 0.04);
              this.bgmGain.gain.setTargetAtTime(target, now + 0.12, 0.14);
            }
            this._activeThemeKey = this._pendingThemeKey;
            this._pendingThemeKey = null;
            this._currentStep = 0;
            this._phraseIdx = 0;
          }
        }

        const theme = THEMES[this._activeThemeKey];
        if (!theme) break;
        const stepDur = (60 / theme.bpm) / 2; // 八分音符时值
        this._scheduleStep(this._activeThemeKey, theme, this._currentStep, this._phraseIdx, this._nextStepTime, stepDur);

        this._nextStepTime += stepDur;
        this._currentStep = (this._currentStep + 1) % 32;
        if (this._currentStep === 0) {
          this._phraseIdx = (this._phraseIdx + 1) % 2;
        }
      }
    }

    _scheduleStep(key, theme, step, phraseIdx, time, stepDur) {
      const barIdx = Math.floor(step / 8);
      const beatStep = step % 8;
      const bar = theme.bars[phraseIdx][barIdx];
      const barDur = stepDur * 8;
      const s = this.ambientState;

      // 1. 每小节换和弦：暖弦乐垫平滑托底
      if (beatStep === 0 && bar && bar.pad) {
        let cutoff = theme.padCutoff || 1100;
        if (key === "ch3_lake" && s.worldBlend > 0.5) cutoff += 520;
        else if (key === "ch3_lake" && s.actIndex === 1 && !s.harmony) cutoff -= 260;
        this.playChordPad(bar.pad, barDur, theme.padVol || 0.072, time, cutoff);
      }

      // 2. 低音 / 大提琴脉冲声部
      if (bar && bar.bass) {
        if (key === "ch1_tower") {
          const tide = Math.max(0, Math.min(1, s.tideIntensity || 0));
          const isPulseStep = beatStep === 0 || beatStep === 4 || (tide > 0.25 && (beatStep === 2 || beatStep === 6));
          if (isPulseStep) {
            const accent = beatStep === 0 ? 1.0 : 0.78;
            this.playBassPulse(bar.bass, stepDur * 1.45, 0.078 * accent, time, 1.0 + tide * 0.55);
          }
        } else if (key === "prologue_titan") {
          if (bar.pulseSteps && bar.pulseSteps.includes(beatStep)) {
            this.playBassPulse(bar.bass, stepDur * 1.8, 0.090, time, 0.85);
          }
        } else if (beatStep === 0) {
          this.playBassPulse(bar.bass, barDur * 0.75, 0.068, time, 0.72);
        } else if ((key === "menu" || key === "epilogue" || key === "ch2_sea") && beatStep === 4) {
          this.playBassPulse(bar.bass * 1.5, stepDur * 2.6, 0.044, time, 0.65);
        }
      }

      // 3. 伴奏分解和弦 / 拨弦声部
      if (key === "ch2_sea" && bar && bar.pluck) {
        if (beatStep % 2 === 0) {
          const pn = bar.pluck[Math.floor(beatStep / 2) % bar.pluck.length];
          if (pn) this.playPluck(pn, stepDur * 1.8, 0.058, time);
        }
        if (bar.arp && (beatStep === 1 || beatStep === 3 || beatStep === 5 || beatStep === 7)) {
          const an = bar.arp[beatStep % bar.arp.length];
          if (an) this.playSoftPiano(an, stepDur * 2.8, 0.048, time, true);
        }
      } else if (bar && bar.arp) {
        const arpNote = bar.arp[beatStep];
        if (arpNote) {
          const arpVol = key === "ch1_tower" ? 0.058 : key === "prologue_gold" ? 0.052 : 0.055;
          const arpDur = key === "ch1_tower" ? stepDur * 2.1 : stepDur * 3.2;
          this.playSoftPiano(arpNote, arpDur, arpVol, time, true);
        }
      }

      // 4. 固定主题旋律声部
      const melList = theme.melody && theme.melody[phraseIdx];
      if (melList) {
        for (let i = 0; i < melList.length; i++) {
          const item = melList[i];
          if (item[0] === step) {
            this.playSoftPiano(item[1], stepDur * (item[2] + 1.2), item[3], time, true);
          }
        }
      }

      // 5. 水晶钟琴高音点缀与第三章里世界空灵副旋律
      const celList = theme.celesta && theme.celesta[phraseIdx];
      if (celList) {
        for (let i = 0; i < celList.length; i++) {
          const item = celList[i];
          if (item[0] === step) {
            this.playCelesta(item[1], item[3] || 1.9, item[2], time);
          }
        }
      }
      if (key === "ch3_lake" && s.worldBlend > 0.5 && theme.mirrorCelesta) {
        const mList = theme.mirrorCelesta[phraseIdx];
        if (mList) {
          for (let i = 0; i < mList.length; i++) {
            const item = mList[i];
            if (item[0] === step) {
              this.playCelesta(item[1], 2.1, item[2], time);
            }
          }
        }
      }
    }

    updateAmbient(params) {
      if (params && params.playing !== undefined) {
        if (!("readerDim" in params)) this.ambientState.readerDim = false;
        if (!("dawnBlend" in params)) this.ambientState.dawnBlend = 0;
        if (!("inEmbrace" in params)) this.ambientState.inEmbrace = false;
        if (!("coastWarmth" in params)) this.ambientState.coastWarmth = 0;
      }
      Object.assign(this.ambientState, params);
      if (!this.ctx || !this.windGain || !this.rainGain) return;
      const now = this.ctx.currentTime;
      const s = this.ambientState;

      let bgmCut = 4600;
      let targetWind = 0.0001;
      let targetRain = 0.0001;
      let rainCut = 900;

      if (!s.playing && s.inMenu) {
        bgmCut = 4400;
      } else if (s.prologueScene !== null && s.prologueScene !== undefined) {
        if (s.prologueScene <= 2) {
          bgmCut = 4200;
        } else if (s.prologueScene === 3) {
          bgmCut = 5200;
          targetWind = s.playing ? 0.032 : 0.0001;
        } else {
          bgmCut = 3200;
          targetWind = s.playing ? 0.012 : 0.0001;
          targetRain = s.playing ? 0.026 : 0.0001;
          rainCut = 1220;
        }
      } else {
        if (s.chapterIndex === 0) {
          bgmCut = 3100 + (s.tideIntensity || 0) * 1800;
          targetRain = s.playing ? 0.024 + (s.tideIntensity || 0) * 0.022 : 0.0001;
          rainCut = 1200 + (s.tideIntensity || 0) * 600;
        } else if (s.chapterIndex === 1) {
          bgmCut = 4200 + (s.coastWarmth || 0) * 1400 + (s.windIntensity || 0) * 900;
          targetRain = s.playing ? 0.012 + Math.sin(now * 0.45) * 0.005 : 0.0001;
          rainCut = 420;
        } else if (s.chapterIndex === 3) {
          bgmCut = 4800;
        } else {
          bgmCut = 3800 + (s.worldBlend || 0) * 2400;
          if (s.actIndex === 1 && !s.harmony) bgmCut -= 900;
        }
        targetWind = s.playing ? Math.min(0.11, (s.windIntensity || 0) * 0.1) : 0.0001;
      }

      if (s.readerDim) bgmCut = Math.min(bgmCut, 2900);
      bgmCut += (s.chargeBoost || 0) * 1200;

      if (this.bgmFilter) {
        this.bgmFilter.frequency.setTargetAtTime(Math.max(900, Math.min(8200, bgmCut)), now, 0.18);
      }
      if (this.trackFilter) {
        const trackCut = s.readerDim ? 2200 : (s.worldBlend > 0.5 ? 16000 : 12000);
        this.trackFilter.frequency.setTargetAtTime(trackCut, now, 0.28);
      }
      this._applyMusicGains(now, false);

      this.windGain.gain.setTargetAtTime(targetWind, now, 0.08);
      this.windFilter.frequency.setTargetAtTime(620 + (s.windIntensity || 0) * 580, now, 0.09);
      this.windFilter.Q.setTargetAtTime(2.3, now, 0.1);

      this.rainGain.gain.setTargetAtTime(Math.max(0.0001, targetRain), now, 0.2);
      this.rainFilter.frequency.setTargetAtTime(rainCut, now, 0.2);
    }

    _applyMusicGains(now, immediateDuck = false) {
      if (!this.ctx) return;
      const s = this.ambientState;
      const melodyDucking = now < this._melodyDuckUntil;
      const cueDucking = now < this._bgmDuckUntil;
      const bgmFading = now < (this._bgmFadeUntil || 0);
      const melodyMult = melodyDucking ? 0.62 : 1.0;
      const tau = (immediateDuck || melodyDucking) ? 0.05 : 0.42;

      if (this.bgmGain && !this._usingRealTrack && !cueDucking && !bgmFading) {
        const baseBgm = (s.readerDim ? 0.75 : 1.0) + (s.chargeBoost || 0) * 0.10;
        this.bgmGain.gain.setTargetAtTime(baseBgm * melodyMult, now, tau);
      }
      if (this.trackMasterGain) {
        const baseTrack = (s.readerDim ? 0.62 : 0.85) + (s.chargeBoost || 0) * 0.08;
        this.trackMasterGain.gain.setTargetAtTime(baseTrack * melodyMult, now, tau);
      }
      this._syncHtmlTrackVolumes();
    }

    triggerMusicDuck(holdSec = 1.8) {
      if (!this.ctx || this.muted || (typeof document !== "undefined" && document.hidden)) return;
      const now = this.ctx.currentTime;
      this._melodyDuckUntil = Math.max(this._melodyDuckUntil, now + holdSec);
      this._applyMusicGains(now, true);
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.ctx && this.masterGain) {
        const hidden = typeof document !== "undefined" && document.hidden;
        this.masterGain.gain.setTargetAtTime((this.muted || hidden) ? 0 : 0.72, this.ctx.currentTime, 0.05);
      }
      if (this._bgmFileProtocol) {
        const hidden = typeof document !== "undefined" && document.hidden;
        if (this.muted || hidden) {
          if (this._activeHtmlTrack && this._activeHtmlTrack.audio) {
            try { this._activeHtmlTrack.audio.pause(); } catch (e) {}
          }
          this._fadingHtmlTracks.forEach((item) => {
            try { item.audio.pause(); } catch (e) {}
          });
        } else if (this._activeHtmlTrack && this._activeHtmlTrack.audio) {
          const pr = this._activeHtmlTrack.audio.play();
          if (pr && pr.catch) pr.catch(() => {});
        }
        this._syncHtmlTrackVolumes();
      }
      return this.muted;
    }

    /* ---------- 5 种纯代码表现力乐器（均支持精确 startTime 排程与自动释放） ---------- */
    playSoftPiano(freq, duration = 2.4, vol = 0.09, startTime = null, useBgmBus = false) {
      if (this.muted || !this.ctx || !freq || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const t = startTime !== null ? startTime : this.ctx.currentTime;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        const startCut = Math.min(2600, Math.max(820, freq * (2.2 + vol * 9)));
        const endCut = Math.max(480, freq * 1.35);
        filter.frequency.setValueAtTime(startCut, t);
        filter.frequency.exponentialRampToValueAtTime(Math.min(startCut, endCut), t + Math.max(0.18, duration * 0.55));
        filter.Q.value = 0.65;

        if (useBgmBus && this.bgmFilter) {
          filter.connect(this.bgmFilter);
        } else {
          filter.connect(this.masterGain);
          if (this.fxInput) filter.connect(this.fxInput);
        }

        // 12ms 温暖毛毡/木质琴槌触键拟音（显式 stop 防节点泄漏）
        if (this.noiseBuffer) {
          const hSrc = this.ctx.createBufferSource();
          hSrc.buffer = this.noiseBuffer;
          const hFilter = this.ctx.createBiquadFilter();
          hFilter.type = "bandpass";
          hFilter.frequency.setValueAtTime(Math.min(1400, Math.max(320, freq * 1.4)), t);
          hFilter.Q.value = 1.1;
          const hGain = this.ctx.createGain();
          hGain.gain.setValueAtTime(0.0002, t);
          hGain.gain.linearRampToValueAtTime(vol * 0.22, t + 0.003);
          hGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
          hSrc.connect(hFilter);
          hFilter.connect(hGain);
          hGain.connect(filter);
          hSrc.start(t, Math.random() * 1.2, 0.02);
          hSrc.stop(t + 0.025);
        }

        // ±3 cents 微失谐双弦基频，告别单正弦干涩电子味
        const osc1a = this.ctx.createOscillator();
        const g1a = this.ctx.createGain();
        osc1a.type = "sine";
        osc1a.frequency.setValueAtTime(freq, t);
        osc1a.detune.setValueAtTime(-3, t);
        g1a.gain.setValueAtTime(0.0005, t);
        g1a.gain.linearRampToValueAtTime(vol * 0.56, t + 0.020);
        g1a.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        osc1a.connect(g1a);
        g1a.connect(filter);

        const osc1b = this.ctx.createOscillator();
        const g1b = this.ctx.createGain();
        osc1b.type = "sine";
        osc1b.frequency.setValueAtTime(freq, t);
        osc1b.detune.setValueAtTime(3, t);
        g1b.gain.setValueAtTime(0.0005, t);
        g1b.gain.linearRampToValueAtTime(vol * 0.54, t + 0.024);
        g1b.gain.exponentialRampToValueAtTime(0.0001, t + duration * 0.96);
        osc1b.connect(g1b);
        g1b.connect(filter);

        const osc2 = this.ctx.createOscillator();
        const g2 = this.ctx.createGain();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(freq * 2, t);
        g2.gain.setValueAtTime(0.0003, t);
        g2.gain.linearRampToValueAtTime(vol * 0.16, t + 0.018);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + duration * 0.38);
        osc2.connect(g2);
        g2.connect(filter);

        const osc3 = this.ctx.createOscillator();
        const g3 = this.ctx.createGain();
        osc3.type = "sine";
        osc3.frequency.setValueAtTime(freq * 3, t);
        g3.gain.setValueAtTime(0.0002, t);
        g3.gain.linearRampToValueAtTime(vol * 0.032, t + 0.014);
        g3.gain.exponentialRampToValueAtTime(0.0001, t + duration * 0.18);
        osc3.connect(g3);
        g3.connect(filter);

        osc1a.start(t);
        osc1b.start(t);
        osc2.start(t);
        osc3.start(t);
        osc1a.stop(t + duration + 0.06);
        osc1b.stop(t + duration + 0.06);
        osc2.stop(t + duration + 0.06);
        osc3.stop(t + duration + 0.06);
      } catch (e) {}
    }

    playChordPad(freqs, duration = 3.2, vol = 0.075, startTime = null, cutoff = 1150) {
      if (this.muted || !this.ctx || !freqs || freqs.length === 0 || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const t = startTime !== null ? startTime : this.ctx.currentTime;
        const totalDur = duration + 0.55;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(Math.max(380, cutoff), t);
        filter.Q.value = 0.6;
        filter.connect(this.bgmFilter || this.masterGain);

        const env = this.ctx.createGain();
        const atk = Math.min(0.72, duration * 0.38);
        env.gain.setValueAtTime(0.0005, t);
        env.gain.linearRampToValueAtTime(vol / Math.max(2, freqs.length * 0.85), t + atk);
        env.gain.setValueAtTime(vol / Math.max(2, freqs.length * 0.85), t + Math.max(atk + 0.02, duration * 0.92));
        env.gain.exponentialRampToValueAtTime(0.0001, t + totalDur);
        env.connect(filter);

        freqs.forEach((f, idx) => {
          const oscA = this.ctx.createOscillator();
          oscA.type = (idx === 0 || cutoff <= 850) ? "sine" : "triangle";
          oscA.frequency.setValueAtTime(f, t);
          oscA.detune.setValueAtTime(-5, t);
          oscA.connect(env);
          oscA.start(t);
          oscA.stop(t + totalDur + 0.06);

          const oscB = this.ctx.createOscillator();
          oscB.type = "sine";
          oscB.frequency.setValueAtTime(f, t);
          oscB.detune.setValueAtTime(5, t);
          oscB.connect(env);
          oscB.start(t);
          oscB.stop(t + totalDur + 0.06);
        });
      } catch (e) {}
    }

    playCelesta(freq, duration = 1.9, vol = 0.055, startTime = null, useBgmBus = true) {
      if (this.muted || !this.ctx || !freq || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const t = startTime !== null ? startTime : this.ctx.currentTime;
        const out = this.ctx.createGain();
        out.gain.value = 1.0;
        if (useBgmBus && this.bgmFilter) {
          out.connect(this.bgmFilter);
        } else {
          out.connect(this.masterGain);
        }
        if (this.fxInput) {
          const shimmer = this.ctx.createGain();
          shimmer.gain.value = 0.25;
          out.connect(shimmer);
          shimmer.connect(this.fxInput);
        }

        const osc1 = this.ctx.createOscillator();
        const g1 = this.ctx.createGain();
        osc1.type = "sine";
        osc1.frequency.setValueAtTime(freq, t);
        g1.gain.setValueAtTime(0.0004, t);
        g1.gain.linearRampToValueAtTime(vol, t + 0.008);
        g1.gain.exponentialRampToValueAtTime(0.0001, t + duration);
        osc1.connect(g1);
        g1.connect(out);

        const osc2 = this.ctx.createOscillator();
        const g2 = this.ctx.createGain();
        osc2.type = "sine";
        osc2.frequency.setValueAtTime(freq * 2, t);
        g2.gain.setValueAtTime(0.0002, t);
        g2.gain.linearRampToValueAtTime(vol * 0.22, t + 0.006);
        g2.gain.exponentialRampToValueAtTime(0.0001, t + duration * 0.40);
        osc2.connect(g2);
        g2.connect(out);

        const osc3 = this.ctx.createOscillator();
        const g3 = this.ctx.createGain();
        osc3.type = "sine";
        osc3.frequency.setValueAtTime(freq * 3, t);
        g3.gain.setValueAtTime(0.0002, t);
        g3.gain.linearRampToValueAtTime(vol * 0.08, t + 0.005);
        g3.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
        osc3.connect(g3);
        g3.connect(out);

        osc1.start(t);
        osc2.start(t);
        osc3.start(t);
        osc1.stop(t + duration + 0.06);
        osc2.stop(t + duration + 0.06);
        osc3.stop(t + 0.24);
      } catch (e) {}
    }

    playPluck(freq, duration = 0.45, vol = 0.062, startTime = null) {
      if (this.muted || !this.ctx || !freq || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const t = startTime !== null ? startTime : this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, t);

        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(Math.min(3600, freq * 4.8), t);
        filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 1.4), t + 0.18);
        filter.Q.value = 1.2;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0004, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.bgmFilter || this.masterGain);

        osc.start(t);
        osc.stop(t + duration + 0.04);
      } catch (e) {}
    }

    playBassPulse(freq, duration = 0.38, vol = 0.078, startTime = null, brightness = 1.0) {
      if (this.muted || !this.ctx || !freq || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const t = startTime !== null ? startTime : this.ctx.currentTime;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(Math.max(200, 420 * brightness), t);
        filter.frequency.exponentialRampToValueAtTime(150, t + duration * 0.7);
        filter.Q.value = 1.0;

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0005, t);
        gain.gain.linearRampToValueAtTime(vol, t + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

        const sub = this.ctx.createOscillator();
        sub.type = "sine";
        sub.frequency.setValueAtTime(freq, t);
        sub.connect(filter);

        const body = this.ctx.createOscillator();
        const bodyG = this.ctx.createGain();
        body.type = "triangle";
        body.frequency.setValueAtTime(freq * 2, t);
        bodyG.gain.value = 0.28;
        body.connect(bodyG);
        bodyG.connect(filter);

        filter.connect(gain);
        gain.connect(this.bgmFilter || this.masterGain);

        sub.start(t);
        body.start(t);
        sub.stop(t + duration + 0.05);
        body.stop(t + duration + 0.05);
      } catch (e) {}
    }

    /* ---------- 叙事微拟音 ---------- */

    playTypewriterTick() {
      if (this.muted || !this.ctx || (typeof document !== "undefined" && document.hidden)) return;
      const nowMs = performance.now();
      if (nowMs - this._lastTypewriterTick < 28) return;
      this._lastTypewriterTick = nowMs;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const lp = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(520 + Math.random() * 160, now);
        lp.type = "lowpass";
        lp.frequency.value = 1400;
        gain.gain.setValueAtTime(0.0005, now);
        gain.gain.linearRampToValueAtTime(0.013, now + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.024);

        if (this.noiseBuffer) {
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const nFilter = this.ctx.createBiquadFilter();
          nFilter.type = "lowpass";
          nFilter.frequency.value = 1350 + Math.random() * 300;
          const nGain = this.ctx.createGain();
          nGain.gain.setValueAtTime(0.0004, now);
          nGain.gain.linearRampToValueAtTime(0.009, now + 0.002);
          nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);
          src.connect(nFilter);
          nFilter.connect(nGain);
          nGain.connect(this.masterGain);
          src.start(now, Math.random() * 1.2, 0.02);
        }
      } catch (e) {}
    }

    playWhisperBreath() {
      if (this.muted || !this.ctx || !this.noiseBuffer || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const now = this.ctx.currentTime;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(950, now);
        filter.frequency.exponentialRampToValueAtTime(620, now + 0.65);
        filter.Q.value = 2.6;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0005, now);
        gain.gain.linearRampToValueAtTime(0.026, now + 0.22);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        if (this.fxInput) {
          const send = this.ctx.createGain();
          send.gain.value = 0.35;
          gain.connect(send);
          send.connect(this.fxInput);
        }
        src.start(now, Math.random() * 1.1, 0.7);
      } catch (e) {}
    }

    playLetterOpen() {
      if (this.muted || !this.ctx || (typeof document !== "undefined" && document.hidden)) return;
      try {
        if (this.noiseBuffer) {
          const now = this.ctx.currentTime;
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const filter = this.ctx.createBiquadFilter();
          filter.type = "bandpass";
          filter.frequency.setValueAtTime(1100, now);
          filter.frequency.exponentialRampToValueAtTime(2300, now + 0.20);
          filter.frequency.exponentialRampToValueAtTime(1300, now + 0.52);
          filter.Q.value = 1.6;
          const gain = this.ctx.createGain();
          gain.gain.setValueAtTime(0.0005, now);
          gain.gain.linearRampToValueAtTime(0.030, now + 0.14);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
          src.connect(filter);
          filter.connect(gain);
          gain.connect(this.masterGain);
          if (this.fxInput) {
            const send = this.ctx.createGain();
            send.gain.value = 0.28;
            gain.connect(send);
            send.connect(this.fxInput);
          }
          src.start(now, Math.random() * 0.9, 0.56);
        }
        [293.66, 440.0, 739.99].forEach((freq, idx) => {
          setTimeout(() => this.playSoftPiano(freq, 2.8, 0.024), idx * 95);
        });
      } catch (e) {}
    }

    playChoiceHover(index = 0) {
      this.playTone(index === 0 ? 523.25 : 587.33, 0.12, "sine", 0.032, null, true);
    }

    playTone(freq, duration, type = "sine", vol = 0.09, slideTo = null, sendFx = true) {
      if (this.muted || !this.ctx) return;
      try {
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
        gain.gain.setValueAtTime(0.0008, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.016);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        osc.connect(gain);
        gain.connect(this.masterGain);
        if (sendFx && this.fxInput) gain.connect(this.fxInput);
        osc.start(now);
        osc.stop(now + duration + 0.03);
      } catch (e) {}
    }

    playNoiseBurst(duration, freq, vol, q = 2.0) {
      if (this.muted || !this.ctx || !this.noiseBuffer) return;
      try {
        const now = this.ctx.currentTime;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "bandpass";
        filter.frequency.value = freq;
        filter.Q.value = q;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        src.start(now);
        src.stop(now + duration + 0.02);
      } catch (e) {}
    }

    /* ---------- 当前章节调式查询（高频交互音阶化） ---------- */
    _getChapterScale() {
      const s = this.ambientState || {};
      const ch = s.chapterIndex || 0;
      // 第一章（逆流之塔）：破晓前为 D 小调五声，破云见晓后并入 D 大调
      if (ch === 0 && (s.dawnBlend || 0) < 0.5) {
        return {
          jump: [N.D4, N.F4, N.A4],
          jumpRatio: 1.335,
          waterStep: [N.A4, N.C5, N.D5, N.F5],
          landWater: [N.D4, N.A4],
          landGround: N.D3,
          collect: [N.D5, N.F5, N.A5, N.D6]
        };
      }
      // 第二章（同频之海）：G 大调五声
      if (ch === 1) {
        return {
          jump: [N.G4, N.B4, N.D5],
          jumpRatio: 1.26,
          waterStep: [N.B4, N.D5, N.E5, N.G5],
          landWater: [N.G4, N.D5],
          landGround: N.G3 * 0.75,
          collect: [N.D5, N.G5, N.B5, N.D6]
        };
      }
      // 第三章（镜面星湖）& 终章 & 第一章破晓后：D 大调五声
      return {
        jump: [N.D4, N.Fs4, N.A4],
        jumpRatio: 1.335,
        waterStep: [N.Fs4, N.A4, N.B4, N.D5, N.Fs5],
        landWater: [N.D4, N.A4],
        landGround: N.D3,
        collect: [N.D5, N.Fs5, N.A5, N.D6]
      };
    }

    /* ---------- 通用移动与交互音效 ---------- */
    playStep(isWater) {
      const sc = this._getChapterScale();
      if (isWater) {
        const f = sc.waterStep[this._sfxNoteIdx++ % sc.waterStep.length];
        this.playTone(f, 0.16, "sine", 0.028, f * 1.12, true);
        this.playNoiseBurst(0.07, 1450, 0.018, 2.2);
      } else {
        const base = sc.landGround * (1.05 + Math.random() * 0.14);
        this.playTone(base, 0.055, "triangle", 0.022, base * 0.72, false);
      }
    }

    playJump() {
      const sc = this._getChapterScale();
      const f = sc.jump[this._sfxNoteIdx++ % sc.jump.length];
      this.playTone(f, 0.19, "sine", 0.072, f * sc.jumpRatio, true);
      this.playNoiseBurst(0.09, 920, 0.018, 1.5);
    }

    playLand(isWater, impact = 0.5) {
      const sc = this._getChapterScale();
      const k = Math.max(0, Math.min(1, Number.isFinite(impact) ? impact : 0.5));
      if (isWater) {
        const [f0, f1] = sc.landWater;
        this.playTone(f0, 0.18 + k * 0.08, "sine", 0.032 + k * 0.032, f1, true);
        this.playNoiseBurst(0.09 + k * 0.06, 1100 + k * 350, 0.018 + k * 0.024, 1.8);
      } else {
        const f = sc.landGround * (1.06 - k * 0.16);
        this.playTone(f, 0.065 + k * 0.045, "sine", 0.024 + k * 0.042, f * 0.56, false);
        if (k > 0.45) {
          this.playNoiseBurst(0.06, 420, (k - 0.45) * 0.035, 1.2);
        }
      }
    }

    playCheckpoint() {
      this.playTone(587.33, 0.42, "sine", 0.068, null, true);
      setTimeout(() => this.playTone(880, 0.56, "sine", 0.058, null, true), 85);
    }

    playCollect() {
      const sc = this._getChapterScale();
      sc.collect.forEach((n, i) => {
        setTimeout(() => this.playTone(n, 0.52, "sine", 0.082, null, true), i * 55);
      });
    }

    playMemoryChime(index = 0) {
      const notes = [N.Fs5, N.A5, N.D6];
      const idx = Math.max(0, Math.floor(Number(index) || 0)) % notes.length;
      const freq = notes[idx];
      this.triggerMusicDuck(1.8);
      this.playCelesta(freq, 2.3, 0.052, null, false);
    }

    playGateOpen() {
      [440, 587.33, 659.25, 880].forEach((n, i) => {
        setTimeout(() => this.playTone(n, 0.62, "sine", 0.08, null, true), i * 70);
      });
    }

    playBarrierBump() {
      if (this.muted || !this.ctx || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const t = this.ctx.currentTime;
        // 闷润木/石轻叩：短低通噪声 + 低频衰减正弦
        const osc = this.ctx.createOscillator();
        const og = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(145, t);
        osc.frequency.exponentialRampToValueAtTime(62, t + 0.13);
        og.gain.setValueAtTime(0.0005, t);
        og.gain.linearRampToValueAtTime(0.068, t + 0.006);
        og.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        osc.connect(og);
        og.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.16);

        if (this.noiseBuffer) {
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const flt = this.ctx.createBiquadFilter();
          flt.type = "lowpass";
          flt.frequency.setValueAtTime(650, t);
          flt.Q.value = 1.1;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0005, t);
          ng.gain.linearRampToValueAtTime(0.032, t + 0.005);
          ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
          src.connect(flt);
          flt.connect(ng);
          ng.connect(this.masterGain);
          src.start(t, Math.random() * 1.2, 0.08);
          src.stop(t + 0.09);
        }
      } catch (e) {}
    }

    playRespawn() {
      if (this.muted || !this.ctx || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const t = this.ctx.currentTime;
        // 柔和倒吸感雾涌：带通噪声 420Hz -> 1350Hz 渐强渐隐
        if (this.noiseBuffer) {
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const bp = this.ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(420, t);
          bp.frequency.exponentialRampToValueAtTime(1350, t + 0.24);
          bp.Q.value = 2.4;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0004, t);
          ng.gain.linearRampToValueAtTime(0.040, t + 0.22);
          ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
          src.connect(bp);
          bp.connect(ng);
          ng.connect(this.masterGain);
          if (this.fxInput) {
            const send = this.ctx.createGain();
            send.gain.value = 0.35;
            ng.connect(send);
            send.connect(this.fxInput);
          }
          src.start(t, Math.random() * 1.1, 0.40);
          src.stop(t + 0.42);
        }
        // 毡音钢琴纯五度轻柔落定
        this.playSoftPiano(N.D4, 1.05, 0.048, t + 0.10, false);
        this.playSoftPiano(N.A4, 1.25, 0.044, t + 0.19, false);
      } catch (e) {}
    }

    /* ---------- 场景内交互 (Diegetic) 专属音效 ---------- */
    playResonanceCharge(ratio) {
      const nowMs = performance.now();
      if (nowMs - this._lastChargeTick < 95) return;
      this._lastChargeTick = nowMs;
      const f = 260 + ratio * 420;
      this.playTone(f, 0.18, "sine", 0.032 + ratio * 0.04, f * 1.06, true);
    }

    playResonanceComplete() {
      this.triggerMusicDuck(1.8);
      [392.0, 493.88, 587.33, 783.99].forEach((n, i) => {
        setTimeout(() => this.playTone(n, 1.1, "sine", 0.07, null, true), i * 65);
      });
    }

    playChoiceShatter() {
      [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
        setTimeout(() => this.playTone(n, 0.9, "triangle", 0.075, null, true), i * 45);
      });
      this.playNoiseBurst(0.18, 2800, 0.04, 1.6);
    }

    playCocoonFreeze() {
      this.playTone(440, 0.75, "sine", 0.075, 195, true);
      this.playTone(659.25, 0.6, "triangle", 0.04, 293.66, true);
    }

    playCocoonBreak() {
      this.playNoiseBurst(0.22, 3200, 0.07, 1.4);
      [293.66, 440, 587.33, 880, 1174.66].forEach((n, i) => {
        setTimeout(() => this.playTone(n, 0.85, "sine", 0.085, null, true), i * 38);
      });
    }

    /* ---------- 第一章《逆流之塔》音效 ---------- */
    playDash() {
      if (this.muted || !this.ctx || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const t = this.ctx.currentTime;
        // 双层带通掠风扫频 (650Hz -> 2200Hz)
        if (this.noiseBuffer) {
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const bp = this.ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.setValueAtTime(650, t);
          bp.frequency.exponentialRampToValueAtTime(2200, t + 0.16);
          bp.Q.value = 2.2;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(0.0005, t);
          ng.gain.linearRampToValueAtTime(0.082, t + 0.022);
          ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
          src.connect(bp);
          bp.connect(ng);
          ng.connect(this.masterGain);
          if (this.fxInput) {
            const send = this.ctx.createGain();
            send.gain.value = 0.20;
            ng.connect(send);
            send.connect(this.fxInput);
          }
          src.start(t, Math.random() * 1.2, 0.20);
          src.stop(t + 0.22);
        }
        // 温暖低频正弦气浪推力 (180Hz -> 72Hz)
        const osc = this.ctx.createOscillator();
        const og = this.ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(180, t);
        osc.frequency.exponentialRampToValueAtTime(72, t + 0.14);
        og.gain.setValueAtTime(0.0005, t);
        og.gain.linearRampToValueAtTime(0.064, t + 0.012);
        og.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        osc.connect(og);
        og.connect(this.masterGain);
        if (this.fxInput) {
          const send = this.ctx.createGain();
          send.gain.value = 0.20;
          og.connect(send);
          send.connect(this.fxInput);
        }
        osc.start(t);
        osc.stop(t + 0.18);
      } catch (e) {}
    }

    playWallShatter() {
      if (this.muted || !this.ctx || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const t = this.ctx.currentTime;
        // 低频沉击 (115Hz -> 38Hz)
        const thump = this.ctx.createOscillator();
        const tg = this.ctx.createGain();
        thump.type = "sine";
        thump.frequency.setValueAtTime(115, t);
        thump.frequency.exponentialRampToValueAtTime(38, t + 0.24);
        tg.gain.setValueAtTime(0.0005, t);
        tg.gain.linearRampToValueAtTime(0.095, t + 0.008);
        tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
        thump.connect(tg);
        tg.connect(this.masterGain);
        thump.start(t);
        thump.stop(t + 0.28);

        // 双频段碎裂噪声：碎石主体 (520Hz) + 晶屑高频 (2900Hz)
        if (this.noiseBuffer) {
          const stone = this.ctx.createBufferSource();
          stone.buffer = this.noiseBuffer;
          const sbp = this.ctx.createBiquadFilter();
          sbp.type = "bandpass";
          sbp.frequency.setValueAtTime(520, t);
          sbp.Q.value = 1.4;
          const sg = this.ctx.createGain();
          sg.gain.setValueAtTime(0.0005, t);
          sg.gain.linearRampToValueAtTime(0.075, t + 0.01);
          sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
          stone.connect(sbp);
          sbp.connect(sg);
          sg.connect(this.masterGain);
          stone.start(t, Math.random() * 1.1, 0.27);
          stone.stop(t + 0.29);

          const grit = this.ctx.createBufferSource();
          grit.buffer = this.noiseBuffer;
          const gbp = this.ctx.createBiquadFilter();
          gbp.type = "bandpass";
          gbp.frequency.setValueAtTime(2900, t);
          gbp.Q.value = 2.4;
          const gg = this.ctx.createGain();
          gg.gain.setValueAtTime(0.0005, t);
          gg.gain.linearRampToValueAtTime(0.052, t + 0.008);
          gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
          grit.connect(gbp);
          gbp.connect(gg);
          gg.connect(this.masterGain);
          if (this.fxInput) {
            const send = this.ctx.createGain();
            send.gain.value = 0.28;
            gg.connect(send);
            send.connect(this.fxInput);
          }
          grit.start(t, Math.random() * 1.1, 0.23);
          grit.stop(t + 0.25);
        }

        // 2 声快速水彩水晶钟琴泛音
        this.playCelesta(1174.66, 0.55, 0.036, t + 0.025, false);
        this.playCelesta(1567.98, 0.65, 0.030, t + 0.070, false);
      } catch (e) {}
    }

    playCrystalRefresh() {
      this.playTone(880, 0.3, "sine", 0.085, 1320, true);
      setTimeout(() => this.playTone(1174.66, 0.38, "triangle", 0.06, null, true), 40);
    }

    playPlateCrumble() {
      this.playNoiseBurst(0.2, 620, 0.055, 1.8);
      this.playTone(125, 0.22, "triangle", 0.05, 58, false);
    }

    playMudSquish() {
      this.playTone(110, 0.12, "sine", 0.032, 74, false);
    }

    /* ---------- 第二章《同频之海》音效 ---------- */
    playTetherLatch() {
      this.playTone(493.88, 0.22, "sine", 0.07, 739.99, true);
      this.playTone(987.77, 0.18, "triangle", 0.04, null, true);
    }

    playSwingRelease() {
      this.playTone(392, 0.28, "sine", 0.065, 659.25, true);
      this.playNoiseBurst(0.14, 1100, 0.032, 1.7);
    }

    playSpiritDispatch() {
      this.playTone(523.25, 0.24, "sine", 0.065, 783.99, true);
    }

    playRefractPulse() {
      this.playTone(440, 0.42, "sine", 0.072, 659.25, true);
    }

    playRefractBoom() {
      this.playNoiseBurst(0.24, 2100, 0.065, 1.5);
      [392.0, 587.33, 783.99, 1046.5].forEach((n, i) => {
        setTimeout(() => this.playTone(n, 0.9, "sine", 0.08, null, true), i * 42);
      });
    }

    playBridgeTile(tileIndex = 0) {
      const idx = Math.abs(Math.floor(tileIndex || 0)) % BRIDGE_MELODY.length;
      const freq = BRIDGE_MELODY[idx];
      this.triggerMusicDuck(1.8);
      this.playSoftPiano(freq, 1.85, 0.075, null, false);
      this.playCelesta(freq * 2, 1.25, 0.024, null, false);
    }

    /* ---------- 第三章《镜面星湖》音效 ---------- */
    playFlip(toMirror) {
      if (toMirror) {
        this.playTone(440, 0.4, "sine", 0.085, 659.25, true);
        setTimeout(() => this.playTone(739.99, 0.52, "triangle", 0.05, 880, true), 35);
      } else {
        this.playTone(659.25, 0.4, "sine", 0.085, 440, true);
        setTimeout(() => this.playTone(493.88, 0.48, "triangle", 0.048, 369.99, true), 35);
      }
    }

    playShadowAwaken() {
      [293.66, 311.13, 440].forEach((n, i) => {
        setTimeout(() => this.playTone(n, 0.85, "triangle", 0.062, n * 0.96, true), i * 90);
      });
    }

    playShadowRepel() {
      if (this.muted || !this.ctx || (typeof document !== "undefined" && document.hidden)) return;
      try {
        const t = this.ctx.currentTime;
        // 低沉微失谐大提琴拨弦 / 玻璃低鸣（双三角波 ±7 cents + 低通滑降 + 极轻基底正弦）
        const flt = this.ctx.createBiquadFilter();
        flt.type = "lowpass";
        flt.frequency.setValueAtTime(680, t);
        flt.frequency.exponentialRampToValueAtTime(260, t + 0.30);
        flt.Q.value = 1.6;

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.0005, t);
        env.gain.linearRampToValueAtTime(0.062, t + 0.014);
        env.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);

        flt.connect(env);
        env.connect(this.masterGain);
        if (this.fxInput) {
          const send = this.ctx.createGain();
          send.gain.value = 0.28;
          env.connect(send);
          send.connect(this.fxInput);
        }

        [-7, 7].forEach((det) => {
          const osc = this.ctx.createOscillator();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(146.83, t);
          osc.frequency.exponentialRampToValueAtTime(130.81, t + 0.30);
          osc.detune.setValueAtTime(det, t);
          osc.connect(flt);
          osc.start(t);
          osc.stop(t + 0.38);
        });

        const body = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        body.type = "sine";
        body.frequency.setValueAtTime(73.42, t);
        body.frequency.exponentialRampToValueAtTime(65.41, t + 0.30);
        bg.gain.setValueAtTime(0.0004, t);
        bg.gain.linearRampToValueAtTime(0.036, t + 0.016);
        bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
        body.connect(bg);
        bg.connect(this.masterGain);
        body.start(t);
        body.stop(t + 0.38);
      } catch (e) {}
    }

    playHarmonyAwaken() {
      [293.66, 369.99, 440, 587.33, 659.25, 880, 1174.66].forEach((n, i) => {
        setTimeout(() => this.playTone(n, 1.8, "sine", 0.08, null, true), i * 75);
      });
    }

    playPlate(pitchIndex = 0) {
      const notes = [587.33, 739.99, 880];
      const f = notes[pitchIndex % notes.length];
      this.playTone(f, 0.28, "sine", 0.08, f * 1.04, true);
    }

    playWindFountain() {
      this.playTone(369.99, 0.55, "sine", 0.068, 587.33, true);
      this.playNoiseBurst(0.42, 860, 0.055, 1.4);
    }

    playMerge() {
      [293.66, 440, 587.33, 659.25, 739.99, 880, 1174.66, 1318.5].forEach((n, i) => {
        setTimeout(() => this.playTone(n, 2.2, "sine", 0.078, null, true), i * 105);
      });
    }

    playFinale() {
      [293.66, 369.99, 440, 587.33, 739.99, 880, 1174.66, 1479.98].forEach((n, i) => {
        setTimeout(() => this.playTone(n, 2.6, "sine", 0.082, null, true), i * 120);
      });
    }

    /* ---------- 电影感序章《白银纪元的黄昏》专属配乐 ---------- */
    playPrologueTick() {
      this.playTone(587.33, 0.14, "sine", 0.02, 523.25, true);
      this.playNoiseBurst(0.032, 2200, 0.012, 4.2);
    }

    playPrologueShatter() {
      // 钟摆走音卡顿 + 深沉次低音冲击 + 冰冷清亮银白泛音
      this.playTone(220.0, 0.34, "triangle", 0.042, 118.0, true);
      this.playTone(95.0, 0.85, "sine", 0.12, 34.0, true);
      this.playNoiseBurst(0.45, 3400, 0.068, 1.3);
      [1174.66, 1567.98, 2093.0].forEach((f, idx) => {
        setTimeout(() => this.playTone(f, 1.45, "sine", 0.036, f * 0.992, true), 90 + idx * 75);
      });
    }

    playPrologueAdvance() {
      const notes = [392.0, 440.0, 523.25, 587.33];
      const f = notes[Math.floor(Math.random() * notes.length)];
      this.playTone(f, 0.38, "sine", 0.03, null, true);
    }

    playPrologueGateClose() {
      // 厚重青铜圣门合拢沉音 + 暗铜门闩落锁
      this.playTone(78.0, 0.72, "sine", 0.14, 32.0, true);
      this.playTone(140.0, 0.42, "triangle", 0.065, 68.0, true);
      this.playNoiseBurst(0.28, 620, 0.052, 1.8);
      setTimeout(() => {
        if (this.muted || !this.ctx || (typeof document !== "undefined" && document.hidden)) return;
        try {
          const lt = this.ctx.currentTime;
          const lpf = this.ctx.createBiquadFilter();
          lpf.type = "lowpass";
          lpf.frequency.setValueAtTime(1100, lt);
          lpf.Q.value = 1.2;
          lpf.connect(this.masterGain);

          const bolt = this.ctx.createOscillator();
          const bg = this.ctx.createGain();
          bolt.type = "triangle";
          bolt.frequency.setValueAtTime(165.0, lt);
          bolt.frequency.exponentialRampToValueAtTime(78.0, lt + 0.20);
          bg.gain.setValueAtTime(0.0005, lt);
          bg.gain.linearRampToValueAtTime(0.048, lt + 0.008);
          bg.gain.exponentialRampToValueAtTime(0.0001, lt + 0.22);
          bolt.connect(bg);
          bg.connect(lpf);
          bolt.start(lt);
          bolt.stop(lt + 0.24);

          const ring = this.ctx.createOscillator();
          const rg = this.ctx.createGain();
          ring.type = "sine";
          ring.frequency.setValueAtTime(415.0, lt);
          ring.frequency.exponentialRampToValueAtTime(310.0, lt + 0.26);
          rg.gain.setValueAtTime(0.0004, lt);
          rg.gain.linearRampToValueAtTime(0.022, lt + 0.006);
          rg.gain.exponentialRampToValueAtTime(0.0001, lt + 0.28);
          ring.connect(rg);
          rg.connect(lpf);
          ring.start(lt);
          ring.stop(lt + 0.30);
        } catch (e) {}
        this.playNoiseBurst(0.14, 920, 0.04, 2.4);
      }, 280);
    }
  }

  NS.SoundEngine = SoundEngine;
})(window.MirrorStarlake);
