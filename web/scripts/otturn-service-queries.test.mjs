import test from "node:test"
import assert from "node:assert/strict"
import { serviceQueryIntent } from "../src/migrated/panel/otturn-service-queries.ts"

test("lista servicios y consulta señas sin depender de la IA", () => {
  for(const q of ["Mostrame los servicios","¿Qué servicios tengo?","Ver catálogo"])
    assert.equal(serviceQueryIntent(q),"catalog",q)
  for(const q of ["¿Cuánto es la seña de un servicio?","¿Cuánto es la seña de corte?"])
    assert.equal(serviceQueryIntent(q),"deposit",q)
})
test("no convierte cambios o reservas en consultas", () => {
  for(const q of ["Cambiame la seña a 50%","Quiero agendar un turno de corte"])
    assert.equal(serviceQueryIntent(q),undefined,q)
})
