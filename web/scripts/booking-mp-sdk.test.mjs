import test from "node:test"
import assert from "node:assert/strict"
import { createBookingMpSdkLoader } from "../src/shared/booking-mp-sdk.js"

function fixture() {
    const browser = {}, timers = new Map()
    let scripts = [], seq = 0
    const document = {
        createElement: () => ({ remove() { scripts = scripts.filter(item => item !== this) } }),
        head: { appendChild(script) { scripts.push(script) } },
    }
    const load = createBookingMpSdkLoader({ browser, document,
        setTimer: fn => { timers.set(++seq, fn); return seq },
        clearTimer: id => timers.delete(id),
    })
    return { browser, load, scripts: () => scripts, timers, expire: () => { for (const fn of [...timers.values()]) fn() } }
}
test("preload shares one download with the opened payment form", async () => {
    const f = fixture(), first = f.load(), second = f.load()
    assert.equal(first, second)
    assert.equal(f.scripts().length, 1)
    f.browser.MercadoPago = function MercadoPago() {}
    f.scripts()[0].onload()
    await Promise.all([first, second]); await f.load()
    assert.equal(f.scripts().length, 1)
    assert.equal(f.timers.size, 0)
})
test("network error clears stalled request and allows retry", async () => {
    const f = fixture(), first = f.load()
    f.scripts()[0].onerror()
    await assert.rejects(first)
    assert.equal(f.scripts().length, 0)
    const next = f.load()
    f.browser.MercadoPago = function MercadoPago() {}
    f.scripts()[0].onload()
    await next
    assert.equal(f.scripts().length, 1)
})
test("SDK timeout does not leave an indefinitely pending promise", async () => {
    const f = fixture(), first = f.load()
    f.expire()
    await assert.rejects(first, /demorando/)
    assert.equal(f.scripts().length, 0)
    const next = f.load()
    f.browser.MercadoPago = function MercadoPago() {}
    f.scripts()[0].onload()
    await next
})
test("loaded script without SDK constructor is not ready", async () => {
    const f = fixture(), first = f.load()
    f.scripts()[0].onload()
    await assert.rejects(first, /inicializó/)
    assert.equal(f.scripts().length, 0)
})
