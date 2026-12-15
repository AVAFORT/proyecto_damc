import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import './styles.css';

const tok = () => localStorage.getItem('t');
async function api(u, { method = 'GET', body, form } = {}) {
  const h = { Authorization: 'Bearer ' + tok() };
  let b;
  if (form) b = form; else if (body) { h['Content-Type'] = 'application/json'; b = JSON.stringify(body); }
  const r = await fetch('/api' + u, { method, headers: h, body: b });
  if (r.status === 401) { localStorage.clear(); location.reload(); }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Error del servidor');
  return r;
}
const J = async (u, o) => (await api(u, o)).json();
async function bajar(u, nombre) {
  const blob = await (await api(u)).blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = nombre; a.click();
}
const fmt = (d) => new Date(d).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short' });

function Logo() {
  const [ok, setOk] = useState(true);
  return <div className="logo">{ok ? <img src="/logo.png" alt="UJAT" onError={() => setOk(false)} /> : <span>UJAT</span>}</div>;
}

function Login({ onOk }) {
  const [u, setU] = useState(''); const [p, setP] = useState(''); const [e, setE] = useState('');
  const go = async (ev) => {
    ev.preventDefault();
    const r = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: u, password: p }) });
    const d = await r.json();
    if (!r.ok) return setE(d.error);
    localStorage.setItem('t', d.token); localStorage.setItem('n', d.nombre); localStorage.setItem('r', d.rol);
    onOk();
  };
  return (
    <div className="login">
      <form className="card bisel" onSubmit={go}>
        <Logo />
        <div><h1>Inventario de bienes</h1><p>Jefatura de Cómputo, DAMC</p></div>
        <label>Usuario<input value={u} onChange={(x) => setU(x.target.value)} required autoFocus /></label>
        <label>Contraseña<input type="password" value={p} onChange={(x) => setP(x.target.value)} required /></label>
        {e && <div className="err">{e}</div>}
        <button className="btn">Entrar</button>
      </form>
    </div>
  );
}

function Panel() {
  const [p, setP] = useState();
  useEffect(() => { J('/panel').then(setP); }, []);
  if (!p) return null;
  return (
    <>
      <h2>Panel</h2>
      <div className="grid">
        {[['Bienes registrados', p.total], ['Activos', p.activos], ['Dados de baja', p.bajas], ['Levantamientos abiertos', p.abiertos]].map(([t, n]) => (
          <div className="card bisel" key={t}><div className="num">{n}</div>{t}</div>
        ))}
      </div>
    </>
  );
}

const VACIO = { no_inventario: '', pieza_num: 1, pieza_total: 1, folio_resguardo: '', ures: '', bien: '', marca_modelo_serie: '', caracteristicas: '', departamento_id: '', ubicacion_id: '', responsable: '' };

function Bienes({ cat, admin }) {
  const [q, setQ] = useState(''); const [lista, setLista] = useState([]);
  const [f, setF] = useState(null); const [foto, setFoto] = useState(null); const [err, setErr] = useState('');
  const cargar = () => J('/bienes?q=' + encodeURIComponent(q)).then(setLista);
  const [res, setRes] = useState([]);
  const cargarRes = () => J('/resguardos').then(setRes).catch(() => {});
  useEffect(() => { cargarRes(); }, []);
  useEffect(() => { const t = setTimeout(cargar, 250); return () => clearTimeout(t); }, [q]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  // Al elegir un folio ya existente se rellena su URES; al elegir una URES, el folio más usado de ella
  const setFolio = (e) => { const v = e.target.value; const m = res.find((r) => String(r.folio) === v); setF({ ...f, folio_resguardo: v, ures: m && !f.ures ? m.ures : f.ures }); };
  const setUres = (e) => { const v = e.target.value; const m = res.find((r) => r.ures === v); setF({ ...f, ures: v, folio_resguardo: m && !f.folio_resguardo ? m.folio : f.folio_resguardo }); };
  const folios = [...new Set(res.map((r) => r.folio))]; const urest = [...new Set(res.map((r) => r.ures))];
  const guardar = async (e) => {
    e.preventDefault(); setErr('');
    const d = new FormData();
    Object.keys(VACIO).forEach((k) => d.append(k, f[k]));
    if (foto) d.append('foto', foto);
    try { await api(f.id ? '/bienes/' + f.id : '/bienes', { method: f.id ? 'PUT' : 'POST', form: d }); setF(null); setFoto(null); cargar(); cargarRes(); }
    catch (x) { setErr(x.message); }
  };
  const status = async (b) => { await J(`/bienes/${b.id}/status`, { method: 'PATCH', body: { status: b.status === 'activo' ? 'baja' : 'activo' } }); cargar(); };
  const borrar = async (b) => { if (confirm(`¿Eliminar definitivamente ${b.no_inventario}?`)) { try { await J('/bienes/' + b.id, { method: 'DELETE' }); cargar(); } catch (x) { alert(x.message); } } };
  return (
    <>
      <h2>Bienes</h2>
      <div className="row">
        <input style={{ flex: 1, minWidth: 200 }} placeholder="Buscar por No. de inventario, bien o responsable" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" onClick={() => { setErr(''); setFoto(null); setF({ ...VACIO }); }}>Nuevo bien</button>
      </div>
      {lista.map((b) => (
        <div className="fila bisel" key={b.id}>
          {b.foto ? <img src={b.foto} alt="" /> : <div className="ph">📦</div>}
          <div>
            <b>{b.no_inventario} · {b.bien}<span className={'tag ' + b.status}>{b.status}</span><span className="tag">{b.pieza_num}/{b.pieza_total}</span></b>
            <small>{b.marca_modelo_serie}<br />{b.ubicacion} · {b.departamento} · {b.responsable}</small>
          </div>
          <div className="acts">
            <button className="btn sec" onClick={() => { setErr(''); setFoto(null); setF({ ...b }); }}>Editar</button>
            <button className="btn sec" onClick={() => status(b)}>{b.status === 'activo' ? 'Dar de baja' : 'Reactivar'}</button>
            {admin && b.status === 'baja' && <button className="btn red" onClick={() => borrar(b)}>Eliminar</button>}
          </div>
        </div>
      ))}
      {!lista.length && <p>No hay bienes con esa búsqueda.</p>}
      {f && (
        <div className="modal">
          <form className="form bisel" onSubmit={guardar}>
            <h2 className="full">{f.id ? 'Editar bien' : 'Nuevo bien'}</h2>
            <label>No. de inventario<input required value={f.no_inventario} onChange={set('no_inventario')} /></label>
            <label>Pieza
              <div className="row" style={{ margin: 0 }}>
                <input required type="number" min="1" max={f.pieza_total || undefined} value={f.pieza_num} onChange={set('pieza_num')} />
                <span>de</span>
                <input required type="number" min="1" value={f.pieza_total} onChange={set('pieza_total')} />
              </div>
            </label>
            <label>Folio de resguardo<input required type="number" min="1" step="1" list="lista-folios" value={f.folio_resguardo} onChange={setFolio} placeholder="Elige o escribe" /><datalist id="lista-folios">{folios.map((x) => <option key={x} value={x} />)}</datalist></label>
            <label>URES<input required list="lista-ures" value={f.ures} onChange={setUres} placeholder="Elige o escribe" /><datalist id="lista-ures">{urest.map((x) => <option key={x} value={x} />)}</datalist></label>
            <label className="full">Bien<input required value={f.bien} onChange={set('bien')} /></label>
            <label className="full">Marca / modelo / serie<input required value={f.marca_modelo_serie} onChange={set('marca_modelo_serie')} /></label>
            <label className="full">Características<textarea required rows={2} value={f.caracteristicas} onChange={set('caracteristicas')} /></label>
            <label>Departamento
              <select required value={f.departamento_id} onChange={set('departamento_id')}><option value="">Elige…</option>{cat.departamentos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select>
            </label>
            <label>Ubicación física
              <select required value={f.ubicacion_id} onChange={set('ubicacion_id')}><option value="">Elige…</option>{cat.ubicaciones.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}</select>
            </label>
            <label className="full">Persona encargada (responsable)<input required value={f.responsable} onChange={set('responsable')} /></label>
            <label className="full">Foto de dónde se queda{f.id ? ' (opcional al editar)' : ''}
              <input type="file" accept="image/*" capture="environment" required={!f.id} onChange={(e) => setFoto(e.target.files[0])} />
            </label>
            {err && <div className="err full">{err}</div>}
            <div className="row full"><button className="btn">Guardar</button><button type="button" className="btn sec" onClick={() => setF(null)}>Cancelar</button></div>
          </form>
        </div>
      )}
    </>
  );
}

function Levs({ cat }) {
  const [l, setL] = useState([]); const [d, setD] = useState(''); const [e, setE] = useState('');
  const cargar = () => J('/levantamientos').then(setL);
  useEffect(() => { cargar(); }, []);
  const crear = async () => { setE(''); try { await J('/levantamientos', { method: 'POST', body: { departamento_id: d } }); cargar(); } catch (x) { setE(x.message); } };
  return (
    <>
      <h2>Levantamientos</h2>
      <div className="row">
        <select style={{ maxWidth: 320 }} value={d} onChange={(x) => setD(x.target.value)}>
          <option value="">Departamento a levantar…</option>{cat.departamentos.map((x) => <option key={x.id} value={x.id}>{x.area} · {x.nombre}</option>)}
        </select>
        <button className="btn" onClick={crear}>Crear levantamiento</button>
      </div>
      {e && <div className="err">{e}</div>}
      {l.map((x) => (
        <div className="fila bisel" key={x.folio} style={{ gridTemplateColumns: '1fr auto' }}>
          <div>
            <b>Folio {x.folio}<span className={'tag ' + (x.status === 'cerrado' ? 'baja' : '')}>{x.status}</span></b>
            <small>{x.area} · {x.departamento} · {x.usuario} · {fmt(x.fecha)}</small>
            <div>{x.encontrados} de {x.esperados} bienes encontrados · faltan {Math.max(x.esperados - x.encontrados, 0)}</div>
            <div className="bar"><i style={{ width: (x.esperados ? Math.min(100, (x.encontrados / x.esperados) * 100) : 0) + '%' }} /></div>
          </div>
          <div className="acts">
            <button className="btn sec" onClick={() => bajar(`/levantamientos/${x.folio}/faltantes.xlsx`, `faltantes_${x.folio}.xlsx`)}>Faltantes (Excel)</button>
            {x.status === 'abierto' && <button className="btn sec" onClick={async () => { await J(`/levantamientos/${x.folio}/cerrar`, { method: 'PATCH' }); cargar(); }}>Cerrar</button>}
          </div>
        </div>
      ))}
    </>
  );
}

// Escáner con candado: no hay ningún campo para escribir el código, solo la cámara.
function Escaner({ cat }) {
  const [lev, setLev] = useState([]); const [folio, setFolio] = useState('');
  const [bien, setBien] = useState(null); const [dif, setDif] = useState(false);
  const [ub, setUb] = useState(''); const [foto, setFoto] = useState(null); const [msg, setMsg] = useState(''); const [activo, setActivo] = useState(false);
  const sc = useRef();
  useEffect(() => { J('/levantamientos').then((l) => setLev(l.filter((x) => x.status === 'abierto'))); return () => { sc.current?.isScanning && sc.current.stop(); }; }, []);
  const iniciar = async () => {
    setMsg(''); setBien(null);
    const s = new Html5Qrcode('lector'); sc.current = s;
    try {
      await s.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 280, height: 150 } }, async (txt) => {
        await s.stop(); setActivo(false);
        try { const b = await J('/bienes/' + encodeURIComponent(txt)); setBien(b); setUb(b.ubicacion_id); setDif(false); }
        catch (x) { setMsg(x.message); }
      });
      setActivo(true);
    } catch { setMsg('No se pudo abrir la cámara. En el celular necesitas abrir el sistema con https.'); }
  };
  const confirmar = async (cambia) => {
    const f = new FormData();
    f.append('no_inventario', bien.no_inventario); f.append('ubicacion_id', cambia ? ub : bien.ubicacion_id);
    if (foto) f.append('foto', foto);
    try { await api(`/levantamientos/${folio}/escaneo`, { method: 'POST', form: f }); setMsg(`✔ ${bien.no_inventario} registrado`); setBien(null); setFoto(null); }
    catch (x) { setMsg(x.message); }
  };
  return (
    <>
      <h2>Escáner</h2>
      <div className="row">
        <select style={{ maxWidth: 320 }} value={folio} onChange={(e) => setFolio(e.target.value)}>
          <option value="">Elige el folio abierto…</option>{lev.map((x) => <option key={x.folio} value={x.folio}>Folio {x.folio} · {x.departamento}</option>)}
        </select>
        <button className="btn" disabled={!folio || activo} onClick={iniciar}>Escanear código</button>
      </div>
      <div id="lector" />
      {msg && <p className={msg.startsWith('✔') ? 'ok' : 'err'}>{msg}</p>}
      {bien && (
        <div className="ficha bisel">
          {bien.foto ? <img src={bien.foto} alt="" /> : <div className="ph" style={{ width: 120, height: 120 }}>📦</div>}
          <div>
            <b>{bien.no_inventario} · {bien.bien}</b><br />
            <small>{bien.marca_modelo_serie}<br />{bien.departamento} · Encargado: {bien.responsable}</small>
            <p><b>¿Se encuentra en «{bien.ubicacion}»?</b></p>
            {!dif ? (
              <div className="row"><button className="btn" onClick={() => confirmar(false)}>Sí, está aquí</button><button className="btn sec" onClick={() => setDif(true)}>No</button></div>
            ) : (
              <div style={{ display: 'grid', gap: 10 }}>
                <label>Ubicación actual<select value={ub} onChange={(e) => setUb(e.target.value)}>{cat.ubicaciones.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}</select></label>
                <label>Foto del lugar<input type="file" accept="image/*" capture="environment" onChange={(e) => setFoto(e.target.files[0])} /></label>
                <button className="btn" onClick={() => confirmar(true)}>Guardar nueva ubicación</button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Reportes({ admin }) {
  const [bit, setBit] = useState(null);
  return (
    <>
      <h2>Reportes</h2>
      <div className="row">
        <button className="btn" onClick={() => bajar('/reportes/bienes.xlsx', 'bienes.xlsx')}>Todos los bienes (Excel)</button>
        <button className="btn" onClick={() => bajar('/reportes/bajas.xlsx', 'bajas.xlsx')}>Bienes dados de baja (Excel)</button>
        {admin && <button className="btn sec" onClick={async () => setBit(await J('/bitacora'))}>Ver bitácora</button>}
      </div>
      {bit && bit.map((t, i) => (
        <div className="fila bisel" key={i} style={{ gridTemplateColumns: '1fr' }}>
          <div><b>{t.accion}</b> · {t.usuario}<br /><small>{fmt(t.fecha)} · {JSON.stringify(t.detalle)}</small></div>
        </div>
      ))}
    </>
  );
}

export default function App() {
  const [ok, setOk] = useState(!!tok()); const [v, setV] = useState('panel'); const [cat, setCat] = useState(null);
  useEffect(() => { ok && J('/catalogos').then(setCat); }, [ok]);
  if (!ok) return <Login onOk={() => setOk(true)} />;
  if (!cat) return null;
  const admin = localStorage.getItem('r') === 'admin';
  const items = [['panel', '🏠', 'Panel'], ['bienes', '📦', 'Bienes'], ['levs', '📋', 'Levantamientos'], ['escaner', '📷', 'Escáner'], ['reportes', '📊', 'Reportes']];
  return (
    <div className="app">
      <nav>
        <div className="brand">Inventario UJAT<small>{localStorage.getItem('n')}</small></div>
        {items.map(([k, i, t]) => <button key={k} className={v === k ? 'on' : ''} onClick={() => setV(k)}>{i} {t}</button>)}
        <div className="sp" />
        <button onClick={() => { localStorage.clear(); location.reload(); }}>Salir</button>
      </nav>
      <main>
        {v === 'panel' && <Panel />}
        {v === 'bienes' && <Bienes cat={cat} admin={admin} />}
        {v === 'levs' && <Levs cat={cat} />}
        {v === 'escaner' && <Escaner cat={cat} />}
        {v === 'reportes' && <Reportes admin={admin} />}
      </main>
    </div>
  );
}
