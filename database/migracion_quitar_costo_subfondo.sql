-- Quita las columnas subfondo y costo de bienes (se puede ejecutar más de una vez)
-- psql -U elias -h localhost -d proyecto_damc -f database/migracion_quitar_costo_subfondo.sql
-- OJO: se pierden los valores guardados en esas columnas. Haz respaldo antes (pg_dump).
BEGIN;
ALTER TABLE bienes
  DROP COLUMN IF EXISTS subfondo,
  DROP COLUMN IF EXISTS costo;
COMMIT;
