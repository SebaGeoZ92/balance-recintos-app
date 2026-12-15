# Balance de Recintos · Análisis Espacial Electoral

Aplicación web para el **SERVEL (Región de Los Ríos)** que detecta qué locales
de votación **colapsan** bajo un nuevo umbral de electores por mesa y permite
**capturar soluciones** del equipo (actualizar capacidad real, habilitar
recintos nuevos) de forma colaborativa y espacial.

**Versión actual: v1.5.0.** Para la arquitectura completa, el motor de cálculo
y el modelo de datos, ver **[`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md)**.

---

## Qué hace

- **Cruza** una capa GeoJSON de recintos con un Excel de escenarios (JOIN en memoria).
- **Calcula** el balance por recinto: `capacidad_mesas × electores_por_mesa − demanda`.
  Semáforo en el mapa: 🟢 holgura · 🟡 límite · 🔴 déficit · 🟣 con solución.
- **Fichas de capacidad:** importa planillas comunales para actualizar la
  capacidad real (en mesas), en lote y con trazabilidad.
- **Colaboración online (Supabase):** observaciones y ediciones por recinto,
  compartidas y persistentes, firmadas por nombre de sesión.
- **Propuestas + what-if:** dibuja recintos candidatos y simula cuánto
  descongestionan a los recintos colapsados.
- **Export** a Excel y **selección espacial** (dibujo a mano alzada + Turf.js).

## Stack

Vite · Leaflet · Leaflet-Geoman · Turf.js · SheetJS (xlsx) · Supabase · `serve` (Railway).

## Desarrollo

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # genera dist/
npm run preview  # sirve el build
```

## Despliegue (Railway)

`railway.json` ya configura: build `npm run build` → start `serve -s dist -l $PORT`.
Push a `main` del repo oficial → Railway reconstruye solo. La URL y la clave
pública de Supabase vienen embebidas (RLS protege la base); se pueden sobrescribir
con `VITE_SUPABASE_URL` / `VITE_SUPABASE_KEY`.

## Estructura

```
src/
├── main.js            # orquestador
├── version.js         # versión visible (badge)
├── state/store.js     # store reactivo (única fuente de verdad)
├── services/          # dataProcessing, mapService, backendService, excel, spatial, supabase
├── ui/                # phase1_load, fichasImport, phase2_calc, recintoDetail,
│                      # propuestasImport, propuestaDetail, phase3_export, phase4_spatial, uiComponents
├── utils/helpers.js
└── styles/main.css
docs/ARQUITECTURA.md   # blueprint técnico
CHANGELOG.md           # historial de versiones
```

## Historial

Ver [`CHANGELOG.md`](CHANGELOG.md). Resumen: `v1.0` base → `v1.1` bidireccionalidad
→ `v1.2` nombres+cascada → `v1.3` colaboración Supabase → `v1.4` fichas →
`v1.5` propuestas + what-if.
