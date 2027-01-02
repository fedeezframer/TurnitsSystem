# Otturn: Etapa 1 (QA, no producción)

## Verificación
- Base web: 46b9ace9a2b3c26e7974439dcde1b41cd752d893.
- Base API: fdf655666c02c73f69dba85a12393a7207831342.
- Web candidata: rama codex/qa-otturn-stage1-web-20270102.
- API candidata: rama codex/qa-otturn-stage1-api-20270102.
- Primera evaluación aislada: 69/87 (79,3%) antes, 87/87 después; 0/9 y 9/9 en el componente real montado en JSDOM. PostgreSQL 16.16 desechable: fixture SQL y carreras de alta/alta, alta/reintento, alta/reprogramación, y repetición de reprogramación aprobadas. Los scripts auxiliares de esta primera sesión no sobrevivieron la suspensión del entorno temporal. Se recuperaron todas las modificaciones funcionales desde las ramas QA de componentes y se volvió a verificar el conjunto integrado.
- Evaluación ampliada y reproducible: **36/98 antes, 98/98 después**, archivo tests/otturn-stage1-expanded-eval.mjs. Mide guardas explícitas, parsers, permisos y propuestas; varias guardas ni existían en la base, por lo que no compara directamente con la matriz anterior ni mide porcentaje de comprensión real de un LLM.
- 79/79 tests web, 78/78 tests API (incluye Caja, finanzas, empleados, pagos). Se actualizaron dos expectativas antiguas del test de pago para reflejar la política vigente de 2026-12-30 y soporte de estado total; no se cambió esa lógica.
- Build web, chequeo TypeScript/Vite, arranque y CSP aprobados; fixture SQL de Otturn en PGlite desechable aprobado nuevamente.
- Nunca se conectó una base real o de staging compartida; no se consultó ni cobró vía Mercado Pago real; no se desplegó.

## Ejecutar en QA (Node 24)
Instalar las dependencias de ambos checkouts sin credenciales de producción. Desde API:
```sh
node tests/otturn-stage1-expanded-eval.mjs /ruta/web /ruta/api --assert
node --test api/otturn*.test.js api/critical-routes.test.js api/employee-data-audit.test.js api/employee-turn-management.test.js api/cash-final-audit.test.js api/cash-movements.test.js api/cash-close-default.test.js api/booking-income.test.js api/booking-payment-status.test.js api/finance-model.test.js tests/otturn-write-safety.test.js
# Fixture mínimo SQL (instancia nueva en memoria, sin conexión externa):
PGLITE_MODULE=/ruta/pglite/dist/index.js node tests/otturn-pglite-local.mjs
```
Desde web/web: node --test scripts/otturn*.test.mjs, node scripts/check-otturn.mjs y npm run build con variables VITE apuntando solo a fixtures locales.

## Alcance
Otturn estricto: evita mutaciones desde negaciones, hipótesis, consultas, fechas/horas ambiguas y comandos mezclados; protege permisos, confirmaciones, CAS del turno, cupo y reintento. La garantía concurrente original cubre altas estrictas y reprogramaciones Otturn. La auditoría de reserva online, Mercado Pago y rutas históricas continúa en fase de concurrencia global. Pendientes tool calling, evaluación del modelo remoto con datos ficticios, múltiples acciones coordinadas, roles adicionales y zona horaria por negocio. No publicar aún.
