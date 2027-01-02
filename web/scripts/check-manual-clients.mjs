import assert from "node:assert/strict"
import { clientesVisibles, coincideCliente, coincideNombreCliente, telefonoClienteConPrefijo, camposNombreCliente, payloadNombreCliente, nombreCliente } from "../src/migrated/panel/cliente-agenda.ts"

const fixture = { bookingId:"one", nombre:"Fede", apellido:"Martínez", telefono:"543511234567", email:"fede@gob.test", turnos:1, total:0 }
const gomez = { ...fixture, bookingId:"two", nombre:"Sebastián", apellido:"Gómez" }

assert.equal(coincideNombreCliente(fixture, "Go"), false, "an email match cannot appear in name suggestions")
assert.equal(coincideNombreCliente(gomez, "Go"), true)
assert.equal(coincideNombreCliente(gomez, "gÓ seB"), true, "name and surname may be entered in either order")
assert.equal(coincideNombreCliente(gomez, ""), false)
assert.equal(coincideCliente(fixture, "Go"), true, "the independent Clients directory keeps its broad search")
assert.equal(telefonoClienteConPrefijo(fixture.telefono), "+543511234567")
assert.equal(telefonoClienteConPrefijo("+54 351 1234567"), "+543511234567")
assert.equal(telefonoClienteConPrefijo("00543511234567"), "+543511234567")
assert.equal(telefonoClienteConPrefijo(""), "")
assert.equal(clientesVisibles([fixture], "gratis")[0].telefono, undefined)
assert.equal(clientesVisibles([fixture], "gratis")[0].email, undefined)

// A selected customer with a structured surname keeps that value in the
// manual reservation instead of copying the full display name into nombre.
assert.deepEqual(camposNombreCliente(fixture), { nombre:"Fede", apellido:"Martínez" })
assert.deepEqual(payloadNombreCliente(camposNombreCliente(fixture)), { nombre:"Fede", apellido:"Martínez" })
assert.equal(nombreCliente({...fixture, ...camposNombreCliente(fixture)}), "Fede Martínez")
assert.deepEqual(payloadNombreCliente({ nombre:"  María del Carmen  ", apellido:"  García López  " }), { nombre:"María del Carmen", apellido:"García López" })
// A legacy full-name-only contact must stay as-is; surnames cannot be guessed.
assert.deepEqual(payloadNombreCliente({ nombre:"Juan Pérez" }), { nombre:"Juan Pérez" })
assert.deepEqual(payloadNombreCliente({ nombre:"Ana", apellido:"   " }), { nombre:"Ana" })
assert.deepEqual(camposNombreCliente({ nombre:"—", apellido:"—" }), { nombre:"", apellido:"" })
assert.deepEqual(camposNombreCliente(clientesVisibles([fixture],"gratis")[0]), { nombre:"Fede", apellido:"Martínez" })
