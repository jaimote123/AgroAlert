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
4. **Neto = máx(ETc − lluvia efectiva, 0) × déficit del suelo**; **bruto = neto ÷ eficiencia**.
5. **Litros = bruto (mm) × área (m²)**; **caudal total = caudal del emisor × emisores/m² × área**.
6. **Duración = litros ÷ caudal total**, y se compara con el agua que hay en el tanque.

Alertas: *riego terminado* (se cumple la duración), *agua agotada* (el tanque se
vacía antes) y *tanque bajo* (baja del 20 % de su capacidad, parámetro). Salen en
pantalla, con sonido, como notificación del navegador y quedan en la campana.

## El campo guarda su estado (como en la vida real)

Las simulaciones no empiezan de cero: lo que pasa en una queda guardado y la
siguiente arranca desde ahí (`backend/app/servicios/campo.py`).

- **Tanque por parcela.** Cada parcela tiene un tanque (capacidad en el formulario
  de la parcela) que comparten sus sectores. Cada riego le descuenta el agua que
  gasta, minuto a minuto. No se llena solo: se llena o se le agrega agua desde
  Inicio, Parcelas o Ingresar datos. Con el tanque vacío no se puede regar, y
  mientras un sector se riega no se puede abrir otra válvula de la misma parcela.
- **Humedad por sector.** El riego deja el suelo en la humedad que alcanzó (la
  ideal si el agua alcanzó). Después el cultivo la consume: en un día sin agua
  baja lo mismo que sube un riego completo (de la ideal a la humedad base),
  hasta un mínimo de 15 %. Si la lluvia cubre lo que pide el cultivo, no baja.
- **Déficit del suelo = (ideal − humedad actual) ÷ (ideal − humedad base).** Recién
  regado da 0 (no hace falta regar); un día después vuelve a 1 (el riego completo);
  si el suelo está más seco que la base, pasa de 1 y pide más agua.

Una base creada antes de este cambio se actualiza sola al arrancar el backend
(o a mano con `basedatos/actualizacion_estado_real.sql`).

## Qué se agregó a los requerimientos (versión 1.1 del Excel)

- **F5** ahora incluye **sectores** (zona A, B, C… con su válvula, cultivo y sistema), como en el diseño de Susana.
- **F7** quedó con los **cinco sistemas**: goteo, aspersión, microaspersión, pívot central y gravedad por surcos.
- **F23** roles y permisos configurables · **F24** parámetros del sistema · **F25** bitácora · **F26** cambio y recuperación de contraseña.


## Publicar en Railway (un solo link)

El `Dockerfile` de la raíz arma todo en un solo servicio: compila el frontend y
el backend lo entrega junto con la API. La base se llena sola la primera vez
(si está vacía, el backend carga `basedatos/agroalert.sql`; nunca borra una
base que ya tenga tablas).

1. En railway.com: **New Project → Deploy from GitHub repo** → este repositorio
   (rama `DEV`). Railway encuentra el `Dockerfile` solo.
2. En el mismo proyecto: **+ Create → Database → MySQL**.
3. En el servicio de la app, pestaña **Variables**:
   - `BD_URL` = `mysql+pymysql://${{MySQL.MYSQLUSER}}:${{MySQL.MYSQLPASSWORD}}@${{MySQL.MYSQLHOST}}:${{MySQL.MYSQLPORT}}/${{MySQL.MYSQLDATABASE}}?charset=utf8mb4`
   - `JWT_SECRETO` = texto secreto largo (`python -c "import secrets; print(secrets.token_urlsafe(48))"`)
   - `FRONTEND_URL` = el link que da Railway (paso 4), para los correos de recuperación
4. Pestaña **Settings → Networking → Generate Domain**: ese es el link de la app
   (página y API). La documentación de la API queda en `/docs`.
5. Entrar con `admin@agroalert.local` / `AgroAlert2026` y **cambiar esa clave**.

En el plan gratis los servicios se duermen cuando nadie los usa: la primera
visita después de un rato tarda un poco más en cargar.


## SI YA ESTÁ INSTALADO

BACK
cd C:\Users\Usuario\Downloads\AgroAlert\agroalert\backend
.venv\Scripts\activate
python -m uvicorn app.main:app --reload

FRONT
cd C:\Users\Usuario\Downloads\AgroAlert\agroalert\frontend
npm run dev

