import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../lib/ai/ask", () => ({ handleAsk: vi.fn() }))

import { defaultPolicy, planTask, planTasks } from "../scheduler"
import type { Slot, Task } from "../types"

const NOW = new Date(2026, 0, 5, 9, 0)
const at = (day: number, hour: number, minute = 0) => new Date(2026, 0, day, hour, minute)

const task = (id: string, dueAt: Date, estMins: number, overrides: Partial<Task> = {}): Task => ({
  id,
  title: id,
  dueAt: dueAt.toISOString(),
  estMins,
  priority: 3,
  status: "todo",
  createdAt: NOW.toISOString(),
  updatedAt: NOW.toISOString(),
  ...overrides,
})

const mins = (slots: Slot[]) =>
  slots.reduce((sum, s) => sum + (new Date(s.end).getTime() - new Date(s.start).getTime()) / 60000, 0)

const minsPerDay = (slots: Slot[]) => {
  const days: Record<string, number> = {}
  for (const s of slots) {
    const day = new Date(s.start).toDateString()
    days[day] = (days[day] || 0) + mins([s])
  }
  return Object.values(days)
}

const lastEnd = (slots: Slot[]) => Math.max(...slots.map(s => new Date(s.end).getTime()))

describe("homework planner scheduling", () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    vi.spyOn(console, "warn").mockImplementation(() => {})
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it("spreads a long task over several days instead of passing the daily limit", () => {
    const { plan } = planTask(task("essay", at(16, 17), 600), defaultPolicy())

    expect(mins(plan!.slots)).toBe(600)
    expect(Math.max(...minsPerDay(plan!.slots))).toBeLessThanOrEqual(240)
    expect(lastEnd(plan!.slots)).toBeLessThanOrEqual(at(16, 15).getTime())
    expect(plan!.unplannedMins).toBe(0)
  })

  it("never places a session after the due time", () => {
    const { plan } = planTask(task("lab", at(5, 12), 240), defaultPolicy())

    expect(plan!.slots.length).toBeGreaterThan(0)
    expect(lastEnd(plan!.slots)).toBeLessThanOrEqual(at(5, 12).getTime())
  })

  it("reports the minutes that don't fit before the due time", () => {
    const { plan } = planTask(task("project", at(6, 12), 600), defaultPolicy())

    expect(plan!.unplannedMins).toBeGreaterThan(0)
    expect(mins(plan!.slots) + plan!.unplannedMins!).toBe(600)
  })

  it("keeps the daily limit and the due times across tasks", () => {
    const tasks = [
      task("a", at(8, 10), 300),
      task("b", at(8, 18), 200),
      task("c", at(9, 12), 300),
    ]
    const planned = planTasks(tasks, defaultPolicy())

    for (const t of planned) {
      expect(mins(t.plan!.slots)).toBe(t.estMins)
      expect(lastEnd(t.plan!.slots)).toBeLessThanOrEqual(new Date(t.dueAt).getTime())
    }
    expect(Math.max(...minsPerDay(planned.flatMap(t => t.plan!.slots)))).toBeLessThanOrEqual(240)
  })

  it("uses the last two hours when there is no other time left", () => {
    const { plan } = planTask(task("quiz prep", at(5, 10, 30), 60), defaultPolicy())

    expect(mins(plan!.slots)).toBe(60)
    expect(lastEnd(plan!.slots)).toBeLessThanOrEqual(at(5, 10, 30).getTime())
  })

  it("keeps a short task close to its due date", () => {
    const { plan } = planTask(task("homework", at(16, 17), 50), defaultPolicy())

    expect(plan!.slots.map(s => new Date(s.start))).toEqual([at(15, 17), at(15, 17, 30)])
  })

  it("doesn't report unplanned time for a finished task", () => {
    const { plan } = planTask(task("done", at(8, 17), 60, { status: "done" }), defaultPolicy())

    expect(plan).toMatchObject({ slots: [], unplannedMins: 0 })
  })

  // Codex review: maxDailyMins=-240 made Math.ceil(60 / -240) === -0, so the backoff loop never moved
  it.each([-240, 0, NaN, Infinity])("terminates and still plans with maxDailyMins=%s", maxDailyMins => {
    const policy = { ...defaultPolicy(), maxDailyMins }
    // الحلقة المعطوبة متزامنة: نحرس بعدّاد استدعاءات Date حتى لا يعلق الاختبار
    const realSetDate = Date.prototype.setDate
    let calls = 0
    vi.spyOn(Date.prototype, "setDate").mockImplementation(function (this: Date, day: number) {
      if (++calls > 5000) throw new Error("planner loop did not terminate")
      return realSetDate.call(this, day)
    })

    const { plan } = planTask(task("todo", at(8, 12), 60), policy)

    expect(mins(plan!.slots)).toBe(60)
    expect(Math.max(...minsPerDay(plan!.slots))).toBeLessThanOrEqual(240)
  })

  // Codex review: backing off past the 14-day search window erased the later sessions that did fit
  it("keeps late capacity when earlier tasks fill the first 14 days", () => {
    const blocker = task("blocker", at(19, 0), 14 * 225, { priority: 5 })
    const late = task("late", at(20, 10), 250)
    const planned = planTasks([blocker, late], defaultPolicy())
    const plan = planned.find(t => t.id === "late")!.plan!

    expect(mins(plan.slots)).toBe(250)
    expect(plan.unplannedMins).toBe(0)
    expect(lastEnd(plan.slots)).toBeLessThanOrEqual(at(20, 10).getTime())
    expect(Math.max(...minsPerDay(planned.flatMap(t => t.plan!.slots)))).toBeLessThanOrEqual(240)
  })
})
