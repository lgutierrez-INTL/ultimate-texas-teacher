# Ultimate Texas Teacher

[Sitio en GitHub Pages](https://lgutierrez-intl.github.io/ultimate-texas-teacher/). Práctica en español de México contra el crupier, sin dinero real.

**Invitado:** basta abrir `index.html`, incluso sin internet. El historial, las sesiones y el saldo de práctica se guardan en ese navegador. Solo se copian a una cuenta si lo eliges al registrarte.

**En línea:** GitHub Pages sirve el mismo archivo. Las mesas se comunican por WebSocket con `wss://ultimate-texas-teacher.texas-teacher-mx.workers.dev`. Las cuentas usan HTTPS en `/cuenta/` del mismo Worker de Cloudflare, con almacenamiento separado de las mesas. El servidor acepta el origen de Pages y la CSP restringe las conexiones al Worker configurado.

## Entrenamiento y niveles

**Inicio** permite empezar o continuar la sesión individual seleccionada, jugar con amigos o practicar cinco manos. Una invitación abre directamente la mesa o el formulario de ingreso con el código. En celulares, **Ver análisis** despliega el entrenador bajo las acciones. Abrir el análisis no pide una pista: toca **Pista** para ver la recomendación de la etapa actual.

- **Experiencia:** cada decisión correcta según la guía avanzada, con o sin pista, vale 10 XP al cerrar la mano. Empiezas en el nivel 1 y subes un nivel cada 100 XP. Una decisión incorrecta interrumpe la racha de aciertos consecutivos, pero no resta XP ni borra tu mejor racha.
- **Progreso:** se reconstruyen la experiencia y las rachas a partir de las manos cerradas de todas tus sesiones individuales, ordenadas por hora de cierre. Incluye el historial anterior. La tabla muestra el porcentaje de aciertos por etapa en las últimas 100 manos, en bloques de hasta 20. «—» significa que no hubo decisiones en esa etapa. Los filtros inferiores se aplican solo a la sesión seleccionada.
- **Reto de cinco manos:** prioriza la etapa con más errores en esas 100 manos; en empate, la de mayor proporción de errores. Recupera tus fallos más recientes y completa el reto con situaciones nuevas de la misma etapa. Si no hay errores, combina las tres etapas. En **Progreso → Dónde mejorar** también puedes repasar todos los errores del periodo elegido.

Ni las fichas ganadas o perdidas ni las recargas cambian tus XP. Los repasos, retos y mesas privadas no modifican tu nivel, racha ni resultados individuales. El progreso del invitado es independiente del de la cuenta.

## Cuenta y progreso entre dispositivos

1. Abre el sitio web directamente en un navegador actualizado. En **Cuenta → Crear cuenta** elige un usuario de 3 a 20 caracteres (letras sin acentos, dígitos, guion o guion bajo; empieza con letra o número). No distingue mayúsculas. No uses información personal. Puedes copiar tus sesiones de invitado marcando la casilla; el original se conserva aparte.
2. Crea una **llave de acceso** con el gestor de tu dispositivo. La huella, el rostro o el PIN se comprueban en el dispositivo; la app no los recibe. En **Cuenta → Añadir llave de respaldo** verifica tu llave actual y registra la segunda en otro gestor o en una llave física distinta. Si pasa más de dos minutos, vuelve a iniciar ese paso. No hay recuperación por correo ni contraseña: si pierdes todas tus llaves, no podrás recuperar la cuenta.
3. La práctica se guarda automáticamente: sesiones, saldo ficticio, recargas, historial, decisiones, pistas usadas y manos en curso. Espera a ver **Sincronizado** en Cuenta antes de cambiar de dispositivo. En el otro, entra con el mismo usuario y cualquiera de tus llaves (el navegador puede ofrecer usar tu teléfono). Si ya estabas conectado, pulsa **Traer de la nube**. No se sincronizan chat, invitaciones, accesos ni fondos de las mesas multijugador. Los nombres de mesa siguen siendo alias, no identidades verificadas.
4. Si pierdes internet, mantén la pestaña abierta: los cambios pendientes se conservan en memoria y se reintentan al recuperar la conexión. También puedes pulsar **Guardar ahora**. Si otro dispositivo guardó antes, la app no sobreescribe su versión. Exporta el historial que quieras conservar y confirma **Descartar y traer de la nube** para usar la versión más reciente. No se fusionan dos partidas simultáneas.
5. **Cerrar sesión** vuelve al guardado de invitado. Al cerrar o recargar la página se pierde el acceso en memoria y debes volver a identificarte. El servidor acepta la sesión por un máximo de ocho horas. Las cuentas no caducan al vencer una mesa. El límite por copia es de 2 MB; si se rebasa, la app avisa y no sustituye la copia anterior.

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
npm run build
npm test
npm run dev
```

Deja Wrangler corriendo en `127.0.0.1:8787`. En otra terminal ejecuta `npm run preview` y abre **http://localhost:8788/** en navegadores o perfiles distintos. Usa `localhost`, no la IP: WebAuthn requiere un nombre de dominio y el Worker comprueba el origen exacto. El servidor local escucha solo en `127.0.0.1`. La vista local actualiza en memoria el destino y la CSP, sin modificar `index.html`. Las llaves de prueba de `localhost` no funcionan en producción.

Con ambos procesos activos, ejecuta en una tercera terminal:

```sh
npm run test:live
```

La prueba usa clientes WebSocket independientes contra Wrangler y contextos aislados de Edge con Playwright. Los autenticadores virtuales de prueba permiten simular una llave sincronizada sin pedir acceso al gestor de contraseñas real. Tarda más de dos minutos porque espera las alarmas reales de las etapas y de la reserva de asiento sin actividad. Cubre también una partida sin red desde el archivo. Para usar Chrome instalado, define `BROWSER_CHANNEL=chrome`. Detén los dos servidores con `Ctrl+C`. `.wrangler/` contiene el estado local y no se versiona.

**Edita `src/`, no `index.html`.** Después de modificar el cliente o las reglas, ejecuta `npm run build` y luego `npm test`. Incluye el `index.html` regenerado en la revisión. La vista local compila en memoria y puede mostrar cambios que todavía no están en el archivo autónomo. Las pruebas comprueban que ambos corresponden a las fuentes y que la CSP autoriza únicamente el script integrado.

## Dominio propio antes de habilitar cuentas

El sitio conserva el origen actual hasta que el propietario elija y controle un dominio. **Decídelo antes de registrar cuentas reales**: las llaves actuales están vinculadas al nombre de dominio, no a la ruta. Cambiarlo no traslada las llaves, el almacenamiento local ni las reservas del navegador. Si ya hay usuarios, no cambies el origen sin un plan de migración.

1. Verifica la propiedad en GitHub y sigue la [guía de dominios de Pages](https://docs.github.com/es/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site). Es preferible un subdominio dedicado que solo aloje esta app.
2. Para una instalación nueva, ejecuta `npm run domain -- juega.ejemplo.com` **sustituyendo el ejemplo** por el nombre verificado. Esto solo prepara `CNAME` y el origen HTTPS exacto del Worker en `wrangler.toml`. No compra el dominio, no publica y no cambia DNS. El destino `workers.dev` puede permanecer igual.
3. Revisa ambos cambios antes de autorizar el despliegue. Configura el dominio en Pages antes de apuntar DNS; para un subdominio de este repositorio, el registro DNS CNAME debe apuntar a `lgutierrez-intl.github.io`, sin ruta. Con el certificado listo, exige HTTPS. Comprueba que el sitio, las invitaciones y la creación y uso de ambas llaves funcionan en ese origen antes de abrir registros.

## Activación en Cloudflare y GitHub Pages

El dominio de esta instalación ya está configurado. Los siguientes pasos son para publicar actualizaciones o configurar una instalación propia. Vincular GitHub a Cloudflare no crea el Worker ni activa el multijugador por sí solo.

1. En **Workers & Pages** de Cloudflare confirma la cuenta, el plan **Workers Free**, los [límites de Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/) y tu subdominio `workers.dev`. No se necesita contratar un plan ni crear una base D1. No actives despliegues automáticos sobre la rama de desarrollo.
2. Desde la raíz de la revisión que quieras publicar, con `npm ci`, `npm run build` y `npm test` ejecutados, usa `npx wrangler login` y `npx wrangler whoami` para confirmar la cuenta. `npx wrangler deploy --dry-run` solo compila. Verifica `APP_ORIGIN` en `wrangler.toml`: sin dominio propio es `https://lgutierrez-intl.github.io`, **sin** ruta ni barra final.
3. Solo al autorizar la publicación, ejecuta `npx wrangler deploy`. Conserva la migración `v1` (`Table`/`TABLES`) y la nueva `v2` (`Account`/`ACCOUNTS`), ambas SQLite. Revisa que el identificador de `ACCOUNT_ATTEMPTS` sea exclusivo en tu cuenta. Copia el origen HTTPS real que devuelve Wrangler y cambia únicamente `https` por `wss` para el siguiente paso.
4. Si cambia el destino, ejecuta `npm run configure -- wss://ultimate-texas-teacher.TU-SUBDOMINIO.workers.dev` sustituyendo el ejemplo por el host real en minúsculas, sin ruta. Esto actualiza `src/endpoint.json` y regenera el HTML, los orígenes HTTPS y WebSocket en `connect-src` y el hash del script. No admite comodines. Revisa el diff; no pongas tokens, claves de asiento ni credenciales en el HTML. `npm run configure -- off` desactiva las conexiones en el archivo sin cambiar el Worker.
5. Publica el `index.html` configurado en la fuente de Pages del repositorio (**Settings → Pages**, rama `main`, raíz si se publica desde rama). Conserva la ruta del sitio para no cambiar el acceso al guardado individual. Abre el sitio HTTPS desde dos dispositivos, crea una mesa y comprueba el enlace, una mano y la reconexión. Si el navegador rechaza el WebSocket, revisa el origen de Pages, el destino `wss` y la CSP antes de cambiar permisos.

## Implementación

El cliente y el Worker importan `src/rules.mjs` directamente. Ambos modos usan el mismo muestreo sin reemplazo con Web Crypto, evaluador, pagos y estrategia avanzada. `src/training.mjs` calcula las métricas y los retos sin guardar contadores independientes. `src/training-view.js` presenta el inicio y el progreso, `src/ui.js` contiene los componentes comunes y `src/passkeys.js` el acceso WebAuthn. `scripts/build.mjs` empaqueta `src/app.js` y sus módulos con esbuild, integra los estilos en `src/shell.html` y calcula el hash del script. No se requieren dependencias de ejecución externas para abrir el HTML.

Cada código dirige a un Durable Object. Su alarma se programa con el vencimiento más próximo entre los accesos pendientes, la etapa, las reservas y la mesa, en la misma transacción SQLite que el estado. Funciona aunque nadie esté conectado. Antes de admitir una conexión también se revisan las reservas vencidas. En mesas anteriores, un asiento desconectado sin marca de tiempo recibe los 120 segundos completos desde la primera detección. Los identificadores de jugador no se reutilizan al liberar plazas.

El servidor asocia el asiento al socket, guarda solo el resumen SHA-256 de la clave de reanudación y envía una vista específica por jugador. La clave se presenta en el primer mensaje del WebSocket, nunca en la URL. La cuenta de práctica no reemplaza esa clave ni permite recuperar asientos por nombre.

Cada usuario tiene un Durable Object de cuenta. `@simplewebauthn/server` verifica el origen, dominio, presencia, verificación del usuario y desafíos de un solo uso con duración de dos minutos. Una segunda llave requiere una nueva verificación de la primera en la misma sesión. Ambas tienen contadores independientes y ninguna sustituye a la otra. El dominio de la página es el RP ID; las rutas de un mismo dominio comparten origen. El límite de solicitudes de acceso se aplica por IP y ubicación de Cloudflare, no identifica jugadores.

Las sesiones usan credenciales aleatorias en memoria, enviadas en el encabezado de autorización, nunca en enlaces ni en el guardado del navegador. El servidor conserva solo sus resúmenes y vencimientos; cerrar sesión los revoca cuando hay conexión. Las copias tienen una revisión para detectar conflictos y un identificador de escritura para reintentos. Se validan cartas, apuestas y decisiones, y se recalculan los pagos. La práctica privada procede del cliente: no acredita resultados competitivos ni puede modificar el marcador de una mesa.

El marcador resta del acumulado de sesión los valores de la última recarga aceptada para ese asiento. Las mesas anteriores sin ese registro conservan los totales disponibles y la marca si ya hubo recargas; la siguiente recarga establece el nuevo punto de partida.

El chat conserva los últimos 40 mensajes de hasta 240 caracteres para toda la mesa. No envíes información privada. La sesión se elimina tras 24 horas sin actividad; finalizarla descarta la mano y deja la clasificación disponible para los participantes hasta el vencimiento.
