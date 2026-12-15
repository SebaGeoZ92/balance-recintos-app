# Arquitectura y especificación — Balance de Recintos

> Documento vivo. Sirve para **retomar el proyecto**, onboarding, y como
> **blueprint de referencia** si se decidiera reconstruir desde cero.
> Versión del código al documentar: **v1.5.0**.

---

## 1. Propósito y dominio

Herramienta de **análisis espacial y balance de capacidad de recintos
electorales** para el SERVEL (Región de Los Ríos, XIV). Responde una pregunta
operativa: **¿qué locales de votación colapsan** cuando se aplica un nuevo
umbral de electores por mesa, y **qué soluciones** (actualizar capacidad real,
o habilitar recintos nuevos) alivian ese colapso?

### Conceptos del dominio
- **Recinto / Local de Votación (LV):** colegio o establecimiento donde se vota.
- **MRS — Mesa Receptora de Sufragios:** unidad física de votación.
- **Capacidad real (mesas):** cuántas MRS caben físicamente en el recinto. La
  **define el jefe de operaciones** por experiencia/fichas. **Siempre en mesas.**
- **Electores por mesa (escenario):** umbral legal simulado (p. ej. 250 o 300).
- **Capacidad en electores** = `capacidad_real_mesas × electores_por_mesa`.
- **Conteo / Demanda:** electores asignados al recinto (última elección).
- **Balance** = `capacidad_en_electores − conteo`. Negativo = **colapso/déficit**.

### Fuentes de datos reales
- **GeoJSON** de polígonos de recintos (llave `cod_recint`).
- **Excel "Escenarios"** (`cod_recint, recinto, comuna, Capacidad_real, Electores,
  ESCENARIO_250…`) — la base que se carga hoy.
- **Fichas comunales** (una planilla por recinto) → actualizan capacidad real.
- **Propuestas regionales** (recintos candidatos nuevos) → descongestionan.

---

## 2. Requisitos funcionales (por fase)

| Fase | Qué hace |
|------|----------|
| **1. Carga** | Cargar GeoJSON; auto-detectar columna de región/llave; filtrar por región; cargar Excel; auto-detectar llave/valor/nombre/comuna/lat/lon; **JOIN** en memoria. |
| **1b. Fichas** | Importar planilla de fichas → actualizar **Capacidad real (mesas)** en lote, con trazabilidad; cruce tolerante a ceros a la izquierda. |
| **2. Cálculo** | Elegir variables + escenario (electores/mesa); motor electoral; filtros en cascada Comuna→Recinto; KPIs; tarjetas; semáforo en el mapa. |
| **3. Exportación** | Descargar `.xlsx` (detalle + resumen). |
| **4. Espacial** | Dibujar polígono (Geoman) → seleccionar recintos dentro (Turf) → totales del subconjunto. |
| **4b. Propuestas** | Importar candidatos; dibujarlos (rombos); editar estado/alivio; **what-if**: simular propuestas aprobadas que trasladan demanda y recalcular. |

### Colaboración online (transversal)
- **Observaciones** por recinto (conocimiento del equipo), compartidas.
- **Edición** de capacidad/conteo y marca **"con solución"** (recolorea).
- **Identidad por nombre de sesión** (sin login) para la trazabilidad.

---

## 3. Arquitectura

**Vanilla JS modular + Vite**, sin framework. La complejidad de estado se
maneja con un **store reactivo (pub/sub)** como única fuente de verdad.

### Por qué Vanilla (no React)
El centro de la app es un mapa Leaflet que administra su propio DOM. React
chocaría con su ciclo de reconciliación. El manejo **imperativo** del mapa
(`mapService`) + un store central da menos fricción, menos bundle y un deploy
más simple.

### Capas
```
  UI (ui/*)  ──lee/escribe──▶  store  ◀──notifica──  subscribe()
     │                           │
     └──llama──▶ services/*  ─────┘      services = lógica (sin DOM, salvo mapService)
                    │
          Leaflet · Turf · SheetJS · Supabase
```

### Flujo de datos
```
Archivos ─▶ phase1_load ─▶ store(filteredFeatures, excel)
Supabase ─▶ backendService ─▶ store.backend{ediciones,observaciones,propuestas}
                                      │ backendVersion++ fuerza recálculo
phase2_calc: runCalculation(features, calc, overrides, relief) ─▶ results/totals
   ├─▶ mapService (semáforo, puntos, rombos, líneas)
   ├─▶ uiComponents.resultCard (tarjetas)
   └─▶ KPIs (aggregateSubset)
```

---

## 4. Motor de cálculo (crítico — reproducir exacto si se reconstruye)

Por cada recinto, en modo electoral (`src/services/dataProcessing.js`):

```
ov          = overrides[id]            // edición online (ficha o manual)
capMesas    = ov.capacidad_real ?? valor_del_archivo
// El override humano SIEMPRE es en mesas; el archivo respeta el toggle:
mesasFisicas = ov.capacidad_real != null
                 ? ov.capacidad_real
                 : (isTables ? capMesas : floor(capMesas / 400))   // (*)
capElectores = mesasFisicas × electores_por_mesa

conteoBase  = ov.conteo ?? valor_del_archivo
reliefMesas = relief[id] || 0          // what-if: propuestas aprobadas
conteoEff   = reliefMesas > 0 ? max(0, conteoBase − reliefMesas × electores_por_mesa)
                              : conteoBase

balance     = capElectores − conteoEff
estado      = balance > 0 ? holgura : balance === 0 ? limite : sobrecupo
if (ov.resuelto) estado = resuelto     // solución propuesta → morado
```

> **(*) Deuda técnica conocida:** el `/400` es un supuesto histórico (400
> electores/mesa) para convertir un valor de archivo *en electores* a mesas.
> Es frágil. En una reconstrucción, **modelar la capacidad siempre en mesas**
> y eliminar el toggle `isTables` y el `/400`.

---

## 5. Modelo de datos (Supabase — proyecto SIGEC)

RLS permisiva (anon lee/escribe); identidad por campo `autor`, sin login.

```
br_ediciones(cod_recinto PK, capacidad_real, conteo, estado_override,
             actualizado_por, actualizado_en)
br_observaciones(id, cod_recinto, comentario, es_solucion, autor, creado_en)
br_propuestas(id, nombre, comuna, sector, lat, lon, capacidad_mesas,
              estado, alivio jsonb[{cod,mesas}], observacion, autor,
              creado_en, actualizado_en)
```
- `estado` de propuesta: `propuesto | en_evaluacion | aprobado | descartado`.
- `alivio`: a qué recinto(s) descongestiona y cuántas mesas de demanda traslada.
- Solo las propuestas **aprobadas** entran al what-if.

---

## 6. Mapa de archivos (20 fuentes, ~4.470 líneas)

| Archivo | Responsabilidad |
|---|---|
| `state/store.js` | Store pub/sub (única fuente de verdad). |
| `utils/helpers.js` | Puras: `toNumber`, `normalizeCode`, `getRecintoName/Comuna/Lat/Lon`, `fmt`, `pickProp`. |
| `services/dataProcessing.js` | Motor: `STATUS`, `guessColumn`, `joinExcel`, `runCalculation`, `aggregateSubset`. |
| `services/mapService.js` | Leaflet imperativo: recintos, puntos, semáforo, dibujo, rombos, líneas, enlaces Mapa↔Tabla. |
| `services/backendService.js` | CRUD Supabase (ediciones/observaciones/propuestas) con degradación elegante. |
| `services/supabaseClient.js` | Cliente (URL+clave pública, override por env). |
| `services/excelService.js` | SheetJS: leer y exportar. |
| `services/spatialService.js` | Turf: selección espacial (Fase 4). |
| `ui/phase1_load.js` | Fase 1: carga + autodetección + JOIN. |
| `ui/fichasImport.js` | v1.4a: importar fichas → capacidad. |
| `ui/phase2_calc.js` | Fase 2: motor, filtros, KPIs, what-if. |
| `ui/recintoDetail.js` | Modal recinto (observaciones + edición). |
| `ui/propuestasImport.js` · `ui/propuestaDetail.js` | v1.4c: candidatos. |
| `ui/phase3_export.js` · `ui/phase4_spatial.js` · `ui/uiComponents.js` | Export · espacial · fábrica de componentes. |
| `main.js` | Orquestador (monta todo, cablea callbacks, carga backend, badge). |
| `styles/main.css` | Sistema visual (layout 65/35, colores semánticos). |

---

## 7. Flujo de trabajo (git)

- Oficial: `direccionregionalix-star/balance-recintos-app`. Fork: `SebaGeoZ92/...`.
- Patrón: reanclar la rama de trabajo sobre `drix/main`, aplicar un incremento
  como commit limpio, abrir **PR fork → DRIX**, mergear. Deploy automático en
  Railway al mergear a `main`.

---

## 8. Decisiones y lecciones aprendidas

- **Capacidad = mesas**, siempre que la ingrese un humano (bug corregido: antes
  un valor de ficha en mesas se interpretaba como electores).
- **Degradación elegante:** si Supabase no responde, la app sigue en modo local.
- **Cruce tolerante a ceros** (`02596` = `2596`): las planillas pierden el cero.
- **Claves públicas embebidas:** aceptable para Supabase (RLS), pero mover a env
  en una reconstrucción.
- **Sin tests automatizados** hoy: la validación fue build + pruebas headless.

---

## 9. Pendientes / roadmap

- 🟡 **v1.5.0** (propuestas + what-if): PR pendiente de merge.
- ⬜ **v1.4b:** importar observaciones escritas del jefe desde el "Resumen LV".
- ⬜ Resumen numérico del what-if (cuántos recintos salen del déficit).
- ⬜ Login/permisos y endurecer RLS.
- ⬜ Tests (motor de cálculo es el candidato #1).

### Si se reconstruye desde cero — recomendaciones
1. Mantener el **store reactivo** y el mapa imperativo (funcionan bien).
2. Modelar **capacidad en mesas** de punta a punta; eliminar `isTables`/`/400`.
3. Claves en variables de entorno; considerar login desde el inicio.
4. Tests del motor de cálculo antes de la UI.
5. Conservar el **modelo de datos** de la sección 5 casi igual.
