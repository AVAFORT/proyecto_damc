-- Crear la base:  psql -U elias -h localhost -c "CREATE DATABASE inventario_ujat;"
-- Cargar esquema: psql -U elias -h localhost -d inventario_ujat -f database/schema.sql
CREATE TABLE IF NOT EXISTS usuarios (
  id SERIAL PRIMARY KEY,
  nombre TEXT NOT NULL,
  usuario TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('admin','encargado')),
  activo BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS areas (id SERIAL PRIMARY KEY, nombre TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS departamentos (
  id SERIAL PRIMARY KEY,
  area_id INT NOT NULL REFERENCES areas(id),
  nombre TEXT NOT NULL,
  UNIQUE (area_id, nombre)
);
CREATE TABLE IF NOT EXISTS ubicaciones (id SERIAL PRIMARY KEY, nombre TEXT UNIQUE NOT NULL);

CREATE TABLE IF NOT EXISTS bienes (
  id SERIAL PRIMARY KEY,
  no_inventario VARCHAR(30) NOT NULL,
  pieza_num SMALLINT NOT NULL,            -- 1/1 = bien separado, 1/3 = parte de un conjunto
  pieza_total SMALLINT NOT NULL,
  folio_resguardo INTEGER NOT NULL,
  ures TEXT NOT NULL,
  bien TEXT NOT NULL,
  marca_modelo_serie TEXT NOT NULL,
  caracteristicas TEXT NOT NULL,
  departamento_id INT NOT NULL REFERENCES departamentos(id),
  ubicacion_id INT NOT NULL REFERENCES ubicaciones(id),
  responsable TEXT NOT NULL,
  foto TEXT,
  status TEXT NOT NULL DEFAULT 'activo' CHECK (status IN ('activo','baja')),
  creado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT bienes_pieza_total_check CHECK (pieza_total >= 1),
  CONSTRAINT bienes_pieza_num_check CHECK (pieza_num BETWEEN 1 AND pieza_total),
  CONSTRAINT bienes_no_inventario_pieza_key UNIQUE (no_inventario, pieza_num)
);
CREATE INDEX IF NOT EXISTS idx_bienes_depto ON bienes(departamento_id);
CREATE INDEX IF NOT EXISTS idx_bienes_folio ON bienes(folio_resguardo);

CREATE TABLE IF NOT EXISTS levantamientos (
  folio SERIAL PRIMARY KEY,
  area_id INT NOT NULL REFERENCES areas(id),
  departamento_id INT NOT NULL REFERENCES departamentos(id),
  fecha TIMESTAMPTZ NOT NULL DEFAULT now(),
  usuario_id INT NOT NULL REFERENCES usuarios(id),
  status TEXT NOT NULL DEFAULT 'abierto' CHECK (status IN ('abierto','cerrado'))
);
CREATE TABLE IF NOT EXISTS levantamiento_detalle (
  folio INT NOT NULL REFERENCES levantamientos(folio) ON DELETE CASCADE,
  bien_id INT NOT NULL REFERENCES bienes(id) ON DELETE CASCADE,
  ubicacion_id INT NOT NULL REFERENCES ubicaciones(id),
  escaneado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (folio, bien_id)
);
CREATE TABLE IF NOT EXISTS bitacora (
  id SERIAL PRIMARY KEY,
  usuario_id INT REFERENCES usuarios(id),
  bien_id INT REFERENCES bienes(id) ON DELETE SET NULL,
  accion TEXT NOT NULL,
  detalle JSONB,
  fecha TIMESTAMPTZ NOT NULL DEFAULT now()
);
