// app.js
// Lógica principal de la SPA: login, alta, checador, panel admin, localStorage

// ----- Estado global -----
let trabajadores = [];
let currentStream = null;
let currentView = null; // 'alta' | 'checador' | 'panel'
let modelsReady = false;

// ----- Utilidades de localStorage -----
function loadTrabajadores() {
  const data = localStorage.getItem('trabajadores');
  trabajadores = data ? JSON.parse(data) : [];
}

function saveTrabajadores() {
  localStorage.setItem('trabajadores', JSON.stringify(trabajadores));
}

function setAdminSession(active) {
  localStorage.setItem('adminSession', active ? 'true' : 'false');
}

function getAdminSession() {
  return localStorage.getItem('adminSession') === 'true';
}

// ----- Utilidades de fecha y turnos -----
function getTodayDateString() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function isWeekday(date) {
  const day = date.getDay(); // 0 domingo, 6 sábado
  return day >= 1 && day <= 5;
}

function parseTurno(turno) {
  // Devuelve {startHour, startMinute}
  switch (turno) {
    case '8am-4pm':
      return { startHour: 8, startMinute: 0 };
    case '9am-5pm':
      return { startHour: 9, startMinute: 0 };
    case '10am-6pm':
      return { startHour: 10, startMinute: 0 };
    default:
      return { startHour: 9, startMinute: 0 };
  }
}

// ----- Manejo de cámara -----
async function startCamera(videoElement, errorElement) {
  stopCamera();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    currentStream = stream;
    videoElement.srcObject = stream;
    errorElement.textContent = '';
  } catch (err) {
    console.error(err);
    errorElement.textContent = 'No se pudo acceder a la cámara. Verifica permisos y dispositivo.';
  }
}

function stopCamera() {
  if (currentStream) {
    currentStream.getTracks().forEach(t => t.stop());
    currentStream = null;
  }
}

// ----- SPA: vistas -----
function showLoginView() {
  stopCamera();
  document.getElementById('view-login').classList.remove('hidden');
  document.getElementById('view-main').classList.add('hidden');
}

function showMainView() {
  document.getElementById('view-login').classList.add('hidden');
  document.getElementById('view-main').classList.remove('hidden');
  // Por defecto, mostrar alta
  navigateTo('alta');
}

function hideAllSubViews() {
  document.getElementById('subview-alta').classList.add('hidden');
  document.getElementById('subview-checador').classList.add('hidden');
  document.getElementById('subview-panel').classList.add('hidden');
}

async function navigateTo(view) {
  hideAllSubViews();
  stopCamera();
  currentView = view;

  if (view === 'alta') {
    document.getElementById('subview-alta').classList.remove('hidden');
    const video = document.getElementById('alta-video');
    const error = document.getElementById('alta-error');
    await startCamera(video, error);
  } else if (view === 'checador') {
    document.getElementById('subview-checador').classList.remove('hidden');
    const video = document.getElementById('checador-video');
    const error = document.getElementById('checador-error');
    await startCamera(video, error);
  } else if (view === 'panel') {
    document.getElementById('subview-panel').classList.remove('hidden');
    recalculateFaltas();
    renderPanel();
  }
}

// ----- Login -----
function setupLogin() {
  const btnLogin = document.getElementById('btn-login');
  const inputUser = document.getElementById('login-username');
  const inputPass = document.getElementById('login-password');
  const error = document.getElementById('login-error');

  btnLogin.addEventListener('click', () => {
    const user = inputUser.value.trim();
    const pass = inputPass.value.trim();

    if (user === 'Admin' && pass === '1234') {
      setAdminSession(true);
      error.classList.add('hidden');
      error.textContent = '';
      showMainView();
    } else {
      error.textContent = 'Usuario o contraseña incorrectos.';
      error.classList.remove('hidden');
    }
  });
}

// ----- Alta de trabajador -----
function setupAlta() {
  const nombreInput = document.getElementById('alta-nombre');
  const turnoSelect = document.getElementById('alta-turno');
  const btnCapturar = document.getElementById('btn-alta-capturar');
  const btnRegistrar = document.getElementById('btn-alta-registrar');
  const video = document.getElementById('alta-video');
  const canvas = document.getElementById('alta-canvas');
  const mensaje = document.getElementById('alta-mensaje');
  const error = document.getElementById('alta-error');

  let fotoBase64 = null;
  let descriptorArray = null;
  let emocionInicial = null;

  function updateButtonsState() {
    const hasNombre = nombreInput.value.trim().length > 0;
    const hasTurno = turnoSelect.value !== '';
    btnCapturar.disabled = !hasTurno; // se puede capturar con turno seleccionado
    const canRegister = hasNombre && hasTurno && fotoBase64 && descriptorArray && emocionInicial;
    btnRegistrar.disabled = !canRegister;
  }

  nombreInput.addEventListener('input', updateButtonsState);
  turnoSelect.addEventListener('change', updateButtonsState);

  btnCapturar.addEventListener('click', async () => {
    if (!modelsReady) {
      error.textContent = 'Modelos aún no cargados. Espera unos segundos.';
      return;
    }
    error.textContent = '';
    mensaje.textContent = 'Procesando captura...';
    mensaje.className = 'text-sm text-blue-700';

    // Dibujar frame actual en canvas
    const ctx = canvas.getContext('2d');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.classList.remove('hidden');

    try {
      const result = await detectFaceAndEmotion(canvas);
      if (!result) {
        mensaje.textContent = 'No se detectó rostro. Intenta de nuevo.';
        mensaje.className = 'text-sm text-red-700';
        fotoBase64 = null;
        descriptorArray = null;
        emocionInicial = null;
        updateButtonsState();
        return;
      }

      const cropped = await cropFace(canvas);
      fotoBase64 = cropped || canvas.toDataURL('image/png');
      descriptorArray = Array.from(result.descriptor);
      emocionInicial = result.emotion;

      mensaje.textContent = `Rostro capturado. Emoción detectada: ${emocionInicial}`;
      mensaje.className = 'text-sm text-green-700';
      updateButtonsState();
    } catch (e) {
      console.error(e);
      mensaje.textContent = 'Error al procesar la imagen.';
      mensaje.className = 'text-sm text-red-700';
      fotoBase64 = null;
      descriptorArray = null;
      emocionInicial = null;
      updateButtonsState();
    }
  });

  btnRegistrar.addEventListener('click', () => {
    const nombre = nombreInput.value.trim();
    const turno = turnoSelect.value;

    if (!nombre || !turno || !fotoBase64 || !descriptorArray || !emocionInicial) {
      mensaje.textContent = 'Completa todos los datos y captura una foto válida.';
      mensaje.className = 'text-sm text-red-700';
      return;
    }

    const id = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;

    const nuevoTrabajador = {
      id,
      nombre,
      turno,
      fotoBase64,
      emocionInicial,
      descriptor: descriptorArray,
      historialChequeos: [],
      asistencias: 0,
      faltas: 0,
      retardos: 0
    };

    trabajadores.push(nuevoTrabajador);
    saveTrabajadores();

    // Limpiar formulario
    nombreInput.value = '';
    turnoSelect.value = '';
    fotoBase64 = null;
    descriptorArray = null;
    emocionInicial = null;
    canvas.classList.add('hidden');

    mensaje.textContent = 'Trabajador registrado correctamente.';
    mensaje.className = 'text-sm text-green-700';

    updateButtonsState();
  });
}

// ----- Checador -----
function setupChecador() {
  const btnChecar = document.getElementById('btn-checar');
  const video = document.getElementById('checador-video');
  const mensaje = document.getElementById('checador-mensaje');
  const error = document.getElementById('checador-error');
  const loading = document.getElementById('checador-loading');

  // Habilitar botón cuando modelos estén listos
  const observer = new MutationObserver(() => {
    if (modelsReady) {
      btnChecar.disabled = false;
    }
  });
  observer.observe(document.getElementById('models-status'), { childList: true, subtree: true });

  btnChecar.addEventListener('click', async () => {
    if (!modelsReady) {
      error.textContent = 'Modelos aún no cargados. Espera unos segundos.';
      return;
    }
    if (!video.videoWidth || !video.videoHeight) {
      error.textContent = 'La cámara no está lista. Espera un momento.';
      return;
    }

    error.textContent = '';
    mensaje.textContent = '';
    loading.classList.remove('hidden');

    // Capturar frame en canvas temporal
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    try {
      const result = await detectFaceAndEmotion(canvas);
      if (!result) {
        mensaje.textContent = 'No se detectó rostro. Intenta de nuevo.';
        mensaje.className = 'text-sm text-red-700';
        loading.classList.add('hidden');
        return;
      }

      const descriptor = result.descriptor;
      const emotion = result.emotion;

      // Buscar trabajador más parecido
      let bestMatch = null;
      let bestDistance = Infinity;

      for (const t of trabajadores) {
        if (!t.descriptor) continue;
        const storedDescriptor = new Float32Array(t.descriptor);
        const distance = faceapi.euclideanDistance(descriptor, storedDescriptor);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestMatch = t;
        }
      }

      if (!bestMatch || bestDistance >= 0.6) {
        mensaje.textContent = 'Trabajador no reconocido.';
        mensaje.className = 'text-sm text-red-700';
        loading.classList.add('hidden');
        return;
      }

      // Trabajador identificado
      const now = new Date();
      const todayStr = getTodayDateString();

      const historialHoy = bestMatch.historialChequeos.filter(h => h.fechaHora.startsWith(todayStr));
      const tieneEntrada = historialHoy.some(h => h.tipo === 'entrada');
      const tieneSalida = historialHoy.some(h => h.tipo === 'salida');

      if (tieneEntrada && tieneSalida) {
        mensaje.textContent = 'Ya completaste tu jornada hoy.';
        mensaje.className = 'text-sm text-yellow-700';
        loading.classList.add('hidden');
        return;
      }

      const turnoInfo = parseTurno(bestMatch.turno);
      const start = new Date(now);
      start.setHours(turnoInfo.startHour, turnoInfo.startMinute, 0, 0);

      const toleranceMs = 10 * 60 * 1000; // 10 minutos
      let tipo = '';
      let tardia = false;
      let fueraHorario = false;

      if (!tieneEntrada) {
        tipo = 'entrada';
        if (now.getTime() < start.getTime()) {
          fueraHorario = true;
        } else if (now.getTime() > start.getTime() + toleranceMs) {
          tardia = true;
        }
      } else {
        tipo = 'salida';
      }

      const registro = {
        fechaHora: now.toISOString(),
        tipo,
        emocionDetectada: emotion,
        tardia,
        fueraHorario
      };

      bestMatch.historialChequeos.push(registro);

      // Actualizar contadores
      if (tipo === 'entrada') {
        if (fueraHorario) {
          bestMatch.faltas = (bestMatch.faltas || 0) + 1;
          mensaje.textContent = '❌ Fuera de horario laboral.';
          mensaje.className = 'text-sm text-red-700';
        } else if (tardia) {
          bestMatch.asistencias = (bestMatch.asistencias || 0) + 1;
          bestMatch.retardos = (bestMatch.retardos || 0) + 1;
          mensaje.textContent = '⚠️ Llegaste tarde. Checada registrada.';
          mensaje.className = 'text-sm text-yellow-700';
        } else {
          bestMatch.asistencias = (bestMatch.asistencias || 0) + 1;
          mensaje.textContent = '✅ Checada registrada: Entrada.';
          mensaje.className = 'text-sm text-green-700';
        }
      } else {
        mensaje.textContent = '✅ Checada registrada: Salida.';
        mensaje.className = 'text-sm text-green-700';
      }

      saveTrabajadores();
    } catch (e) {
      console.error(e);
      mensaje.textContent = 'Error al procesar la imagen.';
      mensaje.className = 'text-sm text-red-700';
    } finally {
      loading.classList.add('hidden');
    }
  });
}

// ----- Recalcular faltas dinámicamente -----
function recalculateFaltas() {
  const today = new Date();
  const todayStr = getTodayDateString();

  for (const t of trabajadores) {
    const historial = t.historialChequeos || [];
    if (historial.length === 0) {
      t.faltas = 0;
      continue;
    }

    // Fecha del primer chequeo
    const firstDate = new Date(
      historial
        .map(h => h.fechaHora)
        .sort()[0]
    );

    // Considerar últimos 30 días o desde el primer chequeo, lo que sea más reciente
    const startDate = new Date(firstDate);
    const thirtyDaysAgo = new Date(today);
    thirtyDaysAgo.setDate(today.getDate() - 29);
    if (startDate < thirtyDaysAgo) {
      startDate.setTime(thirtyDaysAgo.getTime());
    }

    // Normalizar a inicio de día
    startDate.setHours(0, 0, 0, 0);
    const endDate = new Date(today);
    endDate.setHours(23, 59, 59, 999);

    let faltas = 0;

    for (
      let d = new Date(startDate);
      d.getTime() <= endDate.getTime();
      d.setDate(d.getDate() + 1)
    ) {
      if (!isWeekday(d)) continue;
      const dayStr = d.toISOString().slice(0, 10);

      const entradasDia = historial.filter(
        h => h.fechaHora.startsWith(dayStr) && h.tipo === 'entrada'
      );

      if (entradasDia.length === 0) {
        // No hay entrada -> falta
        faltas++;
      } else {
        // Si hay entrada fuera de horario, también cuenta como falta
        const algunaFueraHorario = entradasDia.some(h => h.fueraHorario);
        if (algunaFueraHorario) {
          faltas++;
        }
      }
    }

    t.faltas = faltas;
  }

  saveTrabajadores();
}

// ----- Panel admin -----
function renderPanel() {
  const tbody = document.getElementById('panel-tbody');
  const resumen = document.getElementById('panel-resumen');
  tbody.innerHTML = '';

  let totalAsistencias = 0;
  let totalFaltas = 0;
  let totalRetardos = 0;

  for (const t of trabajadores) {
    totalAsistencias += t.asistencias || 0;
    totalFaltas += t.faltas || 0;
    totalRetardos += t.retardos || 0;

    const tr = document.createElement('tr');
    tr.className = 'border-b';

    tr.innerHTML = `
      <td class="px-3 py-2">${t.nombre}</td>
      <td class="px-3 py-2">${t.turno}</td>
      <td class="px-3 py-2 text-center">${t.asistencias || 0}</td>
      <td class="px-3 py-2 text-center">${t.faltas || 0}</td>
      <td class="px-3 py-2 text-center">${t.retardos || 0}</td>
      <td class="px-3 py-2 text-center space-x-1">
        <button data-id="${t.id}" class="btn-detalles bg-blue-600 text-white px-2 py-1 rounded text-xs hover:bg-blue-700">Ver detalles</button>
        <button data-id="${t.id}" class="btn-editar bg-yellow-500 text-white px-2 py-1 rounded text-xs hover:bg-yellow-600">Editar turno</button>
        <button data-id="${t.id}" class="btn-baja bg-red-600 text-white px-2 py-1 rounded text-xs hover:bg-red-700">Dar de baja</button>
      </td>
    `;

    tbody.appendChild(tr);
  }

  const totalDiasPosibles = totalAsistencias + totalFaltas;
  const porcentajeAsistencia =
    totalDiasPosibles > 0 ? ((totalAsistencias / totalDiasPosibles) * 100).toFixed(1) : '0.0';

  resumen.textContent = `Asistencia global: ${porcentajeAsistencia}% | Total retardos: ${totalRetardos}`;

  // Eventos de acciones
  tbody.querySelectorAll('.btn-detalles').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const t = trabajadores.find(x => x.id === id);
      if (t) openDetallesModal(t);
    });
  });

  tbody.querySelectorAll('.btn-editar').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const t = trabajadores.find(x => x.id === id);
      if (!t) return;
      const nuevoTurno = prompt(
        'Nuevo turno (8am-4pm, 9am-5pm, 10am-6pm):',
        t.turno
      );
      if (!nuevoTurno) return;
      if (!['8am-4pm', '9am-5pm', '10am-6pm'].includes(nuevoTurno)) {
        alert('Turno inválido.');
        return;
      }
      t.turno = nuevoTurno;
      saveTrabajadores();
      renderPanel();
    });
  });

  tbody.querySelectorAll('.btn-baja').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-id');
      const t = trabajadores.find(x => x.id === id);
      if (!t) return;
      if (confirm(`¿Seguro que deseas dar de baja a ${t.nombre}?`)) {
        trabajadores = trabajadores.filter(x => x.id !== id);
        saveTrabajadores();
        renderPanel();
      }
    });
  });
}

// ----- Modal detalles -----
function openDetallesModal(trabajador) {
  const modal = document.getElementById('modal-detalles');
  const nombreEl = document.getElementById('modal-detalles-nombre');
  const fotoEl = document.getElementById('modal-detalles-foto');
  const turnoEl = document.getElementById('modal-detalles-turno');
  const historialEl = document.getElementById('modal-detalles-historial');
  const emocionesEl = document.getElementById('modal-detalles-emociones');

  nombreEl.textContent = trabajador.nombre;
  fotoEl.src = trabajador.fotoBase64;
  turnoEl.textContent = `Turno: ${trabajador.turno} | Emoción inicial: ${trabajador.emocionInicial}`;

  historialEl.innerHTML = '';
  const historial = trabajador.historialChequeos || [];
  if (historial.length === 0) {
    historialEl.textContent = 'Sin chequeos registrados.';
  } else {
    historial
      .slice()
      .sort((a, b) => new Date(a.fechaHora) - new Date(b.fechaHora))
      .forEach(h => {
        const div = document.createElement('div');
        const fechaLocal = new Date(h.fechaHora).toLocaleString();
        div.textContent = `${fechaLocal} - ${h.tipo.toUpperCase()} - Emoción: ${
          h.emocionDetectada
        } - Tardía: ${h.tardia ? 'Sí' : 'No'} - Fuera horario: ${
          h.fueraHorario ? 'Sí' : 'No'
        }`;
        historialEl.appendChild(div);
      });
  }

  // Emociones más frecuentes
  const counts = {};
  for (const h of historial) {
    const emo = h.emocionDetectada || 'desconocida';
    counts[emo] = (counts[emo] || 0) + 1;
  }

  emocionesEl.innerHTML = '';
  if (Object.keys(counts).length === 0) {
    emocionesEl.textContent = 'Sin datos de emociones.';
  } else {
    const total = Object.values(counts).reduce((a, b) => a + b, 0);
    for (const [emo, count] of Object.entries(counts)) {
      const pct = ((count / total) * 100).toFixed(1);
      const row = document.createElement('div');
      row.className = 'flex items-center gap-2';
      const label = document.createElement('span');
      label.textContent = `${emo}: ${pct}%`;
      label.className = 'w-24';
      const barContainer = document.createElement('div');
      barContainer.className = 'flex-1 bg-gray-200 rounded h-3';
      const bar = document.createElement('div');
      bar.className = 'bg-blue-600 h-3 rounded';
      bar.style.width = `${pct}%`;
      barContainer.appendChild(bar);
      row.appendChild(label);
      row.appendChild(barContainer);
      emocionesEl.appendChild(row);
    }
  }

  modal.classList.remove('hidden');
}

function setupModal() {
  const modal = document.getElementById('modal-detalles');
  const btnCerrar = document.getElementById('modal-detalles-cerrar');
  btnCerrar.addEventListener('click', () => {
    modal.classList.add('hidden');
  });
  modal.addEventListener('click', e => {
    if (e.target === modal) {
      modal.classList.add('hidden');
    }
  });
}

// ----- Navegación principal -----
function setupNavigation() {
  document.getElementById('nav-alta').addEventListener('click', () => navigateTo('alta'));
  document.getElementById('nav-checador').addEventListener('click', () => navigateTo('checador'));
  document.getElementById('nav-panel').addEventListener('click', () => navigateTo('panel'));

  document.getElementById('btn-logout').addEventListener('click', () => {
    setAdminSession(false);
    stopCamera();
    showLoginView();
  });
}

// ----- Inicialización -----
window.addEventListener('DOMContentLoaded', async () => {
  loadTrabajadores();
  setupLogin();
  setupAlta();
  setupChecador();
  setupNavigation();
  setupModal();

  // Cargar modelos de face-api
  const modelsStatus = document.getElementById('models-status');
  try {
    await loadModels();
    modelsReady = true;
    modelsStatus.textContent = 'Modelos cargados. Puedes usar el alta y el checador.';
    modelsStatus.className = 'mb-4 text-sm text-green-700';
    // Habilitar botón checador si ya está la vista
    document.getElementById('btn-checar').disabled = false;
    document.getElementById('btn-alta-capturar').disabled = false;
  } catch (e) {
    console.error(e);
    modelsStatus.textContent = 'Error al cargar modelos de reconocimiento facial.';
    modelsStatus.className = 'mb-4 text-sm text-red-700';
  }

  if (getAdminSession()) {
    showMainView();
  } else {
    showLoginView();
  }
});
