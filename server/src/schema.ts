import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const employees = sqliteTable("employees", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  role: text("role").notNull(),
  model: text("model").notNull(),
  quota: text("quota").notNull(),
  strengths: text("strengths").notNull(),
  color: text("color").notNull(),
  status: text("status", { enum: ["idle", "busy", "rest", "meeting", "pending"] }).notNull(),
  bubble: text("bubble").notNull(),
  sortOrder: integer("sort_order").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const tasks = sqliteTable("tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  employeeKey: text("employee_key").notNull(),
  employeeName: text("employee_name").notNull(),
  text: text("text").notNull(),
  status: text("status", { enum: ["doing", "done"] }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  doneAt: integer("done_at", { mode: "timestamp_ms" }),
});

export const discussions = sqliteTable("discussions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  speakerKey: text("speaker_key").notNull(),
  speakerName: text("speaker_name").notNull(),
  topic: text("topic").notNull(),
  content: text("content").notNull(),
  conclusionLabel: text("conclusion_label").notNull(),
  dedupeKey: text("dedupe_key").unique(),
  happenedAt: integer("happened_at", { mode: "timestamp_ms" }).notNull(),
  timePrecision: text("time_precision", { enum: ["day", "minute"] }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const officeState = sqliteTable("office_state", {
  id: integer("id").primaryKey(),
  mode: text("mode", { enum: ["work", "meeting", "rest"] }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
