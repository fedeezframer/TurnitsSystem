# Otturn: etapa 2 — herramientas nativas y conversación (QA)

Bases verificadas de etapa 1: API global 9ddd353a9d4d2369c7e489dc7974a631ac9da428 y web 7e86511c3f7b221faaa9bab9a1d92bfeb92eb34e. Ningún despliegue. Sin acceso a base compartida ni llamadas a proveedores de pago/modelo real.

## Arquitectura

El endpoint POST /otturn/conversar, opt-in mediante OTTURN_ENABLED=true y OTTURN_TOOL_CALLING_ENABLED=true, acepta únicamente titulares autenticados sin alcance de empleado/sucursal. El modelo elige funciones nativas Workers AI; no tiene acceso directo a SQL, rutas, credenciales, IDs ni ejecución de escrituras. Se mantiene el transporte anterior si la función está deshabilitada. Un error de proveedor o respuesta malformada se cierra sin mutar, no se interpreta texto libre como ejecución.

- 10 herramientas reales de lectura: listado/consulta de servicios, agenda del día, búsqueda de turnos de cliente, profesionales, seña, horario configurado, huecos disponibles, finanzas mensuales y ayuda verificada.
- 10 herramientas de preparación: reserva, reprogramación, cancelación, ausencia, precio/duración, estado de servicio, jornada puntual, gasto, descuento de stock y porcentaje de seña.
- 2 herramientas de aclaración/operación todavía no disponible.
- El backend valida argumentos según lista cerrada, entidad, datos mencionados y contexto firmado; no inventa hora, fecha, precio ni cliente. Devuelve lecturas o propuestas, no éxitos ficticios. La interfaz permite revisar propuestas separadas y luego usa los flujos deterministas existentes, con firma, permisos, disponibilidad y comprobaciones de etapa 1. Revisar no ejecuta; confirmar explícitamente sí. La edición contextual invalida la propuesta anterior que corresponde (no las demás independientes).
- Los datos de disponibilidad y finanzas reutilizan las rutas/cálculos existentes; lectura financiera sin la sincronización automática de caja para evitar escrituras implícitas. Los límites de páginas no arrojan totales parciales ni "no hay turnos" cuando no pudo completarse el escaneo.
- Contexto limitado firmado HMAC por titular/negocio con vencimiento de 10 minutos. Ningún historial crudo enviado al proveedor. Usa la zona de agenda vigente de Turnits, America/Argentina/Buenos_Aires. No hay aún una zona por negocio en el esquema, por lo que no se simula otra.
- Modelo nativo QA @cf/meta/llama-3.3-70b-instruct-fp8-fast, documentado en https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/ y https://developers.cloudflare.com/workers-ai/features/function-calling/traditional/. Se preserva proveedor Cloudflare. Una inferencia por mensaje, 450 tokens de salida, 4 llamadas como máximo, timeout 8s, sin reintento; 12 consultas/minuto/titular por proceso más limitador existente. Respuestas válidas y argumentos acotados. Redacción de correos/teléfonos/identificadores y tokens. Los logs solo contienen métricas de tiempos, uso/costo estimado cuando el proveedor los informa, categorías de resultado y nombres de herramientas; no mensaje, datos del negocio, clientes ni argumentos.

## Resultados reproducibles

- 74 mensajes realistas con salidas nativas de modelo simuladas y 10 verificaciones adicionales de integración: contexto/correcciones, permisos, combinación de pedidos, proveedor/red, falta de datos y endpoint protegido. 84/84 tests del dispatcher. No mide calidad lingüística de un LLM real.
- 98/98 tests nuevos de herramientas/modelo/dispatcher/finanzas. Regresión API y seguridad seleccionada 205/205; tests web 86/86. Matriz anterior de etapa 1 98/98. Build TypeScript/Vite, arranque y CSP aprobados.
- 7/7 pruebas con componente PanelAssistant real montado en JSDOM y dispatcher real con respuestas de proveedor sintéticas: lectura + cambio, revisión financiera de cancelación, corrección, reserva estricta, múltiples tarjetas, caída del proveedor y fallback deshabilitado. No es prueba visual de navegador.
- Antes de esta etapa no existía endpoint nativo ni selección de funciones nativas; el enrutamiento dependía de las reglas y clasificación de etapa 1. La matriz anterior conserva 98/98; la nueva comprueba seguridad/contrato frente a una selección de herramientas simulada, no constituye un antes/después de precisión de modelos.

## Reproducir (solo entorno de prueba)

Desde API, dependencias instaladas sin credenciales productivas; Node 24:

    node --test api/otturn-tool*.test.js
    node tests/otturn-stage1-expanded-eval.mjs /ruta/web /ruta/api --assert
    OTTURN_JSDOM_MODULE=/ruta/jsdom/lib/api.js node tests/otturn-tool-ui-local.mjs /ruta/web

Desde web/web: node --test scripts/otturn*.test.mjs y npm run build con VITE_API_URL y VITE_SITE_URL apuntando a fixtures locales. Las pruebas simulan las respuestas HTTP y prohíben llamadas externas.

## Puertas de calidad antes de activar

El flag nuevo permanece apagado por defecto. La prueba efectiva de comprensión del modelo remoto, latencia/costo medidos en un proveedor de QA con mensajes ficticios, evaluación de permisos adicionales (empleado/cliente), zona horaria configurable por negocio, acciones recurrentes y lista de espera, selección escrita de profesional, y CRUD extendido son pasos siguientes. Las reservas con profesional explícito se derivan a Agenda para no ignorar la elección. La herramienta de stock no registra un cobro; el usuario revisa esa distinción. No se ejecutan cierres de caja, eliminaciones, envíos masivos ni demás operaciones que no tengan una herramienta segura. Falta validación integral con base de staging aislada; no se recomienda activar en producción aún.
