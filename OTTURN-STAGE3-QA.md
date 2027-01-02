# Otturn — Etapa 3, QA aislado
## Alcance
36 herramientas registradas: 13 consultas, 21 preparaciones, 2 de aclaración/no disponibilidad. El modelo prepara; ninguna llamada al modelo confirma ni ejecuta cambios.
- Consulta clientes derivados de turnos, historial y lista de espera; no expone contactos ni IDs. No existe CRUD independiente de clientes en la interfaz actual.
- Horario semanal con descanso, bloqueo/desbloqueo de día y bloqueo de franja. Conserva otras excepciones y turnos existentes.
- Equipo: alta de colaborador sin acceso ni invitación, renombrar, pausar y activar; plan y titular protegidos.
- Lista de espera: consultar, anotar cliente conocido con contacto verificado y canal explícito cuando no hay cupos, quitar entrada exacta. No envía notificaciones ni crea turno.
- Serie de 2–6 turnos diarios, semanales o quincenales. Confirmación individual, crédito por turno y validación habitual; no es un lote atómico ni acepta todavía profesional específico o seña en serie.
- Confirmación de cambios administrativos: token opaco autenticado, vinculante de cuenta, caduca a los cinco minutos, estado esperado, persistencia de recibo idempotente y RPC de uso exclusivo del servidor. Sin confirmación, no hay escritura. El panel actualiza vistas limpias sin pisar formularios sucios.
- Dueño exclusivamente; permisos de empleados/clientes pendientes. El escritor legado de horarios completo aún puede sobrescribir configuración por concurrencia; disponibilidad para lista de espera puede variar antes de confirmar, como en el flujo existente.
## Verificación local
230 pruebas Node API (incluye 7 de límites de etapa 3, 6 adaptador admin), 92 web, 98/98 casos deterministas de seguridad de matriz existente, 9/9 escenarios UI montada con datos sintéticos. Build web y CSP correctos. Migración real probada en PostgreSQL embebido PGlite con fixture y rollback: fecha/horario, cupo de equipo, protección de titular, CAS, reintento/recibo y contacto verificado.
Corpus nuevo de 60 conversaciones ficticias, replay inyectado para verificar el evaluador (no precisión del modelo). Preflight 36 herramientas, reserva máxima USD 0.482751, límite USD 0.50. Evaluación live detenida por falta de credenciales independientes QA; 0 solicitudes, 0 costo y ninguna medición de precisión/latencia real.
No se usaron datos ni servicios productivos, ni se desplegó o habilitó el feature flag. No se ha autorizado publicar.
