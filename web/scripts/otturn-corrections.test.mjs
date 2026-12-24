import test from "node:test"
import assert from "node:assert/strict"
import { correctedBookingDetail, timeFromText } from "../src/migrated/panel/otturn-language.ts"
import { nextBookingDays } from "../src/migrated/panel/otturn-dialog.ts"

test("una corrección explícita usa la última hora", () => {
  assert.equal(timeFromText(correctedBookingDetail("A las 10, mejor a las 11")), "11:00")
  assert.equal(correctedBookingDetail("A las 10, mejor avisame"), "A las 10, mejor avisame")
})
test("propone fechas siguientes sin afirmar disponibilidad", () => {
  assert.deepEqual(nextBookingDays("2026-12-31").map(x=>x.message), ["2027-01-01","2027-01-02","2027-01-03"])
  assert.deepEqual(nextBookingDays("2026-02-30"), [])
})
