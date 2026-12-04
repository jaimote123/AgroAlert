-- =============================================================================
--  AgroAlert - Actualización: el campo guarda su estado entre simulaciones
-- -----------------------------------------------------------------------------
--  Solo para una base creada ANTES de este cambio. (El backend hace lo mismo
--  solo al arrancar; este archivo es por si prefiere hacerlo a mano en
--  phpMyAdmin → SQL.) Una base nueva, importada de agroalert.sql, no lo necesita.
--
--  * parcelas:     el tanque (capacidad y agua que tiene ahora)
--  * sectores:     la humedad del suelo que dejó el último riego
--  * simulaciones: con qué humedad y qué tanque se calculó
-- =============================================================================
USE agroalert;

ALTER TABLE parcelas
  ADD COLUMN tanque_capacidad_l DECIMAL(12,2) NOT NULL DEFAULT 1000.00 AFTER ubicacion,
  ADD COLUMN tanque_nivel_l     DECIMAL(12,2) NOT NULL DEFAULT 1000.00 AFTER tanque_capacidad_l;

ALTER TABLE sectores
  ADD COLUMN humedad_pct     DECIMAL(5,2) NULL AFTER valvula,
  ADD COLUMN humedad_en      DATETIME     NULL AFTER humedad_pct,
  ADD COLUMN perdida_pct_dia DECIMAL(5,2) NULL AFTER humedad_en;

ALTER TABLE simulaciones
  ADD COLUMN deficit_pct        DECIMAL(6,2)  NULL AFTER humedad_inicial_pct,
  ADD COLUMN tanque_capacidad_l DECIMAL(12,2) NULL AFTER deficit_pct;

UPDATE parametros
   SET nombre = 'Humedad base del suelo (%)',
       descripcion = 'Humedad de un sector que nunca se ha regado; tras un día sin riego el suelo vuelve a ella'
 WHERE clave = 'humedad_inicial_pct';
