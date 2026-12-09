require('dotenv').config();
const path = require('path');
const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  console.error('ERROR FATAL: SESSION_SECRET no definido o demasiado corto en .env');
  process.exit(1);
}

const app = express();
app.set('trust proxy', 1);

const ALLOWED_HOSTS = new Set(
  (process.env.ALLOWED_HOSTS || 'vetcontrol.serviciosmts.com,localhost,127.0.0.1')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)
);

app.use((req, res, next) => {
  const rawHost = (req.headers.host || '').split(':')[0].trim().toLowerCase();
  if (!rawHost || !ALLOWED_HOSTS.has(rawHost)) {
    return res.status(421).json({ ok: false, error: 'Host no autorizado.' });
  }
  next();
});

function getClientIP(req) {
  const cfIP = req.headers['cf-connecting-ip'];
  if (typeof cfIP === 'string' && cfIP.trim()) {
    return cfIP.trim().slice(0, 45);
  }
  return (req.ip || '127.0.0.1').slice(0, 45);
}

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      frameAncestors: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    }
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

app.use(express.json({ limit: '50kb' }));

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME || 'vetcontrol',
  waitForConnections: true,
  connectionLimit: 10
});

const sessionStore = new MySQLStore({
  expiration: 1000 * 60 * 60 * 8,
  createDatabaseTable: true
}, pool);

app.use(session({
  name: 'vetcontrol.sid',
  secret: process.env.SESSION_SECRET,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.COOKIE_SECURE !== 'false',
    maxAge: 1000 * 60 * 60 * 8
  }
}));

app.use(express.static(path.join(__dirname, 'public')));

const ROLES = Object.freeze({
  ADMIN: 1,
  RECEPCION: 2,
  VETERINARIO: 3
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => getClientIP(req),
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Demasiados intentos fallidos. Intente nuevamente en 15 minutos.' }
});

const DUMMY_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8.6A/7j2g2dK8m2n1p9q0r3s4t5u6v';

function requireAuth(req, res, next) {
  if (!req.session || !req.session.user) {
    return res.status(401).json({ ok: false, error: 'No autenticado. Inicie sesión.' });
  }
  next();
}

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      return res.status(401).json({ ok: false, error: 'No autenticado.' });
    }
    if (!allowedRoles.includes(req.session.user.RolID)) {
      return res.status(403).json({ ok: false, error: 'Acceso denegado para su perfil.' });
    }
    next();
  };
}

async function registrarBitacora(connOrPool, usuarioID, accion, detalle) {
  await connOrPool.query(
    'INSERT INTO Bitacora (UsuarioID, Accion, Detalle, Fecha) VALUES (?, ?, ?, NOW())',
    [usuarioID, accion.slice(0, 30), detalle ? detalle.slice(0, 255) : null]
  );
}

// ============================================================================
// MÓDULO 1: AUTENTICACIÓN Y BITÁCORA
// ============================================================================

app.post('/api/login', loginLimiter, async (req, res) => {
  const { UsuarioID, Clave } = req.body || {};

  if (
    typeof UsuarioID !== 'string' ||
    typeof Clave !== 'string' ||
    UsuarioID.trim().length === 0 ||
    UsuarioID.trim().length > 16 ||
    !/^[a-zA-Z0-9._-]+$/.test(UsuarioID.trim()) ||
    Clave.length === 0 ||
    Clave.length > 72
  ) {
    return res.status(400).json({ ok: false, error: 'Formato de credenciales inválido.' });
  }

  const cleanUserID = UsuarioID.trim();
  const clientIP = getClientIP(req);

  try {
    const [rows] = await pool.query(
      `SELECT u.UsuarioID, u.RolID, r.Nombre AS RolNombre, u.Nombre, u.Email, u.ClaveHash, u.Activo
       FROM Usuario u
       INNER JOIN Rol r ON u.RolID = r.RolID
       WHERE u.UsuarioID = ? LIMIT 1`,
      [cleanUserID]
    );

    const user = rows[0] || null;
    const hashToCompare = user ? user.ClaveHash.replace(/^\$2y\$/, '$2b$') : DUMMY_HASH;
    const match = await bcrypt.compare(Clave, hashToCompare);

    if (!user || !match) {
      return res.status(401).json({ ok: false, error: 'Credenciales inválidas.' });
    }

    if (user.Activo !== 1) {
      return res.status(403).json({ ok: false, error: 'Cuenta desactivada. Contacte al Administrador.' });
    }

    req.session.regenerate(async (regenErr) => {
      if (regenErr) {
        return res.status(500).json({ ok: false, error: 'Error interno al crear sesión.' });
      }

      try {
        await pool.query('UPDATE Usuario SET UltimoAcceso = NOW() WHERE UsuarioID = ?', [user.UsuarioID]);
        await registrarBitacora(pool, user.UsuarioID, 'Inicio de sesion', `Ingreso desde IP ${clientIP}`);

        req.session.user = {
          UsuarioID: user.UsuarioID,
          RolID: user.RolID,
          RolNombre: user.RolNombre,
          Nombre: user.Nombre,
          Email: user.Email
        };

        res.json({ ok: true, user: req.session.user });
      } catch (dbErr) {
        console.error(dbErr);
        res.status(500).json({ ok: false, error: 'Error interno al registrar auditoría.' });
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error interno del servidor.' });
  }
});

app.get('/api/me', requireAuth, (req, res) => {
  res.json({ ok: true, user: req.session.user });
});

app.post('/api/logout', requireAuth, async (req, res) => {
  const uid = req.session.user.UsuarioID;
  try {
    await registrarBitacora(pool, uid, 'Cierre de sesion', 'Salida del sistema');
  } catch (err) {
    console.error(err);
  }
  req.session.destroy(() => {
    res.clearCookie('vetcontrol.sid');
    res.json({ ok: true });
  });
});

app.get('/api/bitacora', requireAuth, requireRole(ROLES.ADMIN), async (req, res) => {
  try {
    const [rows] = await pool.query(
      'SELECT BitacoraID, UsuarioID, Accion, Detalle, Fecha FROM Bitacora ORDER BY BitacoraID DESC LIMIT 100'
    );
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al consultar bitácora.' });
  }
});

// ============================================================================
// CATÁLOGOS, DASHBOARD Y REPORTES
// ============================================================================

app.get('/api/catalogos', requireAuth, async (req, res) => {
  try {
    const [[especies], [razas], [veterinarios], [servicios], [metodosPago], [vacunas], [config]] = await Promise.all([
      pool.query('SELECT EspecieID, Nombre FROM Especie ORDER BY Nombre'),
      pool.query('SELECT RazaID, EspecieID, Nombre FROM Raza ORDER BY Nombre'),
      pool.query('SELECT VeterinarioID, EspecialidadID, Nombre, Colegiacion FROM Veterinario WHERE Activo = 1 ORDER BY Nombre'),
      pool.query('SELECT ServicioID, CategoriaServicioID, Nombre, Precio, DuracionMin FROM Servicio WHERE Activo = 1 ORDER BY Nombre'),
      pool.query('SELECT MetodoPagoID, Nombre FROM MetodoPago WHERE Activo = 1 ORDER BY MetodoPagoID'),
      pool.query('SELECT VacunaID, Nombre, IntervaloDias FROM Vacuna WHERE Activo = 1 ORDER BY Nombre'),
      pool.query('SELECT Parametro, Valor FROM Configuracion')
    ]);
    res.json({ ok: true, especies, razas, veterinarios, servicios, metodosPago, vacunas, config });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al cargar catálogos.' });
  }
});

app.get('/api/dashboard', requireAuth, async (req, res) => {
  try {
    const [[citasHoy], [vacunasVencer], [ingresosMes]] = await Promise.all([
      pool.query('SELECT * FROM vwCitasDelDia'),
      pool.query('SELECT * FROM vwVacunasPorVencer LIMIT 25'),
      pool.query('SELECT * FROM vwIngresosMes LIMIT 6')
    ]);
    res.json({ ok: true, citasHoy, vacunasVencer, ingresosMes });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al cargar panel principal.' });
  }
});

app.get('/api/reportes', requireAuth, requireRole(ROLES.ADMIN, ROLES.RECEPCION), async (req, res) => {
  try {
    const [[ingresosMes], [ingresosServicio]] = await Promise.all([
      pool.query('SELECT * FROM vwIngresosMes LIMIT 12'),
      pool.query('SELECT * FROM vwIngresosServicio LIMIT 25')
    ]);
    res.json({ ok: true, ingresosMes, ingresosServicio });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al cargar reportes.' });
  }
});

// ============================================================================
// MÓDULO 3: CLIENTES Y MASCOTAS
// ============================================================================

app.get('/api/clientes', requireAuth, async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  try {
    if (q) {
      const like = `%${q}%`;
      const [rows] = await pool.query(
        'SELECT * FROM Cliente WHERE Activo = 1 AND (Nombre LIKE ? OR Identidad LIKE ? OR Celular LIKE ?) ORDER BY Nombre LIMIT 50',
        [like, like, like]
      );
      return res.json({ ok: true, data: rows });
    }
    const [rows] = await pool.query('SELECT * FROM Cliente WHERE Activo = 1 ORDER BY ClienteID DESC LIMIT 60');
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al consultar clientes.' });
  }
});

app.post('/api/clientes', requireAuth, requireRole(ROLES.ADMIN, ROLES.RECEPCION), async (req, res) => {
  const { Nombre, Identidad, Telefono, Celular, Email, Direccion, Comentarios } = req.body || {};
  if (typeof Nombre !== 'string' || Nombre.trim().length < 2 || Nombre.trim().length > 100) {
    return res.status(400).json({ ok: false, error: 'Nombre de cliente inválido.' });
  }
  try {
    const [result] = await pool.query(
      `INSERT INTO Cliente (Nombre, Identidad, Telefono, Celular, Email, Direccion, FechaRegistro, Activo, Comentarios)
       VALUES (?, ?, ?, ?, ?, ?, CURDATE(), 1, ?)`,
      [
        Nombre.trim(),
        Identidad ? String(Identidad).trim().slice(0, 15) : null,
        Telefono ? String(Telefono).trim().slice(0, 20) : null,
        Celular ? String(Celular).trim().slice(0, 20) : null,
        Email ? String(Email).trim().slice(0, 60) : null,
        Direccion ? String(Direccion).trim().slice(0, 255) : null,
        Comentarios ? String(Comentarios).trim().slice(0, 255) : null
      ]
    );
    await registrarBitacora(pool, req.session.user.UsuarioID, 'Cliente creado', `ClienteID ${result.insertId}: ${Nombre.trim()}`);
    res.status(201).json({ ok: true, ClienteID: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ ok: false, error: 'Ya existe un cliente con ese número de identidad.' });
    }
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al registrar cliente.' });
  }
});

app.get('/api/mascotas', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT m.*, c.Nombre AS Propietario, c.Celular, e.Nombre AS EspecieNombre, r.Nombre AS RazaNombre
       FROM Mascota m
       INNER JOIN Cliente c ON m.ClienteID = c.ClienteID
       INNER JOIN Especie e ON m.EspecieID = e.EspecieID
       LEFT JOIN Raza r ON m.RazaID = r.RazaID
       WHERE m.Activo = 1
       ORDER BY m.MascotaID DESC LIMIT 100`
    );
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al consultar mascotas.' });
  }
});

app.post('/api/mascotas', requireAuth, requireRole(ROLES.ADMIN, ROLES.RECEPCION, ROLES.VETERINARIO), async (req, res) => {
  const { ClienteID, EspecieID, RazaID, Nombre, Sexo, FechaNacimiento, Peso, Color, Esterilizado, Observaciones } = req.body || {};
  if (!Number.isInteger(Number(ClienteID)) || !Number.isInteger(Number(EspecieID)) || typeof Nombre !== 'string' || !Nombre.trim() || !['M', 'H'].includes(Sexo)) {
    return res.status(400).json({ ok: false, error: 'Datos de mascota incompletos o inválidos.' });
  }
  try {
    const [result] = await pool.query(
      `INSERT INTO Mascota (ClienteID, EspecieID, RazaID, Nombre, Sexo, FechaNacimiento, Peso, Color, Esterilizado, Observaciones, Activo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        Number(ClienteID),
        Number(EspecieID),
        RazaID ? Number(RazaID) : null,
        Nombre.trim().slice(0, 50),
        Sexo,
        FechaNacimiento || null,
        Peso !== undefined && Peso !== null && Peso !== '' ? Number(Peso) : null,
        Color ? String(Color).trim().slice(0, 30) : null,
        Esterilizado ? 1 : 0,
        Observaciones ? String(Observaciones).trim().slice(0, 255) : null
      ]
    );
    await registrarBitacora(pool, req.session.user.UsuarioID, 'Mascota creada', `MascotaID ${result.insertId}: ${Nombre.trim()}`);
    res.status(201).json({ ok: true, MascotaID: result.insertId });
  } catch (err) {
    console.error(err);
    res.status(400).json({ ok: false, error: err.sqlMessage || 'Error al registrar mascota.' });
  }
});

app.get('/api/mascotas/:id/historial', requireAuth, async (req, res) => {
  const mascotaID = Number(req.params.id);
  if (!Number.isInteger(mascotaID) || mascotaID <= 0) {
    return res.status(400).json({ ok: false, error: 'ID de mascota inválido.' });
  }
  try {
    const [rows] = await pool.query(
      `SELECT m.MascotaID, m.Nombre AS Mascota, c.CitaID, c.FechaHora, c.Motivo, c.Estado,
              v.Nombre AS Veterinario, a.AtencionID, a.Peso, a.Temperatura, a.Diagnostico, a.Tratamiento
       FROM Mascota m
       INNER JOIN Cita c ON m.MascotaID = c.MascotaID
       INNER JOIN Veterinario v ON c.VeterinarioID = v.VeterinarioID
       LEFT JOIN Atencion a ON c.CitaID = a.CitaID
       WHERE m.MascotaID = ?
       ORDER BY c.FechaHora DESC`,
      [mascotaID]
    );
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al consultar historial clínico.' });
  }
});

// ============================================================================
// MÓDULO 6: AGENDA DE CITAS
// ============================================================================

app.get('/api/citas', requireAuth, async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT c.CitaID, c.MascotaID, c.VeterinarioID, c.FechaHora, c.DuracionMin, c.Motivo, c.Estado,
              m.Nombre AS Mascota, cl.ClienteID, cl.Nombre AS Propietario, cl.Celular, v.Nombre AS Veterinario,
              a.AtencionID, p.PagoID
       FROM Cita c
       INNER JOIN Mascota m ON c.MascotaID = m.MascotaID
       INNER JOIN Cliente cl ON m.ClienteID = cl.ClienteID
       INNER JOIN Veterinario v ON c.VeterinarioID = v.VeterinarioID
       LEFT JOIN Atencion a ON c.CitaID = a.CitaID
       LEFT JOIN Pago p ON a.AtencionID = p.AtencionID AND p.Estado = 'NOR'
       ORDER BY c.FechaHora DESC LIMIT 100`
    );
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al listar citas.' });
  }
});

app.post('/api/citas', requireAuth, requireRole(ROLES.ADMIN, ROLES.RECEPCION, ROLES.VETERINARIO), async (req, res) => {
  const { MascotaID, VeterinarioID, FechaHora, DuracionMin, Motivo, Comentarios, Servicios } = req.body || {};
  if (!Number.isInteger(Number(MascotaID)) || !Number.isInteger(Number(VeterinarioID)) || !FechaHora || typeof Motivo !== 'string' || !Motivo.trim()) {
    return res.status(400).json({ ok: false, error: 'Datos de cita incompletos.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      `INSERT INTO Cita (MascotaID, VeterinarioID, FechaHora, DuracionMin, Motivo, Estado, UsuarioIngresa, Comentarios)
       VALUES (?, ?, ?, ?, ?, 'PEN', ?, ?)`,
      [
        Number(MascotaID),
        Number(VeterinarioID),
        FechaHora,
        Number(DuracionMin || 30),
        Motivo.trim().slice(0, 150),
        req.session.user.UsuarioID,
        Comentarios ? String(Comentarios).trim().slice(0, 255) : null
      ]
    );

    const citaID = result.insertId;
    if (Array.isArray(Servicios) && Servicios.length > 0) {
      let renglon = 1;
      for (const srvID of Servicios) {
        const [[srv]] = await conn.query('SELECT Precio FROM Servicio WHERE ServicioID = ?', [Number(srvID)]);
        if (srv) {
          await conn.query(
            'INSERT INTO CitaDet (CitaID, Renglon, ServicioID, Precio) VALUES (?, ?, ?, ?)',
            [citaID, renglon++, Number(srvID), srv.Precio]
          );
        }
      }
    }

    await registrarBitacora(conn, req.session.user.UsuarioID, 'Cita creada', `CitaID ${citaID} agendada`);
    await conn.commit();
    res.status(201).json({ ok: true, CitaID: citaID });
  } catch (err) {
    await conn.rollback();
    if (err.sqlState === '45000') {
      return res.status(409).json({ ok: false, error: err.sqlMessage });
    }
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al agendar la cita.' });
  } finally {
    conn.release();
  }
});

app.patch('/api/citas/:id/cancelar', requireAuth, requireRole(ROLES.ADMIN, ROLES.RECEPCION), async (req, res) => {
  const citaID = Number(req.params.id);
  const razon = typeof req.body?.RazonCancela === 'string' ? req.body.RazonCancela.trim() : '';
  if (!Number.isInteger(citaID) || citaID <= 0 || !razon) {
    return res.status(400).json({ ok: false, error: 'Debe indicar la razón de cancelación.' });
  }
  try {
    const [result] = await pool.query(
      `UPDATE Cita
       SET Estado = 'CAN', UsuarioCancela = ?, FechaCancela = NOW(), RazonCancela = ?
       WHERE CitaID = ? AND Estado = 'PEN'`,
      [req.session.user.UsuarioID, razon.slice(0, 100), citaID]
    );
    if (result.affectedRows === 0) {
      return res.status(400).json({ ok: false, error: 'Solo se pueden cancelar citas en estado Pendiente.' });
    }
    await registrarBitacora(pool, req.session.user.UsuarioID, 'Cita cancelada', `CitaID ${citaID}: ${razon}`);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al cancelar la cita.' });
  }
});

// ============================================================================
// MÓDULO 7 Y 8: ATENCIÓN CLÍNICA, VACUNAS, RECETAS Y COBROS
// ============================================================================

app.post('/api/atenciones', requireAuth, requireRole(ROLES.ADMIN, ROLES.VETERINARIO), async (req, res) => {
  const { CitaID, Peso, Temperatura, Sintomas, Diagnostico, Tratamiento, Observaciones, Servicios, Vacuna, Receta } = req.body || {};
  if (!Number.isInteger(Number(CitaID)) || typeof Diagnostico !== 'string' || !Diagnostico.trim() || !Array.isArray(Servicios) || Servicios.length === 0) {
    return res.status(400).json({ ok: false, error: 'Diagnóstico y al menos un servicio aplicado son obligatorios.' });
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [[citaRow]] = await conn.query('SELECT MascotaID FROM Cita WHERE CitaID = ? AND Estado = "PEN"', [Number(CitaID)]);
    if (!citaRow) {
      throw new Error('La cita seleccionada no existe o ya fue atendida/cancelada.');
    }

    const [result] = await conn.query(
      `INSERT INTO Atencion (CitaID, Fecha, Peso, Temperatura, Sintomas, Diagnostico, Tratamiento, Observaciones, UsuarioIngresa)
       VALUES (?, NOW(), ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(CitaID),
        Peso !== undefined && Peso !== '' && Peso !== null ? Number(Peso) : null,
        Temperatura !== undefined && Temperatura !== '' && Temperatura !== null ? Number(Temperatura) : null,
        Sintomas ? String(Sintomas).trim().slice(0, 255) : null,
        Diagnostico.trim().slice(0, 255),
        Tratamiento ? String(Tratamiento).trim().slice(0, 255) : null,
        Observaciones ? String(Observaciones).trim().slice(0, 255) : null,
        req.session.user.UsuarioID
      ]
    );

    const atencionID = result.insertId;
    let renglon = 1;
    for (const item of Servicios) {
      const [[srv]] = await conn.query('SELECT Precio FROM Servicio WHERE ServicioID = ?', [Number(item.ServicioID)]);
      if (!srv) throw new Error('Servicio no válido en detalle.');
      const cantidad = Math.max(1, Number(item.Cantidad || 1));
      await conn.query(
        'INSERT INTO AtencionDet (AtencionID, Renglon, ServicioID, Precio, Cantidad) VALUES (?, ?, ?, ?, ?)',
        [atencionID, renglon++, Number(item.ServicioID), srv.Precio, cantidad]
      );
    }

    if (Peso !== undefined && Peso !== '' && Peso !== null) {
      await conn.query('UPDATE Mascota SET Peso = ? WHERE MascotaID = ?', [Number(Peso), citaRow.MascotaID]);
    }

    // Registro opcional de vacuna aplicada
    if (Vacuna && Number(Vacuna.VacunaID) > 0) {
      const [[vacInfo]] = await conn.query('SELECT IntervaloDias FROM Vacuna WHERE VacunaID = ?', [Number(Vacuna.VacunaID)]);
      const dias = vacInfo?.IntervaloDias ? Number(vacInfo.IntervaloDias) : null;
      await conn.query(
        `INSERT INTO Vacunacion (AtencionID, MascotaID, VacunaID, Lote, FechaAplicacion, ProximaDosis)
         VALUES (?, ?, ?, ?, CURDATE(), ${dias ? 'DATE_ADD(CURDATE(), INTERVAL ? DAY)' : 'NULL'})`,
        dias
          ? [atencionID, citaRow.MascotaID, Number(Vacuna.VacunaID), Vacuna.Lote ? String(Vacuna.Lote).trim().slice(0, 30) : null, dias]
          : [atencionID, citaRow.MascotaID, Number(Vacuna.VacunaID), Vacuna.Lote ? String(Vacuna.Lote).trim().slice(0, 30) : null]
      );
    }

    // Registro opcional de receta médica
    if (Receta && typeof Receta.Medicamento === 'string' && Receta.Medicamento.trim()) {
      const [recRes] = await conn.query(
        'INSERT INTO Receta (AtencionID, Fecha, Indicaciones) VALUES (?, NOW(), ?)',
        [atencionID, Receta.Indicaciones ? String(Receta.Indicaciones).trim().slice(0, 255) : null]
      );
      await conn.query(
        'INSERT INTO RecetaDet (RecetaID, Renglon, Medicamento, Dosis, Frecuencia, Duracion) VALUES (?, 1, ?, ?, ?, ?)',
        [
          recRes.insertId,
          Receta.Medicamento.trim().slice(0, 80),
          String(Receta.Dosis || 'Según indicación').trim().slice(0, 50),
          String(Receta.Frecuencia || 'Cada 12 horas').trim().slice(0, 50),
          Receta.Duracion ? String(Receta.Duracion).trim().slice(0, 50) : null
        ]
      );
    }

    await registrarBitacora(conn, req.session.user.UsuarioID, 'Atencion registrada', `AtencionID ${atencionID} de CitaID ${CitaID}`);
    await conn.commit();
    res.status(201).json({ ok: true, AtencionID: atencionID });
  } catch (err) {
    await conn.rollback();
    console.error(err);
    res.status(400).json({ ok: false, error: err.sqlMessage || err.message || 'Error al registrar la atención.' });
  } finally {
    conn.release();
  }
});

app.post('/api/pagos', requireAuth, requireRole(ROLES.ADMIN, ROLES.RECEPCION), async (req, res) => {
  const { AtencionID, ClienteID, MetodoPagoID, Comentarios } = req.body || {};
  if (!Number.isInteger(Number(AtencionID)) || !Number.isInteger(Number(ClienteID)) || !Number.isInteger(Number(MetodoPagoID))) {
    return res.status(400).json({ ok: false, error: 'Datos de cobro incompletos.' });
  }

  try {
    const [result] = await pool.query(
      `INSERT INTO Pago (AtencionID, ClienteID, MetodoPagoID, Fecha, Estado, UsuarioIngresa, Comentarios)
       VALUES (?, ?, ?, NOW(), 'NOR', ?, ?)`,
      [
        Number(AtencionID),
        Number(ClienteID),
        Number(MetodoPagoID),
        req.session.user.UsuarioID,
        Comentarios ? String(Comentarios).trim().slice(0, 255) : null
      ]
    );

    const [[pago]] = await pool.query('SELECT PagoID, SubTotal, ISV, Total FROM Pago WHERE PagoID = ?', [result.insertId]);
    await registrarBitacora(pool, req.session.user.UsuarioID, 'Pago registrado', `PagoID ${pago.PagoID} por L.${pago.Total}`);
    res.status(201).json({ ok: true, pago });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ ok: false, error: 'Esta atención ya fue cobrada anteriormente.' });
    }
    console.error(err);
    res.status(400).json({ ok: false, error: err.sqlMessage || 'Error al registrar el cobro.' });
  }
});

app.get('*', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ ok: false, error: 'Endpoint no encontrado.' });
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ ok: false, error: 'JSON malformado.' });
  }
  console.error(err);
  res.status(500).json({ ok: false, error: 'Error interno del servidor.' });
});

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 3000);
app.listen(PORT, HOST, () => {
  console.log(`VETCONTROL API escuchando en http://${HOST}:${PORT} (Dominio: ${process.env.APP_DOMAIN})`);
});

