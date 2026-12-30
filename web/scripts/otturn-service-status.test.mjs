import test from "node:test"
import assert from "node:assert/strict"
import { serviceStatusIntent } from "../src/migrated/panel/otturn-service-status.ts"
import { matchOtturnServices } from "../src/migrated/panel/otturn-language.ts"

test("interpreta pausa y reactivación con nombres cotidianos",()=>{
  const services=[{nombre:"Corte de Pelo"},{nombre:"Corte de Pelo + Barba"},{nombre:"Mechitas"}]
  const q="¿Podés pausarme el Mechitas?"
  assert.equal(serviceStatusIntent(q),false)
  assert.equal(matchOtturnServices(q,services)[0].nombre,"Mechitas")
  assert.equal(serviceStatusIntent("Reactivá Mechitas"),true)
  assert.equal(serviceStatusIntent("No quiero pausar Mechitas"),undefined)
  assert.equal(serviceStatusIntent("Mostrame los servicios pausados"),undefined)
})
test("conserva coincidencias cuando el nombre es ambiguo",()=>{
  assert.equal(matchOtturnServices("Pausá corte",[{nombre:"Corte de Pelo"},{nombre:"Corte de Pelo + Barba"}]).length,2)
})
