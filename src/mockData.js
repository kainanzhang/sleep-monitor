// ─────────────────────────────────────────────────────────────────────────────
// Mock data — mirrors getSleepReport API schema (uids[] based, v2.1)
// ─────────────────────────────────────────────────────────────────────────────
import { mkRng } from "./utils";

/** Generate a single night's report that matches the PDF sample data. */
export function genToday(version = "2.1") {
  const r = mkRng(42);
  const buildWave = (base, amp, noise) =>
    Array.from({ length: 480 }, (_, i) =>
      parseFloat(Math.max(base - amp, Math.min(base + amp,
        base + Math.sin(i / 40) * amp * .6 + Math.sin(i / 12) * amp * .3 + (r() - .5) * noise
      )).toFixed(1))
    );

  // PDF: avg breath=13, avg heart=63
  const breathList = buildWave(13, 4, 2);
  const heartList  = buildWave(63, 5, 2);

  // v2.1: 2 REM cycles totalling 18 min (PDF: REM 0.3h = 18 min, 3%)
  const eyeMovementCycles = version === "2.1" ? [
    { startTime: "04:10", endTime: "04:16", durationMin: 6,  intensity: 0.65, cycleIndex: 1 },
    { startTime: "06:30", endTime: "06:42", durationMin: 12, intensity: 0.78, cycleIndex: 2 },
  ] : [];

  return {
    // identity
    uid: "FDFC9B1C9583", date: "2026-05-07", version,

    // scores (PDF: 综合评分 82 良好)
    score: 82, fallScore: 8, sleepEfficiency: 73.0, sleepQuality: 78,
    sleepTotalTime: "420", onBedTime: "579",
    scoreLabel: "良好", leaveBedCount: 0,

    // timestamps
    getBedIdx: "21:33", sleepStIdx: "00:08", sleepEdIdx: "07:10", leaveBedIdx: "07:12",

    // AHI (PDF: 0.94 正常)
    ahi: "0.94",

    // waveforms (PDF: breath min8/avg13/max27; heart min57/avg63/max71)
    breathRateVo: { min: 8, avg: 13.0, max: 27, avgLabel: "正常", dataList: breathList },
    heartRateVo:  { min: 57, avg: 63.0, max: 71, avgLabel: "正常", dataList: heartList },

    // sleep stage index list
    sleepIndexCommonList: [
      { name: "深睡时长",       value: "126", status: "0", ratio: 31, comment: null },
      { name: "浅睡时长",       value: "276", status: "1", ratio: 66, comment: null },
      { name: "夜醒时长",       value: "0",   status: "2", ratio: 0,  comment: null },
      { name: "夜里离床时长",   value: "0",   status: "3", ratio: 0,  comment: null },
      { name: "入睡时长",       value: "155", status: "5", ratio: 0,  comment: null },
      { name: "眼动时长",       value: "18",  status: "7", ratio: 3,  comment: null },
    ],

    // hypnogram segments
    statisticalData: [
      { startTime: "21:33", endTime: "00:08", status: "2" },
      { startTime: "00:08", endTime: "00:40", status: "1" },
      { startTime: "00:40", endTime: "01:40", status: "0" },
      { startTime: "01:40", endTime: "02:20", status: "1" },
      { startTime: "02:20", endTime: "03:20", status: "0" },
      { startTime: "03:20", endTime: "04:10", status: "1" },
      { startTime: "04:10", endTime: "04:16", status: "7" },
      { startTime: "04:16", endTime: "05:00", status: "1" },
      { startTime: "05:00", endTime: "05:10", status: "0" },
      { startTime: "05:10", endTime: "06:30", status: "1" },
      { startTime: "06:30", endTime: "06:42", status: "7" },
      { startTime: "06:42", endTime: "07:10", status: "1" },
      { startTime: "07:10", endTime: "07:12", status: "2" },
    ],
    timestamps: ["21:33","00:08","00:40","01:40","02:20","03:20","04:10","04:16","05:00","05:10","06:30","06:42","07:10"],

    // alarm events (PDF: 呼吸暂停9次, 呼吸过快4次)
    alarmEvents: [
      { ts: "01:22", eventName: "呼吸暂停事件", eventType: 13 },
      { ts: "02:47", eventName: "呼吸过高事件", eventType: 11 },
      { ts: "03:15", eventName: "呼吸暂停事件", eventType: 13 },
      { ts: "04:38", eventName: "呼吸过高事件", eventType: 11 },
      { ts: "05:52", eventName: "呼吸暂停事件", eventType: 13 },
    ],

    // evaluation
    evaluation: {
      sleepDeepRatioEvaluation:  "深睡占比31%，合格，请继续保持",
      sleepLeaveBedEvaluation:   "合格",
      sleepStartTimeEvaluation:  "入睡潜伏期2小时35分钟，建议固定就寝时间",
      sleepDurationEvaluation:   "睡眠时长7小时，合格",
      sleepAHIEvaluation:        "AHI 0.94，正常范围",
      ahiUnqualifiedEvaluation:  "合格",
      ahiAnalysisEvaluation:     "",
      unqualifiedEvaluation:     "入睡潜伏期较长（2小时35分钟），建议减少睡前屏幕时间，规律就寝",
      sleepAnalysisEvaluation:   "整体睡眠质量良好，综合评分82分（良好）。深睡比例31%处于正常范围，浅睡66%为主要睡眠阶段，REM眼动3%。AHI指数0.94，呼吸健康无明显风险，夜间无离床。主要改善点为入睡潜伏期过长（2小时35分钟），建议固定每晚22:00–23:00就寝，睡前1小时停用电子设备，保持卧室环境安静黑暗，有助于缩短入睡等待、进一步提升睡眠质量。",
    },

    // activity
    userActivity: {
      entryRoomCount: 11, inRoomDuration: "00:12:00", otherDuration: "00:06:00",
      otherDurationRatio: "50%", speed: "11.50", staticDuration: "00:06:00",
      staticDurationRatio: "50%", stepNumber: 46,
      walkDuration: "00:00:00", walkDurationRatio: "0%",
    },

    // v2.1 only
    eyeMovementCycles,
    eyeMovementVo: version === "2.1" ? {
      cycleCount:    eyeMovementCycles.length,
      totalDuration: eyeMovementCycles.reduce((s, c) => s + c.durationMin, 0),
      avgDuration:   parseFloat((eyeMovementCycles.reduce((s, c) => s + c.durationMin, 0) / eyeMovementCycles.length).toFixed(1)),
      avgIntensity:  parseFloat((eyeMovementCycles.reduce((s, c) => s + c.intensity, 0) / eyeMovementCycles.length).toFixed(2)),
      firstCycleTime: eyeMovementCycles[0]?.startTime || "--",
      label: "正常",
    } : null,
  };
}

/** Predefined list of monitored users with last-night summary. */
export const MOCK_USERS = [
  { uid: "FDFC9B1C9583", name: "张三",   room: "301", age: 68, gender: "男", avatar: "👴", score: 82, label: "良好", sleepH: 7.0,  deepPct: 31, ahi: 0.9,  hr: 63, breath: 13, events: 5,  status: "normal"  },
  { uid: "A1B2C3D4E5F6", name: "李四",   room: "302", age: 75, gender: "女", avatar: "👵", score: 65, label: "一般", sleepH: 5.8,  deepPct: 18, ahi: 5.2,  hr: 71, breath: 16, events: 12, status: "warning" },
  { uid: "BBCCDDEEFF00", name: "王五",   room: "303", age: 82, gender: "男", avatar: "👨‍🦳", score: 44, label: "较差", sleepH: 4.2,  deepPct: 10, ahi: 14.8, hr: 80, breath: 21, events: 28, status: "danger"  },
  { uid: "112233445566", name: "赵六",   room: "305", age: 60, gender: "女", avatar: "👩", score: 91, label: "优秀", sleepH: 7.8,  deepPct: 35, ahi: 0.5,  hr: 58, breath: 12, events: 1,  status: "normal"  },
  { uid: "AABBCCDDEE11", name: "孙七",   room: "306", age: 71, gender: "男", avatar: "👨", score: 73, label: "良好", sleepH: 6.5,  deepPct: 25, ahi: 2.1,  hr: 66, breath: 14, events: 7,  status: "normal"  },
  { uid: "FFEEDDCCBBAA", name: "周八",   room: "308", age: 88, gender: "女", avatar: "👵", score: 52, label: "较差", sleepH: 5.0,  deepPct: 14, ahi: 9.3,  hr: 75, breath: 19, events: 19, status: "warning" },
  { uid: "998877665544", name: "吴九",   room: "310", age: 65, gender: "男", avatar: "👴", score: 87, label: "优秀", sleepH: 7.5,  deepPct: 33, ahi: 0.7,  hr: 60, breath: 13, events: 2,  status: "normal"  },
  { uid: "001122334455", name: "郑十",   room: "312", age: 79, gender: "女", avatar: "👩‍🦳", score: 38, label: "差",   sleepH: 3.5,  deepPct: 8,  ahi: 22.1, hr: 88, breath: 24, events: 41, status: "danger"  },
];

/** Generate 14 days of history with seeded deterministic variation. */
export function genHistory() {
  const r = mkRng(98765), jit = () => (r() - .5) * 2;
  const base = new Date(2026, 4, 5);          // up to 2026-05-05
  return Array.from({ length: 14 }, (_, idx) => {
    const i = 13 - idx, d = new Date(base); d.setDate(d.getDate() - i);
    const cyc = Math.sin(idx / 7) * 6 + Math.sin(idx / 3.5) * 3;
    const score = Math.round(Math.max(44, Math.min(94, 70 + cyc + jit() * 10)));
    const total = Math.round(Math.max(260, Math.min(530, 408 + Math.sin(idx / 6) * 50 + jit() * 30)));
    const deep  = Math.round(Math.max(30, total * (0.165 + jit() * .035)));
    const rem   = Math.round(Math.max(36, total * (0.195 + jit() * .03)));
    const light = Math.round(Math.max(100, total - deep - rem - 10));
    const ahi   = parseFloat(Math.max(1, Math.min(18, 5 + jit() * 5)).toFixed(1));
    return {
      date:  d.toISOString().slice(0, 10),
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      score, total, deep, rem, light, ahi,
      breath: parseFloat((13.4 + jit() * 2.2).toFixed(1)),
      heart:  Math.round(57 + jit() * 7),
      events: Math.max(0, Math.round(1.5 + jit() * 3)),
      sleepEfficiency: parseFloat(Math.max(68, Math.min(98, 88 + jit() * 8)).toFixed(1)),
    };
  });
}
