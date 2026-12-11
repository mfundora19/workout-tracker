# Resumen del proyecto — Focus Workout Tracker

Documento para que cualquier persona (o cualquier LLM) entienda qué es esta
app, qué tiene cada sección, cómo funciona por dentro y cómo está organizado
el proyecto. Fecha: 10 de diciembre de 2026. Versión de la app: **8.4.0**.

---

## 1. Qué es la app

- **Nombre:** Focus — Workout & Fitness Tracker (marca visible "Freebuff / Focus").
- **Qué hace:** registra entrenamientos, calorías, medidas corporales y
  estadísticas anuales de fitness. Reemplaza una hoja de cálculo
  (`Workout Calendar.xlsx`) con una app moderna.
- **100% privada y offline:** sin instalación, sin cuentas, sin nube, sin
  internet. Se abre con doble clic en `Focus-Workout-Tracker.html` y funciona
  con `file://`. Todo (incluidas las librerías de Excel y PDF y todas las
  gráficas) está incluido en la carpeta del proyecto. No hay llamadas
  externas de ningún tipo.
- **Dónde viven los datos:** en la **IndexedDB del navegador** (base de datos
  local real). Cada cambio se guarda automáticamente; no hay botón "Save"
  para los entrenamientos. El almacenamiento es por navegador: para mover
  datos entre navegadores o computadoras se usa **Data → Export JSON backup**
  e **Import** del otro lado.
- **Idioma de la interfaz:** inglés. Idioma del equipo/proyecto: español.

## 2. Cómo se entra y se navega

- Punto de entrada único: **`Focus-Workout-Tracker.html`** (un shell HTML con
  sidebar + contenedor principal + regiones de modal/toast/tooltip).
- **Navegación por hash:** `#/dashboard`, `#/calendar`, `#/progress`,
  `#/analytics`, `#/data`, `#/tools`, `#/settings`. `app.js` escucha
  `hashchange` y llama al renderer correspondiente (`renderCurrent()`).
- **Selector de año global** (‹ 2026 ›) en el encabezado: cambia de año
  cualquier vista, con o sin datos. Año actual del sistema: diciembre 2026.
- **Tema claro/oscuro**, color de acento (violet, orange, green, red, blue),
  interruptor de animaciones y día de inicio de semana (lunes por defecto,
  o domingo) en Settings → Preferences. Todo se aplica al instante y se
  recuerda entre sesiones. Las animaciones respetan `prefers-reduced-motion`.

## 3. Arquitectura del código (cómo funciona por dentro)

- **Sin framework ni dependencias de runtime.** JavaScript vainilla + SVG
  dibujado a mano para las gráficas. Las únicas librerías son locales
  (`app/lib/`): SheetJS para Excel y jsPDF para PDF.
- **Namespaces globales** bajo `window.Focus`:
  - `Focus.Store` — persistencia (IndexedDB), CRUD, deduplicación, datos seed.
  - `Focus.Stats` — motor de estadísticas puro (rachas, agregados
    mensuales/anuales, comparaciones, insights, BMI, Navy body-fat).
  - `Focus.Charts` — librería de gráficas SVG (`barChart`, `lineChart`,
    `compareBars`), con tooltips compartidos.
  - `Focus.UI` — capa de render: cada `renderX()` lee datos + año y repinta
    su vista. Formularios, modales y toasts se construyen aquí.
  - `Focus.App` — arranque y estado global (año, navegación).
  - `progressEngine.js` — análisis puro de medidas corporales (tendencias
    con peso reciente, proyecciones).
- **Eventos por delegación:** el HTML generado usa atributos `data-action`
  (`openmonth`, `save-profile`, `toggle-type`, etc.) y `app.js` los atiende
  en un solo listener global. Los renderers no enganchan eventos salvo
  casos puntuales (pestañas, hover con retardo).
- **Render reactivo simple:** después de cada cambio de datos se vuelve a
  llamar al renderer de la vista visible. No hay estado virtual ni build.
- **Unidades de longitud:** altura/cuello se guardan con su unidad (`cm`/`in`)
  y se muestran en su propia unidad; el interruptor de unidad convierte el
  valor visible sin corromper el guardado.
- **Gráfica compartida del mes:** `monthCellsHTML(year, month)` genera las
  celdas del mes (niveles de calor, badges de metas 🔥/⏱️, anillo de mejor
  día, día actual) y la usan tanto el Calendar (celdas clicables con
  `data-calday`) como el Dashboard (celdas inertes).

## 4. Las secciones, una por una

### 4.1 📊 Dashboard (`#/dashboard`) — "Your year at a glance"

- Saludo + frase anual (nº de entrenos, días y kcal del año).
- **⚡ Quick add:** formulario rápido con dos modos (💪 Workout / 📏
  Measurement). Entreno pide solo fecha + tipo(s); duración, calorías y
  notas son opcionales. Medición permite apilar filas ("Add another").
- **4 tarjetas KPI:** totales del año, rachas (actual, más larga, mejor del
  año, frecuencia % del año), año vs año anterior (con píldoras ▲/▼; pasar
  el cursor 2s sobre una píldora revela el valor del período anterior) y
  tarjeta de metas (o aviso si no hay metas).
- **This week / This month:** tarjetas grandes que comparan 9 métricas
  (días, calorías, duración, promedios, calorías/día, rachas, mejor día…)
  contra la semana/mes anterior, cada una con su píldora de % .
- **Mes actual + Body Measurements:** el mes corriente como mini-calendario idéntico
  al del Calendar (inerte; botón **Open in Calendar** arriba a la derecha que
  abre ese mes en el Calendar) al lado de la tarjeta **Body Measurements**
  (comparación dumbbell/doble punto: última lectura válida de Weight y Waist
  del mes actual vs la del mes anterior, con cambio neutro sin juicios de
  color y estados vacíos honestos sin ceros inventados). Cada medida usa su
  propia escala.
- **Recent activity:** los últimos 3 días con entreno.

### 4.2 📅 Calendar (`#/calendar`) — "Workout days, intensity and streaks"

- **Vista año:** heatmap estilo GitHub con 12 mini-meses, niveles de
  intensidad por calorías, marca del mejor día y del mes actual.
- **Vista mes:** cuadrícula con etiquetas de día (MO–SU o SU–SA según
  ajuste), kcal por día, badges de metas y panel lateral del mes
  (entrenos, días, descanso, kcal, mejor racha, mejor día).
- **Panel de día:** clic en un día muestra sus entrenos como tarjetas
  (varios entrenos por día permitidos); clic fuera vuelve al resumen del mes.
- Los días futuros no cuentan para rachas; la racha actual sigue viva si hoy
  aún no tiene entreno.

### 4.3 📏 Body Progress (`#/progress`)

Nombre visible **Body Progress** (ruta `#/progress` e identificadores internos
sin cambios). Subtítulo "Measurements & Body Composition".

- Seguimiento de medidas por tipo (Weight, Waist, más cualquiera personalizada;
  Neck vive en Settings → Profile, no aquí). Cualquier frecuencia: diaria,
  semanal, mensual.
- Por tipo: gráfica de tendencia (lecturas reales dominantes; tendencia y
  proyección atenuadas), tarjeta Journey (actual, mínimo/máximo, cambio total)
  y 1–4 tarjetas de insights (hallazgo + evidencia expandible).
- **Body composition:** BMI actual + % de grasa estimado (método U.S. Navy)
  calculados desde los registros, sin reingresar nada. Si faltan datos dice
  exactamente cuál falta. Incluye waist/height ratio y masa magra/grasa cuando
  hay datos.

### 4.4 📈 Analytics (`#/analytics`) — "Charts and year-over-year insights"

Rejilla de tarjetas mensuales del año seleccionado:

1. **Workouts per month** (barras, frecuencia).
2. **Calories per month** (barras, kcal).
3. **Workout duration** (barras, minutos).
4. **Average calories / workout** (barras, intensidad).
5. **Workouts by day of week** (barras verticales apiladas por día, lun–dom o dom–sáb
   según ajuste de inicio de semana; top 3 tipos del año con los colores de
   Workout types + resto en "Other", total encima de cada barra, tooltip por
   segmento; cuenta menciones como la tarjeta de tipos).
6. **Average workout duration per session** (gráfico de paleta: un punto con tallo por mes con el promedio de duraciones válidas; los meses sin duraciones válidas quedan vacíos, no como cero; tooltip con número de sesiones incluidas).
7. **Workout types** (distribución por tipo, contando menciones).
8. **Goal hit rates** (cumplimiento diario de metas).

Active Days y el Cumulative Workouts standalone se eliminaron de Dashboard y
Analytics (sin contenedores ni descripciones huérfanas). El heatmap de
consistencia vive únicamente en el Calendar.

Más **comparativa año vs año** (A vs B elegibles; por defecto actual vs
anterior): barras por mes + **líneas de workouts acumulados** (ritmo contra
el otro año) + totales con diferencias. Solo aparece si ambos años tienen
datos. Los exports Excel/PDF conservan sus secciones cumulative originales.

### 4.5 💾 Data (`#/data`)

- **Export JSON backup** primero y destacado: el único que restaura TODO
  (entrenos, medidas, ajustes). Archivo `focus-workout-YYYY-MM-DD.json`.
- **Export Excel:** libro legible (`Overview`, `Workouts`, `Measurements`,
  `Monthly/Yearly Summary`, `Analytics`); la hoja oculta `_AppData` guarda
  IDs y timestamps para reimportación exacta.
- **Export PDF Report:** informe anual multipágina generado en local
  (portada, KPIs, análisis de progreso, tabla mensual, YoY, medidas,
  consistencia/rachas, conclusiones).
- **CSV exports**, **Import** (JSON y Excel) con vista previa (añadirá /
  actualizará / sin cambios / inválidos) que nunca borra nada, y
  **Restore built-in historical data** (recarga los datos seed sin duplicar).
- Contadores de entrenos/días de descanso para verificar.

### 4.6 🧰 Tools (`#/tools`)

- **Calculadora BMI + grasa corporal** (método U.S. Navy, fórmulas
  hombre/mujer): se prellena desde el perfil y los últimos registros
  (altura del perfil, resto de medidas). Interpretación combinada: la grasa
  es la señal principal y el BMI modula el texto (BMI alto + grasa baja =
  "Very Athletic / Muscular"). Botón ⓘ con explicación.
- **Conversor de peso** (kg/lb/g/…).

### 4.7 ⚙️ Settings (`#/settings`) — 6 pestañas

1. **👤 Profile:** sexo, **height** (valor + unidad cm/in), age, **neck**
   (valor + unidad). Las filas se doblan en ventanas angostas y los campos
   se estiran, así height/neck siempre se ven completos. Botón Save.
2. **🎨 Preferences:** tema, color de acento, animaciones, semana empieza
   en (lunes/domingo), unidad de peso (kg/lb).
3. **🎯 Goals:** calorías diarias 🔥, duración diaria ⏱️, entrenos
   semanales y peso objetivo. Las metas diarias se cumplen por separado y
   se iluminan en el calendario.
4. **🔔 Notifications:** recordatorio diario de entreno (notificación del
   navegador) y recordatorio de backup JSON cada N días/semanas/años
   (por defecto 10 días).
5. **🔒 Data & Privacy:** gestión de datos + texto de privacidad.
6. **ℹ️ About:** versión de la app, créditos.

Banner de **backup reminder** en el Dashboard: aparece cada N días desde el
último backup JSON (o si nunca hubo uno). "Back up now" exporta y reinicia
la cuenta; "Not now"/✕ lo esconde por el día; se puede apagar en Settings.

## 5. Datos y archivos de datos

### Modelo de datos (IDs estables que sobreviven ediciones y backups)

```javascript
// Workout — type puede llevar varios tipos separados por coma
{ id: "id-…", date: "2026-08-07", type: "Back, Biceps",
  duration: 45, calories: 420, notes: "", createdAt: "…", updatedAt: "…" }

// Measurement
{ id: "id-…", date: "2026-08-01", type: "Weight",
  value: 79.8, unit: "kg", notes: "", createdAt: "…", updatedAt: "…" }

// Settings (extracto): theme, accent, animations, weekStartsOn, weightUnit,
// sex, height + heightUnit, age, neck + neckUnit, goals {calPerDay,
// durPerDay, workoutsPerWeek, targetWeight(+Unit)}, backupReminderDays,
// lastBackupAt, notifications, customTypes, removedTypes…
```

- **Un día con entreno** = día con ≥1 entreno; para rachas, 2 entrenos el
  mismo día cuentan como un día.
- **Tipos de entreno base:** Back, Triceps, Chest, Biceps, Legs, Forearms,
  Abs, Walk, Bike, Cardio, Other — más tipos personalizados (añadibles y
  eliminables del selector; los históricos conservan su insignia).
- **Datos iniciales (seed):** en el primer arranque la app carga el historial
  real: **92 entrenos (61,005 kcal, ene–ago 2026)** y **58 medidas**. Venían
  de `Workout Calendar.xlsx` (cada día con calorías = 1 entreno tipo
  "Other"; medidas semanales mapeadas a los días 1/8/15/22). Totales
  verificados contra el propio Excel.

### Carpeta `app/data/`

Guarda exports/imports del usuario (backups JSON, Excel). Tiene su propio
`README.md`. No commitear archivos personales de esa carpeta al repo.

## 6. Directorios del proyecto (qué hay en cada uno)

```text
workout-tracker/                    ← raíz del proyecto (repo git, rama main)
├── Focus-Workout-Tracker.html      ← LA APP: ábrela con doble clic
├── resumen.md                      ← este documento
├── README.md                       ← guía de usuario (features, datos, checklist offline)
├── LICENSE
├── .gitignore
├── app/
│   ├── css/
│   │   └── app.css                 ← todo el diseño: temas claro/oscuro, acentos,
│   │                                  tarjetas, calendario, gráficas, responsive,
│   │                                  animaciones (barGrow, lineDraw, dashIn…)
│   ├── js/                         ← código fuente de la app
│   │   ├── app.js                  ← arranque, ruteo por hash, delegación global
│   │   │                              de data-action, recordatorios, banner backup
│   │   ├── ui.js                   ← TODAS las vistas y diálogos (~3000 líneas):
│   │   │                              dashboard, calendario, progreso, analytics,
│   │   │                              data, tools, settings + monthCellsHTML
│   │   ├── store.js                ← IndexedDB, CRUD, dedup, normalización
│   │   │                              multi-tipo, seed-data
│   │   ├── stats.js                ← rachas, agregados mes/año, comparaciones,
│   │   │                              insights, BMI, Navy body-fat
│   │   ├── charts.js               ← gráficas SVG sin dependencias: barChart
│   │   │                              (barras desde la base), lineChart (área
│   │   │                              suavizada), compareBars (YoY horizontal)
│   │   ├── progressEngine.js       ← análisis puro de medidas (tendencias con
│   │   │                              peso reciente, proyecciones)
│   │   ├── excel.js                ← import/export .xlsx/.csv (libro con estilo)
│   │   ├── pdf.js                  ← constructor del informe PDF anual
│   │   ├── seed-data.js            ← historial real embebido (92 + 58)
│   │   └── version.js              ← versión actual (la gestiona bump-version.py)
│   ├── lib/                        ← librerías locales, sin CDN
│   │   ├── xlsx.full.min.js        ← SheetJS
│   │   ├── jspdf.umd.min.js        ← PDF
│   │   └── fonts/fonts.js          ← fuente Unicode embebida para el PDF
│   ├── tests/
│   │   └── smoke-test.html         ← test automático: abrir en navegador con un
│   │                                  servidor local; imprime PULSE-SMOKE-RESULT
│   │                                  pass=N fail=M (≈395 checks: lógica, vistas,
│   │                                  round-trip Excel, unidades imperiales…)
│   ├── tools/
│   │   └── bump-version.py         ← sube la versión según el cambio (major/minor/
│   │                                  patch; minor ≤ 20, patch ≤ 100)
│   ├── screenshots/                ← imágenes que usa el README
│   ├── data/                       ← exports/imports del usuario (tiene README.md)
│   ├── docs/                       ← guías de sección y notas de planificación
│   └── shortcut-icon.ico           ← favicon
```

## 7. Convenciones de desarrollo (importantes si vas a tocar código)

- **Commits sí, push solo con permiso.** Commitear antes/durante/después del
  trabajo. No `git push` sin que lo pidan. Mensajes claros en inglés.
- **Cache-busting con `?v=`:** los `<script>`/`<link>` llevan versión
  (`ui.js?v=31`, `app.css?v=22`). Al cambiar `ui.js` o `app.css`, subir el
  número en `Focus-Workout-Tracker.html` (y en `smoke-test.html` para ui.js).
- **Tras cambiar código:** `bun build app/js/ui.js` (chequeo de sintaxis),
  correr el smoke test
  (`python -m http.server 8130 --bind 127.0.0.1` →
  `http://127.0.0.1:8130/app/tests/smoke-test.html` → leer `#out`) y revisar
  en navegador la vista tocada. Luego actualizar el smoke test si cambió
  comportamiento, y `python app/tools/bump-version.py` + commit de versión.
- **No romper nada:** la app debe seguir funcionando al 100%. Los exports
  (Excel/PDF) conservan sus secciones cumulative aunque Analytics cambie.
- **Estilo:** edita archivos existentes antes de crear nuevos; frases cortas
  y simples; sin jerga. Respuestas al usuario en español.
- **Historial reciente (dic 2026, ya pusheado a `main`):** calendario mensual
  en el Dashboard + gráfica Active-days; height/neck en su unidad guardada;
  Cumulative calories → Active days (Analytics + Dashboard) y comparativa YoY
  a workouts acumulados; filas de perfil responsive; botón Open in Calendar
  en el título; gráfica Active-days de altura completa.

## 8. Glosario rápido para el LLM lector

- **Workout day / Active day:** día con al menos un entreno.
- **Streak (racha):** días consecutivos con entreno; la actual sigue viva si
  hoy aún no entrenaste.
- **Rest streak:** racha de días seguidos sin entrenar (menos es mejor).
- **Best day:** día con más calorías del período.
- **Highlight:** meses futuros atenuados (opacidad) en las gráficas del año
  en curso.
- **Seed:** historial real precargado (92 entrenos + 58 medidas).
- **Smoke test:** suite en `app/tests/smoke-test.html`, resultado en
  `PULSE-SMOKE-RESULT`.
