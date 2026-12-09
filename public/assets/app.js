'use strict';

let currentUser = null;
let catalogos = { especies: [], razas: [], veterinarios: [], servicios: [], metodosPago: [], vacunas: [] };

function escapeHTML(val) {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatDateTime(dt) {
  if (!dt) return '—';
  const d = new Date(dt);
  if (Number.isNaN(d.getTime())) return escapeHTML(dt);
  return d.toLocaleString('es-HN', { dateStyle: 'short', timeStyle: 'short' });
}

function showToast(msg) {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = 'toast-item';
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function setLoginError(msg) {
  const box = document.getElementById('loginError');
  if (!msg) {
    box.textContent = '';
    box.classList.add('hidden');
    return;
  }
  box.textContent = msg;
  box.classList.remove('hidden');
}

async function apiFetch(url, options = {}) {
  const resp = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', ...(options.headers || {}) },
    ...options
  });
  if (resp.status === 401 && url !== '/api/login' && url !== '/api/cambiar-clave') {
    currentUser = null;
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('loginScreen').classList.remove('hidden');
    throw new Error('Sesión expirada');
  }
  const data = await resp.json().catch(() => ({ ok: false, error: 'Respuesta inválida del servidor.' }));
  if (!resp.ok || !data.ok) {
    throw new Error(data.error || 'Error en la operación.');
  }
  return data;
}

async function checkAuthSession() {
  try {
    const res = await apiFetch('/api/me');
    currentUser = res.user;
    await loadCatalogos();
    applyAuthenticatedUI();
  } catch (_) {
    currentUser = null;
    document.getElementById('appShell').classList.add('hidden');
    document.getElementById('loginScreen').classList.remove('hidden');
  }
}

async function loadCatalogos() {
  try {
    const res = await apiFetch('/api/catalogos');
    catalogos = res;
  } catch (_) {}
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  setLoginError('');
  const UsuarioID = document.getElementById('loginUsuarioID').value.trim();
  const Clave = document.getElementById('loginClave').value;
  const btn = document.getElementById('loginSubmitBtn');

  if (!UsuarioID || !Clave) {
    setLoginError('Ingrese su usuario y contraseña.');
    return;
  }

  btn.disabled = true;
  btn.textContent = 'Verificando...';
  try {
    const res = await apiFetch('/api/login', {
      method: 'POST',
      body: JSON.stringify({ UsuarioID, Clave })
    });
    currentUser = res.user;
    document.getElementById('loginClave').value = '';
    await loadCatalogos();
    applyAuthenticatedUI();
    showToast(`Bienvenido, ${currentUser.Nombre}`);
  } catch (err) {
    setLoginError(err.message);
    document.getElementById('loginClave').value = '';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Iniciar Sesión';
  }
}

async function handleLogout() {
  try {
    await apiFetch('/api/logout', { method: 'POST' });
  } catch (_) {}
  currentUser = null;
  document.getElementById('mainContent').innerHTML = '';
  document.getElementById('appShell').classList.add('hidden');
  document.getElementById('loginScreen').classList.remove('hidden');
  showToast('Sesión cerrada.');
}

function applyAuthenticatedUI() {
  document.getElementById('activeUserName').textContent = currentUser.Nombre;
  document.getElementById('activeRoleLabel').textContent = `${currentUser.RolNombre} (${currentUser.UsuarioID})`;
  document.querySelectorAll('.admin-only').forEach((el) => {
    el.classList.toggle('hidden', currentUser.RolID !== 1);
  });
  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('appShell').classList.remove('hidden');
  navigateTo('dashboard');
}

function navigateTo(view) {
  if (!currentUser) return;
  document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.nav === view));
  const titles = {
    dashboard: 'Panel Principal',
    agenda: 'Agenda de Citas',
    pacientes: 'Clientes y Mascotas',
    atencion: 'Consulta Médica, Vacunas, Recetas y Caja',
    reportes: 'Reportes Financieros',
    seguridad: 'Seguridad de Cuenta',
    usuarios: 'Gestión de Usuarios',
    bitacora: 'Bitácora de Auditoría'
  };
  document.getElementById('pageTitle').textContent = titles[view] || 'VETCONTROL';

  if (view === 'dashboard') renderDashboard();
  else if (view === 'agenda') renderAgenda();
  else if (view === 'pacientes') renderPacientes();
  else if (view === 'atencion') renderAtencionYCaja();
  else if (view === 'reportes') renderReportes();
  else if (view === 'seguridad') renderSeguridadCuenta();
  else if (view === 'usuarios') renderUsuariosAdmin();
  else if (view === 'bitacora') renderBitacora();
}

// 1. PANEL PRINCIPAL
async function renderDashboard() {
  const main = document.getElementById('mainContent');
  main.innerHTML = `<div class="card">Cargando resumen operativo...</div>`;
  try {
    const { citasHoy, vacunasVencer, ingresosMes } = await apiFetch('/api/dashboard');
    const mesActual = ingresosMes[0];
    const totalMes = mesActual ? Number(mesActual.Total ?? mesActual.TotalIngresos ?? 0).toFixed(2) : '0.00';

    main.innerHTML = `
      <div class="kpi-grid">
        <div class="card"><div class="kpi-label">Citas de Hoy</div><div class="kpi-value">${citasHoy.length}</div></div>
        <div class="card"><div class="kpi-label">Vacunas por Vencer (30d)</div><div class="kpi-value">${vacunasVencer.length}</div></div>
        <div class="card"><div class="kpi-label">Ingresos Último Mes</div><div class="kpi-value text-emerald">L. ${escapeHTML(totalMes)}</div></div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Citas del Día (vwCitasDelDia)</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Fecha/Hora</th><th>Mascota</th><th>Propietario</th><th>Veterinario</th><th>Estado</th></tr></thead>
              <tbody>
                ${citasHoy.length === 0 ? '<tr><td colspan="5">Sin citas programadas para hoy.</td></tr>' : citasHoy.map((c) => `
                  <tr>
                    <td>${formatDateTime(c.FechaHora)}</td>
                    <td><strong>${escapeHTML(c.Mascota)}</strong></td>
                    <td>${escapeHTML(c.Propietario)}</td>
                    <td>${escapeHTML(c.Veterinario)}</td>
                    <td><span class="badge badge-${escapeHTML(String(c.Estado).toLowerCase())}">${escapeHTML(c.Estado)}</span></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Alertas de Vacunación (vwVacunasPorVencer)</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Mascota</th><th>Vacuna</th><th>Próxima Dosis</th><th>Celular</th></tr></thead>
              <tbody>
                ${vacunasVencer.length === 0 ? '<tr><td colspan="4">Sin vacunas próximas a vencer.</td></tr>' : vacunasVencer.map((v) => `
                  <tr>
                    <td><strong>${escapeHTML(v.Mascota)}</strong><br><small>${escapeHTML(v.Propietario)}</small></td>
                    <td>${escapeHTML(v.Vacuna)}</td>
                    <td>${escapeHTML(String(v.ProximaDosis).slice(0, 10))}</td>
                    <td>${escapeHTML(v.Celular || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    main.innerHTML = `<div class="card">${escapeHTML(err.message)}</div>`;
  }
}

// 2. AGENDA DE CITAS
async function renderAgenda() {
  const main = document.getElementById('mainContent');
  main.innerHTML = `<div class="card">Cargando agenda de citas...</div>`;
  try {
    const [{ data: citas }, { data: mascotas }] = await Promise.all([
      apiFetch('/api/citas'),
      apiFetch('/api/mascotas')
    ]);

    main.innerHTML = `
      <div class="card">
        <div class="card-header"><h3 class="card-title">Agendar Nueva Cita (Valida cruces por Veterinario)</h3></div>
        <form id="formNuevaCita" class="form-grid">
          <div class="form-group">
            <label>Paciente (Mascota)</label>
            <select id="citaMascotaID" class="input-control" required>
              ${mascotas.map((m) => `<option value="${m.MascotaID}">${escapeHTML(m.Nombre)} — ${escapeHTML(m.Propietario)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Veterinario</label>
            <select id="citaVetID" class="input-control" required>
              ${catalogos.veterinarios.map((v) => `<option value="${v.VeterinarioID}">${escapeHTML(v.Nombre)}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Fecha y Hora</label>
            <input id="citaFechaHora" type="datetime-local" class="input-control" required />
          </div>
          <div class="form-group">
            <label>Duración (min)</label>
            <input id="citaDuracion" type="number" min="10" max="240" value="30" class="input-control" required />
          </div>
          <div class="form-group">
            <label>Servicio Previsto (Opcional)</label>
            <select id="citaServicioID" class="input-control">
              <option value="">-- Ninguno --</option>
              ${catalogos.servicios.map((s) => `<option value="${s.ServicioID}">${escapeHTML(s.Nombre)} (L. ${escapeHTML(s.Precio)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Motivo de Consulta</label>
            <input id="citaMotivo" type="text" maxlength="150" placeholder="Ej. Control general / Vacuna" class="input-control" required />
          </div>
          <div class="form-group flex-end col-span-all">
            <button type="submit" class="btn-primary">Guardar Cita</button>
          </div>
        </form>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Citas Registradas</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>ID</th><th>Fecha/Hora</th><th>Mascota</th><th>Propietario</th><th>Veterinario</th><th>Motivo</th><th>Estado</th><th>Acción</th></tr></thead>
            <tbody id="tablaCitasBody">
              ${citas.map((c) => `
                <tr>
                  <td>#${c.CitaID}</td>
                  <td>${formatDateTime(c.FechaHora)}</td>
                  <td><strong>${escapeHTML(c.Mascota)}</strong></td>
                  <td>${escapeHTML(c.Propietario)}</td>
                  <td>${escapeHTML(c.Veterinario)}</td>
                  <td>${escapeHTML(c.Motivo)}</td>
                  <td><span class="badge badge-${escapeHTML(String(c.Estado).toLowerCase())}">${escapeHTML(c.Estado)}</span></td>
                  <td>
                    ${c.Estado === 'PEN' ? `<button type="button" class="btn-danger" data-cancel-cita="${c.CitaID}">Cancelar</button>` : '—'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('formNuevaCita').addEventListener('submit', async (e) => {
      e.preventDefault();
      const rawDT = document.getElementById('citaFechaHora').value;
      const srvVal = document.getElementById('citaServicioID').value;
      try {
        await apiFetch('/api/citas', {
          method: 'POST',
          body: JSON.stringify({
            MascotaID: Number(document.getElementById('citaMascotaID').value),
            VeterinarioID: Number(document.getElementById('citaVetID').value),
            FechaHora: rawDT.replace('T', ' ') + ':00',
            DuracionMin: Number(document.getElementById('citaDuracion').value),
            Motivo: document.getElementById('citaMotivo').value.trim(),
            Servicios: srvVal ? [Number(srvVal)] : []
          })
        });
        showToast('Cita agendada correctamente.');
        renderAgenda();
      } catch (err) {
        showToast(err.message);
      }
    });

    document.getElementById('tablaCitasBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-cancel-cita]');
      if (!btn) return;
      const razon = window.prompt('Motivo de cancelación:');
      if (!razon) return;
      try {
        await apiFetch(`/api/citas/${btn.dataset.cancelCita}/cancelar`, {
          method: 'PATCH',
          body: JSON.stringify({ RazonCancela: razon })
        });
        showToast('Cita cancelada.');
        renderAgenda();
      } catch (err) {
        showToast(err.message);
      }
    });
  } catch (err) {
    main.innerHTML = `<div class="card">${escapeHTML(err.message)}</div>`;
  }
}

// 3. CLIENTES Y MASCOTAS
// 3. CLIENTES Y MASCOTAS
async function renderPacientes() {
  const main = document.getElementById('mainContent');
  main.innerHTML = `<div class="card">Cargando clientes y mascotas...</div>`;
  try {
    const [{ data: clientes }, { data: mascotas }] = await Promise.all([
      apiFetch('/api/clientes'),
      apiFetch('/api/mascotas')
    ]);

    main.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Registrar Nuevo Cliente</h3></div>
          <form id="formNuevoCliente" class="form-grid">
            <div class="form-group"><label>Nombre Completo</label><input id="cliNombre" maxlength="100" class="input-control" required /></div>
            <div class="form-group"><label>Identidad</label><input id="cliIdentidad" maxlength="15" placeholder="0801-1990-00000" class="input-control" /></div>
            <div class="form-group"><label>Celular</label><input id="cliCelular" maxlength="20" placeholder="9999-9999" class="input-control" /></div>
            <div class="form-group"><label>Correo</label><input id="cliEmail" type="email" maxlength="60" class="input-control" /></div>
            <div class="form-group col-span-all"><label>Dirección</label><input id="cliDireccion" maxlength="255" class="input-control" /></div>
            <div class="form-group col-span-all"><button type="submit" class="btn-primary">Guardar Cliente</button></div>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Registrar Nueva Mascota</h3></div>
          <form id="formNuevaMascota" class="form-grid">
            <div class="form-group">
              <label>Propietario</label>
              <select id="masClienteID" class="input-control" required>
                ${clientes.map((c) => `<option value="${c.ClienteID}">${escapeHTML(c.Nombre)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group"><label>Nombre Mascota</label><input id="masNombre" maxlength="50" class="input-control" required /></div>
            <div class="form-group">
              <label>Especie</label>
              <select id="masEspecieID" class="input-control" required>
                ${catalogos.especies.map((e) => `<option value="${e.EspecieID}">${escapeHTML(e.Nombre)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label>Raza (Opcional)</label>
              <select id="masRazaID" class="input-control"></select>
            </div>
            <div class="form-group">
              <label>Sexo</label>
              <select id="masSexo" class="input-control" required>
                <option value="M">Macho (M)</option>
                <option value="H">Hembra (H)</option>
              </select>
            </div>
            <div class="form-group"><label>Peso (kg)</label><input id="masPeso" type="number" step="0.01" min="0.01" max="1500" class="input-control" /></div>
            <div class="form-group col-span-all"><button type="submit" class="btn-primary">Guardar Mascota</button></div>
          </form>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">Pacientes Activos (${mascotas.length})</h3>
          <input id="filtroPacientesInput" type="search" placeholder="Filtrar por mascota, especie o propietario..." class="input-control search-input-compact" />
        </div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>ID</th><th>Mascota</th><th>Especie / Raza</th><th>Sexo</th><th>Peso</th><th>Propietario</th><th>Historial</th></tr></thead>
            <tbody id="tablaMascotasBody">
              ${mascotas.map((m) => `
                <tr>
                  <td>#${m.MascotaID}</td>
                  <td><strong>${escapeHTML(m.Nombre)}</strong></td>
                  <td>${escapeHTML(m.EspecieNombre)} / ${escapeHTML(m.RazaNombre || 'Criollo')}</td>
                  <td>${escapeHTML(m.Sexo)}</td>
                  <td>${m.Peso ? escapeHTML(m.Peso) + ' kg' : '—'}</td>
                  <td>${escapeHTML(m.Propietario)} (${escapeHTML(m.Celular || 'S/N')})</td>
                  <td><button type="button" class="btn-secondary" data-ver-historial="${m.MascotaID}">Ver Expediente</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div id="expedienteModal" class="modal-backdrop hidden" role="dialog" aria-modal="true">
        <div class="modal-card">
          <div class="modal-header">
            <div>
              <h3 id="modalPacienteTitulo">Expediente Clínico</h3>
              <p id="modalPacienteSub" class="modal-sub"></p>
            </div>
            <button type="button" id="cerrarModalExpediente" class="btn-secondary">Cerrar</button>
          </div>
          <div id="modalExpedienteBody" class="modal-body"></div>
        </div>
      </div>
    `;

    const especieSelect = document.getElementById('masEspecieID');
    const razaSelect = document.getElementById('masRazaID');
    function updateRazasByEspecie() {
      const espID = Number(especieSelect.value);
      const filtradas = catalogos.razas.filter((r) => Number(r.EspecieID) === espID);
      razaSelect.innerHTML = `<option value="">-- Mestizo / No especificada --</option>` +
        filtradas.map((r) => `<option value="${r.RazaID}">${escapeHTML(r.Nombre)}</option>`).join('');
    }
    especieSelect.addEventListener('change', updateRazasByEspecie);
    updateRazasByEspecie();

    // Filtro instantáneo en tabla de pacientes
    document.getElementById('filtroPacientesInput').addEventListener('input', (e) => {
      const term = e.target.value.trim().toLowerCase();
      document.querySelectorAll('#tablaMascotasBody tr').forEach((tr) => {
        tr.classList.toggle('hidden', term !== '' && !tr.textContent.toLowerCase().includes(term));
      });
    });

    document.getElementById('formNuevoCliente').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/clientes', {
          method: 'POST',
          body: JSON.stringify({
            Nombre: document.getElementById('cliNombre').value.trim(),
            Identidad: document.getElementById('cliIdentidad').value.trim(),
            Celular: document.getElementById('cliCelular').value.trim(),
            Email: document.getElementById('cliEmail').value.trim(),
            Direccion: document.getElementById('cliDireccion').value.trim()
          })
        });
        showToast('Cliente registrado.');
        renderPacientes();
      } catch (err) {
        showToast(err.message);
      }
    });

    document.getElementById('formNuevaMascota').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/mascotas', {
          method: 'POST',
          body: JSON.stringify({
            ClienteID: Number(document.getElementById('masClienteID').value),
            Nombre: document.getElementById('masNombre').value.trim(),
            EspecieID: Number(especieSelect.value),
            RazaID: razaSelect.value ? Number(razaSelect.value) : null,
            Sexo: document.getElementById('masSexo').value,
            Peso: document.getElementById('masPeso').value
          })
        });
        showToast('Mascota registrada.');
        renderPacientes();
      } catch (err) {
        showToast(err.message);
      }
    });

    const modal = document.getElementById('expedienteModal');
    const cerrarModal = () => modal.classList.add('hidden');
    document.getElementById('cerrarModalExpediente').addEventListener('click', cerrarModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) cerrarModal();
    });

    document.getElementById('tablaMascotasBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-ver-historial]');
      if (!btn) return;
      const body = document.getElementById('modalExpedienteBody');
      body.innerHTML = `<p class="text-muted">Cargando expediente clínico...</p>`;
      modal.classList.remove('hidden');

      try {
        const { mascota, consultas = [], vacunas = [], recetas = [] } = await apiFetch(`/api/mascotas/${btn.dataset.verHistorial}/historial`);
        document.getElementById('modalPacienteTitulo').textContent = `Expediente #${mascota.MascotaID} — ${mascota.Nombre}`;
        document.getElementById('modalPacienteSub').textContent = `${mascota.EspecieNombre} / ${mascota.RazaNombre || 'Criollo'} • Propietario: ${mascota.Propietario}`;

        body.innerHTML = `
          <div class="ficha-grid">
            <div class="ficha-item"><span>Sexo / Esterilizado</span><strong>${mascota.Sexo === 'H' ? 'Hembra (H)' : 'Macho (M)'} • ${mascota.Esterilizado ? 'Sí' : 'No'}</strong></div>
            <div class="ficha-item"><span>Peso Actual</span><strong>${mascota.Peso ? escapeHTML(mascota.Peso) + ' kg' : '—'}</strong></div>
            <div class="ficha-item"><span>Nacimiento / Color</span><strong>${mascota.FechaNacimiento ? escapeHTML(String(mascota.FechaNacimiento).slice(0, 10)) : '—'} • ${escapeHTML(mascota.Color || '—')}</strong></div>
            <div class="ficha-item"><span>Contacto Propietario</span><strong>${escapeHTML(mascota.Celular || mascota.Telefono || 'S/N')}</strong></div>
            <div class="ficha-item col-span-all"><span>Observaciones Clínicas</span><strong>${escapeHTML(mascota.Observaciones || 'Sin observaciones registradas.')}</strong></div>
          </div>

          <div>
            <h4 class="card-title">Historial de Consultas y Atenciones (${consultas.length})</h4>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Fecha</th><th>Veterinario</th><th>Signos Vitales</th><th>Motivo / Síntomas</th><th>Diagnóstico</th><th>Tratamiento</th><th>Estado</th></tr></thead>
                <tbody>
                  ${consultas.length === 0 ? '<tr><td colspan="7">Sin citas ni consultas registradas para este paciente.</td></tr>' : consultas.map((h) => `
                    <tr>
                      <td>${formatDateTime(h.FechaHora)}</td>
                      <td>${escapeHTML(h.Veterinario)}</td>
                      <td>${h.Peso ? escapeHTML(h.Peso) + ' kg' : '—'} / ${h.Temperatura ? escapeHTML(h.Temperatura) + ' °C' : '—'}</td>
                      <td><strong>${escapeHTML(h.Motivo)}</strong>${h.Sintomas ? '<br><small>' + escapeHTML(h.Sintomas) + '</small>' : ''}</td>
                      <td>${escapeHTML(h.Diagnostico || 'Pendiente de atención')}</td>
                      <td>${escapeHTML(h.Tratamiento || '—')}</td>
                      <td><span class="badge badge-${escapeHTML(String(h.Estado).toLowerCase())}">${escapeHTML(h.Estado)}</span></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h4 class="card-title">Vacunaciones Aplicadas (${vacunas.length})</h4>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Vacuna</th><th>Lote</th><th>Fecha Aplicación</th><th>Próxima Dosis</th></tr></thead>
                <tbody>
                  ${vacunas.length === 0 ? '<tr><td colspan="4">Sin vacunas registradas.</td></tr>' : vacunas.map((v) => `
                    <tr>
                      <td><strong>${escapeHTML(v.Vacuna)}</strong></td>
                      <td>${escapeHTML(v.Lote || '—')}</td>
                      <td>${escapeHTML(String(v.FechaAplicacion).slice(0, 10))}</td>
                      <td>${v.ProximaDosis ? escapeHTML(String(v.ProximaDosis).slice(0, 10)) : '—'}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h4 class="card-title">Recetas Médicas (${recetas.length})</h4>
            <div class="table-wrap">
              <table>
                <thead><tr><th>Fecha</th><th>Medicamento</th><th>Dosis</th><th>Frecuencia</th><th>Duración</th><th>Indicaciones</th></tr></thead>
                <tbody>
                  ${recetas.length === 0 ? '<tr><td colspan="6">Sin recetas emitidas.</td></tr>' : recetas.map((r) => `
                    <tr>
                      <td>${formatDateTime(r.Fecha)}</td>
                      <td><strong>${escapeHTML(r.Medicamento)}</strong></td>
                      <td>${escapeHTML(r.Dosis || '—')}</td>
                      <td>${escapeHTML(r.Frecuencia || '—')}</td>
                      <td>${escapeHTML(r.Duracion || '—')}</td>
                      <td>${escapeHTML(r.Indicaciones || '—')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      } catch (err) {
        cerrarModal();
        showToast(err.message);
      }
    });
  } catch (err) {
    main.innerHTML = `<div class="card">${escapeHTML(err.message)}</div>`;
  }
}

// 4. CONSULTA MÉDICA, VACUNAS, RECETA Y CAJA
async function renderAtencionYCaja() {
  const main = document.getElementById('mainContent');
  main.innerHTML = `<div class="card">Cargando citas pendientes y comprobantes...</div>`;
  try {
    const [{ data: citas }, pagosRes] = await Promise.all([
      apiFetch('/api/citas'),
      currentUser.RolID !== 3 ? apiFetch('/api/pagos') : Promise.resolve({ data: [] })
    ]);
    const pendientes = citas.filter((c) => c.Estado === 'PEN');
    const porCobrar = citas.filter((c) => c.Estado === 'ATE' && c.AtencionID && !c.PagoID);

    const serviciosOptions = catalogos.servicios
      .map((s) => `<option value="${s.ServicioID}">${escapeHTML(s.Nombre)} — L. ${escapeHTML(s.Precio)}</option>`)
      .join('');

    main.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Registrar Atención Clínica (Cambia cita a ATE)</h3></div>
          ${pendientes.length === 0 ? '<p class="text-muted">No hay citas pendientes por atender.</p>' : `
            <form id="formAtencion" class="form-grid">
              <div class="form-group col-span-all">
                <label>Cita Pendiente</label>
                <select id="ateCitaID" class="input-control" required>
                  ${pendientes.map((c) => `<option value="${c.CitaID}">#${c.CitaID} — ${escapeHTML(c.Mascota)} (${escapeHTML(c.Propietario)})</option>`).join('')}
                </select>
              </div>
              <div class="form-group"><label>Peso (kg)</label><input id="atePeso" type="number" step="0.01" min="0.01" max="1500" class="input-control" /></div>
              <div class="form-group"><label>Temperatura (\u00B0C)</label><input id="ateTemp" type="number" step="0.1" min="30" max="45" class="input-control" /></div>
              <div class="form-group col-span-all"><label>Diagnóstico</label><input id="ateDiagnostico" maxlength="255" class="input-control" required /></div>
              <div class="form-group col-span-all"><label>Tratamiento</label><input id="ateTratamiento" maxlength="255" class="input-control" /></div>

              <div class="sub-section-title">Servicios Aplicados en Consulta</div>
              <div class="form-group col-span-all">
                <div id="serviciosContainer" class="service-list">
                  <div class="service-row">
                    <select class="input-control srv-select" required>${serviciosOptions}</select>
                    <input type="number" class="input-control srv-cant" min="1" max="50" value="1" required />
                    <span></span>
                  </div>
                </div>
                <button type="button" id="btnAddServicio" class="btn-secondary" style="margin-top:0.5rem;">+ Agregar otro servicio</button>
              </div>

              <div class="sub-section-title">Vacunación Aplicada (Opcional)</div>
              <div class="form-group">
                <label>Vacuna</label>
                <select id="ateVacunaID" class="input-control">
                  <option value="">-- Ninguna --</option>
                  ${catalogos.vacunas.map((v) => `<option value="${v.VacunaID}">${escapeHTML(v.Nombre)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group"><label>Lote</label><input id="ateVacunaLote" maxlength="30" class="input-control" /></div>

              <div class="sub-section-title">Receta Médica (Opcional)</div>
              <div class="form-group"><label>Medicamento</label><input id="ateRecetaMed" maxlength="80" class="input-control" /></div>
              <div class="form-group"><label>Dosis / Frecuencia</label><input id="ateRecetaDosis" maxlength="50" placeholder="1 tab c/12h" class="input-control" /></div>

              <div class="form-group col-span-all"><button type="submit" class="btn-primary">Finalizar Atención</button></div>
            </form>
          `}
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Cobro en Caja (Trigger calcula SubTotal + 15% ISV)</h3></div>
          ${porCobrar.length === 0 ? '<p class="text-muted">No hay atenciones pendientes de cobro.</p>' : `
            <form id="formPago" class="form-grid">
              <div class="form-group col-span-all">
                <label>Atención Realizada</label>
                <select id="pagoAtencionSelect" class="input-control" required>
                  ${porCobrar.map((c) => `<option value="${c.AtencionID}">Atención #${c.AtencionID} — ${escapeHTML(c.Mascota)} (${escapeHTML(c.Propietario)})</option>`).join('')}
                </select>
              </div>
              <div class="form-group col-span-all">
                <label>Método de Pago</label>
                <select id="pagoMetodoID" class="input-control" required>
                  ${catalogos.metodosPago.map((mp) => `<option value="${mp.MetodoPagoID}">${escapeHTML(mp.Nombre)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group col-span-all"><button type="submit" class="btn-primary">Emitir Cobro</button></div>
            </form>
          `}
        </div>
      </div>

      ${currentUser.RolID !== 3 ? `
        <div class="card">
          <div class="card-header"><h3 class="card-title">Comprobantes Emitidos Recientes</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>PagoID</th><th>Fecha</th><th>Cliente / Mascota</th><th>Método</th><th>SubTotal</th><th>ISV</th><th>Total</th><th>Estado</th>${currentUser.RolID === 1 ? '<th>Acción</th>' : ''}</tr></thead>
              <tbody id="tablaPagosBody">
                ${pagosRes.data.length === 0 ? '<tr><td colspan="9">Sin comprobantes registrados.</td></tr>' : pagosRes.data.map((p) => `
                  <tr>
                    <td>#${p.PagoID}</td>
                    <td>${formatDateTime(p.Fecha)}</td>
                    <td><strong>${escapeHTML(p.Cliente)}</strong> (${escapeHTML(p.Mascota)})</td>
                    <td>${escapeHTML(p.MetodoPago)}</td>
                    <td>L. ${Number(p.SubTotal).toFixed(2)}</td>
                    <td>L. ${Number(p.ISV).toFixed(2)}</td>
                    <td><strong>L. ${Number(p.Total).toFixed(2)}</strong></td>
                    <td><span class="badge badge-${escapeHTML(String(p.Estado).toLowerCase())}">${escapeHTML(p.Estado)}</span></td>
                    ${currentUser.RolID === 1 ? `<td>${p.Estado === 'NOR' ? `<button type="button" class="btn-danger" data-anular-pago="${p.PagoID}">Anular</button>` : '—'}</td>` : ''}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}
    `;

    const btnAddSrv = document.getElementById('btnAddServicio');
    if (btnAddSrv) {
      btnAddSrv.addEventListener('click', () => {
        const container = document.getElementById('serviciosContainer');
        const row = document.createElement('div');
        row.className = 'service-row';
        row.innerHTML = `
          <select class="input-control srv-select" required>${serviciosOptions}</select>
          <input type="number" class="input-control srv-cant" min="1" max="50" value="1" required />
          <button type="button" class="btn-danger btn-remove-srv">X</button>
        `;
        row.querySelector('.btn-remove-srv').addEventListener('click', () => row.remove());
        container.appendChild(row);
      });
    }

    const formAte = document.getElementById('formAtencion');
    if (formAte) {
      formAte.addEventListener('submit', async (e) => {
        e.preventDefault();
        const vacID = document.getElementById('ateVacunaID').value;
        const med = document.getElementById('ateRecetaMed').value.trim();
        const serviciosRows = Array.from(document.querySelectorAll('#serviciosContainer .service-row')).map((row) => ({
          ServicioID: Number(row.querySelector('.srv-select').value),
          Cantidad: Number(row.querySelector('.srv-cant').value || 1)
        }));

        try {
          await apiFetch('/api/atenciones', {
            method: 'POST',
            body: JSON.stringify({
              CitaID: Number(document.getElementById('ateCitaID').value),
              Peso: document.getElementById('atePeso').value,
              Temperatura: document.getElementById('ateTemp').value,
              Diagnostico: document.getElementById('ateDiagnostico').value.trim(),
              Tratamiento: document.getElementById('ateTratamiento').value.trim(),
              Servicios: serviciosRows,
              Vacuna: vacID ? { VacunaID: Number(vacID), Lote: document.getElementById('ateVacunaLote').value.trim() } : null,
              Receta: med ? { Medicamento: med, Dosis: document.getElementById('ateRecetaDosis').value.trim() || 'Según indicación' } : null
            })
          });
          showToast('Atención guardada. Cita marcada como ATE.');
          renderAtencionYCaja();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    const formPago = document.getElementById('formPago');
    if (formPago) {
      formPago.addEventListener('submit', async (e) => {
        e.preventDefault();
        const sel = document.getElementById('pagoAtencionSelect');
        try {
          const res = await apiFetch('/api/pagos', {
            method: 'POST',
            body: JSON.stringify({
              AtencionID: Number(sel.value),
              MetodoPagoID: Number(document.getElementById('pagoMetodoID').value)
            })
          });
          showToast(`Cobro #${res.pago.PagoID} registrado. Total: L. ${res.pago.Total}`);
          renderAtencionYCaja();
        } catch (err) {
          showToast(err.message);
        }
      });
    }

    const tablaPagos = document.getElementById('tablaPagosBody');
    if (tablaPagos) {
      tablaPagos.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-anular-pago]');
        if (!btn) return;
        const razon = window.prompt('Motivo de anulación del comprobante:');
        if (!razon) return;
        try {
          await apiFetch(`/api/pagos/${btn.dataset.anularPago}/anular`, {
            method: 'PATCH',
            body: JSON.stringify({ RazonAnula: razon })
          });
          showToast('Comprobante anulado correctamente.');
          renderAtencionYCaja();
        } catch (err) {
          showToast(err.message);
        }
      });
    }
  } catch (err) {
    main.innerHTML = `<div class="card">${escapeHTML(err.message)}</div>`;
  }
}

// 5. REPORTES FINANCIEROS
async function renderReportes() {
  const main = document.getElementById('mainContent');
  main.innerHTML = `<div class="card">Cargando reportes financieros...</div>`;
  try {
    const { ingresosMes, ingresosServicio } = await apiFetch('/api/reportes');
    main.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3 class="card-title">Ingresos Mensuales (vwIngresosMes)</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Periodo</th><th>Pagos</th><th>SubTotal</th><th>ISV</th><th>Total</th></tr></thead>
              <tbody>
                ${ingresosMes.length === 0 ? '<tr><td colspan="5">Sin pagos registrados.</td></tr>' : ingresosMes.map((m) => `
                  <tr>
                    <td><strong>${escapeHTML(m.Periodo ?? m.Mes)}</strong></td>
                    <td>${escapeHTML(m.CantidadPagos ?? m.Pagos)}</td>
                    <td>L. ${Number(m.TotalSubTotal ?? m.SubTotal ?? 0).toFixed(2)}</td>
                    <td>L. ${Number(m.TotalISV ?? m.ISV ?? 0).toFixed(2)}</td>
                    <td><strong>L. ${Number(m.TotalIngresos ?? m.Total ?? 0).toFixed(2)}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3 class="card-title">Ingresos por Servicio (vwIngresosServicio)</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Servicio</th><th>Categoría</th><th>Veces</th><th>Ingreso</th></tr></thead>
              <tbody>
                ${ingresosServicio.length === 0 ? '<tr><td colspan="4">Sin servicios facturados.</td></tr>' : ingresosServicio.map((s) => `
                  <tr>
                    <td><strong>${escapeHTML(s.Servicio)}</strong></td>
                    <td>${escapeHTML(s.Categoria)}</td>
                    <td>${escapeHTML(s.VecesAplicado ?? s.Veces)}</td>
                    <td><strong>L. ${Number(s.TotalGenerado ?? s.Ingreso ?? 0).toFixed(2)}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    main.innerHTML = `<div class="card">${escapeHTML(err.message)}</div>`;
  }
}

// 6. CAMBIO DE CONTRASEÑA
function renderSeguridadCuenta() {
  const main = document.getElementById('mainContent');
  main.innerHTML = `
    <div class="card" style="max-width:30rem;">
      <div class="card-header"><h3 class="card-title">Actualizar Contraseña de Usuario</h3></div>
      <form id="formCambiarClave" class="login-form" style="padding:0;">
        <div class="form-group">
          <label>Contraseña Actual</label>
          <input id="claveActualInput" type="password" maxlength="72" class="input-control" required />
        </div>
        <div class="form-group">
          <label>Nueva Contraseña (mín. 10 caracteres, mayúscula, minúscula y número)</label>
          <input id="claveNuevaInput" type="password" minlength="10" maxlength="72" class="input-control" required />
        </div>
        <button type="submit" class="btn-primary">Guardar Nueva Contraseña</button>
      </form>
    </div>
  `;

  document.getElementById('formCambiarClave').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await apiFetch('/api/cambiar-clave', {
        method: 'POST',
        body: JSON.stringify({
          ClaveActual: document.getElementById('claveActualInput').value,
          ClaveNueva: document.getElementById('claveNuevaInput').value
        })
      });
      document.getElementById('claveActualInput').value = '';
      document.getElementById('claveNuevaInput').value = '';
      showToast('Contraseña actualizada correctamente.');
    } catch (err) {
      showToast(err.message);
    }
  });
}

// 7. GESTIÓN DE USUARIOS (SOLO ADMINISTRADOR)
async function renderUsuariosAdmin() {
  const main = document.getElementById('mainContent');
  main.innerHTML = `<div class="card">Cargando cuentas de usuario...</div>`;
  try {
    const { data } = await apiFetch('/api/usuarios');
    main.innerHTML = `
      <div class="card">
        <div class="card-header"><h3 class="card-title">Crear Nueva Cuenta de Personal</h3></div>
        <form id="formNuevoUsuario" class="form-grid">
          <div class="form-group"><label>UsuarioID</label><input id="usrID" maxlength="16" placeholder="vet2 / caja1" class="input-control" required /></div>
          <div class="form-group">
            <label>Rol</label>
            <select id="usrRol" class="input-control" required>
              <option value="2">Recepcionista</option>
              <option value="3">Veterinario</option>
              <option value="1">Administrador</option>
            </select>
          </div>
          <div class="form-group"><label>Nombre Completo</label><input id="usrNombre" maxlength="100" class="input-control" required /></div>
          <div class="form-group"><label>Correo</label><input id="usrEmail" type="email" maxlength="60" class="input-control" required /></div>
          <div class="form-group"><label>Contraseña Inicial (mín. 10 chars)</label><input id="usrClave" type="password" minlength="10" maxlength="72" class="input-control" required /></div>
          <div class="form-group flex-end"><button type="submit" class="btn-primary btn-full">Crear Usuario</button></div>
        </form>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Usuarios Registrados</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>UsuarioID</th><th>Nombre</th><th>Rol</th><th>Email</th><th>Último Acceso</th><th>Estado</th><th>Acción</th></tr></thead>
            <tbody id="tablaUsuariosBody">
              ${data.map((u) => `
                <tr>
                  <td><strong>${escapeHTML(u.UsuarioID)}</strong></td>
                  <td>${escapeHTML(u.Nombre)}</td>
                  <td>${escapeHTML(u.RolNombre)}</td>
                  <td>${escapeHTML(u.Email)}</td>
                  <td>${formatDateTime(u.UltimoAcceso)}</td>
                  <td><span class="badge badge-${u.Activo === 1 ? 'ate' : 'can'}">${u.Activo === 1 ? 'Activo' : 'Inactivo'}</span></td>
                  <td>
                    ${u.UsuarioID !== currentUser.UsuarioID ? `
                      <button type="button" class="${u.Activo === 1 ? 'btn-danger' : 'btn-secondary'}" data-toggle-usr="${escapeHTML(u.UsuarioID)}" data-next-state="${u.Activo === 1 ? 0 : 1}">
                        ${u.Activo === 1 ? 'Desactivar' : 'Activar'}
                      </button>
                    ` : '—'}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('formNuevoUsuario').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiFetch('/api/usuarios', {
          method: 'POST',
          body: JSON.stringify({
            UsuarioID: document.getElementById('usrID').value.trim(),
            RolID: Number(document.getElementById('usrRol').value),
            Nombre: document.getElementById('usrNombre').value.trim(),
            Email: document.getElementById('usrEmail').value.trim(),
            Clave: document.getElementById('usrClave').value
          })
        });
        showToast('Usuario creado exitosamente.');
        renderUsuariosAdmin();
      } catch (err) {
        showToast(err.message);
      }
    });

    document.getElementById('tablaUsuariosBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-toggle-usr]');
      if (!btn) return;
      try {
        await apiFetch(`/api/usuarios/${encodeURIComponent(btn.dataset.toggleUsr)}/estado`, {
          method: 'PATCH',
          body: JSON.stringify({ Activo: Number(btn.dataset.nextState) })
        });
        showToast('Estado de cuenta actualizado.');
        renderUsuariosAdmin();
      } catch (err) {
        showToast(err.message);
      }
    });
  } catch (err) {
    main.innerHTML = `<div class="card">${escapeHTML(err.message)}</div>`;
  }
}

// 8. BITÁCORA DE AUDITORÍA
async function renderBitacora() {
  const main = document.getElementById('mainContent');
  main.innerHTML = `<div class="card">Consultando bitácora...</div>`;
  try {
    const { data } = await apiFetch('/api/bitacora');
    main.innerHTML = `
      <div class="card">
        <div class="card-header"><h3 class="card-title">Auditoría del Sistema (Últimos 100 eventos inmutables)</h3></div>
        <div class="table-wrap">
          <table>
            <thead><tr><th>ID</th><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Detalle</th></tr></thead>
            <tbody>
              ${data.map((b) => `
                <tr>
                  <td>#${b.BitacoraID}</td>
                  <td>${formatDateTime(b.Fecha)}</td>
                  <td><strong>${escapeHTML(b.UsuarioID)}</strong></td>
                  <td>${escapeHTML(b.Accion)}</td>
                  <td>${escapeHTML(b.Detalle || '—')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (err) {
    main.innerHTML = `<div class="card">${escapeHTML(err.message)}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('loginForm').addEventListener('submit', handleLoginSubmit);
  document.getElementById('logoutBtn').addEventListener('click', handleLogout);
  document.getElementById('togglePassBtn').addEventListener('click', () => {
    const input = document.getElementById('loginClave');
    const btn = document.getElementById('togglePassBtn');
    const isPass = input.type === 'password';
    input.type = isPass ? 'text' : 'password';
    btn.textContent = isPass ? 'Ocultar' : 'Ver';
  });
  document.getElementById('sidebarNav').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-nav]');
    if (btn) navigateTo(btn.dataset.nav);
  });
  checkAuthSession();
});
