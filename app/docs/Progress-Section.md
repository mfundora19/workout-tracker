# Progress Section — Technical Guide for LLMs

> Esta es la vista **Body Progress** de la app (nombre visible; internamente
> `data-view="progress"`, `#view-progress`, `Focus.UI.renderProgress`, ruta `#/progress`).
> No confundir con la vista **Analytics** (gráficos de
> workouts) ni con **Tools** (calculadora puntual de BMI). Progress es el análisis
> longitudinal de **medidas corporales** (peso, cintura, etc.) más la tarjeta de
> **composición corporal**. Válido desde la v8.0.0.

## 1. Qué es y dónde vive

- Vista de análisis corporal: tendencias por tipo de medida, narrativa del progreso
  ("Your Weight Journey"), proyecciones, insights y composición corporal (BMI + % grasa).
- **Entrada:** botón del sidebar `data-view="progress"` en `Focus-Workout-Tracker.html`
  → `Focus.App.showView("progress")` → `Focus.UI.renderProgress()` (`app/js/app.js`,
  `app/js/ui/views/progress.js`).
- **Contenedores DOM** (definidos en el HTML, fijos):
  - `#progressHead` — chips de tipo de medida + botón `Add measurement`.
  - `#progressChartCard` — gráfico de la medida seleccionada en el tiempo.
  - `#progressCompCard` — tarjeta **Body composition** (BMI + grasa estimada).
  - `#progressStatsCard` — tarjeta narrativa Journey + tarjeta Insights.
  - `#progressTable` — últimas lecturas con editar/borrar + "View all".
- Se re-renderiza ante cualquier cambio de datos (`Focus.Store.onChange` en `app.js`,
  salvo modal abierto). Usa el **año global seleccionado** solo para el rango del
  gráfico (ene año → feb año+1).

## 2. Estado relevante

En `Focus.UI.state` (`app/js/ui/core.js`):
- `progType` — tipo de medida seleccionado (p. ej. `"Weight"`). `null` = sin medidas.
  Cambia con `data-action="prog-type"` (`app.js` línea ~453 → re-render).
- Regla de default en `renderProgress`: si `progType` es inválido → `"Weight"` si
  existe, si no el primer tipo, si no `null` (empty state).

## 3. Flujo de datos

Fuentes (todo en memoria desde IndexedDB vía `Focus.Store`):
- `Store().measurements` — registros `{ id, date, type, value, unit, notes, ... }`.
- `Store().settings` como **perfil**: `height/heightUnit`, `neck/neckUnit`, `sex`,
  `age`, `weightUnit`, `goals.weight/goalWeightUnit`. Altura y cuello viven en
  **Settings › Profile** (casi no cambian); una medida `Height`/`Neck` registrada
  es solo fallback.

Pipeline en `renderProgress()`:
1. `types = existingMeasTypes()` — tipos con medidas **excluyendo `"Neck"`**
   (Neck es dato de perfil, no medida de progreso). Orden: `MEAS_CHIP_ORDER`
   primero, resto alfabético.
2. `engine = Focus.ProgressEngine.analyze(all, profile, {...})` con
   `{ weightUnit, goalWeight, goalWeightUnit, now: todayISO() }`.
   `now` se inyecta para que el cambio de día refresque ventana reciente y proyecciones.
3. `analysis` = `engine.weight` si `progType==="Weight"`, `engine.waist` si es
   `"Waist"`, si no `Focus.ProgressEngine.analyzeMetric(all, progType)` genérico.
   (Weight normaliza a `weightUnit`; Waist a cm.)
4. Se renderizan, en orden: `progressHead` → `renderProgressComposition` →
   `renderProgressChart` → tarjeta Journey/Insights → `renderProgressTable`.
5. Sin tipos → las tres tarjetas se vacían y `progressTable` muestra el empty state
   con "Add first measurement".

## 4. El motor: `app/js/progressEngine.js` (puro y determinista)

`window.Focus.ProgressEngine = { analyze, analyzeMetric, analyzeComposition, computeProgress }`.
Sin caché ni estado: mismas entradas → mismas salidas. Nunca muta registros ni perfil.

### 4.1 `analyzeMetric(records, type, opts)` — corazón del análisis
- Filtra por `type` con fecha válida, descarta `value <= 0`/no numérico, normaliza
  unidades al `displayUnit` (última unidad registrada) vía `Stats.convertTo`, ordena
  por fecha+id. Cero registros → objeto vacío con `count: 0` (la UI muestra
  "No … records yet").
- **Estadísticas globales (TODAS las lecturas):** first, latest, change, % change,
  average, lowest/highest (+ fecha), lastChange, spanDays/spanMonths, recordsPerMonth.
- **Ventana reciente (últimos 3 meses calendario desde `now`):** si tiene ≥2 puntos
  se usa para tendencia; si no, fallback a todos los datos (historias de 1 punto
  quedan honestas: sin tasa).
- **Regresión exponencialmente ponderada:** `weight = exp(-ln2/halfLife · edadDías)`,
  half-life 30 días → lo reciente domina (~1/8 de peso a los 3 meses).
  Produce `slopePerDay` → `ratePerMonth`, `r2` (ajuste), `trendLine` por lectura.
  `trend`: `"down"|"up"|"stable"` (umbral `stabilityThreshold`: 0.02 Weight, 0.05 Waist).
- **Proyecciones:** desde `max(latest, now)` hasta el **31 de enero del año siguiente**,
  muestreadas semanalmente: `y(t) = latest + slope·(t−t_latest)` con banda ±stdErr.
  Hitos: 1/3/6 meses, fin de mes, 31-dic, 31-ene. Con <2 puntos o tasa nula → `null`
  ("More readings needed").
- **`goalETA`:** solo si el objetivo está en la dirección de la tendencia
  (`(goal−latest)·slope > 0`) y a <600 meses: `{ months, date, label }`.
  Para Weight el objetivo viene de `goals.weight` convertido a la unidad del análisis.
- **`insights` (texto generado, no diagnóstico):** `past` (cambio total, promedio,
  mín), `present` (tasa + nº lecturas recientes, promedio reciente vs histórico,
  ritmo de registro, variación típica, cambio mes actual vs anterior, racha,
  último cambio), `future` (proyección 1/3/6 meses, fin de año + ene, ETA objetivo,
  o "estable"). `recommendation`: estable→ confirmar plateau; en movimiento→ mantener
  rutina de medición (requiere ≥3 lecturas).
- **Comparativa mensual:** último valor del mes de la última lectura vs mes anterior.

### 4.2 `analyzeComposition(records, profile)` — BMI y grasa
- Helpers de `app/js/stats.js`: `latestOfType`, `toCm/toKg/convertTo`, `calcBMI`
  (kg ÷ altura-m²), `bmiCategory` (bandas WHO), `navyNeeds` (hombres: Neck+Waist;
  mujeres: +Hips), `calcNavyBodyFat` (fórmula U.S. Navy/Hodgdon, cm→pulgadas internas,
  ±3–4% estimado), `bodyCompClass` (bandas ACE; combina BMI+grasa: BMI alto + grasa
  baja = "Very Athletic / Muscular").
- Prioridad: altura/cuello de **Settings** > medida registrada (fallback para histórico).
- Devuelve `{ bmi, bmiCategory, bodyFat, bodyFatCategory, leanMass, fatMass, massUnit,
  waistHeightRatio, heightCm, weightKg, latestWeight, latestWaist, interpretation }`.
  Masas magra/grasa en la unidad de la última medida de peso. Sin BMI ni grasa →
  solo `interpretation` indicando qué falta.

### 4.3 `computeProgress/analyze` — entrada principal
Acepta `{ measurements }` o `{ weightMeasurements, waistMeasurements }` + `profile`
+ `now` + `options` (`weightUnit, goalWeight, goalWeightUnit, goalWaist,
recentWindowMonths, halfLifeDays`). El peso-objetivo se convierte a `weightUnit`.
Devuelve `{ weight, waist, composition }`.

## 5. Lo que renderiza `ui/views/progress.js` (orden real)

1. **`progressHead`:** chips por tipo (`role="tablist"`, `data-action="prog-type"`)
   + botón `Add measurement` (`data-action="add-measurement"`). Vacío → "No measurements yet".
2. **`progressCompCard`** (`renderProgressComposition`): tarjeta **Body composition**
   ("Latest valid measurements · estimates only"): tile BMI (valor + categoría + metro
   /40 + botón ⓘ `data-comp-info="bmi"`), tile grasa Navy (valor + categoría + metro
   /50 + ⓘ `bf`), extras (Lean mass, Fat mass + ⓘ `lean`/`fat`, Waist/height + ⓘ
   `waist`), e `interpretation`. Si falta todo → tarjeta con el texto de qué añadir.
   Los ⓘ abren popovers vía `bindCompInfoButtons` (rangos por sexo).
3. **`progressChartCard`** (`renderProgressChart`): `"TYPE over time"` con `progChart`
   (SVG `lineChart`): serie Reading (accent, opacidad 1, `width:3.5`, puntos `points:true, pointR:4`) +
   Trend (success, `opacity:0.35`) + Projection (warn, `opacity:0.3`,
   discontinua `dashedSeries:[2]`); la leyenda refleja las opacidades.
   Eje X en posición temporal real ene→ene+1 con ticks
   mensuales (`Jan '26`), línea vertical "hoy" (`currentX`), `yMin` = mín·0.98.
   Rango: lecturas del año global + proyecciones futuras; si nada en rango →
   "No … readings in YEAR or January YEAR+1". Una sola lectura → sin trend/proyección.
4. **`progressStatsCard`:** tarjeta `.progress-journey` ("Your TYPE Journey",
   nº lecturas + rango fechas): narrativa de una frase (`You started at… and are
   currently at… — a total change of…`; sin cambio neto o 1ª lectura → mensaje
   adaptado), héroe **Current** (valor grande + fecha real de la última lectura)
   junto a Lowest / Highest (con fecha) y Total change (± valor + %);
   secundarias (Average, Last change, Trend fit R², Logging pace, Year end)
   tras `<details class="progress-more">`. Sin colores de juicio (sin
   `good-down/bad-up`) y sin `recommendation` genérica.
   + tarjeta Insights con `.ins-cards`: 1–4 tarjetas (`buildProgressInsights` +
   `insightCardHTML` en `ui/views/progress.js`, solo lectura del motor — sin refits). Cada tarjeta =
   título + conclusión (`<b>` valores, `.ins-hl` acento solo en la idea clave) +
   `<details class="ins-details">` al fondo de la tarjeta (`margin-top:auto`, con
   `.ins-cards` en `align-content/align-items:start`, y `.progress-insights` en
   `flex:0 0 auto` — la tarjeta se mide por su contenido y **nunca** se estira
   para rellenar la altura sobrante de la columna (eso producía la banda vacía
   bajo la última tarjeta); el padding del `.card` se deja intacto (18px arriba
   y abajo, sin overrides) y la última tarjeta lleva `padding-bottom:8px`, de modo
   que el hueco bajo "View details" iguala el de arriba (~19px))
   con grupos de evidencia (ventana de análisis,
   promedios reciente/histórico, fit R² explicado en llano, variación típica,
   mes a mes, hitos 1/3/6 + fin de año, ETA de objetivo). Selección adaptativa:
   Trend siempre; Recent solo si diverge de la media, discrepa de la historia,
   muestra estabilidad notable o racha ≥2; This month solo entre meses distintos
   con ambos valores; Outlook con goal ETA si existe, si no 3 meses. Sin duplicar
   Journey (el cambio total vive allí) y sin consejos genéricos. Neutral: dirección
   sin juicio bueno/malo; fiabilidad (`limited` si <3 lecturas, base <3 o R²<0.3)
   redactada como cautela, nunca como porcentaje de certeza.
5. **`progressTable`** (`renderProgressTable`): últimas **2** lecturas (fecha, valor+unidad,
   notas, editar ✏️ / borrar 🗑️ con confirmación) + "View all (N)" → modal historial
   completo (`openMeasurementList`); nota "Showing 4 of N" si hay más.

## 6. Formularios y CRUD de medidas

- `openMeasurementForm(values)` / `measurementFormHTML`: **nuevo** = formulario
  multi-sección (tabs Weight/Waist/Other; Neck NO está — vive en Settings); **editar**
  (`values.id`) = formulario simple. Tipos: Weight, Body Fat %, Height, Waist, Chest,
  Hips, Arm, Thigh + custom (`__custom__`), menos Neck. Unidades: "", kg, lb, g, cm,
  in, %, mm, m; default por tipo (`unitDefault`; Weight honra `weightUnit`).
- Validación: fecha + tipo requeridos, valor numérico ≥ 0 (submit vía `onSubmit`,
  errores en `#mfError`, toasts).
- Store (`app/js/store.js`): `addMeasurement / updateMeasurement / deleteMeasurement`
  (borrar con confirmación, `data-action="delete-measurement"`), `importRecords` con
  dedup, `resetAll`. Tipos múltiples por día permitidos; `latestOfType` desempata por id.
- Quick-add del Dashboard tiene pestaña 📏 Measurement (`quickMeasForm` en `app.js`).

## 7. Casos borde

- **Sin medidas:** chips vacíos + empty state con CTA; comp-card pide peso/altura.
- **Una lectura:** narrativa de "primera lectura", sin tasa/proyección/goalETA
  ("More readings needed"), gráfico solo puntos.
- **Tipo sin registros en el año:** gráfico vacío con mensaje específico (los stats
  globales usan TODAS las lecturas, el gráfico solo el año + proyección).
- **Falta altura/peso:** comp-card explica exactamente qué añadir (texto distinto
  según `height != null` y sexo para grasa). Grasa sin medidas Navy → tile
  "Add Neck + Waist (+ Hips)".
- **Unidades mezcladas:** se normalizan a la última unidad del tipo (kg↔lb, cm↔in…).
- **Meta de peso en otra unidad:** se convierte antes de comparar/ETA.
- **`goalETA` imposible:** objetivo en contra de la tendencia o >600 meses → `null`
  (sin pronóstico de meta, sin error).

## 8. Archivos y puntos de extensión

- `app/js/ui/views/progress.js` → composición (`renderProgress`, `renderProgressChart`,
  `renderProgressComposition`, `renderProgressTable`); formularios en
  `app/js/ui/shared/forms.js`.
  Nueva tarjeta: añadir contenedor en el HTML + render tras `renderProgressChart`.
- `app/js/progressEngine.js` → métricas puras: añadir análisis vía `analyzeMetric`
  con `opts` (`unit, goal, stabilityThreshold, recentWindowMonths, halfLifeDays, now`).
- `app/js/stats.js` → `measurementStats/measurementSeries` (legacy, sin uso en
  Progress tras la limpieza), `latestOfType`, conversiones, `calcBMI/bmiCategory`,
  `calcNavyBodyFat/navyNeeds/bodyCompClass`, `toCm/toKg/convertTo`.
- `app/js/charts.js` → `lineChart(container, labels, series, opts)` con
  `xValues/xDomain/xTicks/currentX/dashedSeries/fillId/yMin`; cada serie acepta
  `opacity` (0–1, default 1) y `points` (puntos en cada valor, default false).
- `app/js/store.js` → persistencia IndexedDB; tipos de medida (`existingMeasTypes`
  en `app/js/ui/core.js`, `measurementTypes` en `app/js/ui/shared/forms.js`)
  (Neck excluido a propósito).
- `app/tests/smoke-test.html` → tests: default Weight, Journey narrativa, comp-card
  pide altura+peso, ⓘ popovers con estilo icono, formulario multi-sección.
- Estilos: `.progress-grid/head/journey/insights`, `.comp-card/grid/tile`,
  `.composition-meter/extras`, `.progress-table-note`, `.mtab/.seg-measure` en
  `app/css/app.css`. Herramientas puntuales (BMI calc) viven en **Tools**, no aquí.

## 9. Lo que esta sección NO hace (límites)

- No toca workouts (Dashboard/Calendario/Analytics) ni la calculadora de Tools
  (usa las mismas fórmulas pero con valores introducidos a mano).
- No escribe metas de peso (eso es Settings › Goals; aquí solo se lee `goals.weight`
  para el pronóstico).
- No diagnostica: insights y composición llevan disclaimers ("not a diagnosis",
  "estimates only").
- Tras la simplificación v8: sin Food ni Challenges en ningún punto de esta vista.
