# Ultimate Texas Teacher

[Sitio en GitHub Pages](https://lgutierrez-intl.github.io/ultimate-texas-teacher/). Práctica en español de México contra el crupier, sin dinero real.

**Individual:** basta abrir `index.html`, incluso sin internet. El historial, las sesiones y el saldo individual siguen en el almacenamiento local del navegador. No se envían al servidor.

**En línea:** GitHub Pages sirve el mismo archivo. Las mesas se comunican por WebSocket con `wss://ultimate-texas-teacher.texas-teacher-mx.workers.dev`, un Worker de Cloudflare con Durable Objects SQLite. El servidor acepta solicitudes de la aplicación en el origen de Pages, no visitas directas desde la barra de direcciones. La CSP solo permite conexiones al Worker configurado.

## Jugar con amigos

1. En **En línea**, elige tu nombre y un tiempo de 5 a 180 segundos por etapa. Crea una mesa y comparte **Copiar enlace** o el código de 10 caracteres. No hace falta una cuenta. Trata la invitación como privada: cualquiera que la reciba puede ocupar un asiento libre.
2. Pulsa **Elegir fichas**, selecciona el Ante y, si quieres, Trips. El Blind iguala al Ante. Confirma con **Estoy listo**. El reparto es automático cuando todos los conectados están listos (mínimo dos). Un asiento desconectado no bloquea el reparto ni paga por una mano que empieza en su ausencia. Quien llegue a media mano podrá apostar a partir de la siguiente.
3. Todos juegan contra el mismo crupier, no uno contra otro. Deciden simultáneamente con un reloj común. Al vencer, solo a quienes falte decidir se les aplica **Check** en preflop y flop, o **Fold** en river. Un Play queda cerrado. La mesa avanza al terminar las decisiones y se liquida una vez.
4. **Mostrar mis dos cartas** es voluntario, incluso después de Play o Fold. Las ven todos, incluidas las personas que lleguen después, hasta el siguiente reparto o el fin de la sesión. Cada mano empieza oculta. Nunca se revelan automáticamente las cartas de otro jugador en el cierre. Las pistas del entrenador son privadas y cada quien puede desactivarlo.
5. Abre **Marcador** junto a **Pagos** para ver el nombre, el porcentaje de aciertos por decisión y la ganancia neta en MXN de cada jugador de la mesa. Se actualiza en vivo con las manos cerradas. La ganancia es la suma de pagos y pérdidas de juego, no el saldo.
6. Cada asiento empieza con $1,000 MXN ficticios. Cada **Recarga** aceptada suma fichas a tu asiento y reinicia **solo tu fila** a «—» y $0. La marca **Recargó** permanece mientras conserves el asiento. Si recargas a media mano, esa mano cuenta completa al cerrarse. El reloj no se detiene. Nadie más ve tu saldo ni cuánto recargaste.
7. Entre manos, el anfitrión puede **Finalizar sesión**. Tu neto de sesión y la clasificación final conservan todas las manos, incluso las anteriores a cada recarga. Tanto el marcador como la clasificación se ordenan por porcentaje de decisiones correctas según la estrategia avanzada, incluidas las automáticas y las asistidas. En empate se priorizan más decisiones y luego el orden de ingreso. Sin decisiones quedas al final.

Tu puesto queda abajo, al centro. En los demás ves el nombre, estado, importe y las cartas que decidan mostrar. Entre manos, **Repetir apuesta** te deja listo en un toque con tu último Ante, Blind y Trips, sin repetir Play. **Cambiar** retira tu confirmación y abre las fichas. Cancelar te deja sin confirmar; no se descuenta dinero hasta el reparto.

**Desconexiones:** el servidor reserva tu asiento durante **2 minutos continuos** desde que detecta que saliste o perdiste la conexión. Si vuelves antes, recuperas tu lugar y saldo; la próxima desconexión inicia otro plazo completo. Si sigues conectado, no pierdes el asiento por dejar de interactuar. El primer jugador conectado en orden de ingreso ejerce de anfitrión.

Conserva la pestaña para que el navegador pueda reconectarse automáticamente con su clave privada (`sessionStorage`). El nombre, la invitación, el dispositivo y la red no identifican tu asiento. Cerrar la pestaña o borrar sus datos puede hacerte perder el acceso.

Al vencer la reserva se libera el nombre y uno de los seis lugares. Puedes volver a unirte como jugador nuevo, sin heredar saldo ni cartas. Si hay una mano en curso, el reloj y la liquidación del participante anterior siguen su curso y el nuevo entra en la siguiente mano. Los mensajes y los resultados de quienes jugaron conservan su autor, identificado con «salió» en caso de retiro por desconexión.

## Desarrollo y pruebas locales

Usa Node.js 22 actualizado (mínimo 22.15) o 24, npm y Microsoft Edge instalado. No hace falta iniciar sesión en Cloudflare ni usar recursos remotos. En PowerShell puedes usar `npm.cmd` y `npx.cmd` en vez de `npm` y `npx`.

```sh
npm ci
npm test
npm run dev
```

Deja Wrangler corriendo en `127.0.0.1:8787`. En otra terminal ejecuta `npm run preview` y abre **http://127.0.0.1:8788/** en navegadores o perfiles distintos. Respeta la IP y el puerto: no se permite `localhost` como origen alternativo. La vista local modifica en memoria el destino y la CSP únicamente en la respuesta HTTP. No modifica `index.html` ni abre el servicio a la red.

Con ambos procesos activos, ejecuta en una tercera terminal:

```sh
npm run test:live
```

La prueba usa clientes WebSocket independientes contra Wrangler y abre contextos aislados de Edge con Playwright. Tarda más de dos minutos porque espera las alarmas reales de las etapas y de la reserva de asiento sin actividad. Cubre también una partida sin red desde el archivo. Para usar Chrome instalado, define `BROWSER_CHANNEL=chrome`. Detén los dos servidores con `Ctrl+C`. `.wrangler/` contiene el estado local y no se versiona.

## Activación en Cloudflare y GitHub Pages

El dominio de esta instalación ya está configurado. Los siguientes pasos son para publicar actualizaciones o configurar una instalación propia. Vincular GitHub a Cloudflare no crea el Worker ni activa el multijugador por sí solo.

1. En **Workers & Pages** de Cloudflare confirma la cuenta, el plan **Workers Free**, los [límites de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) y tu subdominio `workers.dev`. No se necesita contratar un plan ni crear una base D1. No actives despliegues automáticos sobre la rama de desarrollo.
2. Desde la raíz de la revisión que quieras publicar, con `npm ci` ejecutado, usa `npx wrangler login` y `npx wrangler whoami` para confirmar la cuenta. `npx wrangler deploy --dry-run` solo compila. Verifica `APP_ORIGIN` en `wrangler.toml`: para este sitio es `https://lgutierrez-intl.github.io`, **sin** ruta ni barra final. Si cambia el dominio del sitio, actualiza el origen exacto y vuelve a desplegar el Worker.
3. Solo al autorizar la publicación, ejecuta `npx wrangler deploy`. La migración `v1` crea la clase SQLite `Table` con el enlace `TABLES`. Conserva esa migración en actualizaciones. Copia el origen HTTPS real que devuelve Wrangler y cambia únicamente `https` por `wss` para el siguiente paso.
4. Si cambia el destino, ejecuta `npm run configure -- wss://ultimate-texas-teacher.TU-SUBDOMINIO.workers.dev` sustituyendo el ejemplo por el host real en minúsculas, sin ruta. Esto cambia juntos `TABLE_ENDPOINT` y `connect-src` en `index.html` y no admite comodines. Revisa el diff; no pongas tokens, claves de asiento ni credenciales en el HTML. `npm run configure -- off` desactiva la conexión en el archivo sin cambiar el Worker.
5. Publica el `index.html` configurado en la fuente de Pages del repositorio (**Settings → Pages**, rama `main`, raíz si se publica desde rama). Conserva la ruta del sitio para no cambiar el acceso al guardado individual. Abre el sitio HTTPS desde dos dispositivos, crea una mesa y comprueba el enlace, una mano y la reconexión. Si el navegador rechaza el WebSocket, revisa el origen de Pages, el destino `wss` y la CSP antes de cambiar permisos.

## Implementación

`scripts/rules.mjs` extrae el bloque marcado en `index.html` antes de compilar el Worker y ejecutar las pruebas. Edita ahí las reglas compartidas, no en `worker/rules.generated.mjs`. Ambos modos usan el mismo muestreo sin reemplazo con Web Crypto, evaluador, pagos y estrategia avanzada.

Cada código dirige a un Durable Object. Su alarma se programa con el vencimiento más próximo entre los accesos pendientes, la etapa, las reservas y la mesa, en la misma transacción SQLite que el estado. Funciona aunque nadie esté conectado. Antes de admitir una conexión también se revisan las reservas vencidas. En mesas anteriores, un asiento desconectado sin marca de tiempo recibe los 120 segundos completos desde la primera detección. Los identificadores de jugador no se reutilizan al liberar plazas.

El servidor asocia el asiento al socket, guarda solo el resumen SHA-256 de la clave de reanudación y envía una vista específica por jugador. La clave se presenta en el primer mensaje del WebSocket, nunca en la URL. No hay cuentas ni recuperación de clave por nombre.

El marcador resta del acumulado de sesión los valores de la última recarga aceptada para ese asiento. Las mesas anteriores sin ese registro conservan los totales disponibles y la marca si ya hubo recargas; la siguiente recarga establece el nuevo punto de partida.

El chat conserva los últimos 40 mensajes de hasta 240 caracteres para toda la mesa. No envíes información privada. La sesión se elimina tras 24 horas sin actividad; finalizarla descarta la mano y deja la clasificación disponible para los participantes hasta el vencimiento.
