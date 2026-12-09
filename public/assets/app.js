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
  if (resp.status === 401 && url !== '/api/login') {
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
    bitacora: 'Bitácora de Auditoría'
  };
  document.getElementById('pageTitle').textContent = titles[view] || 'VETCONTROL';

  if (view === 'dashboard') renderDashboard();
  else if (view === 'agenda') renderAgenda();
  else if (view === 'pacientes') renderPacientes();
  else if (view === 'atencion') renderAtencionYCaja();
  else if (view === 'reportes') renderReportes();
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
            <div class="form-group"><label>Peso (kg)</label><input id="masPeso" type="number" step="0.01" min="0" class="input-control" /></div>
            <div class="form-group col-span-all"><button type="submit" class="btn-primary">Guardar Mascota</button></div>
          </form>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">Pacientes Activos</h3></div>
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
                  <td><button type="button" class="btn-secondary" data-ver-historial="${m.MascotaID}" data-nombre-mascota="${escapeHTML(m.Nombre)}">Ver Expediente</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div id="historialBox" class="card hidden"></div>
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

    document.getElementById('tablaMascotasBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-ver-historial]');
      if (!btn) return;
      try {
        const { data } = await apiFetch(`/api/mascotas/${btn.dataset.verHistorial}/historial`);
        const box = document.getElementById('historialBox');
        box.classList.remove('hidden');
        box.innerHTML = `
          <div class="card-header"><h3 class="card-title">Expediente Clínico: ${escapeHTML(btn.dataset.nombreMascota)}</h3></div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>Fecha</th><th>Veterinario</th><th>Motivo</th><th>Diagnóstico</th><th>Tratamiento</th></tr></thead>
              <tbody>
                ${data.length === 0 ? '<tr><td colspan="5">Sin historial previo.</td></tr>' : data.map((h) => `
                  <tr>
                    <td>${formatDateTime(h.FechaHora)}</td>
                    <td>${escapeHTML(h.Veterinario)}</td>
                    <td>${escapeHTML(h.Motivo)}</td>
                    <td>${escapeHTML(h.Diagnostico || 'Pendiente de atención')}</td>
                    <td>${escapeHTML(h.Tratamiento || '—')}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        `;
      } catch (err) {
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
  main.innerHTML = `<div class="card">Cargando citas pendientes y atenciones por cobrar...</div>`;
  try {
    const { data: citas } = await apiFetch('/api/citas');
    const pendientes = citas.filter((c) => c.Estado === 'PEN');
    const porCobrar = citas.filter((c) => c.Estado === 'ATE' && c.AtencionID && !c.PagoID);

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
              <div class="form-group"><label>Peso (kg)</label><input id="atePeso" type="number" step="0.01" min="0" class="input-control" /></div>
              <div class="form-group"><label>Temperatura (°C)</label><input id="ateTemp" type="number" step="0.1" class="input-control" /></div>
              <div class="form-group col-span-all"><label>Diagnóstico</label><input id="ateDiagnostico" maxlength="255" class="input-control" required /></div>
              <div class="form-group col-span-all"><label>Tratamiento</label><input id="ateTratamiento" maxlength="255" class="input-control" /></div>
              <div class="form-group col-span-all">
                <label>Servicio Principal Aplicado</label>
                <select id="ateServicioID" class="input-control" required>
                  ${catalogos.servicios.map((s) => `<option value="${s.ServicioID}">${escapeHTML(s.Nombre)} — L. ${escapeHTML(s.Precio)}</option>`).join('')}
                </select>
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
                  ${porCobrar.map((c) => `<option value="${c.AtencionID}" data-cliente="${c.ClienteID}">Atención #${c.AtencionID} — ${escapeHTML(c.Mascota)} (${escapeHTML(c.Propietario)})</option>`).join('')}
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
    `;

    const formAte = document.getElementById('formAtencion');
    if (formAte) {
      formAte.addEventListener('submit', async (e) => {
        e.preventDefault();
        const vacID = document.getElementById('ateVacunaID').value;
        const med = document.getElementById('ateRecetaMed').value.trim();
        try {
          await apiFetch('/api/atenciones', {
            method: 'POST',
            body: JSON.stringify({
              CitaID: Number(document.getElementById('ateCitaID').value),
              Peso: document.getElementById('atePeso').value,
              Temperatura: document.getElementById('ateTemp').value,
              Diagnostico: document.getElementById('ateDiagnostico').value.trim(),
              Tratamiento: document.getElementById('ateTratamiento').value.trim(),
              Servicios: [{ ServicioID: Number(document.getElementById('ateServicioID').value), Cantidad: 1 }],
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
        const selectedOpt = sel.options[sel.selectedIndex];
        try {
          const res = await apiFetch('/api/pagos', {
            method: 'POST',
            body: JSON.stringify({
              AtencionID: Number(sel.value),
              ClienteID: Number(selectedOpt.dataset.cliente),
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

// 6. BITÁCORA DE AUDITORÍA
async function renderBitacora() {
  const main = document.getElementById('mainContent');
  main.innerHTML = `<div class="card">Consultando bitácora...</div>`;
  try {
    const { data } = await apiFetch('/api/bitacora');
    main.innerHTML = `
      <div class="card">
        <div class="card-header"><h3 class="card-title">Auditoría del Sistema (Últimos 100 eventos)</h3></div>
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
