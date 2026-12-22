# Especificación de conocimiento: Texas Hold’em matemáticamente sólido

> **Propósito:** documento de referencia para una IA que construirá un entrenador de No-Limit Texas Hold’em. El producto debe enseñar decisiones de mayor valor esperado (EV), estrategias de equilibrio aproximadas, explotación responsable de errores, control de varianza y gestión del bankroll. **Nunca** presentar una tabla heurística como solución GTO exacta.

## 1. Alcance, supuestos y objetivos

- Modalidad inicial: No-Limit Texas Hold’em cash, heads-up, 100 ciegas grandes (BB) efectivas, sin antes ni rake para validar matemáticas. Extender después a 6-max, rake, torneos e ICM.
- Separar **resultado** (ganar una mano) de **calidad de decisión** (EV condicionado a la información disponible).
- No existe una acción universalmente óptima: depende de posición, stacks, rangos, tamaño del bote, estructura de apuestas, rake y rivales.
- Una estrategia de equilibrio de Nash minimiza la explotabilidad en un juego definido; contra errores sistemáticos puede ser superior una estrategia explotativa.
- El sistema no debe prometer ganancias, certeza de ganar ni recuperación de pérdidas.

## 2. Reglas completas del juego

### 2.1 Cartas y rondas
- Baraja estándar de 52 cartas, sin comodines. Cada jugador recibe dos cartas privadas.
- Preflop: después de publicar small blind (SB) y big blind (BB), actúa primero el jugador a la izquierda de BB; en heads-up, SB/botón actúa primero preflop.
- Flop: tres comunitarias; turn: una; river: una. En cada calle posterior al preflop actúa primero el primer jugador activo a la izquierda del botón; en heads-up, BB actúa primero postflop.
- Si quedan dos o más jugadores después de la última ronda, showdown. Mejor combinación de cinco cartas entre siete disponibles; puede usar 0, 1 o 2 privadas.
- Orden descendente: escalera real (caso de escalera de color), escalera de color, póker, full house, color, escalera, trío, doble pareja, pareja, carta alta. El as puede ser alto o bajo en escalera A-2-3-4-5, pero no conecta K-A-2.
- Desempatar por rangos y kickers; los palos no desempatan. Si las mejores cinco cartas son idénticas en rango, dividir el bote.

### 2.2 Apuestas y legalidad
- Acciones legales según estado: check, bet, call, raise, fold, all-in. Check solo sin apuesta pendiente; fold ante apuesta (o donde lo permitan las reglas), call hasta el stack disponible.
- No-Limit: una apuesta inicial mínima ordinaria suele ser 1 BB; un raise completo debe aumentar al menos el tamaño del último bet/raise completo, sujeto a reglas de la sala. Un all-in inferior a un raise completo no suele reabrir la acción para quien ya actuó.
- Calcular siempre cuánto ha aportado cada jugador en la calle y en la mano; no permitir apuestas superiores al stack.
- Cuando no hay más decisiones posibles, repartir las comunitarias restantes y resolver showdown.
- Botes principales y secundarios: cada jugador solo puede ganar la porción a la que contribuyó; devolver apuestas no igualadas antes de repartir premios.
- Configurar variantes específicas de reglas de la sala: straddles, antes, cap, rake, timebank, apuestas mínimas, dead blinds.

### 2.3 Combinatoria
- Manos iniciales exactas: C(52,2)=1,326. Categorías equivalentes: 169 (13 parejas, 78 suited, 78 offsuit).
- Combinaciones: pareja 6, suited 4, offsuit 12, antes de aplicar bloqueadores.
- Remover todas las cartas conocidas de cualquier enumeración o simulación; jamás asignar probabilidades a combinaciones imposibles.

## 3. Matemática fundamental

### 3.1 Probabilidades, outs y equity
- `equity = P(ganar) + 0.5 P(empatar)` únicamente en heads-up con empate a dos; en multiway, usar la fracción esperada del bote compartido.
- `outs` son cartas que probablemente mejoran la mano, pero **no** equivalen automáticamente a outs limpios que ganan. Considerar redraws, dominación y cartas que completan manos superiores.
- Con 9 outs limpios en flop: `P(hit turn)=9/47≈19.15%`; `P(hit by river)=1-(38/47)(37/46)≈34.97%`. La regla del 2/4 es aproximación, no cálculo exacto.
- Calcular equity contra **rangos ponderados por combinaciones y frecuencias**, no solamente contra una mano elegida arbitrariamente.
- Enumeración exacta cuando sea viable; Monte Carlo con semilla reproducible, error estándar e intervalo de confianza cuando no.

### 3.2 EV y pot odds
- `EV(a)=Σ P(resultado | información, a) × beneficio_neto(resultado,a)`; definir siempre la referencia del beneficio (dinero adicional desde la decisión actual).
- Si bote antes de apuesta rival es `P`, rival apuesta `B`, costo de call `C=B` y no quedan apuestas futuras: `equity_min=C/(P+B+C)=B/(P+2B)`.
- Ejemplo: P=100, B=50, C=50, bote final=200, equity mínima=25%; con 30% de victoria sin empates, `EV(call)=0.30×150−0.70×50=+10` frente a fold=0.
- Para apuesta propia de tamaño `B` sobre bote `P`, con fold equity `F`, equity al ser pagado `E`, un solo rival que iguala y sin acciones futuras: `EV(bet)=F×P+(1−F)×[E×(P+2B)−B]`. Si E=0, `F_min=B/(P+B)`.
- Distinguir valor absoluto de EV, EV relativo a fold, EV relativo a la mejor acción y EV expresado en BB.
- **Implied odds:** ganancias futuras condicionales si se completa el proyecto; **reverse implied odds:** pérdidas adicionales cuando se mejora pero se sigue dominado. Requieren modelar calles futuras, no sumar una cifra arbitraria.
- Rake reduce EV y altera umbrales; modelar porcentaje, cap y condición de cobro exactamente según la configuración.

### 3.3 Varianza y riesgo
- EV positivo no garantiza beneficio en una sesión. Medir distribución de resultados, desviación estándar, intervalos de confianza y riesgo de ruina.
- Evitar interpretar ganancias observadas como evidencia suficiente de buena estrategia.
- No usar Kelly ingenuamente en decisiones de póker interdependientes; si se usa, explicitar modelo, ventaja estimada, riesgo de estimación y fracción conservadora.

## 4. Teoría de juegos y construcción de estrategias

- Una solución GTO solo tiene sentido para un juego totalmente especificado (reglas, stacks, rangos, acciones disponibles y pagos).
- Estrategias mixtas: algunas manos se juegan con frecuencias distintas entre fold/call/raise. Evaluar la estrategia completa, no penalizar automáticamente una acción minoritaria si tiene EV casi idéntico.
- Métodos: CFR, CFR+, Monte Carlo CFR, abstracción y resolución de subjuegos. Documentar precisión, árbol de acciones, exploitability/NashConv cuando sean medibles y limitaciones.
- No fabricar porcentajes de frecuencias GTO; cargar soluciones verificadas o resolver escenarios y etiquetar estimaciones como aproximadas.
- Balancear rangos de valor y bluff; utilizar bloqueadores, desbloqueadores, ventaja de rango, ventaja de nuts, textura del board, posición y SPR.
- `MDF=P/(P+B)` como referencia frente a bluffs sin equity: apuesta 0.5P -> 66.67%; apuesta P -> 50%. No es mandato universal para defender esa frecuencia, especialmente con ventajas de rango o escenarios multiway.
- Para bluff puro con riesgo B y premio P, `fold_equity_min=B/(P+B)`; para semibluff incluir equity cuando pagan.
- Seleccionar bet sizing considerando polarización, elasticidad de calls, rangos de continuación y stack-to-pot ratio; no fijar un sizing único para todos los boards.

## 5. Estrategia preflop

### 5.1 Variables obligatorias
- Número de jugadores; posición UTG/HJ/CO/BTN/SB/BB (o heads-up); stack efectivo; antes; rake; open size; acción previa; 3-bet/4-bet; perfiles y rangos rivales.
- Rangos por **combinación** y frecuencias, no etiquetas binarias rígidas de «jugar/no jugar».
- Acciones: open, limp (si aplica), fold, call, 3-bet, 4-bet, 5-bet, jam, defensa de ciegas; controlar pot odds, posición y realización de equity.
- El BTN suele poder abrir más amplio que UTG en 6-max; no imponer porcentajes sin configuración resuelta.

### 5.2 Conceptos
- Equity bruta vs equity realizada; iniciativa y posición; dominación y reverse implied odds; valor de suitedness y conectividad; blockers.
- Rango lineal frente a polarizado para resubidas; adaptación a tamaño de open y stacks.
- En stacks cortos, estudiar push/fold y reshove con soluciones específicas; no reutilizar charts de 100 BB.

## 6. Estrategia postflop

### 6.1 Flop
- Clasificar boards: secos, coordinados, monotono, paired, altos/bajos; calcular interacción de ambos rangos.
- Evaluar c-bet, check, check-raise, probe, donk, value, protección, semibluff, bluff y control de bote.
- Las apuestas pequeñas pueden funcionar cuando existe ventaja de rango; apuestas grandes suelen concentrar rangos más polarizados, pero validar cada escenario.

### 6.2 Turn
- Actualizar rangos con acciones previas y carta nueva (Bayes); identificar cambios en nuts, draws y blockers.
- Considerar second barrel, delayed c-bet, check-back, raises, semibluffs y plan para river.
- Contar outs limpios, equity de showdown y fold equity por separado.

### 6.3 River
- No hay equity futura por cartas: evaluar valor de showdown, fold equity y composición de rangos.
- Value bet si el EV de apostar supera alternativas; thin value depende de manos peores que pagan y mejores que responden.
- Bluff con combos de bajo showdown value y bloqueadores relevantes; evitar bluffear automáticamente cualquier mano fallida.
- Bluff-catching: comparar equity contra rango de apuestas y precio del call; identificar manos que bloquean valor o bluffs.
- No enseñar «siempre pagar» o «siempre foldear» con una categoría de mano aislada.

## 7. Explotación de rivales y actualización estadística

- Medir VPIP, PFR, 3-bet, fold-to-3-bet, c-bet, fold-to-c-bet, aggression, showdown y frecuencias por posición/calle/sizing; registrar denominadores y oportunidades, no solo porcentajes.
- Usar suavizado bayesiano o intervalos de confianza para muestras pequeñas; no clasificar a un rival por 5 manos.
- Contra exceso de folds, aumentar bluffs rentables; contra exceso de calls, reducir bluffs y ampliar value bets; contra agresión desbalanceada, adaptar bluff-catchers y traps. Verificar EV con rangos.
- Distinguir estrategia GTO de explotación; mostrar ganancia estimada y sensibilidad a errores en la lectura del rival.
- Nunca revelar cartas privadas no mostradas durante una mano ni entrenar al jugador con información que no habría tenido en la decisión.

## 8. Gestión del bankroll y disciplina

- **Bankroll**: capital separado y prescindible destinado al juego, no dinero para gastos esenciales, créditos ni emergencias.
- Unidad de riesgo: buy-in (BI), habitualmente 100 BB en cash de 100 BB; registrar bankroll en BI y moneda.
- Rangos **orientativos, no garantías**: 30–50 BI para cash recreativo con ventaja demostrada y baja necesidad de retiro; 50–100+ BI para alta varianza, edge incierto o perfil conservador. Torneos requieren habitualmente más BI por mayor varianza; determinar por estructura, field, ROI y dispersión, sin imponer una cifra universal.
- Ejemplo: mesa de 0.05/0.10 con BI=10; 50 BI requieren bankroll=500 unidades monetarias.
- Definir política de subir/bajar stakes antes de jugar; bajar de nivel si el bankroll deja de cubrir el mínimo elegido. No perseguir pérdidas.
- Stop-loss de sesión es **límite conductual**, no mejora por sí mismo el EV de cada mano; usarlo para prevenir tilt y proteger presupuesto.
- Límites de tiempo, gasto y exposición; pausas ante fatiga, impulsividad o tilt. Nunca sugerir endeudamiento ni martingala.
- Para estimar riesgo de ruina se necesitan win rate, desviación estándar, unidad de medida y supuestos de independencia/estacionariedad; no mostrar probabilidades exactas sin esos datos.
- En torneos, el valor de fichas no equivale linealmente a dinero: incorporar ICM, estructura de premios, tamaño de stacks y riesgo de eliminación; no evaluar únicamente chip EV.

## 9. Evaluación pedagógica matemática

- Mostrar **antes de revelar resultados**: contexto conocido, rangos estimados, acciones legales y tamaños.
- Después de decidir: EV por acción, frecuencia de referencia, intervalo/incertidumbre, diferencia `EV_loss=max_a EV(a)−EV(acción elegida)` y explicación causal.
- En estrategia mixta, distinguir «acción permitida de bajo arrepentimiento» de «desviación persistente de frecuencia»; comparar distribuciones agregadas en suficientes repeticiones.
- Evaluar por categorías: preflop, equity, pot odds, tamaños, value, bluffs, defensa, rangos, blockers, bankroll, ICM y explotación.
- Métricas: EV loss promedio en BB/decisión, EV loss ponderado por contexto, calibración de probabilidades, errores recurrentes y progreso por competencia; no usar dinero ganado como puntuación principal.
- Personalizar práctica según errores, pero **no** cambiar la respuesta matemática para agradar al usuario.
- Usar escenarios contrafactuales: «¿qué cambia si la apuesta es 75% del bote?», «¿si el stack es 25 BB?», «¿si el rival foldea demasiado?».
- Mostrar cuándo la solución es exacta, aproximada o heurística y qué datos faltan.

## 10. Validaciones y pruebas obligatorias

1. 52 cartas únicas; reparto sin duplicados; orden de actuación correcto en heads-up y multiway.
2. Evaluador de manos: wheel A2345, empates, kickers, board plays, full house doble trío, escalera de color.
3. Botes secundarios y devolución de apuestas no igualadas, all-in incompleto y reapertura de acción.
4. 1,326 combos iniciales; 6/4/12 combos por tipo; bloqueadores aplicados.
5. 9 outs: 9/47 turn y 1−(38/47)(37/46) al river.
6. Pot odds: bote 100, apuesta 50, call 50 -> 25%; equity 30% -> EV +10 en showdown binario.
7. Bluff puro: P=100, B=100 -> fold equity de equilibrio 50%; MDF 50%.
8. Simulación Monte Carlo debe converger a enumeración exacta dentro de intervalos estadísticos declarados.
9. Nunca mostrar información oculta al alumno durante la decisión.
10. No calificar como GTO una solución no resuelta o sin fuente; pruebas de regresión para escenarios de referencia.
11. Verificar que bankroll, límites y mensajes de riesgo no incentiven perseguir pérdidas.

## 11. Reglas de interpretación para la IA constructora

- Implementar primero un **motor de reglas correcto**, luego equity/EV, luego rangos y finalmente soluciones aproximadas de equilibrio.
- No confundir probabilidad de completar draw con probabilidad de ganar.
- No inferir fold equity sin modelo del rival; no inferir EV futuro sin árbol de decisiones o supuestos explícitos.
- No enseñar charts inventados como si fueran óptimos. Etiquetar cualquier ejemplo no resuelto como «ilustrativo».
- Cuando dos acciones tienen EV casi idéntico, explicar que ambas pueden ser razonables y que la precisión del solver limita la distinción.
- Enseñar también gestión de riesgo, límites de gasto y que el juego no ofrece ingresos garantizados.
- Prioridad de optimización: **EV a largo plazo bajo reglas especificadas, robustez ante incertidumbre y control del riesgo financiero**.

## 12. Referencias conceptuales para verificar implementaciones

- John von Neumann y Oskar Morgenstern: teoría de juegos y utilidad esperada.
- John Nash: equilibrio en juegos no cooperativos.
- Michael Bowling y colaboradores: resolución de heads-up limit Texas Hold’em (Cepheus); **no extrapolar** ese resultado a no-limit.
- Noam Brown y Tuomas Sandholm: Libratus y métodos de IA para heads-up no-limit.
- Noam Brown y colaboradores: Pluribus, juego multijugador de no-limit hold’em.
- Martin Zinkevich y colaboradores: Counterfactual Regret Minimization.
- David Sklansky: *The Theory of Poker* (conceptos de EV, odds y decisiones).
- Para tablas de solver comerciales o datos externos: comprobar licencia, formato, cobertura de escenarios y vigencia antes de incorporarlos.

**Criterio de éxito:** el usuario debe aprender a elegir acciones por EV y contexto, distinguir habilidad de varianza, entender cuándo una estrategia es explotable y proteger su bankroll. Ninguna interfaz visual debe sustituir la corrección matemática.
