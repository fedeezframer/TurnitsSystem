# Otturn: cierre de concurrencia entre reservas (QA)

## Problema reproducido
En PostgreSQL 16.16 desechable, una reserva estricta de Otturn y una inserción online ordinaria esperaban el bloqueo y, aun así, podían terminar con dos reservas solapadas. El mismo defecto existía entre una reserva online y una escritura de turno pagado. El mismo ID de solicitud de Otturn ya era idempotente.

## Candidato
- Validación transaccional compartida de cupo por negocio, profesional (incluido alias del dueño), fecha, intervalo y duración reservada. Reserva común, pago, reprogramación, grupo, canje, Offer y presupuesto pasan por la misma guarda.
- Mantiene capacidad configurada y forzado manual explícito autorizado. Un pendiente confirmado no se cuenta dos veces; un cancelado libera el cupo.
- Las aprobaciones verificadas e incompatibles se conservan en una revisión durable, sin alta ficticia ni movimiento de Caja simulado. Identidad del pago y checkout evita duplicar reservas. La notificación de revisión se deduplica. El callback de reserva devuelve un error reintentable cuando no logra guardar.
- Las reprogramaciones históricas actualizan solicitud y turno de manera atómica.
- Se conserva la diferencia entre rechazo de tarjeta, aprobación confirmada y aprobación pendiente de revisión. Las notificaciones tardías no reemplazan una aprobación previa.

## Pruebas
- PostgreSQL real 16.16, 26 verificaciones aprobadas (fixture SQL y escenarios concurrentes), esquema mínimo sintético, dos conexiones por carrera. Se comprobó espera de lock en pg_stat_activity y estado final de las tablas, con definiciones versionadas de RPC grupal TIME, membresía, canje, Browse y presupuesto. Sin conexión a Supabase.
- Confirmación de pago normal, dos callbacks del mismo pago, pagos distintos por el mismo cupo/checkout, conflicto persistido, grupo atómico, Offer pendiente o cancelada, reprogramación antigua, canje y tickets devueltos en rollback; no se utilizó Mercado Pago conectado.
- 98/98 casos deterministas, 79/79 tests web, 107/107 pruebas API seleccionadas de Otturn, seguridad, pagos, créditos, empleados, ingresos y Caja. Compilación web aprobada.
- El examen anterior de 87 casos y la matriz ampliada de 98 no miden precisión del modelo externo; la ampliada incluye guardas inexistentes en la base.
- Producción y cualquier base compartida permanecieron intactas.

## Reproducibilidad
Crear un clúster PostgreSQL nuevo y exclusivamente descartable con usuario qa, escucha solo en 127.0.0.1 y puerto no estándar. Node 24. Instalar pg solo en entorno QA, no como dependencia nueva de producción. Desde el checkout API:

    OTTURN_LOCAL_PG_ONLY=1 OTTURN_QA_PG_PORT=55474 OTTURN_PG_MODULE=/ruta/pg/lib/index.js node tests/otturn-cross-writer-race-local.mjs --legacy --tickets --checkout-replay --fixture=tests/otturn-cross-writer-fixture.sql --fixture=supabase/migrations/20261201184942_corregir_hora_en_canje_de_tickets.sql --fixture=supabase/migrations/20261126155316_membresia_periodos.sql --fixture=supabase/migrations/20261208224512_canje_multiple_de_turnos.sql --migration=supabase/migrations/20270102014100_turnos_cupo_compartido_revision_pago.sql

El script crea una base únicamente dentro de ese clúster. No ejecutar contra un clúster compartido. En una base nueva, --baseline (sin fixtures ni migración global) reproduce deliberadamente la falla previa. Prueba adicional in-memory: PGLITE_MODULE=/ruta/pglite/dist/index.js node tests/otturn-shared-capacity-local.mjs. Prueba API simulada: node --test tests/booking-payment-concurrency.test.js.

## Límites antes de activar
No se aplicaron migraciones a ninguna base real ni se verificó carga real de una instalación completa; antes de producción confirmar migraciones/índices y flujos completos en staging exclusivamente sintético, incluyendo Mercado Pago simulado y revisión de pagos por un operador. La guarda reserva cupo; no sustituye las verificaciones de disponibilidad, horarios, precios y permisos de los endpoints. Las reservas públicas sin pago no tienen identificador lógico de reintento cuando capacidad >1; no se confunden dos reservas legítimas por identidad de contacto. Los emails de éxito son emitidos solo por quien confirma el turno, pero no se garantiza su entrega si el proceso falla después del commit (se requeriría un outbox). La revisión de cobro queda persistida para atención manual; no se ejecutan reembolsos automáticos por falta de cupo. Tool calling y permisos ampliados siguen siendo la próxima etapa, no activados aquí.

