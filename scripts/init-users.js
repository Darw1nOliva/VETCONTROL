require('dotenv').config();
const mysql = require('mysql2/promise');
const bcrypt = require('bcrypt');

async function seedUsers() {
  const pool = mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME || 'vetcontrol',
    allowPublicKeyRetrieval: true
  });

  const initialPassword = process.env.INITIAL_ADMIN_PASS || 'VetControl2026!';
  const hash = await bcrypt.hash(initialPassword, 12);

  try {
    await pool.query(
      `INSERT IGNORE INTO Usuario (UsuarioID, RolID, Nombre, Email, Telefono, ClaveHash, Activo, Comentarios)
       VALUES
       ('admin', 1, 'Administrador General', 'admin@vetcontrol.local', '9900-0001', ?, 1, 'Cuenta administrativa principal'),
       ('recepcion1', 2, 'Laura Méndez (Recepción)', 'recepcion@vetcontrol.local', '9900-0002', ?, 1, 'Operador de agenda y caja'),
       ('vet1', 3, 'Dr. Carlos Ramírez', 'vet1@vetcontrol.local', '9900-0003', ?, 1, 'Médico veterinario titular')`,
      [hash, hash, hash]
    );

    await pool.query(
      `INSERT IGNORE INTO Veterinario (VeterinarioID, EspecialidadID, UsuarioID, Nombre, Colegiacion, Telefono, Email, Activo)
       VALUES (1, 1, 'vet1', 'Dr. Carlos Ramírez', 'CMVH-1042', '9900-0003', 'vet1@vetcontrol.local', 1)`
    );

    console.log('Usuarios iniciales y veterinario verificados correctamente.');
    console.log(`Usuario: admin | Clave temporal: ${initialPassword} (Cámbiela tras el primer ingreso)`);
  } finally {
    await pool.end();
  }
}

seedUsers().catch((err) => {
  console.error('Error inicializando usuarios:', err.message);
  process.exit(1);
});
