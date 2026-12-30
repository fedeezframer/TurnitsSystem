const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('../web/node_modules/typescript');
const compiled = ts.transpileModule(fs.readFileSync('web/src/shared/panel-navigation.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const ctx = { exports: {}, URLSearchParams };
vm.runInNewContext(compiled, ctx);
const { readPanelSection, readCatalogView, readScheduleView, readEmployeeSection } = ctx.exports;
for (const seccion of ['inicio','agenda','servicios','clientes','horarios','pagos','finanzas','analisis','temas','equipo','perfil','consultas']) {
  assert.equal(readPanelSection(new URLSearchParams({seccion}), false), seccion);
}
for (const seccion of ['inicio','agenda','servicios','clientes','horarios','finanzas','equipo']) assert.equal(readPanelSection(new URLSearchParams({seccion}), true), seccion);
for (const seccion of ['pagos','analisis','temas','perfil','consultas','missing']) assert.equal(readPanelSection(new URLSearchParams({seccion}), true), 'inicio');
assert.equal(readPanelSection(new URLSearchParams('status=mp_success'), false), 'pagos');
assert.equal(readPanelSection(new URLSearchParams('seccion=pagos&onboarding=mp&status=mp_success'), false), 'inicio');
assert.equal(readPanelSection(new URLSearchParams('seccion=missing'), false), 'inicio');
for (const view of ['servicios','extras','promociones','suscripciones','offers']) assert.equal(readCatalogView(view, false), view);
for (const view of ['suscripciones','offers','missing']) assert.equal(readCatalogView(view, true), 'servicios');
assert.equal(readScheduleView('exceptions'), 'exceptions');
assert.equal(readScheduleView('missing'), 'weekly');
for (const seccion of ['inicio','servicios','agenda','horarios','pagos','equipo']) assert.equal(readEmployeeSection(new URLSearchParams({seccion})), seccion);
assert.equal(readEmployeeSection(new URLSearchParams('seccion=analisis')), 'inicio');
assert.equal(readEmployeeSection(new URLSearchParams('status=mp_error')), 'pagos');
console.log('PASS panel URL navigation: every owner section, branch scoping, catalog and schedule subviews, employee navigation and Mercado Pago return.');
