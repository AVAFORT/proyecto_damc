-- Migración inventario_ujat  (se puede ejecutar más de una vez sin error)
-- psql -U elias -h localhost -d inventario_ujat -f migracion_bienes.sql
BEGIN;

-- 1. Bitácora (ya existe en schema.sql; esto solo la garantiza)
CREATE TABLE IF NOT EXISTS bitacora (
  id SERIAL PRIMARY KEY,
  usuario_id INT REFERENCES usuarios(id),
  bien_id INT REFERENCES bienes(id) ON DELETE SET NULL,
  accion TEXT NOT NULL,
  detalle JSONB,
  fecha TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. no_inventario hasta 30 caracteres (sigue siendo UNIQUE)
ALTER TABLE bienes ALTER COLUMN no_inventario TYPE VARCHAR(30);

-- 3. Quitar el tope de 3 piezas
ALTER TABLE bienes DROP CONSTRAINT IF EXISTS bienes_pieza_total_check;
ALTER TABLE bienes DROP CONSTRAINT IF EXISTS bienes_check;
ALTER TABLE bienes DROP CONSTRAINT IF EXISTS bienes_pieza_num_check;
ALTER TABLE bienes ADD CONSTRAINT bienes_pieza_total_check CHECK (pieza_total >= 1);
ALTER TABLE bienes ADD CONSTRAINT bienes_pieza_num_check   CHECK (pieza_num BETWEEN 1 AND pieza_total);

-- 4. folio_resguardo y ures obligatorios (valores temporales para filas existentes)
ALTER TABLE bienes
  ADD COLUMN IF NOT EXISTS folio_resguardo INTEGER,
  ADD COLUMN IF NOT EXISTS ures TEXT;

UPDATE bienes SET folio_resguardo = 11305 WHERE folio_resguardo IS NULL;
UPDATE bienes SET ures = '41010A-JEFATURA DE COMPUTO DAMC' WHERE ures IS NULL;

ALTER TABLE bienes
  ALTER COLUMN folio_resguardo SET NOT NULL,
  ALTER COLUMN ures SET NOT NULL;

-- 5. Los demás campos clave ya son NOT NULL en schema.sql; esto cubre bases creadas a mano
UPDATE bienes SET bien = 'SIN ESPECIFICAR' WHERE bien IS NULL;
UPDATE bienes SET marca_modelo_serie = 'SIN ESPECIFICAR' WHERE marca_modelo_serie IS NULL;
UPDATE bienes SET caracteristicas = 'SIN ESPECIFICAR' WHERE caracteristicas IS NULL;
UPDATE bienes SET responsable = 'SIN ASIGNAR' WHERE responsable IS NULL;

ALTER TABLE bienes
  ALTER COLUMN bien SET NOT NULL,
  ALTER COLUMN marca_modelo_serie SET NOT NULL,
  ALTER COLUMN caracteristicas SET NOT NULL,
  ALTER COLUMN responsable SET NOT NULL;

-- 6. Índice por folio de resguardo
CREATE INDEX IF NOT EXISTS idx_bienes_folio ON bienes(folio_resguardo);

COMMIT;
