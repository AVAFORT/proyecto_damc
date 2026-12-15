import 'dotenv/config';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import multer from 'multer';
import ExcelJS from 'exceljs';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from './db.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const SECRET = process.env.JWT_SECRET || 'cambia-esto';
const up = path.join(dir, '../uploads');
fs.mkdirSync(up, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: up,
    filename: (q, f, cb) => cb(null, `${Date.now()}-${Math.round(Math.random() * 1e6)}${path.extname(f.originalname) || '.jpg'}`),
  }),
  limits: { fileSize: 10e6 },
});

const app = express();
app.use(express.json());
app.use('/uploads', express.static(up));

const CAMPOS = ['no_inventario', 'pieza_num', 'pieza_total', 'folio_resguardo', 'ures', 'bien', 'marca_modelo_serie', 'caracteristicas', 'departamento_id', 'ubicacion_id', 'responsable'];
const SEL = `SELECT b.*, d.nombre departamento, u.nombre ubicacion FROM bienes b
  JOIN departamentos d ON d.id=b.departamento_id JOIN ubicaciones u ON u.id=b.ubicacion_id`;

const auth = (req, res, next) => {
  try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET); next(); }
  catch { res.status(401).json({ error: 'Sesión inválida' }); }
};
const soloAdmin = (req, res, next) => (req.user.rol === 'admin' ? next() : res.status(403).json({ error: 'Solo el administrador puede hacer esto' }));
const wrap = (f) => (req, res) => f(req, res).catch((e) => {
  console.error(e);
  const msg = { 23505: 'Ya existe un registro con ese dato', 23514: 'Pieza inválida: el número de pieza debe estar entre 1 y el total de piezas (mínimo 1)' }[e.code] || e.message;
  res.status(500).json({ error: msg });
});
const log = (u, b, accion, detalle) => pool.query('INSERT INTO bitacora(usuario_id,bien_id,accion,detalle) VALUES($1,$2,$3,$4)', [u, b, accion, detalle]);

async function xlsx(res, nombre, rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Datos');
  const cols = rows.length ? Object.keys(rows[0]) : ['sin_datos'];
  ws.columns = cols.map((c) => ({ header: c, key: c, width: 24 }));
  ws.addRows(rows);
  ws.getRow(1).font = { bold: true };
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename=${nombre}.xlsx`);
  await wb.xlsx.write(res);
  res.end();
}

// ---------- Sesión ----------
app.post('/api/login', wrap(async (req, res) => {
  const { usuario, password } = req.body;
  const { rows: [u] } = await pool.query('SELECT * FROM usuarios WHERE usuario=$1 AND activo', [usuario]);
  if (!u || !(await bcrypt.compare(password || '', u.password_hash))) return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  res.json({ token: jwt.sign({ id: u.id, rol: u.rol, nombre: u.nombre }, SECRET, { expiresIn: '12h' }), nombre: u.nombre, rol: u.rol });
}));

app.get('/api/catalogos', auth, wrap(async (req, res) => {
  const d = await pool.query('SELECT d.id, d.nombre, a.nombre area FROM departamentos d JOIN areas a ON a.id=d.area_id ORDER BY 2');
  const u = await pool.query('SELECT id, nombre FROM ubicaciones ORDER BY 2');
  res.json({ departamentos: d.rows, ubicaciones: u.rows });
}));

// Folios de resguardo y URES ya capturados (para las listas desplegables del formulario)
app.get('/api/resguardos', auth, wrap(async (req, res) => {
  const { rows } = await pool.query(`SELECT folio_resguardo AS folio, ures, count(*)::int n FROM bienes GROUP BY 1, 2 ORDER BY n DESC, folio_resguardo DESC`);
  res.json(rows);
}));

app.get('/api/panel', auth, wrap(async (req, res) => {
  const { rows: [r] } = await pool.query(`SELECT count(*)::int total, count(*) FILTER (WHERE status='activo')::int activos,
    count(*) FILTER (WHERE status='baja')::int bajas, (SELECT count(*)::int FROM levantamientos WHERE status='abierto') abiertos FROM bienes`);
  res.json(r);
}));

// ---------- Bienes ----------
app.get('/api/bienes', auth, wrap(async (req, res) => {
  const q = `%${req.query.q || ''}%`;
  const { rows } = await pool.query(`${SEL} WHERE b.no_inventario ILIKE $1 OR b.bien ILIKE $1 OR b.responsable ILIKE $1 ORDER BY b.no_inventario LIMIT 200`, [q]);
  res.json(rows);
}));
app.get('/api/bienes/:no', auth, wrap(async (req, res) => {
  const { rows: [b] } = await pool.query(`${SEL} WHERE b.no_inventario=$1 ORDER BY b.pieza_num LIMIT 1`, [req.params.no]);
  b ? res.json(b) : res.status(404).json({ error: `No existe el bien ${req.params.no}` });
}));

app.post('/api/bienes', auth, upload.single('foto'), wrap(async (req, res) => {
  const b = req.body;
  const falta = CAMPOS.filter((c) => !String(b[c] ?? '').trim());
  if (!req.file) falta.push('foto');
  if (falta.length) return res.status(400).json({ error: 'Faltan campos: ' + falta.join(', ') });
  const { rows: [n] } = await pool.query(
    `INSERT INTO bienes(${CAMPOS.join(',')},foto) VALUES(${CAMPOS.map((_, i) => '$' + (i + 1)).join(',')},$${CAMPOS.length + 1}) RETURNING id`,
    [...CAMPOS.map((c) => b[c]), '/uploads/' + req.file.filename]);
  await log(req.user.id, n.id, 'alta', { no: b.no_inventario });
  res.json(n);
}));

app.put('/api/bienes/:id', auth, upload.single('foto'), wrap(async (req, res) => {
  const b = req.body;
  const falta = CAMPOS.filter((c) => !String(b[c] ?? '').trim());
  if (falta.length) return res.status(400).json({ error: 'Faltan campos: ' + falta.join(', ') });
  const { rows: [old] } = await pool.query('SELECT * FROM bienes WHERE id=$1', [req.params.id]);
  if (!old) return res.status(404).json({ error: 'No existe el bien' });
  const foto = req.file ? '/uploads/' + req.file.filename : old.foto;
  await pool.query(`UPDATE bienes SET ${CAMPOS.map((c, i) => `${c}=$${i + 1}`).join(',')}, foto=$${CAMPOS.length + 1}, actualizado_en=now() WHERE id=$${CAMPOS.length + 2}`,
    [...CAMPOS.map((c) => b[c]), foto, old.id]);
  const cambios = Object.fromEntries(CAMPOS.filter((c) => String(old[c]) !== String(b[c])).map((c) => [c, { antes: old[c], despues: b[c] }]));
  if (req.file) cambios.foto = { antes: old.foto, despues: foto };
  await log(req.user.id, old.id, 'modificación', { no: old.no_inventario, cambios });
  res.json({ ok: true });
}));

app.patch('/api/bienes/:id/status', auth, wrap(async (req, res) => {
  const { status } = req.body;
  if (!['activo', 'baja'].includes(status)) return res.status(400).json({ error: 'Status inválido' });
  await pool.query('UPDATE bienes SET status=$1, actualizado_en=now() WHERE id=$2', [status, req.params.id]);
  await log(req.user.id, +req.params.id, 'cambio de status', { status });
  res.json({ ok: true });
}));

app.delete('/api/bienes/:id', auth, soloAdmin, wrap(async (req, res) => {
  const { rows: [b] } = await pool.query('SELECT no_inventario, status FROM bienes WHERE id=$1', [req.params.id]);
  if (!b) return res.status(404).json({ error: 'No existe el bien' });
  if (b.status !== 'baja') return res.status(400).json({ error: 'Solo se eliminan bienes dados de baja' });
  await log(req.user.id, null, 'eliminación definitiva', { no: b.no_inventario });
  await pool.query('DELETE FROM bienes WHERE id=$1', [req.params.id]);
  res.json({ ok: true });
}));

// ---------- Levantamientos ----------
app.post('/api/levantamientos', auth, wrap(async (req, res) => {
  if (!+req.body.departamento_id) return res.status(400).json({ error: 'Elige un departamento' });
  const { rows: [d] } = await pool.query('SELECT area_id FROM departamentos WHERE id=$1', [req.body.departamento_id]);
  if (!d) return res.status(400).json({ error: 'Elige un departamento' });
  const { rows: [l] } = await pool.query('INSERT INTO levantamientos(area_id,departamento_id,usuario_id) VALUES($1,$2,$3) RETURNING folio', [d.area_id, req.body.departamento_id, req.user.id]);
  res.json(l);
}));

app.get('/api/levantamientos', auth, wrap(async (req, res) => {
  const { rows } = await pool.query(`SELECT l.folio, l.fecha, l.status, a.nombre area, d.nombre departamento, u.nombre usuario,
    (SELECT count(*) FROM bienes b WHERE b.departamento_id=l.departamento_id AND b.status='activo')::int esperados,
    (SELECT count(*) FROM levantamiento_detalle x WHERE x.folio=l.folio)::int encontrados
    FROM levantamientos l JOIN areas a ON a.id=l.area_id JOIN departamentos d ON d.id=l.departamento_id JOIN usuarios u ON u.id=l.usuario_id
    ORDER BY l.folio DESC`);
  res.json(rows);
}));

app.patch('/api/levantamientos/:folio/cerrar', auth, wrap(async (req, res) => {
  await pool.query(`UPDATE levantamientos SET status='cerrado' WHERE folio=$1`, [req.params.folio]);
  res.json({ ok: true });
}));

// Confirma un escaneo; si la ubicación cambió, la actualiza y deja bitácora. La foto es opcional.
app.post('/api/levantamientos/:folio/escaneo', auth, upload.single('foto'), wrap(async (req, res) => {
  const { rows: [l] } = await pool.query('SELECT status FROM levantamientos WHERE folio=$1', [req.params.folio]);
  if (!l || l.status !== 'abierto') return res.status(400).json({ error: 'El levantamiento no está abierto' });
  // Un mismo No. de inventario puede tener varias piezas: se registran todas juntas
  const { rows: piezas } = await pool.query('SELECT * FROM bienes WHERE no_inventario=$1 ORDER BY pieza_num', [req.body.no_inventario]);
  if (!piezas.length) return res.status(404).json({ error: 'No existe ese bien' });
  for (const b of piezas) {
    const ub = +req.body.ubicacion_id || b.ubicacion_id;
    const foto = req.file ? '/uploads/' + req.file.filename : b.foto;
    if (ub !== b.ubicacion_id || req.file) {
      await pool.query('UPDATE bienes SET ubicacion_id=$1, foto=$2, actualizado_en=now() WHERE id=$3', [ub, foto, b.id]);
      await log(req.user.id, b.id, 'cambio de ubicación (escaneo)', { no: b.no_inventario, pieza: b.pieza_num, antes: b.ubicacion_id, despues: ub, folio: +req.params.folio });
    }
    await pool.query(`INSERT INTO levantamiento_detalle(folio,bien_id,ubicacion_id) VALUES($1,$2,$3)
      ON CONFLICT (folio,bien_id) DO UPDATE SET ubicacion_id=$3, escaneado_en=now()`, [req.params.folio, b.id, ub]);
  }
  res.json({ ok: true, piezas: piezas.length });
}));

const FALTANTES = `SELECT $1::int AS folio, b.no_inventario, b.pieza_num||'/'||b.pieza_total AS pieza, b.bien, b.responsable,
  a.nombre AS area, u.nombre AS ubicacion_fisica
  FROM bienes b JOIN departamentos d ON d.id=b.departamento_id JOIN areas a ON a.id=d.area_id JOIN ubicaciones u ON u.id=b.ubicacion_id
  WHERE b.status='activo' AND b.departamento_id=(SELECT departamento_id FROM levantamientos WHERE folio=$1)
  AND NOT EXISTS (SELECT 1 FROM levantamiento_detalle x WHERE x.folio=$1 AND x.bien_id=b.id) ORDER BY b.no_inventario`;
app.get('/api/levantamientos/:folio/faltantes.xlsx', auth, wrap(async (req, res) => {
  const { rows } = await pool.query(FALTANTES, [req.params.folio]);
  await xlsx(res, `faltantes_folio_${req.params.folio}`, rows);
}));

// ---------- Reportes y bitácora ----------
app.get('/api/reportes/bienes.xlsx', auth, wrap(async (req, res) => {
  const { rows } = await pool.query(`SELECT b.no_inventario, b.pieza_num||'/'||b.pieza_total AS pieza, b.folio_resguardo, b.ures, b.bien, b.marca_modelo_serie, b.caracteristicas,
    d.nombre AS departamento, u.nombre AS ubicacion_fisica, b.responsable, b.status
    FROM bienes b JOIN departamentos d ON d.id=b.departamento_id JOIN ubicaciones u ON u.id=b.ubicacion_id ORDER BY b.no_inventario`);
  await xlsx(res, 'bienes', rows);
}));
app.get('/api/reportes/bajas.xlsx', auth, wrap(async (req, res) => {
  const { rows } = await pool.query(`SELECT b.no_inventario, b.bien, b.marca_modelo_serie, u.nombre AS ubicacion_fisica, b.responsable
    FROM bienes b JOIN ubicaciones u ON u.id=b.ubicacion_id WHERE b.status='baja' ORDER BY b.no_inventario`);
  await xlsx(res, 'bajas', rows);
}));
app.get('/api/bitacora', auth, soloAdmin, wrap(async (req, res) => {
  const { rows } = await pool.query(`SELECT t.fecha, u.nombre usuario, t.accion, t.detalle FROM bitacora t LEFT JOIN usuarios u ON u.id=t.usuario_id ORDER BY t.id DESC LIMIT 300`);
  res.json(rows);
}));

// ---------- Frontend ----------
const dist = path.join(dir, '../client/dist');
app.use(express.static(dist));
app.get('*', (q, r) => r.sendFile(path.join(dist, 'index.html')));

const PORT = +process.env.PORT || 3000;
if (process.env.CERT_KEY && process.env.CERT_CRT) {
  https.createServer({ key: fs.readFileSync(process.env.CERT_KEY), cert: fs.readFileSync(process.env.CERT_CRT) }, app)
    .listen(PORT, '0.0.0.0', () => console.log(`https://localhost:${PORT}`));
} else app.listen(PORT, '0.0.0.0', () => console.log(`http://localhost:${PORT}  (sin HTTPS la cámara solo funciona en localhost)`));
