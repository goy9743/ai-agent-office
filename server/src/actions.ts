// AI牛马办公室 — 员工是用户真实连接的智能体。
// getstate / listemployees / dispatch / listtasks / updatestatus 供 Muse
// 后续同步真实状态与派活记录；adddiscussion / listdiscussions 是讨论墙：
// Muse 每次组织完团队讨论就把结论同步进来，员工气泡跟着更新，页面定时
// 刷新自动显示。setmode / completetask 是页面上的晨会、下午茶与收尾操作。

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

type Status = "idle" | "busy" | "rest" | "meeting" | "pending";
type Mode = "work" | "meeting" | "rest";

// 用户真实连接的智能体（建办公室时由用户确认的花名册），只在空表时入职一次，
// 之后状态与气泡都以库里为准，不会被代码改写。
const ROSTER = [
  {
    key: "muse",
    name: "Muse",
    role: "总调度 · 老板助理",
    model: "Muse",
    quota: "主额度 · 省着用",
    strengths: "拆任务、核对、交付",
    color: "#ff7a59",
    status: "idle" as Status,
    bubble: "今天的活我来排",
    sortOrder: 1,
  },
  {
    key: "jarvis",
    name: "Jarvis Codex",
    role: "程序员",
    model: "gpt-6.1-sol",
    quota: "每日签到 $300 额度",
    strengths: "编程、修 bug",
    color: "#2dd4bf",
    status: "idle" as Status,
    bubble: "代码交给我",
    sortOrder: 2,
  },
  {
    key: "gemini",
    name: "Gemini",
    role: "参谋",
    model: "gemini-flash-latest",
    quota: "免费层级",
    strengths: "复杂推理、第二意见",
    color: "#a78bfa",
    status: "idle" as Status,
    bubble: "难题喊我参谋",
    sortOrder: 3,
  },
  {
    key: "deepseek",
    name: "魔搭 DeepSeek",
    role: "中文专员",
    model: "DeepSeek-V4.1-Flash",
    quota: "每日 250 魔粒",
    strengths: "中文推理",
    color: "#60a5fa",
    status: "idle" as Status,
    bubble: "中文推理在岗",
    sortOrder: 4,
  },
  {
    key: "openrouter",
    name: "OpenRouter",
    role: "免费模型专员",
    model: "GLM-5.3（免费）",
    quota: "50 次/天",
    strengths: "GLM 免费调用，已实测调通",
    color: "#f472b6",
    status: "idle" as Status,
    bubble: "GLM 免费在岗",
    sortOrder: 5,
  },
  {
    key: "groq",
    name: "Groq",
    role: "推理专员",
    model: "gpt-oss-120b",
    quota: "100 请求/天",
    strengths: "gpt-oss 调用，已实测调通",
    color: "#fbbf24",
    status: "idle" as Status,
    bubble: "随时开工",
    sortOrder: 6,
  },
  {
    key: "workbuddy",
    name: "WorkBuddy",
    role: "多模型外援",
    model: "CodeBuddy CLI · GPT-5.5 / GLM-5.3 / DeepSeek / Kimi / 混元",
    quota: "积分多",
    strengths: "按任务选好模型，已实测调通",
    color: "#34d399",
    status: "idle" as Status,
    bubble: "积分管够",
    sortOrder: 7,
  },
];

const MEETING_BUBBLES: Record<string, string> = {
  muse: "我来调度",
  jarvis: "编程我来",
  gemini: "推理把关",
  deepseek: "中文我来",
  openrouter: "免费跑",
  groq: "我搭手",
  workbuddy: "积分我出",
};

const REST_BUBBLES: Record<string, string> = {
  muse: "喝咖啡",
  jarvis: "摸鱼中",
  gemini: "放空",
  deepseek: "下午茶",
  openrouter: "歇会儿",
  groq: "喝杯茶",
  workbuddy: "喝奶茶",
};

const IDLE_BUBBLES: Record<string, string> = {
  muse: "今天的活我来排",
  jarvis: "代码交给我",
  gemini: "难题喊我参谋",
  deepseek: "中文推理在岗",
  openrouter: "GLM 免费在岗",
  groq: "随时开工",
  workbuddy: "积分管够",
};

/**
 * 讨论墙上线时补上的 2026-12-18 当天真实讨论（用户在聊天里逐项确认过的
 * 结论）。只知道日期、不知道确切时刻，所以 timePrecision 是 day，页面上
 * 只显示日期。之后的新讨论由 Muse 通过 adddiscussion 同步，代码不再改写。
 */
const FIRST_DISCUSSIONS = [
  {
    speakerKey: "all",
    speakerName: "全员讨论",
    topic: "开源悬赏怎么挑",
    content:
      "奖金多少不重要，重要的是好完成、易达标；再看竞争少、维护者活跃、真付过钱。合适的直接提 PR，每天最多 1 个，质量优先。",
    conclusionLabel: "易达标优先",
    dedupeKey: "2026-12-18-open-source-bounty",
  },
  {
    speakerKey: "all",
    speakerName: "全员讨论",
    topic: "全球热门商品 + 1688 无货源上闲鱼",
    content:
      "思路成立，但闲鱼新规严打无货源，批量铺货容易被识别，还有罚金、限制提现和侵权风险，客服退货也自动化不了——风险大于收益，不做。",
    conclusionLabel: "已否决",
    dedupeKey: "2026-12-18-xianyu-dropshipping",
  },
  {
    speakerKey: "all",
    speakerName: "全员讨论",
    topic: "数字产品选什么",
    content:
      "选检验备考资料包：原创速记手册 8 章已做完，数值按国标和现行规范查证并标来源，封面文案已定稿，¥9.9 体验版 / ¥19.9 全本，等上架。",
    conclusionLabel: "待上架",
    dedupeKey: "2026-12-18-lab-exam-pack",
  },
  {
    speakerKey: "all",
    speakerName: "全员讨论",
    topic: "上架后的发货与回复",
    content:
      "自动回复用闲鱼官方 AI 托管，不用第三方脚本，避免封号；自动发货走官方鱼小铺，开通前先手动发。",
    conclusionLabel: "走官方",
    dedupeKey: "2026-12-18-official-auto-reply",
  },
];

async function ensureOffice(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const existing = await db.select({ id: schema.employees.id }).from(schema.employees).limit(1);
  if (existing.length === 0) {
    await db.insert(schema.employees).values(ROSTER).onConflictDoNothing();
  }
  const state = await db.select().from(schema.officeState).where(eq(schema.officeState.id, 1));
  if (state.length === 0) {
    await db.insert(schema.officeState).values({ id: 1, mode: "work" }).onConflictDoNothing();
  }
  const posted = await db.select({ id: schema.discussions.id }).from(schema.discussions).limit(1);
  if (posted.length === 0) {
    const day = new Date("2026-12-18T00:00:00+08:00");
    await db
      .insert(schema.discussions)
      .values(FIRST_DISCUSSIONS.map((d) => ({ ...d, happenedAt: day, timePrecision: "day" as const })))
      .onConflictDoNothing();
    // 最新讨论上墙，总调度的气泡先报一声。
    await db
      .update(schema.employees)
      .set({ bubble: "今日讨论已上墙", updatedAt: new Date() })
      .where(eq(schema.employees.key, "muse"));
  }
}

async function loadEmployees(ctx: Ctx) {
  await ensureOffice(ctx);
  return ctx
    .db<typeof schema>()
    .select()
    .from(schema.employees)
    .orderBy(asc(schema.employees.sortOrder));
}

async function loadMode(ctx: Ctx): Promise<Mode> {
  await ensureOffice(ctx);
  const [row] = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.officeState)
    .where(eq(schema.officeState.id, 1));
  return row?.mode ?? "work";
}

function employeeOut(row: typeof schema.employees.$inferSelect) {
  return {
    key: row.key,
    name: row.name,
    role: row.role,
    model: row.model,
    quota: row.quota,
    strengths: row.strengths,
    color: row.color,
    status: row.status,
    bubble: row.bubble,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function taskOut(row: typeof schema.tasks.$inferSelect) {
  return {
    id: row.id,
    employeeKey: row.employeeKey,
    employeeName: row.employeeName,
    text: row.text,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    doneAt: row.doneAt ? row.doneAt.toISOString() : null,
  };
}

function discussionOut(row: typeof schema.discussions.$inferSelect) {
  return {
    id: row.id,
    speakerKey: row.speakerKey,
    speakerName: row.speakerName,
    topic: row.topic,
    content: row.content,
    conclusionLabel: row.conclusionLabel,
    happenedAt: row.happenedAt.toISOString(),
    timePrecision: row.timePrecision,
    createdAt: row.createdAt.toISOString(),
  };
}

async function loadDiscussions(ctx: Ctx, limit: number) {
  await ensureOffice(ctx);
  return ctx
    .db<typeof schema>()
    .select()
    .from(schema.discussions)
    .orderBy(desc(schema.discussions.happenedAt), desc(schema.discussions.id))
    .limit(limit);
}

const employeeSchema = z.object({
  key: z.string(),
  name: z.string(),
  role: z.string(),
  model: z.string(),
  quota: z.string(),
  strengths: z.string(),
  color: z.string(),
  status: z.enum(["idle", "busy", "rest", "meeting", "pending"]),
  bubble: z.string(),
  updatedAt: z.string(),
});

const taskSchema = z.object({
  id: z.number(),
  employeeKey: z.string(),
  employeeName: z.string(),
  text: z.string(),
  status: z.enum(["doing", "done"]),
  createdAt: z.string(),
  doneAt: z.string().nullable(),
});

const discussionSchema = z.object({
  id: z.number(),
  speakerKey: z.string(),
  speakerName: z.string(),
  topic: z.string(),
  content: z.string(),
  conclusionLabel: z.string(),
  happenedAt: z.string(),
  timePrecision: z.enum(["day", "minute"]),
  createdAt: z.string(),
});

async function setEmployee(ctx: Ctx, key: string, status: Status, bubble: string) {
  await ctx
    .db<typeof schema>()
    .update(schema.employees)
    .set({ status, bubble, updatedAt: new Date() })
    .where(eq(schema.employees.key, key));
}

/** 只换气泡、不动状态：讨论结论上墙时用，干活的人还是干活中。 */
async function setBubble(ctx: Ctx, key: string, bubble: string) {
  await ctx
    .db<typeof schema>()
    .update(schema.employees)
    .set({ bubble, updatedAt: new Date() })
    .where(eq(schema.employees.key, key));
}

async function setModeRow(ctx: Ctx, mode: Mode) {
  await ctx
    .db<typeof schema>()
    .update(schema.officeState)
    .set({ mode, updatedAt: new Date() })
    .where(eq(schema.officeState.id, 1));
}

/** 回工位：手上还有没干完的活就继续忙碌，否则在岗待命。 */
async function backToWork(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const doing = await db.select().from(schema.tasks).where(eq(schema.tasks.status, "doing"));
  for (const emp of await loadEmployees(ctx)) {
    if (emp.status === "pending") continue;
    const mine = doing.find((t) => t.employeeKey === emp.key || t.employeeKey === "all");
    if (mine) {
      await setEmployee(ctx, emp.key, "busy", `干活中：${mine.text}`.slice(0, 40));
    } else {
      await setEmployee(ctx, emp.key, "idle", IDLE_BUBBLES[emp.key] ?? "在岗待命");
    }
  }
  await setModeRow(ctx, "work");
}

export const Actions = {
  getstate: defineAction({
    description:
      "读取 AI牛马办公室全貌：当前模式（work/meeting/rest）、全部员工（含状态与气泡）、讨论墙最近的讨论和派活日志。",
    request: z.object({}),
    response: z.object({
      mode: z.enum(["work", "meeting", "rest"]),
      employees: z.array(employeeSchema),
      tasks: z.array(taskSchema),
      discussions: z.array(discussionSchema),
    }),
    async handler(ctx) {
      const [mode, employees, tasks, discussions] = await Promise.all([
        loadMode(ctx),
        loadEmployees(ctx),
        ctx.db<typeof schema>().select().from(schema.tasks).orderBy(desc(schema.tasks.id)).limit(40),
        loadDiscussions(ctx, 30),
      ]);
      return {
        mode,
        employees: employees.map(employeeOut),
        tasks: tasks.map(taskOut),
        discussions: discussions.map(discussionOut),
      };
    },
  }),

  listemployees: defineAction({
    description: "列出办公室全部员工：名字、职位、模型、额度、擅长、状态和当前气泡。",
    request: z.object({}),
    response: z.object({ employees: z.array(employeeSchema) }),
    async handler(ctx) {
      return { employees: (await loadEmployees(ctx)).map(employeeOut) };
    },
  }),

  dispatch: defineAction({
    description:
      "派活：employeeKey 为 muse/jarvis/gemini/deepseek/openrouter/groq/workbuddy 或 all（全员群聊），记入派活日志并把对应员工切到忙碌、气泡变“收到，干活中…”。",
    request: z.object({
      employeeKey: z.string().min(1),
      text: z.string().trim().min(1, "先写一句要派的活").max(200),
    }),
    response: z.object({ task: taskSchema }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const employees = await loadEmployees(ctx);
      const active = employees.filter((e) => e.status !== "pending");
      let targets = active;
      let employeeName = "全员";
      if (args.employeeKey !== "all") {
        const one = active.find((e) => e.key === args.employeeKey);
        if (!one) throw new Error("这位员工还没入职，派不了活");
        targets = [one];
        employeeName = one.name;
      }
      const [inserted] = await db
        .insert(schema.tasks)
        .values({ employeeKey: args.employeeKey, employeeName, text: args.text, status: "doing" })
        .returning();
      if (!inserted) throw new Error("派活没记上，再试一次");
      // 派活就回工位：领活的人忙碌，其余人按手头的活恢复。
      await backToWork(ctx);
      for (const t of targets) {
        await setEmployee(ctx, t.key, "busy", "收到，干活中…");
      }
      ctx.invalidateQueries();
      return { task: taskOut(inserted) };
    },
  }),

  listtasks: defineAction({
    description: "列出派活日志，最新在前，可用 limit 限制条数。",
    request: z.object({ limit: z.number().int().positive().max(200).default(40) }),
    response: z.object({ tasks: z.array(taskSchema) }),
    async handler(ctx, args) {
      await ensureOffice(ctx);
      const rows = await ctx
        .db<typeof schema>()
        .select()
        .from(schema.tasks)
        .orderBy(desc(schema.tasks.id))
        .limit(args.limit);
      return { tasks: rows.map(taskOut) };
    },
  }),

  updatestatus: defineAction({
    description:
      "同步一位员工的真实状态（idle/busy/rest/meeting/pending），可同时更新头顶气泡文字。",
    request: z.object({
      employeeKey: z.string().min(1),
      status: z.enum(["idle", "busy", "rest", "meeting", "pending"]),
      bubble: z.string().trim().max(60).optional(),
    }),
    response: z.object({ employee: employeeSchema }),
    async handler(ctx, args) {
      const employees = await loadEmployees(ctx);
      const emp = employees.find((e) => e.key === args.employeeKey);
      if (!emp) throw new Error("办公室里没有这位员工");
      await setEmployee(ctx, emp.key, args.status, args.bubble ?? emp.bubble);
      ctx.invalidateQueries();
      const [fresh] = await ctx
        .db<typeof schema>()
        .select()
        .from(schema.employees)
        .where(eq(schema.employees.key, emp.key));
      return { employee: employeeOut(fresh ?? emp) };
    },
  }),

  adddiscussion: defineAction({
    description:
      "把一次团队讨论同步到讨论墙：speakerKey 为 muse/jarvis/gemini/deepseek/openrouter/groq/workbuddy 或 all（全员讨论），带话题、讨论内容和结论标签；发言员工（全员时为 Muse）的气泡随结论更新，也可用 bubbles 一次更新多位员工的气泡；dedupeKey 相同则不重复上墙。每次组织完讨论、得出结论后调用。",
    request: z.object({
      speakerKey: z.string().min(1),
      topic: z.string().trim().min(1, "先写讨论的话题").max(80),
      content: z.string().trim().min(1, "先写讨论了什么").max(600),
      conclusionLabel: z.string().trim().min(1, "先给结论一个短标签").max(20),
      bubble: z.string().trim().min(1).max(40).optional(),
      bubbles: z
        .array(
          z.object({
            employeeKey: z.string().min(1),
            bubble: z.string().trim().min(1).max(40),
          }),
        )
        .max(7)
        .optional(),
      dedupeKey: z.string().trim().min(1).max(120).optional(),
      happenedAt: z.string().trim().min(1).optional(),
    }),
    response: z.object({ discussion: discussionSchema, created: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const employees = await loadEmployees(ctx);
      let speakerName = "全员讨论";
      if (args.speakerKey !== "all") {
        const speaker = employees.find((e) => e.key === args.speakerKey);
        if (!speaker) throw new Error("办公室里没有这位员工");
        speakerName = speaker.name;
      }
      if (args.dedupeKey) {
        const [existing] = await db
          .select()
          .from(schema.discussions)
          .where(eq(schema.discussions.dedupeKey, args.dedupeKey));
        if (existing) return { discussion: discussionOut(existing), created: false };
      }
      const happenedAt = args.happenedAt ? new Date(args.happenedAt) : new Date();
      if (Number.isNaN(happenedAt.getTime())) throw new Error("讨论时间没看懂，换个写法再试");
      const [inserted] = await db
        .insert(schema.discussions)
        .values({
          speakerKey: args.speakerKey,
          speakerName,
          topic: args.topic,
          content: args.content,
          conclusionLabel: args.conclusionLabel,
          dedupeKey: args.dedupeKey ?? null,
          happenedAt,
          timePrecision: "minute",
        })
        .returning();
      if (!inserted) throw new Error("讨论没贴上墙，再试一次");
      // 气泡随最新讨论更新：给了多位员工的气泡就逐个换，否则发言的人
      // （全员讨论由 Muse 汇报）头顶换成这条结论。
      const updates = new Map<string, string>();
      for (const item of args.bubbles ?? []) {
        if (employees.some((e) => e.key === item.employeeKey)) {
          updates.set(item.employeeKey, item.bubble);
        }
      }
      const reporter = args.speakerKey === "all" ? "muse" : args.speakerKey;
      if (args.bubble) updates.set(reporter, args.bubble);
      if (updates.size === 0) updates.set(reporter, `结论：${args.conclusionLabel}`);
      for (const [key, bubble] of updates) await setBubble(ctx, key, bubble);
      ctx.invalidateQueries();
      return { discussion: discussionOut(inserted), created: true };
    },
  }),

  listdiscussions: defineAction({
    description: "列出讨论墙上的团队讨论，最新在前，可用 limit 限制条数。",
    request: z.object({ limit: z.number().int().positive().max(200).default(30) }),
    response: z.object({ discussions: z.array(discussionSchema) }),
    async handler(ctx, args) {
      return { discussions: (await loadDiscussions(ctx, args.limit)).map(discussionOut) };
    },
  }),

  setmode: defineAction({
    description:
      "切换办公室模式：meeting 全员到会议室开晨会汇报分工，rest 全员去休息区下午茶，work 回工位。",
    request: z.object({ mode: z.enum(["work", "meeting", "rest"]) }),
    response: z.object({ mode: z.enum(["work", "meeting", "rest"]) }),
    async handler(ctx, args) {
      await ensureOffice(ctx);
      if (args.mode === "work") {
        await backToWork(ctx);
      } else {
        const bubbles = args.mode === "meeting" ? MEETING_BUBBLES : REST_BUBBLES;
        for (const emp of await loadEmployees(ctx)) {
          if (emp.status === "pending") continue;
          await setEmployee(
            ctx,
            emp.key,
            args.mode,
            bubbles[emp.key] ?? (args.mode === "meeting" ? "开会中" : "休息一下"),
          );
        }
        await setModeRow(ctx, args.mode);
      }
      ctx.invalidateQueries();
      return { mode: args.mode };
    },
  }),

  completetask: defineAction({
    description: "把一条派活标成干完；对应员工手头没活了就回在岗待命。",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await ensureOffice(ctx);
      const [task] = await db.select().from(schema.tasks).where(eq(schema.tasks.id, args.id));
      if (!task) throw new Error("这条派活找不到了");
      await db
        .update(schema.tasks)
        .set({ status: "done", doneAt: new Date() })
        .where(eq(schema.tasks.id, args.id));
      const mode = await loadMode(ctx);
      if (mode === "work") {
        const doing = await db.select().from(schema.tasks).where(eq(schema.tasks.status, "doing"));
        for (const emp of await loadEmployees(ctx)) {
          if (emp.status === "pending") continue;
          const mine = doing.find((t) => t.employeeKey === emp.key || t.employeeKey === "all");
          if (!mine && emp.status === "busy") {
            await setEmployee(ctx, emp.key, "idle", "干完了，等下一单");
          }
        }
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
