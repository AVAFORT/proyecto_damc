import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';

const q = (s, p) => pool.query(s, p);
await q(`INSERT INTO usuarios(nombre,usuario,password_hash,rol) VALUES('Administrador','admin',$1,'admin') ON CONFLICT (usuario) DO NOTHING`,
  [await bcrypt.hash(process.env.ADMIN_PASSWORD || 'Admin2026!', 10)]);
await q(`INSERT INTO areas(nombre) VALUES('DAMC') ON CONFLICT DO NOTHING`);
await q(`INSERT INTO departamentos(area_id,nombre) SELECT id,'CENTRO DE COMPUTO' FROM areas WHERE nombre='DAMC' ON CONFLICT DO NOTHING`);
for (const u of ['JEFATURA DEL CENTRO DE COMPUTO', 'SALA DE COMPUTO 1', 'SALA DE COMPUTO 2', 'CUBICULO 2 DE COMPUTO', 'AREA DE VIDEOCONFERENCIA'])
  await q(`INSERT INTO ubicaciones(nombre) VALUES($1) ON CONFLICT DO NOTHING`, [u]);

// Ejemplos tomados del PDF (para probar). La carga completa de los 693 renglones va después.
const ej = [
  ['200903523', 1, 1, 'BAFLES', 'AUTEC / AB80A / SIN SERIE', 'BAFLES ACTIVOS', 'JEFATURA DEL CENTRO DE COMPUTO'],
  ['200903524', 1, 1, 'BAFLES', 'FUSSION / SIN MODELO / SIN SERIE', 'BAFLES ACTIVOS', 'SALA DE COMPUTO 2'],
  ['200903537', 1, 3, 'C.P.U. PARA COMPUTADORA DE ESCRITORIO', 'HEWLETT PACKARD / P6000 / MXX92609C3', 'PROCESADOR INTEL PENTIUM DUAL CORE, 2GB RAM, DISCO DURO 320 GB', 'JEFATURA DEL CENTRO DE COMPUTO'],
];
for (const [no, pn, pt, bien, mms, car, ubi] of ej)
  await q(`INSERT INTO bienes(no_inventario,pieza_num,pieza_total,folio_resguardo,ures,bien,marca_modelo_serie,caracteristicas,departamento_id,ubicacion_id,responsable)
    SELECT $1,$2,$3,11305,'41010A-JEFATURA DE COMPUTO DAMC',$4,$5,$6,(SELECT id FROM departamentos LIMIT 1),(SELECT id FROM ubicaciones WHERE nombre=$7),'JUAREZ MAGAÑA EFREN'
    ON CONFLICT (no_inventario, pieza_num) DO NOTHING`, [no, pn, pt, bien, mms, car, ubi]);
console.log('Listo. Usuario: admin');
await pool.end();
