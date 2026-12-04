-- =============================================================================
--  AgroAlert - Base de datos MySQL (F2)
--  -----------------------------------------------------------------------------
--  Crea la base completa desde cero: tablas, llaves, índices y los datos
--  iniciales de las bibliotecas (cultivos, climas, sistemas de riego,
--  microcontroladores y sensores), los roles con sus permisos, los parámetros
--  del sistema y un usuario administrador para el primer ingreso.
--
--  Cómo se corre:  mysql -u root -p < agroalert.sql
--  Funciona en MySQL 8 y en MariaDB 10.6+ (XAMPP trae MariaDB).
--
--  Reglas que se siguieron:
--   * Un dato no se guarda dos veces. Ejemplo: el sector guarda la etapa del
--     cultivo (cultivo_etapa_id) y de ahí se saca el cultivo y su Kc; la ETo de
--     un clima no se guarda, se calcula en Python cuando se pide.
--   * Excepción a propósito: la simulación guarda la "foto" de su cálculo
--     (ETo, Kc, litros, duración...). Si mañana alguien edita el clima, el
--     cultivo o un parámetro, la simulación de hoy debe seguir diciendo lo
--     mismo que dijo; por eso esos valores se congelan al calcular.
--   * Las bibliotecas con usuario_id NULL son "del sistema" (las ve todo el
--     mundo y solo las edita quien tenga el permiso bibliotecas.sistema). Las
--     que tienen usuario_id son propias de ese usuario.
-- =============================================================================

-- Los textos llevan tildes: la conexión debe ir en utf8mb4 o se dañan al cargar
SET NAMES utf8mb4;

DROP DATABASE IF EXISTS agroalert;
CREATE DATABASE agroalert CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE agroalert;

-- -----------------------------------------------------------------------------
--  1. Seguridad: roles, permisos y usuarios (F4, F23, F26)
-- -----------------------------------------------------------------------------

-- Catálogo de casillas de permiso. El código es lo que revisa la API.
CREATE TABLE permisos (
  codigo        VARCHAR(40)  NOT NULL,
  nombre        VARCHAR(80)  NOT NULL,
  grupo         VARCHAR(40)  NOT NULL,            -- para agruparlas en la pantalla de Roles
  descripcion   VARCHAR(255) NOT NULL,
  PRIMARY KEY (codigo)
) ENGINE=InnoDB;

CREATE TABLE roles (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre        VARCHAR(60)  NOT NULL,
  descripcion   VARCHAR(255) NULL,
  por_defecto   TINYINT(1)   NOT NULL DEFAULT 0,  -- rol que recibe quien se registra solo
  creado_en     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_roles_nombre (nombre)
) ENGINE=InnoDB;

-- Qué casillas tiene marcadas cada rol
CREATE TABLE rol_permisos (
  rol_id          INT UNSIGNED NOT NULL,
  permiso_codigo  VARCHAR(40)  NOT NULL,
  PRIMARY KEY (rol_id, permiso_codigo),
  CONSTRAINT fk_rp_rol     FOREIGN KEY (rol_id)         REFERENCES roles (id)        ON DELETE CASCADE,
  CONSTRAINT fk_rp_permiso FOREIGN KEY (permiso_codigo) REFERENCES permisos (codigo) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE usuarios (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre          VARCHAR(100) NOT NULL,
  correo          VARCHAR(150) NOT NULL,
  clave_hash      VARCHAR(100) NOT NULL,            -- bcrypt; nunca la clave en texto
  rol_id          INT UNSIGNED NOT NULL,
  activo          TINYINT(1)   NOT NULL DEFAULT 1,
  creado_en       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ultimo_ingreso  DATETIME     NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_usuarios_correo (correo),
  CONSTRAINT fk_usuarios_rol FOREIGN KEY (rol_id) REFERENCES roles (id)
) ENGINE=InnoDB;

-- Códigos para restablecer la contraseña (F26). Se guarda solo el SHA-256
-- del código: si alguien lee la tabla no puede usar los códigos.
CREATE TABLE tokens_restablecer (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id    INT UNSIGNED NOT NULL,
  codigo_hash   CHAR(64)     NOT NULL,
  vence_en      DATETIME     NOT NULL,
  usado_en      DATETIME     NULL,
  creado_en     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tokens_codigo (codigo_hash),
  CONSTRAINT fk_tokens_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
--  2. Parámetros del sistema y bitácora (F24, F25)
-- -----------------------------------------------------------------------------

CREATE TABLE parametros (
  clave            VARCHAR(50)  NOT NULL,
  valor            VARCHAR(100) NOT NULL,
  tipo             ENUM('entero','decimal','texto','lista','booleano') NOT NULL,
  nombre           VARCHAR(80)  NOT NULL,
  descripcion      VARCHAR(255) NOT NULL,
  minimo           DECIMAL(10,3) NULL,
  maximo           DECIMAL(10,3) NULL,
  opciones         VARCHAR(150) NULL,               -- para tipo lista: valores válidos separados por coma
  actualizado_en   DATETIME     NULL,
  actualizado_por  INT UNSIGNED NULL,
  PRIMARY KEY (clave),
  CONSTRAINT fk_parametros_usuario FOREIGN KEY (actualizado_por) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE bitacora (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id  INT UNSIGNED    NULL,                 -- NULL: ingreso fallido de alguien sin cuenta
  accion      VARCHAR(40)     NOT NULL,             -- INGRESO, INGRESO_FALLIDO, CREAR, EDITAR, ELIMINAR...
  entidad     VARCHAR(40)     NULL,                 -- parcela, sector, clima, simulacion...
  entidad_id  INT UNSIGNED    NULL,
  detalle     VARCHAR(500)    NULL,
  ip          VARCHAR(45)     NULL,
  fecha       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_bitacora_fecha (fecha),
  KEY ix_bitacora_usuario (usuario_id, fecha),
  CONSTRAINT fk_bitacora_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
--  3. Bibliotecas (F5, F6, F7, F8)
-- -----------------------------------------------------------------------------

CREATE TABLE tipos_suelo (
  id           TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre       VARCHAR(40)  NOT NULL,
  descripcion  VARCHAR(255) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_tipos_suelo_nombre (nombre)
) ENGINE=InnoDB;

CREATE TABLE cultivos (
  id                 INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id         INT UNSIGNED NULL,
  nombre             VARCHAR(60)  NOT NULL,
  humedad_ideal_pct  DECIMAL(5,2) NOT NULL,          -- humedad del suelo a la que se quiere llegar
  descripcion        VARCHAR(255) NULL,
  PRIMARY KEY (id),
  KEY ix_cultivos_usuario (usuario_id),
  CONSTRAINT fk_cultivos_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Kc por etapa (FAO-56): inicial, desarrollo, mediados y final
CREATE TABLE cultivo_etapas (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  cultivo_id  INT UNSIGNED NOT NULL,
  orden       TINYINT UNSIGNED NOT NULL,
  nombre      VARCHAR(40)  NOT NULL,
  kc          DECIMAL(4,2) NOT NULL,
  dias        SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_etapa_orden (cultivo_id, orden),
  CONSTRAINT fk_etapas_cultivo FOREIGN KEY (cultivo_id) REFERENCES cultivos (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE climas (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id            INT UNSIGNED NULL,
  nombre                VARCHAR(60)  NOT NULL,
  temp_max_c            DECIMAL(4,1) NOT NULL,
  temp_min_c            DECIMAL(4,1) NOT NULL,
  humedad_relativa_pct  DECIMAL(5,2) NOT NULL,
  lluvia_mm             DECIMAL(6,2) NOT NULL,       -- lluvia diaria
  horas_sol             DECIMAL(4,2) NOT NULL,
  descripcion           VARCHAR(255) NULL,
  PRIMARY KEY (id),
  KEY ix_climas_usuario (usuario_id),
  CONSTRAINT fk_climas_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT ck_climas_temp CHECK (temp_min_c <= temp_max_c)
) ENGINE=InnoDB;

CREATE TABLE sistemas_riego (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id        INT UNSIGNED NULL,
  nombre            VARCHAR(60)  NOT NULL,
  tipo              ENUM('goteo','aspersion','microaspersion','pivot','gravedad') NOT NULL,
  eficiencia_pct    DECIMAL(5,2) NOT NULL,
  caudal_emisor_lh  DECIMAL(9,2) NOT NULL,          -- litros por hora de cada emisor
  emisores_m2       DECIMAL(10,5) NOT NULL,         -- emisores por metro cuadrado (puede ser < 1)
  descripcion       VARCHAR(255) NULL,
  PRIMARY KEY (id),
  KEY ix_sistemas_usuario (usuario_id),
  CONSTRAINT fk_sistemas_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT ck_sistemas_eficiencia CHECK (eficiencia_pct BETWEEN 1 AND 100)
) ENGINE=InnoDB;

CREATE TABLE microcontroladores (
  id                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre               VARCHAR(60)  NOT NULL,
  chip                 VARCHAR(40)  NOT NULL,
  voltaje_v            DECIMAL(3,1) NOT NULL,
  pines_analogicos     TINYINT UNSIGNED NOT NULL,
  pines_digitales      TINYINT UNSIGNED NOT NULL,
  frecuencia_lectura_s SMALLINT UNSIGNED NOT NULL,  -- cada cuántos segundos lee los sensores
  descripcion          VARCHAR(255) NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

CREATE TABLE sensores (
  id         TINYINT UNSIGNED NOT NULL AUTO_INCREMENT,
  codigo     ENUM('humedad_suelo','temperatura','caudal','nivel_tanque') NOT NULL,
  nombre     VARCHAR(60) NOT NULL,
  modelo     VARCHAR(60) NOT NULL,
  unidad     VARCHAR(10) NOT NULL,
  senal      ENUM('analogica','digital') NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sensores_codigo (codigo)
) ENGINE=InnoDB;

-- Qué sensores tiene conectados cada placa y en qué pin
CREATE TABLE microcontrolador_sensores (
  microcontrolador_id INT UNSIGNED     NOT NULL,
  sensor_id           TINYINT UNSIGNED NOT NULL,
  pin                 VARCHAR(30)      NOT NULL,
  PRIMARY KEY (microcontrolador_id, sensor_id),
  CONSTRAINT fk_ms_micro  FOREIGN KEY (microcontrolador_id) REFERENCES microcontroladores (id) ON DELETE CASCADE,
  CONSTRAINT fk_ms_sensor FOREIGN KEY (sensor_id)           REFERENCES sensores (id)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
--  4. Parcelas y sectores (F5)
-- -----------------------------------------------------------------------------

CREATE TABLE parcelas (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id     INT UNSIGNED NOT NULL,
  nombre         VARCHAR(80)  NOT NULL,
  area_m2        DECIMAL(12,2) NOT NULL,
  tipo_suelo_id  TINYINT UNSIGNED NOT NULL,
  ubicacion      VARCHAR(120) NULL,
  -- El tanque de la parcela (lo comparten sus sectores). Cada riego le
  -- descuenta el agua que gasta; solo se llena cuando el usuario lo llena.
  tanque_capacidad_l DECIMAL(12,2) NOT NULL DEFAULT 1000.00,
  tanque_nivel_l     DECIMAL(12,2) NOT NULL DEFAULT 1000.00,
  creado_en      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_parcelas_usuario (usuario_id),
  CONSTRAINT fk_parcelas_usuario FOREIGN KEY (usuario_id)    REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT fk_parcelas_suelo   FOREIGN KEY (tipo_suelo_id) REFERENCES tipos_suelo (id),
  CONSTRAINT ck_parcelas_area CHECK (area_m2 > 0),
  CONSTRAINT ck_parcelas_tanque CHECK (tanque_capacidad_l > 0 AND tanque_nivel_l >= 0)
) ENGINE=InnoDB;

-- Zona A, B, C... de la parcela, cada una con su válvula, su cultivo (por la
-- etapa) y el sistema de riego instalado
CREATE TABLE sectores (
  id                INT UNSIGNED NOT NULL AUTO_INCREMENT,
  parcela_id        INT UNSIGNED NOT NULL,
  nombre            VARCHAR(40)  NOT NULL,
  orden             TINYINT UNSIGNED NOT NULL DEFAULT 1,
  area_m2           DECIMAL(12,2) NOT NULL,
  cultivo_etapa_id  INT UNSIGNED NOT NULL,
  sistema_riego_id  INT UNSIGNED NOT NULL,
  valvula           VARCHAR(40)  NOT NULL,
  -- Humedad del suelo que dejó el último riego (NULL = nunca se ha regado),
  -- cuándo se midió y cuántos puntos baja por día (lo que consume el cultivo)
  humedad_pct       DECIMAL(5,2) NULL,
  humedad_en        DATETIME     NULL,
  perdida_pct_dia   DECIMAL(5,2) NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sectores_nombre (parcela_id, nombre),
  CONSTRAINT fk_sectores_parcela FOREIGN KEY (parcela_id)       REFERENCES parcelas (id) ON DELETE CASCADE,
  CONSTRAINT fk_sectores_etapa   FOREIGN KEY (cultivo_etapa_id) REFERENCES cultivo_etapas (id),
  CONSTRAINT fk_sectores_sistema FOREIGN KEY (sistema_riego_id) REFERENCES sistemas_riego (id),
  CONSTRAINT ck_sectores_area CHECK (area_m2 > 0)
) ENGINE=InnoDB;

-- -----------------------------------------------------------------------------
--  5. Simulaciones, lecturas, alertas e informes (F9 a F18)
-- -----------------------------------------------------------------------------

CREATE TABLE simulaciones (
  id                   INT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id           INT UNSIGNED NOT NULL,
  sector_id            INT UNSIGNED NOT NULL,
  clima_id             INT UNSIGNED NOT NULL,
  sistema_riego_id     INT UNSIGNED NOT NULL,        -- puede ser distinto al instalado en el sector (para probar)
  microcontrolador_id  INT UNSIGNED NOT NULL,
  reserva_tanque_l     DECIMAL(12,2) NOT NULL,
  hora_inicio          DATETIME      NOT NULL,
  estado               ENUM('PENDIENTE','CALCULADA','EN_CURSO','PAUSADA','TERMINADA','AGUA_AGOTADA','DETENIDA')
                       NOT NULL DEFAULT 'PENDIENTE',
  minuto_actual        INT UNSIGNED  NOT NULL DEFAULT 0, -- hasta dónde va la reproducción
  -- Foto del cálculo (F10). Se llena al calcular y no cambia después.
  eto_mm               DECIMAL(7,3)  NULL,
  kc                   DECIMAL(4,2)  NULL,
  etc_mm               DECIMAL(7,3)  NULL,
  lluvia_efectiva_mm   DECIMAL(7,3)  NULL,
  riego_neto_mm        DECIMAL(7,3)  NULL,
  riego_bruto_mm       DECIMAL(7,3)  NULL,
  litros_necesarios    DECIMAL(14,2) NULL,
  caudal_total_lh      DECIMAL(14,2) NULL,
  duracion_min         DECIMAL(10,2) NULL,
  minuto_fin           INT UNSIGNED  NULL,           -- minuto en que acaba (fin del riego o tanque vacío)
  humedad_inicial_pct  DECIMAL(5,2)  NULL,           -- humedad real del suelo al empezar
  deficit_pct          DECIMAL(6,2)  NULL,           -- parte del riego del día que le faltaba al suelo
  tanque_capacidad_l   DECIMAL(12,2) NULL,           -- capacidad del tanque de la parcela al calcular
  umbral_tanque_pct    DECIMAL(5,2)  NULL,
  lluvia_efectiva_pct  DECIMAL(5,2)  NULL,
  metodo_eto           VARCHAR(20)   NULL,
  creado_en            DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  calculada_en         DATETIME      NULL,
  finalizada_en        DATETIME      NULL,
  PRIMARY KEY (id),
  KEY ix_sim_usuario (usuario_id, creado_en),
  KEY ix_sim_sector (sector_id, creado_en),
  CONSTRAINT fk_sim_usuario FOREIGN KEY (usuario_id)          REFERENCES usuarios (id) ON DELETE CASCADE,
  CONSTRAINT fk_sim_sector  FOREIGN KEY (sector_id)           REFERENCES sectores (id) ON DELETE CASCADE,
  CONSTRAINT fk_sim_clima   FOREIGN KEY (clima_id)            REFERENCES climas (id),
  CONSTRAINT fk_sim_sistema FOREIGN KEY (sistema_riego_id)    REFERENCES sistemas_riego (id),
  CONSTRAINT fk_sim_micro   FOREIGN KEY (microcontrolador_id) REFERENCES microcontroladores (id),
  CONSTRAINT ck_sim_reserva CHECK (reserva_tanque_l > 0)
) ENGINE=InnoDB;

-- Un paso de la simulación = lo que leyeron los sensores en ese minuto.
-- Si la placa no tiene un sensor, esa columna queda NULL.
CREATE TABLE lecturas (
  id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  simulacion_id      INT UNSIGNED    NOT NULL,
  minuto             INT UNSIGNED    NOT NULL,
  litros_usados      DECIMAL(14,2)   NOT NULL,
  nivel_tanque_l     DECIMAL(14,2)   NULL,
  humedad_suelo_pct  DECIMAL(5,2)    NULL,
  temperatura_c      DECIMAL(4,1)    NULL,
  caudal_lmin        DECIMAL(10,2)   NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_lecturas_minuto (simulacion_id, minuto),
  CONSTRAINT fk_lecturas_sim FOREIGN KEY (simulacion_id) REFERENCES simulaciones (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE alertas (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  simulacion_id  INT UNSIGNED NOT NULL,
  tipo           ENUM('RIEGO_TERMINADO','AGUA_AGOTADA','TANQUE_BAJO') NOT NULL,
  minuto         INT UNSIGNED NOT NULL,
  mensaje        VARCHAR(255) NOT NULL,
  creada_en      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  leida_en       DATETIME     NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_alerta_tipo (simulacion_id, tipo),   -- cada tipo sale una sola vez por simulación
  KEY ix_alertas_leida (leida_en),
  CONSTRAINT fk_alertas_sim FOREIGN KEY (simulacion_id) REFERENCES simulaciones (id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Historial de informes generados (el archivo se arma de nuevo al descargar)
CREATE TABLE informes (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  simulacion_id  INT UNSIGNED NOT NULL,
  formato        ENUM('PDF','WORD') NOT NULL,
  secciones      VARCHAR(100) NOT NULL,             -- graficas,lecturas,alertas
  generado_por   INT UNSIGNED NULL,
  generado_en    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  CONSTRAINT fk_informes_sim     FOREIGN KEY (simulacion_id) REFERENCES simulaciones (id) ON DELETE CASCADE,
  CONSTRAINT fk_informes_usuario FOREIGN KEY (generado_por)  REFERENCES usuarios (id) ON DELETE SET NULL
) ENGINE=InnoDB;


-- =============================================================================
--  DATOS INICIALES
-- =============================================================================

INSERT INTO permisos (codigo, nombre, grupo, descripcion) VALUES
 ('simulaciones.usar',   'Simular riegos',               'Simulación',  'Crear, calcular y reproducir sus propias simulaciones'),
 ('parcelas.gestionar',  'Gestionar parcelas',           'Simulación',  'Crear, editar y eliminar sus parcelas y sectores'),
 ('informes.generar',    'Generar informes',             'Simulación',  'Descargar el informe de riego en PDF y Word'),
 ('bibliotecas.propias', 'Bibliotecas propias',          'Bibliotecas', 'Crear climas, cultivos y sistemas de riego propios'),
 ('bibliotecas.sistema', 'Editar bibliotecas del sistema','Bibliotecas','Editar los climas, cultivos, sistemas y placas que ven todos'),
 ('datos.ver_todos',     'Ver datos de todos',           'Consulta',    'Ver las parcelas y simulaciones de todos los usuarios (sin editarlas)'),
 ('usuarios.gestionar',  'Gestionar usuarios',           'Administración','Activar, desactivar y cambiar el rol de los usuarios'),
 ('roles.gestionar',     'Gestionar roles',              'Administración','Crear roles y marcar sus permisos'),
 ('parametros.gestionar','Gestionar parámetros',         'Administración','Cambiar los parámetros del cálculo y de las alertas'),
 ('bitacora.ver',        'Ver bitácora',                 'Administración','Consultar los ingresos y las acciones de los usuarios');

INSERT INTO roles (id, nombre, descripcion, por_defecto) VALUES
 (1, 'Administrador',         'Ve y configura todo el sistema', 0),
 (2, 'Docente',               'Simula y revisa las simulaciones de todos sus estudiantes', 0),
 (3, 'Estudiante/Agricultor', 'Simula el riego de sus propias parcelas', 1);

INSERT INTO rol_permisos (rol_id, permiso_codigo)
SELECT 1, codigo FROM permisos;
INSERT INTO rol_permisos (rol_id, permiso_codigo) VALUES
 (2,'simulaciones.usar'),(2,'parcelas.gestionar'),(2,'informes.generar'),(2,'bibliotecas.propias'),(2,'datos.ver_todos'),
 (3,'simulaciones.usar'),(3,'parcelas.gestionar'),(3,'informes.generar'),(3,'bibliotecas.propias');

-- Administrador inicial. Correo: admin@agroalert.local  Clave: AgroAlert2026
-- (cámbiela en "Mi cuenta" apenas entre)
INSERT INTO usuarios (id, nombre, correo, clave_hash, rol_id) VALUES
 (1, 'Administrador AgroAlert', 'admin@agroalert.local',
  '$2b$12$nFAfahfcf.4YTiPyFFNjIeQFD8fD5h2aAvYtsZx821jxF7LYpsaoe', 1);

INSERT INTO parametros (clave, valor, tipo, nombre, descripcion, minimo, maximo, opciones) VALUES
 ('umbral_tanque_bajo_pct','20','decimal','Umbral de tanque bajo (%)','Cuando el tanque baja de este porcentaje sale el aviso preventivo',1,90,NULL),
 ('lluvia_efectiva_pct','80','decimal','Lluvia efectiva (%)','Parte de la lluvia diaria que de verdad aprovecha el cultivo',0,100,NULL),
 ('velocidades_simulacion','1,10,60','texto','Velocidades de la simulación','Velocidades que se pueden escoger al reproducir el riego (separadas por coma)',NULL,NULL,NULL),
 ('metodo_eto','penman','lista','Método de la ETo','Fórmula para la evapotranspiración de referencia',NULL,NULL,'penman,hargreaves'),
 ('latitud_grados','3.45','decimal','Latitud (grados)','Latitud de la zona; positiva al norte. Cali = 3.45',-66,66,NULL),
 ('altitud_m','1000','decimal','Altitud (m s. n. m.)','Altitud de la zona, para la presión atmosférica de la ETo',0,5000,NULL),
 ('viento_m_s','2','decimal','Viento a 2 m (m/s)','Velocidad media del viento; 2 m/s es el valor por defecto de la FAO',0.5,10,NULL),
 ('humedad_inicial_pct','35','decimal','Humedad base del suelo (%)','Humedad de un sector que nunca se ha regado; tras un día sin riego el suelo vuelve a ella',5,90,NULL),
 ('registro_abierto','1','booleano','Registro abierto','Si está activo, cualquiera puede crear su cuenta',NULL,NULL,NULL),
 ('sesion_horas','8','entero','Duración de la sesión (h)','Horas que dura la sesión antes de pedir ingresar de nuevo',1,72,NULL),
 ('token_minutos','30','entero','Vigencia del enlace de recuperación (min)','Minutos que sirve el enlace para restablecer la contraseña',5,240,NULL);

INSERT INTO tipos_suelo (id, nombre, descripcion) VALUES
 (1,'Arenoso','Drena rápido y retiene poca agua'),
 (2,'Franco arenoso','Buen drenaje, retención media-baja'),
 (3,'Franco','Equilibrado; el más común para cultivos'),
 (4,'Franco arcilloso','Retiene bien el agua, drena lento'),
 (5,'Arcilloso','Retiene mucha agua; se encharca con facilidad');

-- Kc tomados de FAO-56 (Allen et al., 1998, cuadro 12); la etapa de desarrollo
-- usa el promedio entre la inicial y la de mediados.
INSERT INTO cultivos (id, nombre, humedad_ideal_pct, descripcion) VALUES
 (1,'Tomate',70,'Hortaliza de fruto'),
 (2,'Maíz',65,'Cereal'),
 (3,'Fríjol',65,'Leguminosa'),
 (4,'Café',70,'Perenne, sin cobertura'),
 (5,'Lechuga',75,'Hortaliza de hoja'),
 (6,'Papa',70,'Tubérculo'),
 (7,'Plátano',75,'Primer año'),
 (8,'Arroz',85,'Cultivo inundado'),
 (9,'Caña de azúcar',70,'Planta'),
 (10,'Fresa',70,'Fruta de ciclo corto');

INSERT INTO cultivo_etapas (cultivo_id, orden, nombre, kc, dias) VALUES
 (1,1,'Inicial',0.60,30),(1,2,'Desarrollo',0.88,40),(1,3,'Mediados',1.15,40),(1,4,'Final',0.80,25),
 (2,1,'Inicial',0.30,25),(2,2,'Desarrollo',0.75,40),(2,3,'Mediados',1.20,45),(2,4,'Final',0.60,30),
 (3,1,'Inicial',0.40,20),(3,2,'Desarrollo',0.78,30),(3,3,'Mediados',1.15,40),(3,4,'Final',0.35,20),
 (4,1,'Inicial',0.90,60),(4,2,'Desarrollo',0.93,90),(4,3,'Mediados',0.95,120),(4,4,'Final',0.95,95),
 (5,1,'Inicial',0.70,20),(5,2,'Desarrollo',0.85,30),(5,3,'Mediados',1.00,15),(5,4,'Final',0.95,10),
 (6,1,'Inicial',0.50,25),(6,2,'Desarrollo',0.83,30),(6,3,'Mediados',1.15,45),(6,4,'Final',0.75,30),
 (7,1,'Inicial',0.50,120),(7,2,'Desarrollo',0.80,90),(7,3,'Mediados',1.10,120),(7,4,'Final',1.00,60),
 (8,1,'Inicial',1.05,30),(8,2,'Desarrollo',1.13,30),(8,3,'Mediados',1.20,60),(8,4,'Final',0.90,30),
 (9,1,'Inicial',0.40,35),(9,2,'Desarrollo',0.83,60),(9,3,'Mediados',1.25,190),(9,4,'Final',0.75,120),
 (10,1,'Inicial',0.40,20),(10,2,'Desarrollo',0.63,30),(10,3,'Mediados',0.85,40),(10,4,'Final',0.75,30);

INSERT INTO climas (nombre, temp_max_c, temp_min_c, humedad_relativa_pct, lluvia_mm, horas_sol, descripcion) VALUES
 ('Cálido seco', 34,22,45, 0,10,'Zonas bajas, verano'),
 ('Templado',    26,15,65, 2, 7,'Clima medio'),
 ('Frío',        18, 8,75, 3, 5,'Zonas altas'),
 ('Lluvioso',    28,21,88,12, 4,'Temporada de lluvias'),
 ('Valle del Cauca', 30,19,70, 3, 6,'Promedio de Cali');

-- caudal por m² = caudal del emisor × emisores por m²
INSERT INTO sistemas_riego (nombre, tipo, eficiencia_pct, caudal_emisor_lh, emisores_m2, descripcion) VALUES
 ('Goteo',          'goteo',          90,    2.00, 4.00000,'Gotero de 2 L/h, 4 por m²'),
 ('Microaspersión', 'microaspersion', 85,   35.00, 0.25000,'Microaspersor de 35 L/h cada 4 m²'),
 ('Pívot central',  'pivot',          80,  500.00, 0.01000,'Boquilla de 500 L/h cada 100 m²'),
 ('Aspersión',      'aspersion',      75, 1200.00, 0.00694,'Aspersor de 1.200 L/h en marco de 12 × 12 m'),
 ('Gravedad por surcos','gravedad',   60, 1800.00, 0.03333,'Un surco de 1.800 L/h cada 30 m²');

INSERT INTO microcontroladores (id, nombre, chip, voltaje_v, pines_analogicos, pines_digitales, frecuencia_lectura_s, descripcion) VALUES
 (1,'Arduino Uno','ATmega328P',5.0,6,14,1,'La placa más usada para aprender'),
 (2,'ESP32 DevKit','ESP32',3.3,18,34,1,'Trae WiFi y Bluetooth'),
 (3,'Raspberry Pi Pico','RP2040',3.3,3,26,1,'Económica y rápida; se programa en MicroPython');

INSERT INTO sensores (id, codigo, nombre, modelo, unidad, senal) VALUES
 (1,'humedad_suelo','Humedad del suelo','Capacitivo v1.2','%','analogica'),
 (2,'temperatura','Temperatura','DS18B20','°C','digital'),
 (3,'caudal','Caudal','YF-S201','L/min','digital'),
 (4,'nivel_tanque','Nivel del tanque','HC-SR04 (ultrasonido)','L','digital');

INSERT INTO microcontrolador_sensores (microcontrolador_id, sensor_id, pin) VALUES
 (1,1,'A0'),(1,2,'D4'),(1,3,'D2 (interrupción)'),(1,4,'D7 Trig / D8 Echo'),
 (2,1,'GPIO34'),(2,2,'GPIO4'),(2,3,'GPIO27'),(2,4,'GPIO5 Trig / GPIO18 Echo'),
 (3,1,'GP26 (ADC0)'),(3,2,'GP15'),(3,3,'GP14'),(3,4,'GP16 Trig / GP17 Echo');
