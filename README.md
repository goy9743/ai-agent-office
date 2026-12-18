# ai-agent-office

AI agent office dashboard — dispatch tasks to multiple AI models from one workspace.

个人编程项目：把多个 AI 智能体做成一间等距视角的办公室，每个智能体有自己的工位、状态和分工，可以在底部派活、开全员晨会、切休息区，派活记录和讨论结论会同步到讨论墙。

## 功能

- 工位区 / 会议室 / 休息区三种模式切换，角色按模式移动站位
- 员工状态： 在岗 / 干活中 / 休息中 / 开会中 / 待入职
- 一句话派活：选择员工派发任务，记录任务状态
- 讨论墙：多智能体讨论结论同步展示

## 技术栈

- 前端：React + TypeScript（`client/src/App.tsx`，约 1200 行）
- 服务端：TypeScript actions + schema（`server/src/actions.ts`、`server/src/schema.ts`）
- 数据：React Query 拉取状态，服务端 action 读写员工/任务/讨论数据

## 目录

```
client/src/App.tsx      办公室界面与交互
client/src/api.ts       前端 API 封装
server/src/actions.ts   服务端动作（状态、派活、讨论）
server/src/schema.ts    数据结构定义
```

## 用途

个人编程开发与 API 调用调试：日常写代码、测试接口返回、排查问题时使用，持续迭代中。
