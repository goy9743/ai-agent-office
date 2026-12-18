import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getstate">;
type Employee = State["employees"][number];
type Task = State["tasks"][number];
type Discussion = State["discussions"][number];
type Mode = State["mode"];
type Zone = "all" | "work" | "meeting" | "rest";

const STATUS_LABEL: Record<Employee["status"], string> = {
  idle: "在岗",
  busy: "干活中",
  rest: "休息中",
  meeting: "开会中",
  pending: "待入职",
};
const STATUS_DOT: Record<Employee["status"], string> = {
  idle: "#4ade80",
  busy: "#fbbf24",
  rest: "#60a5fa",
  meeting: "#c084fc",
  pending: "#9a8a7a",
};
const MODE_LABEL: Record<Mode, string> = {
  work: "工位干活时间",
  meeting: "全员晨会中",
  rest: "下午茶时间",
};

/** 小人在三种模式下站的位置（场景百分比），切模式时滑过去。 */
const CHAR_POS: Record<string, Record<Mode, { x: number; y: number }>> = {
  muse: { work: { x: 29, y: 26.5 }, meeting: { x: 77, y: 20.5 }, rest: { x: 70, y: 57.5 } },
  jarvis: { work: { x: 12.5, y: 51 }, meeting: { x: 62.5, y: 28.5 }, rest: { x: 60.5, y: 75 } },
  gemini: { work: { x: 33, y: 51 }, meeting: { x: 90.5, y: 28.5 }, rest: { x: 85.5, y: 57.5 } },
  deepseek: { work: { x: 12.5, y: 80 }, meeting: { x: 70, y: 66 }, rest: { x: 76, y: 75 } },
  openrouter: { work: { x: 33, y: 80 }, meeting: { x: 61.5, y: 47.5 }, rest: { x: 67.5, y: 92.5 } },
  groq: { work: { x: 53.5, y: 80 }, meeting: { x: 84.5, y: 66 }, rest: { x: 90, y: 75 } },
  workbuddy: { work: { x: 53.5, y: 51 }, meeting: { x: 90, y: 47.5 }, rest: { x: 87.5, y: 92.5 } },
};

const DESK_POS: Record<string, { x: number; y: number }> = {
  muse: { x: 29, y: 37 },
  jarvis: { x: 12.5, y: 61.5 },
  gemini: { x: 33, y: 61.5 },
  deepseek: { x: 12.5, y: 90.5 },
  openrouter: { x: 33, y: 90.5 },
  groq: { x: 53.5, y: 90.5 },
  workbuddy: { x: 53.5, y: 61.5 },
};

/** 场景名牌用短名，七个人同排时手机上也不互相遮挡；花名册仍是全名。 */
const SCENE_NAME: Record<string, string> = { jarvis: "Jarvis", deepseek: "魔搭" };

const ZONE_VIEW: Record<Zone, { transform: string; transformOrigin: string }> = {
  all: { transform: "scale(1)", transformOrigin: "50% 50%" },
  work: { transform: "scale(1.16)", transformOrigin: "0% 58%" },
  meeting: { transform: "scale(1.32)", transformOrigin: "100% 2%" },
  rest: { transform: "scale(1.38)", transformOrigin: "100% 100%" },
};

export function App() {
  const queryClient = useQueryClient();
  // Muse 同步新讨论后，页面开着也会自己刷出来，不用手动刷新。
  const state = useQuery({
    queryKey: ["office"],
    queryFn: () => api.getstate({}),
    refetchInterval: 30_000,
  });
  const [zone, setZone] = useState<Zone>("all");
  const [target, setTarget] = useState("muse");
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["office"] });
  const onError = (e: unknown) =>
    setNotice(e instanceof Error ? e.message : "没成，再试一次");

  const dispatch = useMutation({
    mutationFn: (args: { employeeKey: string; text: string }) => api.dispatch(args),
    onSuccess: ({ task }) => {
      setDraft("");
      setZone("all");
      setNotice(`已派给${task.employeeName}：${task.text}`);
    },
    onError,
    onSettled: invalidate,
  });
  const setMode = useMutation({
    mutationFn: (mode: Mode) => api.setmode({ mode }),
    onSuccess: ({ mode }) => {
      setZone(mode === "work" ? "all" : mode);
      setNotice(
        mode === "meeting" ? "全员到会议室了，正在汇报分工" : mode === "rest" ? "全员去休息区下午茶了" : "都回工位了",
      );
    },
    onError,
    onSettled: invalidate,
  });
  const complete = useMutation({
    mutationFn: (id: number) => api.completetask({ id }),
    onError,
    onSettled: invalidate,
  });

  const data = state.data;
  const active = data?.employees.filter((e) => e.status !== "pending") ?? [];
  const busyCount = active.filter((e) => e.status === "busy").length;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) {
      setNotice("先写一句要派的活");
      return;
    }
    dispatch.mutate({ employeeKey: target, text: draft.trim() });
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-3xl px-3 pb-10 sm:px-4">
        {/* 分区切换 */}
        <div className="flex items-center gap-2 pt-3 pb-3">
          <nav aria-label="办公室分区" className="flex flex-1 gap-1 rounded-full bg-[var(--surface)] p-1">
            {(
              [
                ["all", "全部"],
                ["work", "工位区"],
                ["meeting", "会议室"],
                ["rest", "休息区"],
              ] as [Zone, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={zone === key}
                onClick={() => setZone(key)}
                className={`min-h-9 flex-1 rounded-full text-sm font-bold transition-colors ${
                  zone === key
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "text-[var(--dim)]"
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>

        {state.isPending && (
          <div className="office-stage grid place-items-center" style={{ aspectRatio: "800 / 780" }}>
            <p className="text-sm text-[var(--dim)]">开灯中，员工马上到岗…</p>
          </div>
        )}
        {state.error && !data && (
          <div className="rounded-2xl bg-[var(--surface)] p-6 text-center">
            <p className="text-sm text-[var(--dim)]">办公室门没打开。</p>
            <button
              type="button"
              onClick={() => state.refetch()}
              className="mt-3 rounded-full bg-[var(--accent)] px-5 py-2 text-sm font-bold text-[var(--on-accent)]"
            >
              再开一次
            </button>
          </div>
        )}

        {data && (
          <>
            <OfficeScene
              data={data}
              zone={zone}
              target={target}
              onPick={(key) => {
                setTarget(key);
                setNotice("");
              }}
            />

            <p className="flex items-center gap-2 px-1 pt-3 text-sm text-[var(--dim)]">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ background: data.mode === "work" ? "#4ade80" : data.mode === "meeting" ? "#c084fc" : "#60a5fa" }}
              />
              {MODE_LABEL[data.mode]} · 在编 {active.length} 人
              {busyCount > 0 ? ` · ${busyCount} 人干活中` : " · 手头没活"}
              <span className="ml-auto hidden text-xs sm:inline">点小人就能选他派活</span>
            </p>

            <DiscussionWall
              discussions={data.discussions}
              employees={data.employees}
              onRefresh={() => state.refetch()}
              refreshing={state.isFetching}
            />

            {/* 派活面板 */}
            <section aria-label="派活面板" className="mt-3 rounded-3xl bg-[var(--surface)] p-4 shadow-lg">
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="派给谁">
                <TargetChip
                  label="全员群聊"
                  color="#ffd98a"
                  selected={target === "all"}
                  onClick={() => setTarget("all")}
                />
                {active.map((e) => (
                  <TargetChip
                    key={e.key}
                    label={e.name}
                    color={e.color}
                    selected={target === e.key}
                    onClick={() => setTarget(e.key)}
                  />
                ))}
              </div>

              <form noValidate onSubmit={submit} className="mt-3 flex gap-2">
                <input
                  {...FIELDS.dispatch.text}
                  aria-label="要派的活"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    target === "all"
                      ? "一句话派给全员…"
                      : `一句话派给 ${active.find((e) => e.key === target)?.name ?? "员工"}…`
                  }
                  className="min-h-11 min-w-0 flex-1 rounded-2xl border border-[var(--border)] bg-[var(--bg)] px-3.5 text-base text-[var(--text)] placeholder:text-[var(--dim)] focus:border-[var(--accent)] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={dispatch.isPending}
                  className="min-h-11 flex-none rounded-2xl bg-[var(--accent)] px-5 text-base font-black text-[var(--on-accent)] disabled:opacity-50"
                >
                  派活
                </button>
              </form>

              <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="快捷指令">
                <QuickButton
                  label="竞品调研"
                  disabled={dispatch.isPending}
                  onClick={() => dispatch.mutate({ employeeKey: target, text: "做一份竞品调研" })}
                />
                <QuickButton
                  label="修 bug"
                  disabled={dispatch.isPending}
                  onClick={() => dispatch.mutate({ employeeKey: target, text: "修一下手头的 bug" })}
                />
                <QuickButton
                  label="全员晨会"
                  disabled={setMode.isPending || data.mode === "meeting"}
                  onClick={() => setMode.mutate("meeting")}
                />
                <QuickButton
                  label="下午茶休息"
                  disabled={setMode.isPending || data.mode === "rest"}
                  onClick={() => setMode.mutate("rest")}
                />
                {data.mode !== "work" && (
                  <QuickButton
                    label="回工位干活"
                    disabled={setMode.isPending}
                    onClick={() => setMode.mutate("work")}
                  />
                )}
              </div>

              {notice && (
                <p role="status" className="pt-2.5 text-sm font-semibold text-[var(--accent)]">
                  {notice}
                </p>
              )}
              <p className="pt-2 text-xs text-[var(--dim)]">
                派的活记在下面的日志里，Muse 同步状态时认领、回填进度。
              </p>
            </section>

            {/* 员工卡 */}
            <h2 className="px-1 pt-6 pb-2.5 text-base font-black">员工花名册</h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {data.employees.map((e) => (
                <EmployeeCard
                  key={e.key}
                  employee={e}
                  selected={target === e.key}
                  onPick={e.status === "pending" ? undefined : () => setTarget(e.key)}
                />
              ))}
            </div>

            {/* 派活日志 */}
            <h2 className="px-1 pt-6 pb-2.5 text-base font-black">派活日志</h2>
            {data.tasks.length === 0 ? (
              <p className="rounded-3xl bg-[var(--surface)] p-5 text-sm text-[var(--dim)]">
                还没派过活。上面选个员工，一句话派下去，他头顶就会冒「收到，干活中…」。
              </p>
            ) : (
              <ul className="overflow-hidden rounded-3xl bg-[var(--surface)]">
                {data.tasks.map((t) => (
                  <TaskRow
                    key={t.id}
                    task={t}
                    employees={data.employees}
                    onDone={() => complete.mutate(t.id)}
                    donePending={complete.isPending}
                  />
                ))}
              </ul>
            )}
          </>
        )}
      </main>
    </div>
  );
}

/* ---------------- 讨论墙 ---------------- */

const NOTE_COLORS = ["#ffe9b8", "#d9f0dc", "#ffe0d6", "#dde8ff"];

function discussionWhen(d: Discussion): string {
  // 只知道日期的讨论不编时刻；日期按上海时区算，免得差一天。
  if (d.timePrecision === "day") {
    return new Intl.DateTimeFormat("zh-CN", {
      month: "long",
      day: "numeric",
      timeZone: "Asia/Shanghai",
    }).format(new Date(d.happenedAt));
  }
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(d.happenedAt));
}

function DiscussionWall(props: {
  discussions: Discussion[];
  employees: Employee[];
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? props.discussions : props.discussions.slice(0, 4);
  return (
    <section aria-label="讨论墙">
      <div className="flex items-end gap-2 px-1 pt-6 pb-2.5">
        <h2 className="text-base font-black">讨论墙</h2>
        <p className="min-w-0 flex-1 truncate text-xs text-[var(--dim)]">
          开会结论贴这里，新的会自动出现
        </p>
        <button
          type="button"
          onClick={props.onRefresh}
          disabled={props.refreshing}
          aria-label="刷新讨论墙"
          className="min-h-9 flex-none rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-bold disabled:opacity-50"
        >
          {props.refreshing ? "刷新中…" : "刷新"}
        </button>
      </div>
      {props.discussions.length === 0 ? (
        <p className="rounded-3xl bg-[var(--surface)] p-5 text-sm text-[var(--dim)]">
          墙上还空着。牛马下次开会讨论完，结论就会贴到这里。
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {visible.map((d, i) => (
              <DiscussionNote
                key={d.id}
                discussion={d}
                employees={props.employees}
                color={NOTE_COLORS[i % NOTE_COLORS.length] ?? "#ffe9b8"}
                latest={i === 0}
                tilt={i % 2 === 0 ? "-0.6deg" : "0.6deg"}
              />
            ))}
          </ul>
          {props.discussions.length > 4 && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              aria-expanded={showAll}
              className="mt-3 min-h-10 w-full rounded-full border border-[var(--border)] bg-[var(--surface)] text-sm font-bold"
            >
              {showAll ? "收起更早的讨论" : `看更早的讨论（还有 ${props.discussions.length - 4} 条）`}
            </button>
          )}
        </>
      )}
    </section>
  );
}

function DiscussionNote(props: {
  discussion: Discussion;
  employees: Employee[];
  color: string;
  latest: boolean;
  tilt: string;
}) {
  const d = props.discussion;
  const speaker = props.employees.find((e) => e.key === d.speakerKey);
  return (
    <li
      className="relative rounded-2xl px-4 pt-5 pb-4 text-[#3d2a18] shadow-lg"
      style={{ background: props.color, transform: `rotate(${props.tilt})` }}
    >
      <span
        aria-hidden="true"
        className="absolute top-2 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full shadow"
        style={{ background: speaker?.color ?? "#ff7a59" }}
      />
      <div className="flex items-center gap-2">
        {speaker ? (
          <span className="w-8 flex-none">
            <Avatar employeeKey={speaker.key} status={speaker.status} />
          </span>
        ) : (
          <span aria-hidden="true" className="flex flex-none -space-x-1">
            {props.employees
              .filter((e) => e.status !== "pending")
              .map((e) => (
                <span
                  key={e.key}
                  className="h-3.5 w-3.5 rounded-full border-2"
                  style={{ background: e.color, borderColor: props.color }}
                />
              ))}
          </span>
        )}
        <p className="min-w-0 flex-1 truncate text-xs font-black">
          {d.speakerName}
          <span className="font-semibold text-[#3d2a18]/65"> · {discussionWhen(d)}</span>
        </p>
        {props.latest && (
          <span className="flex-none rounded-full bg-[#ff7a59] px-2 py-0.5 text-xs font-black text-[#3a1408]">
            最新
          </span>
        )}
      </div>
      <h3 className="pt-2 text-base leading-snug font-black">{d.topic}</h3>
      <p className="pt-1.5 text-sm leading-relaxed text-[#3d2a18]/85">{d.content}</p>
      <p className="pt-3">
        <span className="inline-block rounded-full bg-[#3d2a18] px-3 py-1 text-xs font-black text-[#ffd98a]">
          结论：{d.conclusionLabel}
        </span>
      </p>
    </li>
  );
}

function TargetChip(props: { label: string; color: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={props.selected}
      onClick={props.onClick}
      className="flex min-h-9 items-center gap-1.5 rounded-full px-3 text-sm font-bold transition-colors"
      style={
        props.selected
          ? { background: props.color, color: "#241407" }
          : { background: "var(--surface-2)", color: "var(--dim)" }
      }
    >
      <span
        className="h-2 w-2 flex-none rounded-full"
        style={{ background: props.selected ? "#241407" : props.color }}
      />
      {props.label}
    </button>
  );
}

function QuickButton(props: { label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className="min-h-9 rounded-full border border-[var(--border)] bg-[var(--surface-2)] px-3.5 text-sm font-bold text-[var(--text)] disabled:opacity-40"
    >
      {props.label}
    </button>
  );
}

function EmployeeCard(props: { employee: Employee; selected: boolean; onPick?: () => void }) {
  const e = props.employee;
  const pending = e.status === "pending";
  const body = (
    <>
      <div className="w-14 flex-none self-center">
        {pending ? <DeskSvg color="#9a8a7a" variant="empty" /> : <Avatar employeeKey={e.key} status={e.status} />}
      </div>
      <div className="min-w-0 flex-1 text-left">
        <p className="flex flex-wrap items-center gap-x-2">
          <span className="text-base font-black">{e.name}</span>
          <span className="text-xs font-bold" style={{ color: pending ? "var(--dim)" : e.color }}>
            {e.role}
          </span>
          <span className="ml-auto flex items-center gap-1 text-xs font-bold text-[var(--dim)]">
            <span className="h-2 w-2 rounded-full" style={{ background: STATUS_DOT[e.status] }} />
            {STATUS_LABEL[e.status]}
          </span>
        </p>
        <p className="pt-1 font-mono text-xs break-all text-[var(--dim)]">{e.model}</p>
        <p className="pt-0.5 text-sm">
          {e.quota !== "—" && <span className="font-semibold text-[var(--accent)]">{e.quota} · </span>}
          <span className="text-[var(--dim)]">擅长：{e.strengths}</span>
        </p>
      </div>
    </>
  );
  const cls = `flex w-full gap-3 rounded-3xl p-3.5 ${pending ? "border border-dashed border-[var(--border)] opacity-75" : "bg-[var(--surface)]"}`;
  if (!props.onPick) return <div className={cls}>{body}</div>;
  return (
    <button
      type="button"
      onClick={props.onPick}
      aria-pressed={props.selected}
      aria-label={`选 ${e.name} 派活`}
      className={cls}
      style={props.selected ? { boxShadow: `inset 0 0 0 2px ${e.color}` } : undefined}
    >
      {body}
    </button>
  );
}

function TaskRow(props: {
  task: Task;
  employees: Employee[];
  onDone: () => void;
  donePending: boolean;
}) {
  const t = props.task;
  const emp = props.employees.find((e) => e.key === t.employeeKey);
  const color = emp?.color ?? "#ffd98a";
  const when = new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(t.createdAt));
  return (
    <li className="flex items-center gap-3 border-b border-[var(--border)]/50 px-4 py-3 last:border-b-0">
      <span className="h-9 w-1.5 flex-none rounded-full" style={{ background: color }} />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold ${t.status === "done" ? "text-[var(--dim)] line-through" : ""}`}>
          {t.text}
        </p>
        <p className="pt-0.5 text-xs text-[var(--dim)]">
          {t.employeeName} · {when} · {t.status === "done" ? "干完了" : "干活中"}
        </p>
      </div>
      {t.status === "doing" && (
        <button
          type="button"
          disabled={props.donePending}
          onClick={props.onDone}
          aria-label={`把「${t.text}」标成干完`}
          className="min-h-9 flex-none rounded-full bg-[var(--surface-2)] px-3.5 text-sm font-bold disabled:opacity-50"
        >
          干完了
        </button>
      )}
    </li>
  );
}

/* ---------------- 场景 ---------------- */

function OfficeScene(props: {
  data: State;
  zone: Zone;
  target: string;
  onPick: (key: string) => void;
}) {
  const { data } = props;
  const view = ZONE_VIEW[props.zone];
  return (
    <div className="office-stage" style={{ aspectRatio: "800 / 780" }}>
      <div className="office-inner" style={view}>
        <OfficeBackground />
        <span className="office-zone-label" style={{ left: "79%", top: "24%", zIndex: 1 }}>
          会议室
        </span>
        <span className="office-zone-label" style={{ left: "80%", top: "61.5%", zIndex: 1 }}>
          休息区
        </span>

        {data.employees.map((e) => {
          const pos = DESK_POS[e.key];
          if (!pos) return null;
          const pending = e.status === "pending";
          return (
            <div
              key={`desk-${e.key}`}
              className={`office-desk ${e.key === "muse" ? "office-desk--big" : ""} ${pending ? "office-desk--empty" : ""}`}
              style={{ left: `${pos.x}%`, top: `${pos.y}%`, zIndex: Math.round(pos.y * 10) }}
            >
              <DeskSvg
                color={e.color}
                variant={pending ? "empty" : e.key === "muse" ? "big" : "normal"}
                busy={e.status === "busy"}
              />
              {pending && (
                <span className="office-desk-sign">
                  {e.name}
                  <br />
                  待入职
                </span>
              )}
            </div>
          );
        })}

        {data.employees
          .filter((e) => e.status !== "pending")
          .map((e) => {
            const pos = CHAR_POS[e.key]?.[data.mode] ?? { x: 50, y: 50 };
            return (
              <button
                key={e.key}
                type="button"
                className={`office-char ${data.mode !== "work" ? "office-char--compact" : ""}`}
                data-selected={props.target === e.key}
                style={{ left: `${pos.x}%`, top: `${pos.y}%`, zIndex: Math.round(pos.y * 10) + 4 }}
                onClick={() => props.onPick(e.key)}
                aria-label={`${e.name}，${e.role}，${STATUS_LABEL[e.status]}，点选派活`}
              >
                <span className="office-bubble">{e.bubble}</span>
                <span className="office-nameplate">
                  <span className="dot" style={{ background: STATUS_DOT[e.status] }} />
                  {SCENE_NAME[e.key] ?? e.name}
                </span>
                <span
                  className={`char-body ${e.status === "busy" && data.mode === "work" ? "char-typing" : "char-bob"}`}
                  style={{ animationDelay: `${(e.key.length % 5) * 0.35}s` }}
                >
                  <Avatar employeeKey={e.key} status={e.status} />
                </span>
              </button>
            );
          })}
      </div>
    </div>
  );
}

/* ---------------- 小人 ---------------- */

const LOOKS: Record<
  string,
  { skin: string; hair: string; clothes: string; clothesDark: string; pants: string }
> = {
  muse: { skin: "#ffd9bd", hair: "#4a2c1a", clothes: "#ff7a59", clothesDark: "#d95a3d", pants: "#3d3348" },
  jarvis: { skin: "#f2c49b", hair: "#1f2126", clothes: "#159e8c", clothesDark: "#0f7a6c", pants: "#26303c" },
  gemini: { skin: "#ffe0c7", hair: "#5b3a7a", clothes: "#8b6fd8", clothesDark: "#6f52bd", pants: "#3a3050" },
  deepseek: { skin: "#ffd2ae", hair: "#24304a", clothes: "#3b7dd8", clothesDark: "#2b5fab", pants: "#232c3d" },
  openrouter: { skin: "#f6c9a0", hair: "#4a2340", clothes: "#d94f8a", clothesDark: "#b23a6e", pants: "#3d2c3f" },
  groq: { skin: "#c98a5e", hair: "#1c1512", clothes: "#d99a16", clothesDark: "#b57c0e", pants: "#33302a" },
  workbuddy: { skin: "#ffdcc2", hair: "#26201c", clothes: "#18a058", clothesDark: "#127a43", pants: "#2c3530" },
};

function Avatar(props: { employeeKey: string; status: Employee["status"] }) {
  const k = props.employeeKey;
  const c = LOOKS[k] ?? {
    skin: "#ffd9bd", hair: "#4a2c1a", clothes: "#ff7a59", clothesDark: "#d95a3d", pants: "#3d3348",
  };
  const resting = props.status === "rest";
  return (
    <svg viewBox="0 0 120 142" className="block h-auto w-full" aria-hidden="true">
      <ellipse cx="60" cy="137" rx="29" ry="5.5" fill="#000" opacity="0.28" />
      {/* 长发（Gemini）在身体后面 */}
      {k === "gemini" && (
        <path d="M27 40 C24 78 28 96 34 104 L46 96 L60 104 L74 96 L86 104 C92 96 96 78 93 40 C90 14 76 6 60 6 C44 6 30 14 27 40 Z" fill={c.hair} />
      )}
      {/* 波波头（OpenRouter）在身体后面 */}
      {k === "openrouter" && (
        <path d="M28 42 C25 66 28 79 35 85 L85 85 C92 79 95 66 92 42 C89 15 76 7 60 7 C44 7 31 15 28 42 Z" fill={c.hair} />
      )}
      {/* 腿和鞋 */}
      <rect x="43" y="106" width="13" height="24" rx="5" fill={c.pants} />
      <rect x="64" y="106" width="13" height="24" rx="5" fill={c.pants} />
      <ellipse cx="47" cy="133" rx="10" ry="5" fill="#fff4e6" />
      <ellipse cx="73" cy="133" rx="10" ry="5" fill="#fff4e6" />
      {/* 身体 */}
      <path d="M34 112 C31 88 34 72 44 67 C52 63 68 63 76 67 C86 72 89 88 86 112 C72 117 48 117 34 112 Z" fill={c.clothes} />
      <path d="M46 66 C52 74 68 74 74 66 C68 62 52 62 46 66 Z" fill={c.clothesDark} />
      {k === "muse" && <rect x="47" y="96" width="26" height="14" rx="5" fill={c.clothesDark} opacity="0.75" />}
      {k === "jarvis" && (
        <g stroke="#bff3e8" strokeWidth="2.4" strokeLinecap="round" fill="none">
          <path d="M50 84 L42 92 L50 100" />
          <path d="M70 84 L78 92 L70 100" />
        </g>
      )}
      {k === "gemini" && (
        <path d="M60 80 L63.5 89 L73 89.5 L65.5 95 L68 104 L60 98.5 L52 104 L54.5 95 L47 89.5 L56.5 89 Z" fill="#ffd98a" />
      )}
      {k === "deepseek" && (
        <path d="M44 94 C52 82 72 80 80 88 C74 86 72 90 74 94 C66 102 50 102 44 94 Z" fill="#dbeafe" />
      )}
      {k === "openrouter" && (
        <g stroke="#ffe4ef" strokeWidth="2.4" strokeLinecap="round">
          <path d="M47 105 L60 99 L73 105" fill="none" />
          <circle cx="47" cy="105" r="4" fill="#ffe4ef" stroke="none" />
          <circle cx="60" cy="99" r="4.5" fill="#fff7ea" stroke="none" />
          <circle cx="73" cy="105" r="4" fill="#ffe4ef" stroke="none" />
        </g>
      )}
      {k === "groq" && (
        <path d="M63 96 L53 106 L59.5 106 L57 111 L68 100 L61 100 Z" fill="#fff4e6" />
      )}
      {/* WorkBuddy 的积分金币 */}
      {k === "workbuddy" && (
        <g>
          <circle cx="60" cy="104" r="10" fill="#ffd98a" stroke="#d99a16" strokeWidth="2.4" />
          <path d="M60 97.5 L62 102 L66.8 102.3 L63.2 105.2 L64.4 109.8 L60 107.2 L55.6 109.8 L56.8 105.2 L53.2 102.3 L58 102 Z" fill="#d99a16" />
        </g>
      )}
      {/* 工牌 */}
      <path d="M53 67 L60 82 L67 67" stroke="#241407" strokeWidth="2" fill="none" opacity="0.55" />
      <rect x="54.5" y="81" width="11" height="14" rx="2" fill="#fff7ea" />
      <rect x="57" y="84" width="6" height="5" rx="1.5" fill={c.clothes} />
      {/* 胳膊 */}
      <path d="M38 70 C28 78 25 94 29 104 C31 109 38 109 40 104 C42 94 42 80 38 70 Z" fill={c.clothesDark} />
      <path d="M82 70 C92 78 95 94 91 104 C89 109 82 109 80 104 C78 94 78 80 82 70 Z" fill={c.clothesDark} />
      <circle cx="34" cy="106" r="6" fill={c.skin} />
      <circle cx="86" cy="106" r="6" fill={c.skin} />
      {/* 头 */}
      <circle cx="31" cy="46" r="6" fill={c.skin} />
      <circle cx="89" cy="46" r="6" fill={c.skin} />
      <circle cx="60" cy="42" r="30" fill={c.skin} />
      {/* 头发 */}
      {k === "muse" && <circle cx="60" cy="7" r="10" fill={c.hair} />}
      {k !== "deepseek" && k !== "groq" && k !== "workbuddy" && (
        <path
          d={
            k === "jarvis"
              ? "M29 44 C24 26 30 14 38 12 L36 4 L48 9 L50 2 L60 8 L68 1 L72 9 L84 5 L82 13 C92 17 95 30 91 44 C86 30 78 25 70 29 C64 20 50 19 43 27 C36 29 31 35 29 44 Z"
              : "M29 46 C26 18 40 8 60 8 C80 8 94 18 91 46 C86 30 78 25 70 29 C63 20 48 20 41 29 C35 32 31 38 29 46 Z"
          }
          fill={c.hair}
        />
      )}
      {/* WorkBuddy 的偏分头 */}
      {k === "workbuddy" && (
        <g>
          <path d="M29 46 C26 18 40 8 60 8 C80 8 94 18 91 46 C88 32 82 27 74 28 C61 30 48 23 40 27 C34 30 31 37 29 46 Z" fill={c.hair} />
          <path d="M58 9 C57 4 61 2 66 3" stroke={c.hair} strokeWidth="3.4" fill="none" strokeLinecap="round" />
        </g>
      )}
      {k === "deepseek" && (
        <g>
          <path d="M30 40 C32 18 44 10 60 10 C76 10 88 18 90 40 C80 30 72 28 66 32 C58 25 44 26 38 33 C34 34 32 37 30 40 Z" fill={c.hair} />
          <path d="M32 30 C36 12 47 5 60 5 C73 5 84 12 88 30 C72 23 48 23 32 30 Z" fill="#2b5fab" />
          <ellipse cx="60" cy="30" rx="34" ry="6" fill="#3b7dd8" />
          <circle cx="60" cy="15" r="5" fill="#dbeafe" />
        </g>
      )}
      {k === "gemini" && (
        <path d="M86 16 L88.5 22 L95 22.5 L90 26.5 L91.5 33 L86 29.5 L80.5 33 L82 26.5 L77 22.5 L83.5 22 Z" fill="#ffd98a" />
      )}
      {/* Groq 的卷发 */}
      {k === "groq" && (
        <g fill={c.hair}>
          <circle cx="34" cy="38" r="10" />
          <circle cx="37" cy="26" r="12" />
          <circle cx="48" cy="16" r="13" />
          <circle cx="62" cy="13" r="13" />
          <circle cx="75" cy="17" r="12" />
          <circle cx="85" cy="27" r="11" />
          <circle cx="87" cy="39" r="9" />
        </g>
      )}
      {/* OpenRouter 的发夹 */}
      {k === "openrouter" && (
        <g>
          <rect x="76" y="24" width="15" height="6" rx="3" fill="#f472b6" transform="rotate(28 83 27)" />
          <circle cx="83" cy="27" r="3.4" fill="#ffd98a" />
        </g>
      )}
      {/* 脸 */}
      {resting ? (
        <g stroke="#33241a" strokeWidth="2.6" strokeLinecap="round" fill="none">
          <path d="M42 47 C45 50 50 50 53 47" />
          <path d="M67 47 C70 50 75 50 78 47" />
        </g>
      ) : (
        <g>
          <ellipse cx="48" cy="47" rx="3.6" ry="5.2" fill="#33241a" />
          <ellipse cx="72" cy="47" rx="3.6" ry="5.2" fill="#33241a" />
          <circle cx="49.4" cy="45" r="1.4" fill="#fff" />
          <circle cx="73.4" cy="45" r="1.4" fill="#fff" />
        </g>
      )}
      <path
        d={props.status === "busy" ? "M55 60 L65 60" : "M54 58 C57 62 63 62 66 58"}
        stroke="#a85b3d"
        strokeWidth="2.6"
        strokeLinecap="round"
        fill="none"
      />
      <ellipse cx="39" cy="56" rx="6" ry="3.6" fill="#ff9d8a" opacity="0.55" />
      <ellipse cx="81" cy="56" rx="6" ry="3.6" fill="#ff9d8a" opacity="0.55" />
      {/* Jarvis 的眼镜 */}
      {k === "jarvis" && (
        <g stroke="#22303a" strokeWidth="2.6" fill="rgba(190,240,230,0.14)">
          <circle cx="48" cy="47" r="10.5" />
          <circle cx="72" cy="47" r="10.5" />
          <path d="M58.5 45 L61.5 45" fill="none" />
        </g>
      )}
      {/* Muse 的调度耳麦 */}
      {k === "muse" && (
        <g>
          <path d="M31 44 C30 16 44 6 60 6 C76 6 90 16 89 44" stroke="#33241a" strokeWidth="4" fill="none" />
          <rect x="24" y="38" width="11" height="19" rx="5.5" fill="#33241a" />
          <rect x="85" y="38" width="11" height="19" rx="5.5" fill="#33241a" />
          <path d="M90 56 C90 66 82 69 72 68" stroke="#33241a" strokeWidth="3" fill="none" strokeLinecap="round" />
          <circle cx="69" cy="68" r="4" fill="#ff7a59" />
        </g>
      )}
    </svg>
  );
}

/* ---------------- 工位 ---------------- */

function DeskSvg(props: { color: string; variant: "big" | "normal" | "empty"; busy?: boolean }) {
  const empty = props.variant === "empty";
  const big = props.variant === "big";
  return (
    <svg viewBox="0 0 200 132" className="block h-auto w-full" aria-hidden="true">
      <ellipse cx="100" cy="126" rx="88" ry="7" fill="#000" opacity="0.25" />
      {/* 椅背（探出桌面两侧） */}
      <rect x="70" y="18" width="60" height="34" rx="14" fill={empty ? "#5a4a3a" : "#374151"} />
      {/* 显示器 */}
      {big ? (
        <g>
          <Monitor x={34} color={props.color} busy={props.busy} />
          <Monitor x={104} color={props.color} busy={props.busy} flip />
        </g>
      ) : (
        <Monitor x={69} color={props.color} off={empty} busy={props.busy} />
      )}
      {/* 桌面 */}
      <polygon points="6,62 28,48 172,48 194,62" fill={empty ? "#9a7a58" : "#d99e63"} />
      <polygon points="6,62 194,62 194,70 6,70" fill="#a9713f" />
      {/* 键盘与小物 */}
      {!empty && (
        <g>
          <polygon points="76,60 84,53 122,53 128,60" fill="#2c3540" />
          <g fill="#55636f">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <rect key={i} x={86 + i * 6.5} y="55.5" width="4" height="2.4" rx="1" />
            ))}
          </g>
          <g>
            <rect x="140" y="48" width="11" height="12" rx="2.5" fill="#fff4e6" />
            <path d="M151 51 C157 51 157 58 151 58" stroke="#fff4e6" strokeWidth="2.4" fill="none" />
            <path d="M143 44 C141 40 145 38 143 34 M148 44 C146 40 150 38 148 34" stroke="#ffe9c9" strokeWidth="2" fill="none" strokeLinecap="round" opacity="0.8" />
          </g>
          <g>
            <path d="M30 60 L33 48 L45 48 L48 60 Z" fill="#c96f4a" />
            <path d="M39 48 C32 40 28 34 29 27 C36 29 40 36 39 48 C40 34 46 28 52 27 C52 36 47 43 39 48 Z" fill="#4d8a5f" />
          </g>
        </g>
      )}
      {empty && (
        <g>
          <polygon points="128,60 132,44 160,44 164,60" fill="#b98a5c" />
          <path d="M132 44 L160 44 M146 44 L146 60" stroke="#8a6540" strokeWidth="2.4" />
        </g>
      )}
      {/* 桌身：抽屉柜 + 挡板 + 腿 */}
      <rect x="14" y="70" width="46" height="54" rx="3" fill="#8a5a33" />
      <g fill="#a9713f">
        <rect x="19" y="76" width="36" height="13" rx="2.5" />
        <rect x="19" y="93" width="36" height="13" rx="2.5" />
      </g>
      <g fill="#5f3d1e">
        <rect x="31" y="81" width="12" height="3" rx="1.5" />
        <rect x="31" y="98" width="12" height="3" rx="1.5" />
      </g>
      <rect x="60" y="70" width="112" height="30" fill="#7a4f2b" opacity="0.85" />
      <rect x="178" y="70" width="9" height="54" fill="#6b4423" />
      {/* 主机灯 */}
      {!empty && (
        <g>
          <rect x="150" y="92" width="20" height="32" rx="3" fill="#232a33" />
          <circle cx="160" cy="102" r="4" fill={props.color} className={props.busy ? "lamp-glow" : undefined} />
          <rect x="155" y="112" width="10" height="2.4" rx="1.2" fill={props.color} opacity="0.7" />
        </g>
      )}
    </svg>
  );
}

function Monitor(props: { x: number; color: string; off?: boolean; busy?: boolean; flip?: boolean }) {
  const lines = props.flip ? [30, 18, 38, 24, 14] : [22, 38, 16, 32, 26];
  return (
    <g transform={`translate(${props.x} 0)`}>
      <rect x="26" y="40" width="10" height="10" fill="#232a33" />
      <ellipse cx="31" cy="51" rx="16" ry="3" fill="#232a33" />
      <rect x="0" y="2" width="62" height="42" rx="5" fill="#1b222c" />
      <rect x="4" y="6" width="54" height="34" rx="3" fill={props.off ? "#12181f" : "#10222b"} />
      {!props.off && (
        <g>
          <rect x="4" y="6" width="54" height="7" rx="3" fill="#1d3340" />
          <circle cx="10" cy="9.5" r="1.8" fill="#ff7a59" />
          <circle cx="16" cy="9.5" r="1.8" fill="#ffd98a" />
          <circle cx="22" cy="9.5" r="1.8" fill="#4ade80" />
          {lines.map((w, i) => (
            <rect
              key={i}
              x={8 + (i % 2) * 6}
              y={17 + i * 4.6}
              width={w}
              height="2.6"
              rx="1.3"
              fill={i % 2 === 0 ? props.color : "#7dd3d8"}
              opacity={props.busy ? 0.95 : 0.6}
            />
          ))}
        </g>
      )}
      {props.off && <path d="M8 38 L34 8 L44 8 L18 38 Z" fill="#fff" opacity="0.05" />}
    </g>
  );
}

/* ---------------- 办公室背景：夜窗、木地板、会议桌、沙发 ---------------- */

function OfficeBackground() {
  const plankX = [0, 80, 160, 240, 320, 400, 480, 560, 640, 720, 800];
  const plankY = [238, 278, 328, 388, 460, 545, 645, 780];
  return (
    <svg
      viewBox="0 0 800 780"
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a4b54" />
          <stop offset="1" stopColor="#1d363e" />
        </linearGradient>
        <linearGradient id="floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b57e49" />
          <stop offset="1" stopColor="#8a5a30" />
        </linearGradient>
        <linearGradient id="night" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#101c3d" />
          <stop offset="1" stopColor="#2c3a66" />
        </linearGradient>
        <radialGradient id="lampLight" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffd98a" stopOpacity="0.5" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* 后墙 */}
      <rect x="0" y="0" width="800" height="212" fill="url(#wall)" />
      <rect x="0" y="0" width="800" height="16" fill="#16282e" />
      <NightWindow x={42} moon />
      <NightWindow x={176} />
      <NightWindow x={310} />
      {/* 挂钟 */}
      <g>
        <circle cx="478" cy="66" r="27" fill="#fff4e6" />
        <circle cx="478" cy="66" r="27" fill="none" stroke="#8a5a33" strokeWidth="5" />
        <path d="M478 66 L478 48 M478 66 L491 73" stroke="#33241a" strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="478" cy="66" r="3.4" fill="#ff7a59" />
      </g>
      <text x="478" y="140" textAnchor="middle" fontSize="19" fontWeight="700" letterSpacing="5" fill="#ffd98a" opacity="0.9">
        今日事今日毕
      </text>
      {/* 会议室白板 */}
      <g>
        <rect x="566" y="38" width="196" height="128" rx="8" fill="#f4efe4" />
        <rect x="566" y="38" width="196" height="128" rx="8" fill="none" stroke="#8a97a3" strokeWidth="5" />
        <path d="M590 138 L590 66 M590 138 L700 138" stroke="#b9c2c9" strokeWidth="3" />
        <polyline points="596,126 624,108 648,116 678,82 698,70" fill="none" stroke="#ff7a59" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <g fill="#3b7dd8">
          <rect x="604" y="118" width="12" height="20" rx="2" opacity="0.75" />
          <rect x="632" y="104" width="12" height="34" rx="2" opacity="0.75" />
          <rect x="660" y="92" width="12" height="46" rx="2" opacity="0.75" />
        </g>
        <rect x="712" y="56" width="34" height="34" rx="3" fill="#ffd98a" transform="rotate(4 729 73)" />
        <rect x="706" y="100" width="34" height="34" rx="3" fill="#a7e3c8" transform="rotate(-5 723 117)" />
        <rect x="620" y="166" width="88" height="6" rx="3" fill="#8a97a3" />
      </g>
      <rect x="0" y="200" width="800" height="12" fill="#14262c" />

      {/* 木地板 */}
      <polygon points="26,212 774,212 800,780 0,780" fill="url(#floor)" />
      <g stroke="#6f4520" strokeWidth="2" opacity="0.45">
        {plankX.map((x) => (
          <line key={`v${x}`} x1={400 + (x - 400) * 0.94} y1="212" x2={400 + (x - 400) * 1.22} y2="780" />
        ))}
        {plankY.map((y) => (
          <line key={`h${y}`} x1="0" y1={y} x2="800" y2={y} />
        ))}
      </g>

      {/* 工位区地毯 */}
      <polygon points="30,246 478,246 492,768 12,768" fill="#33524a" opacity="0.62" />
      <polygon points="42,258 468,258 480,756 24,756" fill="none" stroke="#ffd98a" strokeWidth="2.5" opacity="0.28" />

      {/* 会议室玻璃隔断 */}
      <g>
        <rect x="496" y="212" width="304" height="252" fill="#bfe6ef" opacity="0.1" />
        <g stroke="#9fc6d1" strokeWidth="4" opacity="0.65">
          <line x1="496" y1="212" x2="496" y2="464" />
          <line x1="496" y1="464" x2="800" y2="464" />
        </g>
        <g stroke="#9fc6d1" strokeWidth="2" opacity="0.35">
          <line x1="496" y1="296" x2="800" y2="296" />
          <line x1="598" y1="212" x2="598" y2="464" />
          <line x1="700" y1="212" x2="700" y2="464" />
        </g>
        <path d="M520 440 L600 230 L636 230 L556 440 Z" fill="#fff" opacity="0.06" />
        <path d="M700 440 L764 270 L786 270 L726 440 Z" fill="#fff" opacity="0.06" />
      </g>

      {/* 会议桌和椅子 */}
      <g>
        <ellipse cx="648" cy="404" rx="128" ry="26" fill="#000" opacity="0.2" />
        {[
          [556, 292],
          [648, 272],
          [740, 292],
        ].map(([x, y]) => (
          <g key={`cb${x}`}>
            <rect x={(x ?? 0) - 24} y={(y ?? 0) - 34} width="48" height="46" rx="15" fill="#2f4350" />
            <rect x={(x ?? 0) - 24} y={(y ?? 0) - 34} width="48" height="46" rx="15" fill="none" stroke="#46616f" strokeWidth="3" />
          </g>
        ))}
        <rect x="606" y="352" width="14" height="46" fill="#5f3d1e" />
        <rect x="678" y="352" width="14" height="46" fill="#5f3d1e" />
        <ellipse cx="648" cy="346" rx="122" ry="48" fill="#8a5a33" />
        <ellipse cx="648" cy="338" rx="122" ry="48" fill="#c98a52" />
        <ellipse cx="648" cy="338" rx="100" ry="37" fill="#d99e63" />
        {/* 桌上的笔记本、纸、咖啡 */}
        <g transform="translate(612 312)">
          <rect x="0" y="0" width="46" height="30" rx="4" fill="#1b222c" />
          <rect x="4" y="4" width="38" height="22" rx="2" fill="#10222b" />
          <rect x="8" y="9" width="22" height="3" rx="1.5" fill="#2dd4bf" />
          <rect x="8" y="15" width="30" height="3" rx="1.5" fill="#ffd98a" opacity="0.8" />
          <rect x="8" y="21" width="16" height="3" rx="1.5" fill="#a78bfa" />
          <polygon points="-5,38 2,30 44,30 51,38" fill="#39434e" />
        </g>
        <g fill="#fff7ea">
          <rect x="556" y="330" width="34" height="24" rx="3" transform="rotate(-8 573 342)" />
          <rect x="700" y="326" width="34" height="24" rx="3" transform="rotate(7 717 338)" />
        </g>
        <g stroke="#c9b8a3" strokeWidth="2.4" strokeLinecap="round">
          <path d="M562 338 L584 335 M563 345 L580 343" />
          <path d="M706 334 L728 337 M707 341 L724 343" />
        </g>
        <circle cx="680" cy="366" r="8" fill="#fff4e6" />
        <circle cx="680" cy="366" r="5" fill="#6b4423" />
        {[
          [566, 402],
          [648, 420],
          [730, 402],
        ].map(([x, y]) => (
          <rect key={`cf${x}`} x={(x ?? 0) - 24} y={y ?? 0} width="48" height="40" rx="15" fill="#37505c" />
        ))}
      </g>

      {/* 休息区：地毯、沙发、茶几、咖啡角、猫 */}
      <g>
        <ellipse cx="648" cy="682" rx="152" ry="82" fill="#7a4636" opacity="0.85" />
        <ellipse cx="648" cy="682" rx="130" ry="68" fill="none" stroke="#ffd98a" strokeWidth="2.5" opacity="0.35" />
        {/* 咖啡角 */}
        <g>
          <rect x="508" y="540" width="54" height="86" rx="6" fill="#5f4630" />
          <rect x="508" y="540" width="54" height="10" rx="5" fill="#8a6544" />
          <rect x="518" y="500" width="34" height="42" rx="6" fill="#232a33" />
          <rect x="524" y="507" width="22" height="12" rx="3" fill="#10222b" />
          <circle cx="535" cy="513" r="3.4" fill="#2dd4bf" />
          <rect x="528" y="526" width="14" height="12" rx="2.5" fill="#fff4e6" />
          <path d="M532 522 C530 518 534 516 532 512" stroke="#ffe9c9" strokeWidth="2" fill="none" strokeLinecap="round" />
        </g>
        {/* 落地灯 */}
        <g>
          <circle cx="782" cy="540" r="72" fill="url(#lampLight)" className="lamp-glow" />
          <line x1="782" y1="548" x2="782" y2="660" stroke="#33241a" strokeWidth="5" />
          <ellipse cx="782" cy="662" rx="18" ry="5" fill="#33241a" />
          <polygon points="760,548 770,508 794,508 804,548" fill="#ffd98a" />
        </g>
        {/* 沙发 */}
        <g>
          <ellipse cx="648" cy="648" rx="128" ry="18" fill="#000" opacity="0.22" />
          <rect x="540" y="532" width="216" height="86" rx="26" fill="#2e6b62" />
          <rect x="554" y="544" width="92" height="62" rx="18" fill="#378276" />
          <rect x="652" y="544" width="92" height="62" rx="18" fill="#378276" />
          <rect x="530" y="572" width="36" height="72" rx="17" fill="#26594f" />
          <rect x="730" y="572" width="36" height="72" rx="17" fill="#26594f" />
          <rect x="562" y="600" width="84" height="38" rx="14" fill="#3f9184" />
          <rect x="652" y="600" width="84" height="38" rx="14" fill="#3f9184" />
          <rect x="578" y="566" width="40" height="40" rx="11" fill="#ffd98a" transform="rotate(-7 598 586)" />
          <rect x="682" y="566" width="40" height="40" rx="11" fill="#ff9d8a" transform="rotate(8 702 586)" />
        </g>
        {/* 茶几 */}
        <g>
          <ellipse cx="648" cy="692" rx="66" ry="21" fill="#6b4423" />
          <ellipse cx="648" cy="686" rx="66" ry="21" fill="#a9713f" />
          <rect x="612" y="672" width="34" height="10" rx="3" fill="#3b7dd8" transform="rotate(-6 629 677)" />
          <rect x="616" y="664" width="30" height="9" rx="3" fill="#ff7a59" transform="rotate(4 631 668)" />
          <circle cx="682" cy="682" r="10" fill="#fff4e6" />
          <circle cx="682" cy="682" r="6.5" fill="#6b4423" />
          <circle cx="662" cy="694" r="9" fill="#fff4e6" />
          <g fill="#e8a13c">
            <circle cx="657" cy="692" r="3.4" />
            <circle cx="665" cy="690" r="3.4" />
            <circle cx="661" cy="697" r="3.4" />
          </g>
        </g>
        {/* 睡觉的办公室猫 */}
        <g transform="translate(738 726)">
          <ellipse cx="0" cy="16" rx="34" ry="7" fill="#000" opacity="0.2" />
          <path d="M-30 14 C-34 -4 -16 -14 2 -13 C22 -12 32 -2 30 14 C14 19 -14 19 -30 14 Z" fill="#e8a13c" />
          <circle cx="-22" cy="2" r="13" fill="#f0b054" />
          <path d="M-33 -6 L-35 -17 L-25 -11 Z M-14 -9 L-10 -19 L-5 -9 Z" fill="#e8a13c" />
          <path d="M-29 3 C-27 5 -24 5 -22 3 M-17 3 C-15 5 -12 5 -10 3" stroke="#7a4a12" strokeWidth="2.2" fill="none" strokeLinecap="round" />
          <path d="M28 12 C42 10 46 0 40 -8" stroke="#e8a13c" strokeWidth="8" fill="none" strokeLinecap="round" />
          <g stroke="#c97f24" strokeWidth="3.4" strokeLinecap="round">
            <path d="M2 -12 L4 -4 M14 -10 L15 -2" />
          </g>
          <text x="-6" y="-26" fontSize="15" fontWeight="700" fill="#ffe9c9" opacity="0.85">
            z
          </text>
          <text x="4" y="-38" fontSize="19" fontWeight="700" fill="#ffe9c9" opacity="0.65">
            z
          </text>
        </g>
      </g>

      {/* 绿植 */}
      <Plant x={478} y={470} s={1} />
      <Plant x={516} y={252} s={0.85} />

      {/* 吊灯 */}
      {[150, 400, 648].map((x) => (
        <g key={x}>
          <circle cx={x} cy="66" r="88" fill="url(#lampLight)" className="lamp-glow" />
          <line x1={x} y1="0" x2={x} y2="38" stroke="#14262c" strokeWidth="4" />
          <polygon points={`${x - 26},62 ${x - 13},36 ${x + 13},36 ${x + 26},62`} fill="#33241a" />
          <ellipse cx={x} cy="63" rx="26" ry="6" fill="#ffd98a" />
          <circle cx={x} cy="66" r="7" fill="#fff0c9" />
        </g>
      ))}
    </svg>
  );
}

function NightWindow(props: { x: number; moon?: boolean }) {
  const stars: [number, number][] = [
    [18, 26], [44, 16], [72, 30], [96, 18], [30, 52], [86, 56], [58, 44], [108, 44],
  ];
  const lit: [number, number][] = [
    [14, 112], [26, 126], [14, 140], [48, 100], [60, 116], [48, 132], [82, 120], [94, 106], [94, 138], [108, 124],
  ];
  return (
    <g transform={`translate(${props.x} 30)`}>
      <path d="M0 168 L0 44 C0 16 26 0 60 0 C94 0 120 16 120 44 L120 168 Z" fill="#14262c" />
      <path d="M8 168 L8 46 C8 22 30 8 60 8 C90 8 112 22 112 46 L112 168 Z" fill="url(#night)" />
      {stars.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="2" fill="#ffe9c9" opacity="0.9" />
      ))}
      {props.moon && (
        <g>
          <circle cx="88" cy="36" r="15" fill="#ffe9c9" />
          <circle cx="80" cy="31" r="13" fill="#16224a" />
        </g>
      )}
      <g fill="#0d1630">
        <rect x="6" y="98" width="30" height="70" />
        <rect x="40" y="82" width="34" height="86" />
        <rect x="78" y="94" width="38" height="74" />
      </g>
      {lit.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="6" height="8" rx="1.5" fill="#ffd98a" opacity="0.95" />
      ))}
      <line x1="60" y1="8" x2="60" y2="168" stroke="#14262c" strokeWidth="6" />
      <rect x="-6" y="166" width="132" height="9" rx="4" fill="#8a5a33" />
    </g>
  );
}

function Plant(props: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${props.x} ${props.y}) scale(${props.s})`}>
      <ellipse cx="0" cy="58" rx="26" ry="6" fill="#000" opacity="0.22" />
      <g fill="#3d7a52">
        <path d="M0 26 C-26 18 -36 -2 -34 -28 C-14 -22 -2 -2 0 26 Z" />
        <path d="M0 26 C26 18 36 -2 34 -28 C14 -22 2 -2 0 26 Z" />
        <path d="M0 26 C-10 2 -8 -24 0 -46 C8 -24 10 2 0 26 Z" fill="#4d8a5f" />
        <path d="M0 26 C-30 26 -44 14 -48 -4 C-28 -6 -8 6 0 26 Z" fill="#356b47" />
        <path d="M0 26 C30 26 44 14 48 -4 C28 -6 8 6 0 26 Z" fill="#356b47" />
      </g>
      <path d="M-20 58 L-15 24 L15 24 L20 58 Z" fill="#c96f4a" />
      <rect x="-19" y="18" width="38" height="10" rx="4" fill="#a85636" />
    </g>
  );
}
