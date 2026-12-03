# AgroAlert · Simulador de riego con alertas

Proyecto de **Introducción a la Ingeniería** (Ingeniería de Sistemas, UNIAJC).
Con los datos de la parcela, el clima, el sistema de riego y el microcontrolador,
AgroAlert calcula cuánta agua necesita el cultivo y cuánto dura el riego, lo
reproduce en el tiempo con una animación en pixel art, lanza alertas cuando el
riego se acaba (o se acaba el agua) y genera el informe en PDF y Word.

Está armado igual que HANA en lo que se pudo traer: MVC, roles con casillas de
permiso, parámetros configurables sin tocar código, bitácora, campana de
notificaciones y código con muchos comentarios. Cambia la tecnología: backend en
**Python** y frontend en **React + TypeScript + Bootstrap**.

```
agroalert/
├── basedatos/agroalert.sql     Base MySQL completa con los datos iniciales (F2)
├── backend/                    API REST en Python (FastAPI)
│   ├── app/modelos/            M  · las tablas como clases (SQLAlchemy)
│   ├── app/controladores/      C  · rutas de la API y permisos
│   ├── app/servicios/          C  · reglas: cálculo, simulación, alertas, informes
│   ├── app/esquemas/           formato JSON de entrada y salida
│   ├── app/nucleo/             configuración, conexión, seguridad
│   ├── pruebas/                pruebas automáticas (pytest)
│   └── cargar_demo.py          datos de demostración para la sustentación
├── frontend/                   V  · pantallas en React + TypeScript + Bootstrap
│   └── src/paginas, src/componentes, src/api, src/estilos
└── docs/ARQUITECTURA.md        diagrama MVC y lista de rutas de la API (F1)
```

## Cómo correrlo en el computador

Necesita **Python 3.11+**, **Node.js 20+** y **MySQL 8 o MariaDB** (sirve el de XAMPP).

**1. Base de datos.** En phpMyAdmin → Importar → `basedatos/agroalert.sql`, o por consola:

```bash
mysql -u root -p < basedatos/agroalert.sql
```

**2. Backend** (en una terminal):

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate            # en Windows  (en Mac/Linux: source .venv/bin/activate)
pip install -r requirements.txt
copy .env.ejemplo .env            # y ponga ahí la conexión a MySQL
python cargar_demo.py             # opcional: usuario y parcela de demostración
uvicorn app.main:app --reload
```

La API queda en http://localhost:8000 y su documentación en http://localhost:8000/docs.
Con XAMPP la conexión del `.env` es `mysql+pymysql://root:@localhost:3306/agroalert?charset=utf8mb4`.

**3. Frontend** (en otra terminal):

```bash
cd frontend
npm install
npm run dev
```

Abra http://localhost:5173.

| Usuario | Correo | Clave |
|---|---|---|
| Administrador | admin@agroalert.local | AgroAlert2026 |
| Demostración (después de `cargar_demo.py`) | demo@agroalert.local | demo12345 |

Cambie la clave del administrador en **Mi cuenta** apenas entre.

**Pruebas:** `pytest -q` corre las del cálculo (contra los ejemplos resueltos de la FAO
y cálculos hechos a mano). Para las de la API, cree antes la variable
`BD_PRUEBAS_URL` con un usuario que pueda crear la base `agroalert_pruebas`.

## Librerías

| Dónde | Librería | Para qué |
|---|---|---|
| Backend | FastAPI + Uvicorn | API REST, validación y documentación automática en `/docs` |
| Backend | SQLAlchemy + PyMySQL | Modelo: hablar con MySQL sin escribir SQL a mano |
| Backend | bcrypt, PyJWT | contraseñas cifradas y sesión con token |
| Backend | reportlab | informe en PDF |
| Backend | python-docx | informe en Word |
| Backend | matplotlib | imágenes de las gráficas dentro de los informes |
| Backend | pytest + httpx | pruebas automáticas |
| Frontend | React + TypeScript (Vite) | pantallas |
| Frontend | Bootstrap 5 | grilla, formularios y tablas, con tema pixel propio |
| Frontend | react-router-dom | navegación entre pantallas |
| Frontend | Chart.js + react-chartjs-2 + chartjs-plugin-annotation | gráficas y marca de las alertas |
| Frontend | @fontsource (Pixelify Sans, Roboto) | fuentes sin depender de internet |

No se usa ninguna imagen ni recurso de Terraria: los íconos y escenas se dibujan
con código (SVG), siguiendo la paleta del documento de diseño.

## Cómo se calcula (F10)

1. **ETo** con FAO-56 Penman-Monteith (o Hargreaves, se escoge en Parámetros).
2. **ETc = ETo × Kc** de la etapa del cultivo.
3. **Lluvia efectiva = lluvia × 80 %** (parámetro).
4. **Neto = máx(ETc − lluvia efectiva, 0)**; **bruto = neto ÷ eficiencia**.
5. **Litros = bruto (mm) × área (m²)**; **caudal total = caudal del emisor × emisores/m² × área**.
6. **Duración = litros ÷ caudal total**, y se compara con la reserva del tanque.

Alertas: *riego terminado* (se cumple la duración), *agua agotada* (el tanque se
vacía antes) y *tanque bajo* (baja del 20 %, parámetro). Salen en pantalla, con
sonido, como notificación del navegador y quedan en la campana.

## Qué se agregó a los requerimientos (versión 1.1 del Excel)

- **F5** ahora incluye **sectores** (zona A, B, C… con su válvula, cultivo y sistema), como en el diseño de Susana.
- **F7** quedó con los **cinco sistemas**: goteo, aspersión, microaspersión, pívot central y gravedad por surcos.
- **F23** roles y permisos configurables · **F24** parámetros del sistema · **F25** bitácora · **F26** cambio y recuperación de contraseña.
