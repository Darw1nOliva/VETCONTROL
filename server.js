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

const ALLOWED_ORIGINS = new Set(
  (process.env.ALLOWED_ORIGINS || 'https://vetcontrol.serviciosmts.com,http://localhost:3000')
    .split(',')
    .map((o) => o.trim().toLowerCase())
    .filter(Boolean)
);

function getClientIP(req) {
  const cfIP = req.headers['cf-connecting-ip'];
  if (typeof cfIP === 'string' && cfIP.trim()) {
    return cfIP.trim().slice(0, 45);
  }
  return (req.ip || '127.0.0.1').slice(0, 45);
}

// 1. Validación estricta de cabecera Host (Cierre Hallazgo H-04)
app.use((req, res, next) => {
  const rawHost = (req.headers.host || '').split(':')[0].trim().toLowerCase();
  if (!rawHost || !ALLOWED_HOSTS.has(rawHost)) {
    return res.status(421).json({ ok: false, error: 'Host no autorizado.' });
  }
  next();
});

// 2. Encabezados de seguridad HTTP con CSP estricta
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      fontSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"]
    }
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

app.use(express.json({ limit: '50kb' }));

// 3. Evitar caché de datos clínicos/financieros y validar Anti-CSRF (Cierre Hallazgo H-01)
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');

  const mutatingMethods = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
  if (!mutatingMethods.has(req.method)) {
    return next();
  }

  const contentType = (req.headers['content-type'] || '').toLowerCase();
  if (req.path !== '/logout' && !contentType.includes('application/json')) {
    return res.status(415).json({ ok: false, error: 'Content-Type debe ser application/json.' });
  }

  const origin = (req.headers.origin || '').trim().toLowerCase();
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return res.status(403).json({ ok: false, error: 'Origen de solicitud no autorizado (CSRF).' });
  }

  next();
});

const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASS,
  database: process.env.DB_NAME || 'vetcontrol',
  waitForConnections: true,
  allowPublicKeyRetrieval: true,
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

// 4. Limitación de tasa global y por cuenta/IP (Cierre Hallazgo H-03)
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  keyGenerator: (req) => getClientIP(req),
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Demasiadas solicitudes. Espere un momento.' }
});
app.use('/api', apiLimiter);

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 8,
  keyGenerator: (req) => getClientIP(req),
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Demasiados intentos fallidos desde esta IP. Intente en 15 minutos.' }
});

const failedLoginByUser = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [uid, rec] of failedLoginByUser.entries()) {
    if (now > rec.resetAt) failedLoginByUser.delete(uid);
  }
}, 5 * 60 * 1000).unref();

function checkAccountLock(userID) {
  const rec = failedLoginByUser.get(userID);
  if (!rec) return false;
  if (Date.now() > rec.resetAt) {
    failedLoginByUser.delete(userID);
    return false;
  }
  return rec.count >= 5;
}

function recordFailedLogin(userID) {
  const now = Date.now();
  const rec = failedLoginByUser.get(userID);
  if (!rec || now > rec.resetAt) {
    failedLoginByUser.set(userID, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    rec.count += 1;
  }
}

function clearFailedLogin(userID) {
  failedLoginByUser.delete(userID);
}

const DUMMY_HASH = '$2b$12$CwTycUXWue0Thq9StjUM0uJ8.6A/7j2g2dK8m2n1p9q0r3s4t5u6v';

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
// MÓDULO 1: AUTENTICACIÓN, CAMBIO DE CLAVE, USUARIOS Y BITÁCORA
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

  if (checkAccountLock(cleanUserID)) {
    return res.status(429).json({ ok: false, error: 'Cuenta bloqueada temporalmente por intentos fallidos (15 min).' });
  }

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
      recordFailedLogin(cleanUserID);
      console.warn(`[SECURITY] Login fallido para UsuarioID=${cleanUserID} desde IP=${clientIP}`);
      if (user) {
        await registrarBitacora(pool, user.UsuarioID, 'Login fallido', `Contraseña incorrecta desde IP ${clientIP}`).catch(() => {});
      }
      return res.status(401).json({ ok: false, error: 'Credenciales inválidas.' });
    }

    if (user.Activo !== 1) {
      return res.status(403).json({ ok: false, error: 'Cuenta desactivada. Contacte al Administrador.' });
    }

    clearFailedLogin(cleanUserID);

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

// Cambio de contraseña con validación de complejidad (Cierre Hallazgo H-07)
app.post('/api/cambiar-clave', requireAuth, async (req, res) => {
  const { ClaveActual, ClaveNueva } = req.body || {};
  if (typeof ClaveActual !== 'string' || typeof ClaveNueva !== 'string') {
    return res.status(400).json({ ok: false, error: 'Datos inválidos.' });
  }
  if (ClaveNueva.length < 10 || ClaveNueva.length > 72 || !/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(ClaveNueva)) {
    return res.status(400).json({
      ok: false,
      error: 'La nueva contraseña debe tener al menos 10 caracteres, incluir mayúscula, minúscula y número.'
    });
  }

  try {
    const uid = req.session.user.UsuarioID;
    const [[user]] = await pool.query('SELECT ClaveHash FROM Usuario WHERE UsuarioID = ? AND Activo = 1', [uid]);
    if (!user) return res.status(404).json({ ok: false, error: 'Usuario no encontrado.' });

    const okActual = await bcrypt.compare(ClaveActual, user.ClaveHash.replace(/^\$2y\$/, '$2b$'));
    if (!okActual) {
      return res.status(401).json({ ok: false, error: 'La contraseña actual es incorrecta.' });
    }

    const nuevoHash = await bcrypt.hash(ClaveNueva, 12);
    await pool.query('UPDATE Usuario SET ClaveHash = ? WHERE UsuarioID = ?', [nuevoHash, uid]);
    await registrarBitacora(pool, uid, 'Cambio de clave', 'Contraseña actualizada por el usuario');
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al actualizar la contraseña.' });
  }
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

// Gestión administrativa de usuarios (Solo Administrador)
app.get('/api/usuarios', requireAuth, requireRole(ROLES.ADMIN), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT u.UsuarioID, u.RolID, r.Nombre AS RolNombre, u.Nombre, u.Email, u.Telefono, u.Activo, u.UltimoAcceso
       FROM Usuario u
       INNER JOIN Rol r ON u.RolID = r.RolID
       ORDER BY u.RolID ASC, u.UsuarioID ASC`
    );
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al listar usuarios.' });
  }
});

app.post('/api/usuarios', requireAuth, requireRole(ROLES.ADMIN), async (req, res) => {
  const { UsuarioID, RolID, Nombre, Email, Telefono, Clave } = req.body || {};
  const cleanID = typeof UsuarioID === 'string' ? UsuarioID.trim() : '';
  if (!/^[a-zA-Z0-9._-]{3,16}$/.test(cleanID) || ![1, 2, 3].includes(Number(RolID)) || typeof Nombre !== 'string' || Nombre.trim().length < 3 || typeof Email !== 'string' || !Email.includes('@')) {
    return res.status(400).json({ ok: false, error: 'Datos de usuario inválidos.' });
  }
  if (typeof Clave !== 'string' || Clave.length < 10 || Clave.length > 72 || !/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(Clave)) {
    return res.status(400).json({ ok: false, error: 'La contraseña debe tener mínimo 10 caracteres, mayúscula, minúscula y número.' });
  }

  try {
    const hash = await bcrypt.hash(Clave, 12);
    await pool.query(
      `INSERT INTO Usuario (UsuarioID, RolID, Nombre, Email, Telefono, ClaveHash, Activo)
       VALUES (?, ?, ?, ?, ?, ?, 1)`,
      [cleanID, Number(RolID), Nombre.trim().slice(0, 100), Email.trim().slice(0, 60), Telefono ? String(Telefono).trim().slice(0, 20) : null, hash]
    );
    await registrarBitacora(pool, req.session.user.UsuarioID, 'Usuario creado', `UsuarioID ${cleanID} (RolID ${RolID})`);
    res.status(201).json({ ok: true });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ ok: false, error: 'El UsuarioID o correo electrónico ya está registrado.' });
    }
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al crear usuario.' });
  }
});

app.patch('/api/usuarios/:id/estado', requireAuth, requireRole(ROLES.ADMIN), async (req, res) => {
  const targetID = String(req.params.id || '').trim();
  const activo = req.body?.Activo === 1 ? 1 : 0;
  if (!targetID || targetID === req.session.user.UsuarioID) {
    return res.status(400).json({ ok: false, error: 'No puede desactivar su propia cuenta activa.' });
  }
  try {
    const [result] = await pool.query('UPDATE Usuario SET Activo = ? WHERE UsuarioID = ?', [activo, targetID]);
    if (result.affectedRows === 0) return res.status(404).json({ ok: false, error: 'Usuario no encontrado.' });
    await registrarBitacora(pool, req.session.user.UsuarioID, 'Estado usuario', `UsuarioID ${targetID} -> Activo=${activo}`);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al cambiar estado del usuario.' });
  }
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
  const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : '';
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

  let pesoNum = null;
  if (Peso !== undefined && Peso !== null && Peso !== '') {
    pesoNum = Number(Peso);
    if (!Number.isFinite(pesoNum) || pesoNum <= 0 || pesoNum > 1500) {
      return res.status(400).json({ ok: false, error: 'El peso debe estar entre 0.01 y 1500 kg.' });
    }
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
        pesoNum,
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

aapp.get('/api/mascotas/:id/historial', requireAuth, async (req, res) => {
  const mascotaID = Number(req.params.id);
  if (!Number.isInteger(mascotaID) || mascotaID <= 0) {
    return res.status(400).json({ ok: false, error: 'ID de mascota inválido.' });
  }
  try {
    const [[mascota]] = await pool.query(
      `SELECT m.MascotaID, m.Nombre, m.Sexo, m.FechaNacimiento, m.Peso, m.Color,
              m.Esterilizado, m.Observaciones,
              e.Nombre AS EspecieNombre, r.Nombre AS RazaNombre,
              c.ClienteID, c.Nombre AS Propietario, c.Identidad, c.Telefono, c.Celular, c.Email, c.Direccion
       FROM Mascota m
       INNER JOIN Cliente c ON m.ClienteID = c.ClienteID
       INNER JOIN Especie e ON m.EspecieID = e.EspecieID
       LEFT JOIN Raza r ON m.RazaID = r.RazaID
       WHERE m.MascotaID = ? AND m.Activo = 1
       LIMIT 1`,
      [mascotaID]
    );

    if (!mascota) {
      return res.status(404).json({ ok: false, error: 'Paciente no encontrado.' });
    }

    const [[consultas], [vacunas], [recetas]] = await Promise.all([
      pool.query(
        `SELECT c.CitaID, c.FechaHora, c.Motivo, c.Estado,
                v.Nombre AS Veterinario, v.Colegiacion,
                a.AtencionID, a.Peso, a.Temperatura, a.Sintomas, a.Diagnostico, a.Tratamiento, a.Observaciones
         FROM Cita c
         INNER JOIN Veterinario v ON c.VeterinarioID = v.VeterinarioID
         LEFT JOIN Atencion a ON c.CitaID = a.CitaID
         WHERE c.MascotaID = ?
         ORDER BY c.FechaHora DESC LIMIT 100`,
        [mascotaID]
      ),
      pool.query(
        `SELECT va.VacunacionID, va.Lote, va.FechaAplicacion, va.ProximaDosis,
                v.Nombre AS Vacuna
         FROM Vacunacion va
         INNER JOIN Vacuna v ON va.VacunaID = v.VacunaID
         WHERE va.MascotaID = ?
         ORDER BY va.FechaAplicacion DESC LIMIT 50`,
        [mascotaID]
      ),
      pool.query(
        `SELECT r.RecetaID, r.Fecha, r.Indicaciones,
                rd.Medicamento, rd.Dosis, rd.Frecuencia, rd.Duracion
         FROM Receta r
         INNER JOIN RecetaDet rd ON r.RecetaID = rd.RecetaID
         INNER JOIN Atencion a ON r.AtencionID = a.AtencionID
         INNER JOIN Cita c ON a.CitaID = c.CitaID
         WHERE c.MascotaID = ?
         ORDER BY r.Fecha DESC, rd.Renglon ASC LIMIT 50`,
        [mascotaID]
      )
    ]);

    res.json({ ok: true, mascota, consultas, vacunas, recetas, data: consultas });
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
  const dur = Number(DuracionMin || 30);
  if (
    !Number.isInteger(Number(MascotaID)) ||
    !Number.isInteger(Number(VeterinarioID)) ||
    typeof FechaHora !== 'string' ||
    !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(FechaHora) ||
    !Number.isInteger(dur) || dur < 10 || dur > 240 ||
    typeof Motivo !== 'string' || !Motivo.trim()
  ) {
    return res.status(400).json({ ok: false, error: 'Datos de cita inválidos (verifique fecha/hora y duración entre 10 y 240 min).' });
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
        dur,
        Motivo.trim().slice(0, 150),
        req.session.user.UsuarioID,
        Comentarios ? String(Comentarios).trim().slice(0, 255) : null
      ]
    );

    const citaID = result.insertId;
    if (Array.isArray(Servicios) && Servicios.length > 0) {
      let renglon = 1;
      for (const srvID of Servicios.slice(0, 15)) {
        const [[srv]] = await conn.query('SELECT Precio FROM Servicio WHERE ServicioID = ? AND Activo = 1', [Number(srvID)]);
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

  let pesoNum = null;
  if (Peso !== undefined && Peso !== '' && Peso !== null) {
    pesoNum = Number(Peso);
    if (!Number.isFinite(pesoNum) || pesoNum <= 0 || pesoNum > 1500) {
      return res.status(400).json({ ok: false, error: 'Peso fuera de rango válido.' });
    }
  }

  let tempNum = null;
  if (Temperatura !== undefined && Temperatura !== '' && Temperatura !== null) {
    tempNum = Number(Temperatura);
    if (!Number.isFinite(tempNum) || tempNum < 30 || tempNum > 45) {
      return res.status(400).json({ ok: false, error: 'Temperatura fuera de rango clínico (30 C - 45 C).' });
    }
  }

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Bloqueo pesimista FOR UPDATE (Cierre Hallazgo H-02)
    const [[citaRow]] = await conn.query('SELECT MascotaID FROM Cita WHERE CitaID = ? AND Estado = "PEN" FOR UPDATE', [Number(CitaID)]);
    if (!citaRow) {
      throw new Error('La cita seleccionada no existe o ya fue atendida/cancelada.');
    }

    const [result] = await conn.query(
      `INSERT INTO Atencion (CitaID, Fecha, Peso, Temperatura, Sintomas, Diagnostico, Tratamiento, Observaciones, UsuarioIngresa)
       VALUES (?, NOW(), ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(CitaID),
        pesoNum,
        tempNum,
        Sintomas ? String(Sintomas).trim().slice(0, 255) : null,
        Diagnostico.trim().slice(0, 255),
        Tratamiento ? String(Tratamiento).trim().slice(0, 255) : null,
        Observaciones ? String(Observaciones).trim().slice(0, 255) : null,
        req.session.user.UsuarioID
      ]
    );

    const atencionID = result.insertId;
    let renglon = 1;
    for (const item of Servicios.slice(0, 25)) {
      const [[srv]] = await conn.query('SELECT Precio FROM Servicio WHERE ServicioID = ? AND Activo = 1', [Number(item.ServicioID)]);
      if (!srv) throw new Error('Servicio no válido o inactivo en el detalle.');
      const cantidad = Math.min(50, Math.max(1, Number(item.Cantidad || 1)));
      await conn.query(
        'INSERT INTO AtencionDet (AtencionID, Renglon, ServicioID, Precio, Cantidad) VALUES (?, ?, ?, ?, ?)',
        [atencionID, renglon++, Number(item.ServicioID), srv.Precio, cantidad]
      );
    }

    if (pesoNum !== null) {
      await conn.query('UPDATE Mascota SET Peso = ? WHERE MascotaID = ?', [pesoNum, citaRow.MascotaID]);
    }

    if (Vacuna && Number(Vacuna.VacunaID) > 0) {
      const [[vacInfo]] = await conn.query('SELECT IntervaloDias FROM Vacuna WHERE VacunaID = ? AND Activo = 1', [Number(Vacuna.VacunaID)]);
      if (!vacInfo) throw new Error('Vacuna seleccionada no válida.');
      const dias = vacInfo.IntervaloDias ? Number(vacInfo.IntervaloDias) : null;
      await conn.query(
        `INSERT INTO Vacunacion (AtencionID, MascotaID, VacunaID, Lote, FechaAplicacion, ProximaDosis)
         VALUES (?, ?, ?, ?, CURDATE(), ${dias ? 'DATE_ADD(CURDATE(), INTERVAL ? DAY)' : 'NULL'})`,
        dias
          ? [atencionID, citaRow.MascotaID, Number(Vacuna.VacunaID), Vacuna.Lote ? String(Vacuna.Lote).trim().slice(0, 30) : null, dias]
          : [atencionID, citaRow.MascotaID, Number(Vacuna.VacunaID), Vacuna.Lote ? String(Vacuna.Lote).trim().slice(0, 30) : null]
      );
    }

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

app.get('/api/pagos', requireAuth, requireRole(ROLES.ADMIN, ROLES.RECEPCION), async (req, res) => {
  try {
    const [rows] = await pool.query(
      `SELECT p.PagoID, p.AtencionID, p.Fecha, p.SubTotal, p.ISV, p.Total, p.Estado,
              c.Nombre AS Cliente, m.Nombre AS Mascota, mp.Nombre AS MetodoPago
       FROM Pago p
       INNER JOIN Cliente c ON p.ClienteID = c.ClienteID
       INNER JOIN Atencion a ON p.AtencionID = a.AtencionID
       INNER JOIN Cita ct ON a.CitaID = ct.CitaID
       INNER JOIN Mascota m ON ct.MascotaID = m.MascotaID
       INNER JOIN MetodoPago mp ON p.MetodoPagoID = mp.MetodoPagoID
       ORDER BY p.PagoID DESC LIMIT 50`
    );
    res.json({ ok: true, data: rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al consultar comprobantes.' });
  }
});

app.post('/api/pagos', requireAuth, requireRole(ROLES.ADMIN, ROLES.RECEPCION), async (req, res) => {
  const { AtencionID, MetodoPagoID, Comentarios } = req.body || {};
  if (!Number.isInteger(Number(AtencionID)) || !Number.isInteger(Number(MetodoPagoID))) {
    return res.status(400).json({ ok: false, error: 'Datos de cobro incompletos.' });
  }

  try {
    // Derivar ClienteID real desde BD para prevenir manipulación IDOR (Cierre Hallazgo H-02)
    const [[ownerRow]] = await pool.query(
      `SELECT m.ClienteID
       FROM Atencion a
       INNER JOIN Cita c ON a.CitaID = c.CitaID
       INNER JOIN Mascota m ON c.MascotaID = m.MascotaID
       WHERE a.AtencionID = ? LIMIT 1`,
      [Number(AtencionID)]
    );

    if (!ownerRow) {
      return res.status(404).json({ ok: false, error: 'La atención médica especificada no existe.' });
    }

    const [result] = await pool.query(
      `INSERT INTO Pago (AtencionID, ClienteID, MetodoPagoID, Fecha, Estado, UsuarioIngresa, Comentarios)
       VALUES (?, ?, ?, NOW(), 'NOR', ?, ?)`,
      [
        Number(AtencionID),
        ownerRow.ClienteID,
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

// Anulación de pago con trazabilidad (Solo Administrador)
app.patch('/api/pagos/:id/anular', requireAuth, requireRole(ROLES.ADMIN), async (req, res) => {
  const pagoID = Number(req.params.id);
  const razon = typeof req.body?.RazonAnula === 'string' ? req.body.RazonAnula.trim() : '';
  if (!Number.isInteger(pagoID) || pagoID <= 0 || razon.length < 4) {
    return res.status(400).json({ ok: false, error: 'Debe especificar un motivo válido de anulación.' });
  }
  try {
    const [result] = await pool.query(
      `UPDATE Pago
       SET Estado = 'ANU', UsuarioAnula = ?, FechaAnula = NOW(), RazonAnula = ?
       WHERE PagoID = ? AND Estado = 'NOR'`,
      [req.session.user.UsuarioID, razon.slice(0, 100), pagoID]
    );
    if (result.affectedRows === 0) {
      return res.status(400).json({ ok: false, error: 'El comprobante no existe o ya fue anulado.' });
    }
    await registrarBitacora(pool, req.session.user.UsuarioID, 'Pago anulado', `PagoID ${pagoID}: ${razon}`);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ ok: false, error: 'Error al anular el comprobante.' });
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
  console.log(`VETCONTROL API escuchando en http://${HOST}:${PORT}`);
});
