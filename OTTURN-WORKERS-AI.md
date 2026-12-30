# Otturn con Workers AI

La interpretación remota ya no depende de una URL de PC ni de un túnel. La API llama el endpoint de Workers AI directamente desde el servidor, sin exponer las credenciales al navegador.

## Variables de entorno

Configurar en el servicio API de **staging**:

- `CLOUDFLARE_ACCOUNT_ID`: ID de la cuenta Cloudflare.
- `CLOUDFLARE_API_TOKEN`: token de servidor con permiso Workers AI Run. No usarlo en el frontend.
- `OTTURN_AI_MODEL`: opcional; por defecto `@cf/meta/llama-3.1-8b-instruct-fp8-fast`.

El túnel anterior deja de ser necesario. La FAQ local funciona sin estas variables; las interpretaciones que requieren el modelo piden aclaración de forma segura mientras el servicio no esté configurado o disponible.

## Cuota gratuita

Cloudflare documenta una cuota gratuita de 10.000 Neurons por día. Si la cuenta tiene Workers Paid, el exceso se factura según consumo. Antes de activar la llamada en un servicio conectado a una cuenta Paid hay que configurar y comprobar un límite de gasto que impida cargos por encima del tope acordado. No hay contador local distribuido en la API y por eso una variable local no puede imponer un límite global fiable.

Empezar en staging con el modelo 8B, observar Neurons/errores en Cloudflare y hacer la evaluación autenticada antes de cambiar producción. No introducir mensajes completos, tokens, datos de pago ni datos personales innecesarios en prompts o logs. El modelo solo devuelve una intención; las escrituras siguen validadas y confirmadas por la API.

## Set de evaluación

`api/otturn-knowledge.js` tiene 50 preguntas con respuesta verificada o abstención. Las respuestas FAQ conocidas se resuelven localmente, sin consumir Workers AI. `api/otturn-bridge.test.js` comprueba el set, la integración simulada y el fallback. Las pruebas no llaman Cloudflare ni consumen Neurons.
