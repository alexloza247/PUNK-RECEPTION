require('dotenv').config();
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const pool = require('./db');
const { verificarToken, soloRoles } = require('./middleware/auth');

const app = express();

// Seguridad: CORS
const allowedOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Origen no permitido por CORS'));
  }
}));
app.use(express.json());

// ---------- Helpers de validación ----------
// Parseo numérico de :id — 400 si no es un entero válido.
function parseIdParam(req, res) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID no válido' });
    return null;
  }
  return id;
}

// Devuelve la lista de campos requeridos que faltan (vacíos o ausentes).
function camposFaltantes(body, campos) {
  return campos.filter(c => body[c] === undefined || body[c] === null || body[c] === '');
}

// Valida que un valor sea numérico; responde 400 si no lo es.
function esNumeroValido(valor) {
  return valor !== undefined && valor !== null && valor !== '' && !Number.isNaN(Number(valor));
}

function esTutor(req) {
  return req.usuario && req.usuario.rol === 'Padre/Tutor';
}

// Verifica que un alumno pertenezca al tutor autenticado.
// Responde 403 si no pertenece y devuelve false; true si pertenece.
async function alumnoPerteneceAlTutor(req, res, idAlumno) {
  const [rows] = await pool.query(
    'SELECT id_alumno FROM Alumno WHERE id_alumno = ? AND id_tutor = ?',
    [idAlumno, req.usuario.id]
  );
  if (rows.length === 0) {
    res.status(403).json({ error: 'No tienes permiso para consultar este alumno' });
    return false;
  }
  return true;
}

// NOTA (fallback temporal id_admin=1 / id_profesor=1):
// Noticia y Evento exigen id_admin NOT NULL con FK a Administrador, y
// Reporte/Proyecto exigen id_profesor NOT NULL con FK a Profesor. Cuando
// quien crea es un Profesor/Docente no hay un id_admin propio en el token,
// así que se usa el admin semilla id 1 (existe en PUNK_RECEPTION_MySQL.sql).
// Mejora futura: usar el id real del usuario autenticado (p. ej. ampliar el
// JWT / modelo de usuarios) o permitir elegir el responsable al crear.

app.get('/api/health', (req, res) => res.json({ status: 'ok', api: 'Punk Reception' }));

// ================= LOGIN + JWT =================
app.post('/api/auth/login', async (req, res) => {
  const { rol, email, password } = req.body;
  if (!rol || !email || !password) {
    return res.status(400).json({ error: 'Faltan credenciales' });
  }

  const mapaTablas = {
    'Padre/Tutor': { tabla: 'Tutor', idCol: 'id_tutor' },
    'Profesor/Docente': { tabla: 'Profesor', idCol: 'id_profesor' },
    'Administrador': { tabla: 'Administrador', idCol: 'id_admin' }
  };

  const config = mapaTablas[rol];
  if (!config) return res.status(400).json({ error: 'Rol no válido' });

  try {
    const [rows] = await pool.query(
      `SELECT ${config.idCol} AS id, nombre, apellidos, correo, contrasena FROM ${config.tabla} WHERE correo = ?`,
      [email]
    );

    const user = rows[0];
    if (!user || user.contrasena !== password) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
    }

    let alumnos = [];
    if (rol === 'Padre/Tutor') {
      const [hijos] = await pool.query(
        'SELECT id_alumno, nombre, apellidos FROM Alumno WHERE id_tutor = ?',
        [user.id]
      );
      if (hijos.length === 0) return res.status(403).json({ error: 'sin_alumnos' });
      alumnos = hijos;
    }

    const token = jwt.sign(
      { id: user.id, rol, nombre: user.nombre, apellidos: user.apellidos },
      process.env.JWT_SECRET,
      { expiresIn: '8h' }
    );

    res.json({
      token,
      usuario: { id: user.id, rol, nombre: user.nombre, apellidos: user.apellidos, correo: user.correo },
      alumnos
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error interno al iniciar sesión' });
  }
});

// ================= NOTICIAS (CRUD) =================
app.get('/api/noticias', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM Noticia ORDER BY fecha_publicacion DESC');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar noticias' });
  }
});

app.post('/api/noticias', verificarToken, soloRoles('Administrador', 'Profesor/Docente'), async (req, res) => {
  const { titulo, contenido, categoria } = req.body;
  const faltantes = camposFaltantes(req.body, ['titulo', 'contenido']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  // Fallback temporal id_admin=1 si crea un Profesor (ver NOTA arriba).
  const idAdmin = req.usuario.rol === 'Administrador' ? req.usuario.id : 1;
  try {
    const [result] = await pool.query(
      'INSERT INTO Noticia (titulo, contenido, categoria, fecha_publicacion, id_admin) VALUES (?, ?, ?, NOW(), ?)',
      [titulo, contenido, categoria || 'General', idAdmin]
    );
    res.status(201).json({ id_noticia: result.insertId, titulo, contenido, categoria: categoria || 'General' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear noticia' });
  }
});

app.put('/api/noticias/:id', verificarToken, soloRoles('Administrador', 'Profesor/Docente'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  const { titulo, contenido, categoria } = req.body;
  const faltantes = camposFaltantes(req.body, ['titulo', 'contenido']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  try {
    const [result] = await pool.query(
      'UPDATE Noticia SET titulo = ?, contenido = ?, categoria = ? WHERE id_noticia = ?',
      [titulo, contenido, categoria || 'General', id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Noticia no encontrada' });
    res.json({ mensaje: 'Noticia actualizada' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar noticia' });
  }
});

app.delete('/api/noticias/:id', verificarToken, soloRoles('Administrador', 'Profesor/Docente'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  try {
    const [result] = await pool.query('DELETE FROM Noticia WHERE id_noticia = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Noticia no encontrada' });
    res.json({ mensaje: 'Noticia eliminada' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar noticia' });
  }
});

// ================= EVENTOS (CRUD) =================
app.get('/api/eventos', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM Evento ORDER BY fecha_programada ASC');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar eventos' });
  }
});

app.post('/api/eventos', verificarToken, soloRoles('Administrador', 'Profesor/Docente'), async (req, res) => {
  const { titulo, descripcion, fecha_programada } = req.body;
  const faltantes = camposFaltantes(req.body, ['titulo', 'fecha_programada']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  // Fallback temporal id_admin=1 si crea un Profesor (ver NOTA arriba).
  const idAdmin = req.usuario.rol === 'Administrador' ? req.usuario.id : 1;
  try {
    const [result] = await pool.query(
      'INSERT INTO Evento (titulo, descripcion, fecha_programada, id_admin) VALUES (?, ?, ?, ?)',
      [titulo, descripcion || null, fecha_programada, idAdmin]
    );
    res.status(201).json({ id_evento: result.insertId, titulo, descripcion, fecha_programada });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear evento' });
  }
});

app.put('/api/eventos/:id', verificarToken, soloRoles('Administrador', 'Profesor/Docente'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  const { titulo, descripcion, fecha_programada } = req.body;
  const faltantes = camposFaltantes(req.body, ['titulo', 'fecha_programada']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  try {
    const [result] = await pool.query(
      'UPDATE Evento SET titulo = ?, descripcion = ?, fecha_programada = ? WHERE id_evento = ?',
      [titulo, descripcion || null, fecha_programada, id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Evento no encontrado' });
    res.json({ mensaje: 'Evento actualizado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar evento' });
  }
});

app.delete('/api/eventos/:id', verificarToken, soloRoles('Administrador', 'Profesor/Docente'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  try {
    const [result] = await pool.query('DELETE FROM Evento WHERE id_evento = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Evento no encontrado' });
    res.json({ mensaje: 'Evento eliminado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar evento' });
  }
});

// ================= REPORTES (CRUD) =================
app.get('/api/reportes', verificarToken, async (req, res) => {
  const idAlumno = req.query.id_alumno;
  try {
    const condiciones = [];
    const params = [];
    if (idAlumno !== undefined && idAlumno !== '') {
      if (!esNumeroValido(idAlumno)) return res.status(400).json({ error: 'id_alumno no válido' });
      if (esTutor(req) && !(await alumnoPerteneceAlTutor(req, res, Number(idAlumno)))) return;
      condiciones.push('r.id_alumno = ?');
      params.push(Number(idAlumno));
    } else if (esTutor(req)) {
      // Tutor sin filtro: solo reportes de sus propios alumnos.
      condiciones.push('r.id_alumno IN (SELECT id_alumno FROM Alumno WHERE id_tutor = ?)');
      params.push(req.usuario.id);
    }
    const sql = `
      SELECT r.*, p.nombre AS profesor_nombre, p.apellidos AS profesor_apellidos
      FROM Reporte r
      INNER JOIN Profesor p ON r.id_profesor = p.id_profesor
      ${condiciones.length > 0 ? 'WHERE ' + condiciones.join(' AND ') : ''}
      ORDER BY r.fecha DESC`;
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar reportes' });
  }
});

app.post('/api/reportes', verificarToken, soloRoles('Profesor/Docente', 'Administrador'), async (req, res) => {
  const { desempeno, conducta, id_alumno, id_grupo } = req.body;
  const faltantes = camposFaltantes(req.body, ['desempeno', 'conducta', 'id_alumno']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  if (!esNumeroValido(id_alumno)) return res.status(400).json({ error: 'id_alumno no válido' });
  if (id_grupo !== undefined && id_grupo !== null && id_grupo !== '' && !esNumeroValido(id_grupo)) {
    return res.status(400).json({ error: 'id_grupo no válido' });
  }
  // Fallback temporal id_profesor=1 si crea un Administrador sin id_profesor
  // (ver NOTA arriba); el grupo semilla id 1 existe, por eso el default.
  const idProfesor = req.usuario.rol === 'Profesor/Docente' ? req.usuario.id : (req.body.id_profesor || 1);
  try {
    const [result] = await pool.query(
      'INSERT INTO Reporte (fecha, desempeno, conducta, id_profesor, id_alumno, id_grupo) VALUES (NOW(), ?, ?, ?, ?, ?)',
      [desempeno, conducta, idProfesor, Number(id_alumno), id_grupo ? Number(id_grupo) : 1]
    );
    res.status(201).json({ id_reporte: result.insertId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear reporte' });
  }
});

app.put('/api/reportes/:id', verificarToken, soloRoles('Profesor/Docente', 'Administrador'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  const { desempeno, conducta } = req.body;
  const faltantes = camposFaltantes(req.body, ['desempeno', 'conducta']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  try {
    const [result] = await pool.query(
      'UPDATE Reporte SET desempeno = ?, conducta = ? WHERE id_reporte = ?',
      [desempeno, conducta, id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Reporte no encontrado' });
    res.json({ mensaje: 'Reporte actualizado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar reporte' });
  }
});

app.delete('/api/reportes/:id', verificarToken, soloRoles('Profesor/Docente', 'Administrador'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  try {
    const [result] = await pool.query('DELETE FROM Reporte WHERE id_reporte = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Reporte no encontrado' });
    res.json({ mensaje: 'Reporte eliminado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar reporte' });
  }
});

// ================= PROYECTOS (CRUD) =================
app.get('/api/proyectos', verificarToken, async (req, res) => {
  const idAlumno = req.query.id_alumno;
  try {
    const condiciones = [];
    const params = [];
    if (idAlumno !== undefined && idAlumno !== '') {
      if (!esNumeroValido(idAlumno)) return res.status(400).json({ error: 'id_alumno no válido' });
      if (esTutor(req) && !(await alumnoPerteneceAlTutor(req, res, Number(idAlumno)))) return;
      condiciones.push('id_alumno = ?');
      params.push(Number(idAlumno));
    } else if (esTutor(req)) {
      // Tutor sin filtro: solo proyectos de sus propios alumnos.
      condiciones.push('id_alumno IN (SELECT id_alumno FROM Alumno WHERE id_tutor = ?)');
      params.push(req.usuario.id);
    }
    const sql = `SELECT * FROM Proyecto ${condiciones.length > 0 ? 'WHERE ' + condiciones.join(' AND ') : ''} ORDER BY fecha DESC`;
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar proyectos' });
  }
});

app.post('/api/proyectos', verificarToken, soloRoles('Profesor/Docente', 'Administrador'), async (req, res) => {
  const { titulo, clase, descripcion, archivo_multimedia, id_alumno } = req.body;
  const faltantes = camposFaltantes(req.body, ['titulo', 'clase', 'id_alumno']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  if (!esNumeroValido(id_alumno)) return res.status(400).json({ error: 'id_alumno no válido' });
  // Fallback temporal id_profesor=1 si crea un Administrador sin id_profesor
  // (ver NOTA arriba).
  const idProfesor = req.usuario.rol === 'Profesor/Docente' ? req.usuario.id : (req.body.id_profesor || 1);
  try {
    const [result] = await pool.query(
      'INSERT INTO Proyecto (titulo, clase, descripcion, archivo_multimedia, fecha, id_profesor, id_alumno) VALUES (?, ?, ?, ?, NOW(), ?, ?)',
      [titulo, clase, descripcion || null, archivo_multimedia || 'images/1.jpeg', idProfesor, Number(id_alumno)]
    );
    res.status(201).json({ id_proyecto: result.insertId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear proyecto' });
  }
});

app.put('/api/proyectos/:id', verificarToken, soloRoles('Profesor/Docente', 'Administrador'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  const { titulo, clase, descripcion, archivo_multimedia } = req.body;
  const faltantes = camposFaltantes(req.body, ['titulo', 'clase']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  try {
    const [result] = await pool.query(
      'UPDATE Proyecto SET titulo = ?, clase = ?, descripcion = ?, archivo_multimedia = ? WHERE id_proyecto = ?',
      [titulo, clase, descripcion || null, archivo_multimedia || null, id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Proyecto no encontrado' });
    res.json({ mensaje: 'Proyecto actualizado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar proyecto' });
  }
});

app.delete('/api/proyectos/:id', verificarToken, soloRoles('Profesor/Docente', 'Administrador'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  try {
    await pool.query('DELETE FROM Participacion WHERE id_proyecto = ?', [id]);
    const [result] = await pool.query('DELETE FROM Proyecto WHERE id_proyecto = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Proyecto no encontrado' });
    res.json({ mensaje: 'Proyecto eliminado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar proyecto' });
  }
});

// ================= PAGOS, PROFESORES Y ALUMNOS =================
app.get('/api/pagos', verificarToken, async (req, res) => {
  const idAlumno = req.query.id_alumno;
  try {
    const condiciones = [];
    const params = [];
    if (idAlumno !== undefined && idAlumno !== '') {
      if (!esNumeroValido(idAlumno)) return res.status(400).json({ error: 'id_alumno no válido' });
      if (esTutor(req) && !(await alumnoPerteneceAlTutor(req, res, Number(idAlumno)))) return;
      condiciones.push('pr.id_alumno = ?');
      params.push(Number(idAlumno));
    } else if (esTutor(req)) {
      // Tutor sin filtro: solo pagos de sus propios alumnos.
      condiciones.push('pr.id_alumno IN (SELECT id_alumno FROM Alumno WHERE id_tutor = ?)');
      params.push(req.usuario.id);
    }
    const sql = `
      SELECT pr.id_pago, pr.fecha, pr.descuento, pr.monto, pr.estatus, pr.recibo_pdf, c.concepto
      FROM Pago_Recibo pr
      INNER JOIN Costo c ON pr.id_costo = c.id_costo
      ${condiciones.length > 0 ? 'WHERE ' + condiciones.join(' AND ') : ''}
      ORDER BY pr.fecha DESC`;
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar pagos' });
  }
});

// Crear pago (solo Administrador). id_admin = id del admin autenticado.
app.post('/api/pagos', verificarToken, soloRoles('Administrador'), async (req, res) => {
  const { monto, descuento, estatus, recibo_pdf, id_costo, id_alumno } = req.body;
  const faltantes = camposFaltantes(req.body, ['id_alumno', 'id_costo', 'monto', 'estatus']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  if (!esNumeroValido(id_alumno)) return res.status(400).json({ error: 'id_alumno no válido' });
  if (!esNumeroValido(id_costo)) return res.status(400).json({ error: 'id_costo no válido' });
  if (!esNumeroValido(monto)) return res.status(400).json({ error: 'monto no válido' });
  if (descuento !== undefined && descuento !== null && descuento !== '' && !esNumeroValido(descuento)) {
    return res.status(400).json({ error: 'descuento no válido' });
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO Pago_Recibo (fecha, monto, descuento, estatus, recibo_pdf, id_admin, id_costo, id_alumno) VALUES (NOW(), ?, ?, ?, ?, ?, ?, ?)',
      [Number(monto), descuento ? Number(descuento) : 0, estatus, recibo_pdf || null, req.usuario.id, Number(id_costo), Number(id_alumno)]
    );
    res.status(201).json({ id_pago: result.insertId });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear pago' });
  }
});

app.put('/api/pagos/:id', verificarToken, soloRoles('Administrador'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  const { monto, descuento, estatus, id_costo } = req.body;
  // Actualización parcial: solo los campos enviados (al menos uno).
  const sets = [];
  const params = [];
  if (monto !== undefined && monto !== null && monto !== '') {
    if (!esNumeroValido(monto)) return res.status(400).json({ error: 'monto no válido' });
    sets.push('monto = ?');
    params.push(Number(monto));
  }
  if (descuento !== undefined && descuento !== null && descuento !== '') {
    if (!esNumeroValido(descuento)) return res.status(400).json({ error: 'descuento no válido' });
    sets.push('descuento = ?');
    params.push(Number(descuento));
  }
  if (estatus !== undefined && estatus !== null && estatus !== '') {
    sets.push('estatus = ?');
    params.push(estatus);
  }
  if (id_costo !== undefined && id_costo !== null && id_costo !== '') {
    if (!esNumeroValido(id_costo)) return res.status(400).json({ error: 'id_costo no válido' });
    sets.push('id_costo = ?');
    params.push(Number(id_costo));
  }
  if (sets.length === 0) {
    return res.status(400).json({ error: 'Faltan campos para actualizar: monto, descuento, estatus o id_costo' });
  }
  try {
    const [result] = await pool.query(
      `UPDATE Pago_Recibo SET ${sets.join(', ')} WHERE id_pago = ?`,
      [...params, id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Pago no encontrado' });
    res.json({ mensaje: 'Pago actualizado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar pago' });
  }
});

app.delete('/api/pagos/:id', verificarToken, soloRoles('Administrador'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  try {
    const [result] = await pool.query('DELETE FROM Pago_Recibo WHERE id_pago = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Pago no encontrado' });
    res.json({ mensaje: 'Pago eliminado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar pago' });
  }
});

app.get('/api/profesores', verificarToken, async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id_profesor, nombre, apellidos, correo, telefono, horario_atencion, fotografia FROM Profesor'
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar profesores' });
  }
});

// Crear profesor (solo Administrador). Contraseña por defecto '1234' si viene
// vacía (contraseñas semilla en texto plano, demo académico: no hashear).
app.post('/api/profesores', verificarToken, soloRoles('Administrador'), async (req, res) => {
  const { nombre, apellidos, correo, contrasena, telefono, horario_atencion, fotografia } = req.body;
  const faltantes = camposFaltantes(req.body, ['nombre', 'apellidos', 'correo']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  try {
    const [result] = await pool.query(
      'INSERT INTO Profesor (nombre, apellidos, correo, contrasena, telefono, horario_atencion, fotografia) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [nombre, apellidos, correo, contrasena || '1234', telefono || null, horario_atencion || null, fotografia || null]
    );
    res.status(201).json({ id_profesor: result.insertId, nombre, apellidos, correo });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al crear profesor' });
  }
});

app.put('/api/profesores/:id', verificarToken, soloRoles('Administrador'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  const { nombre, apellidos, correo, contrasena, telefono, horario_atencion, fotografia } = req.body;
  const faltantes = camposFaltantes(req.body, ['nombre', 'apellidos', 'correo']);
  if (faltantes.length > 0) {
    return res.status(400).json({ error: `Faltan campos requeridos: ${faltantes.join(', ')}` });
  }
  try {
    // La contraseña NO se sobrescribe si viene vacía: solo se actualiza
    // cuando se envía una no vacía.
    const sets = ['nombre = ?', 'apellidos = ?', 'correo = ?', 'telefono = ?', 'horario_atencion = ?', 'fotografia = ?'];
    const params = [nombre, apellidos, correo, telefono || null, horario_atencion || null, fotografia || null];
    if (contrasena) {
      sets.push('contrasena = ?');
      params.push(contrasena);
    }
    const [result] = await pool.query(
      `UPDATE Profesor SET ${sets.join(', ')} WHERE id_profesor = ?`,
      [...params, id]
    );
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Profesor no encontrado' });
    res.json({ mensaje: 'Profesor actualizado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al actualizar profesor' });
  }
});

app.delete('/api/profesores/:id', verificarToken, soloRoles('Administrador'), async (req, res) => {
  const id = parseIdParam(req, res);
  if (id === null) return;
  try {
    const [result] = await pool.query('DELETE FROM Profesor WHERE id_profesor = ?', [id]);
    if (result.affectedRows === 0) return res.status(404).json({ error: 'Profesor no encontrado' });
    res.json({ mensaje: 'Profesor eliminado' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al eliminar profesor' });
  }
});

// Alumnos: Profesor/Docente y Administrador ven todos; Padre/Tutor solo los
// suyos (WHERE id_tutor = token.id).
app.get('/api/alumnos', verificarToken, async (req, res) => {
  try {
    if (esTutor(req)) {
      const [rows] = await pool.query(
        'SELECT id_alumno, nombre, apellidos FROM Alumno WHERE id_tutor = ? ORDER BY apellidos ASC',
        [req.usuario.id]
      );
      return res.json(rows);
    }
    const [rows] = await pool.query('SELECT id_alumno, nombre, apellidos FROM Alumno ORDER BY apellidos ASC');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar alumnos' });
  }
});

// Alumnos del tutor autenticado (solo Padre/Tutor).
app.get('/api/mis-alumnos', verificarToken, soloRoles('Padre/Tutor'), async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT id_alumno, nombre, apellidos, fecha_nacimiento, genero, escuela, nivel_escolar, grado_escolar FROM Alumno WHERE id_tutor = ? ORDER BY apellidos ASC',
      [req.usuario.id]
    );
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar mis alumnos' });
  }
});

// ================= GRUPOS Y COSTOS (catálogos) =================
app.get('/api/grupos', verificarToken, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id_grupo, nombre, horario, aula FROM Grupo ORDER BY nombre ASC');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar grupos' });
  }
});

app.get('/api/costos', verificarToken, async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT id_costo, concepto, precio FROM Costo ORDER BY concepto ASC');
    res.json(rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Error al listar costos' });
  }
});

// ================= 404 GENERAL Y MANEJO DE ERRORES =================
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

app.use((err, req, res, next) => {
  // JSON malformado (express.json()): 400.
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'JSON inválido' });
  }
  // Origen rechazado por CORS: 403.
  if (err && err.message === 'Origen no permitido por CORS') {
    return res.status(403).json({ error: err.message });
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`API Punk Reception corriendo en http://localhost:${PORT}`));
