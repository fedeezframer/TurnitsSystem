import test from "node:test"
import assert from "node:assert/strict"
import { navigationRequest, panelDestination, explainDestination } from "../src/migrated/panel/otturn-navigation.ts"

test("preguntas y pedidos de navegación apuntan a la sección correcta", () => {
  for (const [message, section, view, kind] of [
    ["¿Dónde veo mis gastos?", "finanzas", undefined, "guide"],
    ["¿Cómo busco los turnos de un cliente?", "agenda", "turnos", "guide"],
    ["Llevame a los clientes", "clientes", undefined, "open"],
    ["Abrime promociones", "servicios", "promociones", "open"],
    ["¿Cómo cambiar el stock?", "servicios", "extras", "guide"],
    ["¿Dónde están las sucursales?", "equipo", "sucursales", "guide"],
    ["¿Cómo veo los medios de pago?", "pagos", "metodos", "guide"],
    ["Abrí horarios", "horarios", "weekly", "open"],
    ["¿Dónde están los feriados?", "horarios", "exceptions", "guide"],
    ["Quiero entrar a temas", "temas", undefined, "open"],
    ["¿Cómo veo las estadísticas?", "analisis", undefined, "guide"],
    ["¿Dónde veo mis membresías?", "servicios", "suscripciones", "guide"]
    ,["¿Cómo cambio el horario de un turno?", "agenda", "turnos", "guide"]
    ,["Me mostras dónde están los clientes", "clientes", undefined, "guide"]
    ,["¿Dónde veo el logo?", "perfil", "negocio", "guide"]
  ]) {
    assert.equal(navigationRequest(message), kind, message)
    const destination = panelDestination(message)
    assert.equal(destination?.section, section, message)
    assert.equal(destination?.view, view, message)
    assert.equal(destination?.create, false, message)
    assert.ok(explainDestination(destination).length > 20, message)
  }
})

test("no convierte consultas de datos ni cambios en navegación", () => {
  for (const message of ["Cuántos turnos tengo hoy", "Cambiá el precio del servicio", "No me lleves a la agenda",
    "Cómo vienen mis finanzas hoy", "Qué onda con mis turnos"]) {
    assert.equal(navigationRequest(message), undefined, message)
  }
  assert.equal(panelDestination("Dónde veo las notificaciones"), undefined)
})
