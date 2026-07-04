/* ==========================================================================
 *  APLICACIÓN – Auditoría Integral Res. 2674 con IA Gemini
 *  Módulo principal con medidas de seguridad:
 *    - Sanitización de entrada de usuario
 *    - Escape de salida en DOM
 *    - Construcción protegida del enlace PayPal
 *    - Validación de origen para redirecciones externas
 *    - Manejo controlado de errores
 * ========================================================================== */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js';
import { getFirestore, collection, addDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';

import { firebaseConfig, APP_ID, FORMSPREE_ID, PAYPAL_PLAN_ID, PAYPAL_BASE_URL } from './config.js';

/* ==========================================================================
 *  1.  SEGURIDAD: SANITIZACIÓN Y ESCAPE
 * ========================================================================== */

function sanitizeInput(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>"'&]/g, '').trim();
}

function encodeHTML(str) {
  if (typeof str !== 'string') return '';
  const el = document.createElement('span');
  el.textContent = str;
  return el.innerHTML;
}

function encodeURLParam(str) {
  if (typeof str !== 'string') return '';
  return encodeURIComponent(sanitizeInput(str));
}

/* ==========================================================================
 *  2.  FIREBASE – INICIALIZACIÓN CONTROLADA
 * ========================================================================== */

let app = null;
let auth = null;
let db = null;

if (firebaseConfig) {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  } catch (err) {
    console.error('[firebase] Error de inicialización:', err);
  }
}

/* ==========================================================================
 *  3.  ESTADO DE LA APLICACIÓN
 * ========================================================================== */

let user = null;
let auditData = {};
let selectedFile = null;
let isAnalyzing = false;
let lastAuditResult = null;

/* ==========================================================================
 *  4.  DOM REFS
 * ========================================================================== */

const $ = (id) => document.getElementById(id);

const els = {
  regForm:        $('register-form'),
  fileInput:      $('file-input'),
  btnAnalyze:     $('btn-analyze'),
  progressCircle: $('progress-bar-circle'),
  progressText:   $('progress-text'),
  statusText:     $('analysis-status'),
  findings:       $('findings-container'),
  actions:        $('actions-container'),
  scoreDisplay:   $('score-display'),
  scoreHeader:    $('score-header'),
  badge:          $('status-badge'),
  waBtn:          $('whatsapp-btn'),
  btnReg:         $('btn-register'),
  modal:          $('payment-modal'),
  btnPdf:         $('pdf-btn'),
};

/* ==========================================================================
 *  5.  NAVEGACIÓN ENTRE PASOS
 * ========================================================================== */

function navigate(sectionId) {
  document.querySelectorAll('main > section').forEach((s) => s.classList.add('hidden'));
  const target = document.getElementById(sectionId);
  if (target) target.classList.remove('hidden');
  window.lucide?.createIcons();
}

/* ==========================================================================
 *  6.  LÍMITE DE AUDITORÍA (localStorage)
 * ========================================================================== */

function auditLimitReached() {
  if (localStorage.getItem('audit_completed')) {
    els.modal.classList.remove('hidden');
    window.lucide?.createIcons();
    return true;
  }
  return false;
}

/* ==========================================================================
 *  7.  PAYPAL – CONSTRUCCIÓN SEGURA DEL ENLACE
 * ========================================================================== */

function buildPaypalUrl() {
  const url = new URL(PAYPAL_BASE_URL);
  url.searchParams.set('plan_id', PAYPAL_PLAN_ID);
  return url.toString();
}

function handlePaypalSubscribe(e) {
  e.preventDefault();

  const allowedHosts = ['localhost', '127.0.0.1', '[::1]', 'tudominio.com', 'www.tudominio.com'];
  const origin = window.location.hostname;

  if (!allowedHosts.includes(origin) && !origin.endsWith('.tudominio.com')) {
    console.warn('[paypal] Redirección bloqueada: origen no autorizado.');
    return;
  }

  const url = buildPaypalUrl();
  const win = window.open(url, '_blank', 'noopener,noreferrer');
  if (win) win.opener = null;
}

/* ==========================================================================
 *  8.  REGISTRO DEL FORMULARIO
 * ========================================================================== */

els.regForm.addEventListener('submit', async (e) => {
  e.preventDefault();

  if (auditLimitReached()) return;

  els.btnReg.innerHTML = '<i data-lucide="loader-2" class="animate-spin h-5 w-5"></i> Registrando...';
  els.btnReg.disabled = true;
  window.lucide?.createIcons();

  const fd = new FormData(e.target);
  for (const [key, value] of fd.entries()) {
    if (typeof value === 'string') {
      fd.set(key, sanitizeInput(value));
    }
  }
  auditData = Object.fromEntries(fd.entries());

  try {
    await fetch(`https://formspree.io/f/${FORMSPREE_ID}`, {
      method: 'POST',
      body: fd,
      headers: { Accept: 'application/json' },
    });
  } catch (err) {
    console.error('[formspree] Error de envío:', err);
  }

  if (user && db) {
    try {
      await addDoc(collection(db, 'artifacts', APP_ID, 'public', 'data', 'auditorias_completas'), {
        ...auditData,
        timestamp: serverTimestamp(),
      });
    } catch (err) {
      console.error('[firestore] Error al guardar:', err);
    }
  }

  navigate('step-upload');
});

/* ==========================================================================
 *  9.  SUBIDA DE ARCHIVO
 * ========================================================================== */

els.fileInput.addEventListener('change', (e) => {
  if (auditLimitReached()) return;

  const file = e.target.files[0];
  if (!file) return;

  selectedFile = file;

  document.getElementById('upload-prompt').classList.add('hidden');
  document.getElementById('file-ready').classList.remove('hidden');
  document.getElementById('file-name-display').textContent = file.name;

  els.btnAnalyze.disabled = false;
  els.btnAnalyze.className =
    'w-full py-5 rounded-2xl font-bold text-lg bg-blue-600 text-white shadow-xl hover:bg-blue-700 transition-all';
  window.lucide?.createIcons();
});

/* ==========================================================================
 *  10.  CONVERTIR ARCHIVO A BASE64
 * ========================================================================== */

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Error al leer el archivo'));
    reader.readAsDataURL(file);
  });
}

/* ==========================================================================
 *  11.  ANÁLISIS CON GEMINI (backend)
 * ========================================================================== */

els.btnAnalyze.addEventListener('click', async () => {
  if (auditLimitReached() || isAnalyzing) return;

  isAnalyzing = true;
  navigate('step-analyzing');

  let progress = 0;
  const timer = setInterval(() => {
    progress += 1;
    if (progress > 95) progress = 95;
    els.progressCircle.style.strokeDashoffset = 289 - (289 * progress) / 100;
    els.progressText.textContent = `${progress}%`;

    if (progress < 25) {
      els.statusText.textContent = 'Preparando datos para análisis con IA...';
    } else if (progress < 50) {
      els.statusText.textContent = 'Evaluando infraestructura y equipos...';
    } else if (progress < 75) {
      els.statusText.textContent = 'Analizando personal y procesos...';
    } else {
      els.statusText.textContent = 'Generando reporte de cumplimiento...';
    }
  }, 80);

  try {
    let imagen = null;
    if (selectedFile) {
      imagen = await fileToBase64(selectedFile);
    }

    const payload = {
      ...auditData,
      imagen,
    };

    const response = await fetch('/api/evaluate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `Error HTTP ${response.status}`);
    }

    const data = await response.json();

    clearInterval(timer);
    els.progressText.textContent = '100%';
    els.progressCircle.style.strokeDashoffset = 0;
    els.statusText.textContent = '¡Evaluación completada!';

    setTimeout(() => {
      generateResults(data);
      navigate('step-results');
      isAnalyzing = false;
    }, 400);

  } catch (err) {
    clearInterval(timer);
    console.error('[evaluate] Error:', err);
    els.statusText.textContent = `Error: ${err.message}`;
    els.statusText.className = 'text-sm font-medium text-rose-400 h-6';

    setTimeout(() => {
      els.btnAnalyze.disabled = false;
      els.btnAnalyze.className =
        'w-full py-5 rounded-2xl font-bold text-lg bg-blue-600 text-white shadow-xl hover:bg-blue-700 transition-all';
      navigate('step-upload');
      isAnalyzing = false;
    }, 2500);
  }
});

/* ==========================================================================
 *  12.  GENERACIÓN DE RESULTADOS (desde datos de Gemini)
 * ========================================================================== */

function generateResults(data) {
  if (!data || !data.findings) {
    mostrarErrorDatos();
    return;
  }

  // Guardar para uso en PDF
  lastAuditResult = data;

  const results = data.findings;
  const score = data.score ?? 0;

  els.scoreDisplay.textContent = `${score}%`;
  els.scoreHeader.className =
    `p-12 text-white text-center transition-colors ${
      score >= 80 ? 'bg-emerald-600' : score >= 50 ? 'bg-amber-500' : 'bg-rose-600'
    }`;
  els.badge.textContent = data.status || (score >= 80 ? 'CONFORME' : score >= 50 ? 'RIESGO MODERADO' : 'INCUMPLIMIENTO CRÍTICO');

  if (data._note) {
    const existing = document.querySelector('.fallback-note');
    if (!existing) {
      const note = document.createElement('div');
      note.className = 'fallback-note mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs text-center';
      note.textContent = data._note;
      els.scoreHeader.parentNode.insertBefore(note, els.scoreHeader.nextSibling);
    }
  }

  els.findings.innerHTML = results
    .map(
      (r) => `
        <div class="flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-xl">
          <div class="flex items-center gap-3">
            <i data-lucide="${r.ok ? 'check-circle' : 'x-circle'}"
               class="${r.ok ? 'text-emerald-500' : 'text-rose-500'} h-5 w-5"></i>
            <div>
              <p class="text-xs font-bold text-slate-800">${encodeHTML(r.topic)}</p>
              <p class="text-[10px] text-slate-500">${encodeHTML(r.art || '')}</p>
            </div>
          </div>
          <span class="text-[9px] font-bold px-2 py-1 rounded bg-white border border-slate-200">${encodeHTML(r.cat || '')}</span>
        </div>`
    )
    .join('');

  const recommendations = data.recommendations || results.filter((r) => !r.ok);
  els.actions.innerHTML = recommendations
    .map(
      (f, i) => `
        <div class="flex gap-4 p-5 bg-white/5 border border-white/10 rounded-2xl group hover:bg-white/10 transition-all">
          <div class="text-blue-400 font-black text-xl">${i + 1}</div>
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="text-[10px] font-bold uppercase ${
                f.priority === 'Crítica' ? 'text-rose-400' : 'text-blue-400'
              }">${encodeHTML(f.priority || '')}</span>
            </div>
            <h4 class="font-bold text-white text-sm">${encodeHTML(f.topic)}</h4>
            <p class="text-slate-400 text-xs mt-1">${encodeHTML(f.action || f.detail || '')}</p>
            ${f.detail ? `<p class="text-slate-500 text-[10px] mt-1">${encodeHTML(f.detail)}</p>` : ''}
          </div>
        </div>`
    )
    .join('');

  const empresa = encodeURLParam(auditData.empresa || '');
  const msg = encodeURIComponent(
    `Hola, realicé mi auditoría de Resolución 2674.\nEstablecimiento: ${empresa}\nPuntaje: ${score}%\nNecesito asesoría.`
  );
  els.waBtn.href = `https://wa.me/573152006387?text=${msg}`;

  window.lucide?.createIcons();
}

/* ==========================================================================
 *  12.1. DESCARGA DE REPORTE PDF
 * ========================================================================== */

function downloadPDF() {
  if (!auditData || !auditData.empresa || !lastAuditResult) return;

  const score = lastAuditResult.score ?? 0;
  const status = lastAuditResult.status || (score >= 80 ? 'CONFORME' : score >= 50 ? 'RIESGO MODERADO' : 'INCUMPLIMIENTO CRÍTICO');
  const findings = lastAuditResult.findings || [];
  const recommendations = lastAuditResult.recommendations || findings.filter(f => !f.ok);

  const scoreColor = score >= 80 ? '#059669' : score >= 50 ? '#d97706' : '#dc2626';
  const fecha = new Date().toLocaleString('es-CO');

  const findingsRows = findings.map(f => `
    <tr style="border-bottom:1px solid #e5e7eb;">
      <td style="padding:7px 10px;font-size:11px;">
        <span style="color:${f.ok ? '#059669' : '#dc2626'};font-size:13px;margin-right:6px;">${f.ok ? '●' : '○'}</span>
        <strong>${encodeHTML(f.topic)}</strong>
        <span style="color:#9ca3af;font-size:9px;display:block;margin-left:19px;">${encodeHTML(f.art || '')}</span>
      </td>
      <td style="padding:7px 10px;font-size:10px;color:#6b7280;text-align:center;">${encodeHTML(f.cat || '')}</td>
      <td style="padding:7px 10px;font-size:10px;text-align:center;color:${f.ok ? '#059669' : '#dc2626'};font-weight:bold;">${f.ok ? 'CUMPLE' : 'NO CUMPLE'}</td>
    </tr>`).join('');

  const recRows = recommendations.map((f, i) => `
    <div style="border:1px solid #e5e7eb;border-radius:8px;padding:12px;margin-bottom:10px;page-break-inside:avoid;">
      <div style="display:flex;justify-content:space-between;margin-bottom:4px;">
        <strong style="font-size:12px;color:#1e3a8a;">${i+1}. ${encodeHTML(f.topic)}</strong>
        <span style="font-size:9px;font-weight:bold;text-transform:uppercase;padding:2px 8px;border-radius:20px;background:${f.priority === 'Crítica' ? '#fee2e2' : '#dbeafe'};color:${f.priority === 'Crítica' ? '#dc2626' : '#2563eb'};">${encodeHTML(f.priority || '')}</span>
      </div>
      <p style="margin:4px 0;font-size:11px;color:#374151;">${encodeHTML(f.action || f.detail || '')}</p>
      ${f.detail && f.detail !== f.action ? `<p style="margin:3px 0 0;font-size:10px;color:#9ca3af;font-style:italic;">${encodeHTML(f.detail)}</p>` : ''}
    </div>`).join('');

  const okCount = findings.filter(f => f.ok).length;

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Reporte Auditoría – ${encodeHTML(auditData.empresa)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: Arial, sans-serif; font-size: 12px; color: #1f2937; background: #fff; }
    .page { padding: 30px 36px; max-width: 900px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #2563eb; padding-bottom: 14px; margin-bottom: 18px; }
    .title { font-size: 20px; font-weight: 900; color: #1e3a8a; }
    .subtitle { font-size: 10px; color: #6b7280; margin-top: 3px; }
    .score-block { text-align: right; }
    .score-num { font-size: 36px; font-weight: 900; color: ${scoreColor}; line-height: 1; }
    .score-label { font-size: 9px; font-weight: bold; text-transform: uppercase; color: #6b7280; margin-top: 2px; }
    .info-box { background: #f3f4f6; border-radius: 10px; padding: 14px; margin-bottom: 20px; display: flex; gap: 20px; }
    .info-col { flex: 1; font-size: 12px; line-height: 1.8; }
    .info-col.right { text-align: right; }
    .section-title { font-size: 14px; font-weight: bold; color: #1f2937; border-bottom: 2px solid #e5e7eb; padding-bottom: 6px; margin-bottom: 12px; margin-top: 24px; }
    .summary-pills { display: flex; gap: 10px; margin-bottom: 18px; }
    .pill { padding: 6px 14px; border-radius: 20px; font-size: 11px; font-weight: bold; }
    .pill-green { background: #dcfce7; color: #166534; }
    .pill-red { background: #fee2e2; color: #991b1b; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 4px; }
    th { background: #f1f5f9; text-align: left; padding: 8px 10px; font-size: 10px; text-transform: uppercase; color: #64748b; }
    tr:hover { background: #f9fafb; }
    .footer { margin-top: 30px; border-top: 1px solid #e5e7eb; padding-top: 10px; text-align: center; font-size: 9px; color: #9ca3af; }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .no-print { display: none !important; }
      .page { padding: 15px; }
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="header">
      <div>
        <div class="title">Reporte de Auditoría Sanitaria</div>
        <div class="subtitle">Resolución 2674 de 2013 – República de Colombia</div>
      </div>
      <div class="score-block">
        <div class="score-num">${score}%</div>
        <div class="score-label">${encodeHTML(status)}</div>
      </div>
    </div>

    <div class="info-box">
      <div class="info-col">
        <strong>Establecimiento:</strong> ${encodeHTML(auditData.empresa || '')}<br>
        <strong>Responsable:</strong> ${encodeHTML(auditData.nombre || '')}<br>
        <strong>Sector:</strong> ${encodeHTML(auditData.sector || '')}
      </div>
      <div class="info-col right">
        <strong>Fecha:</strong> ${fecha}<br>
        <strong>Correo:</strong> ${encodeHTML(auditData.email || '')}<br>
        <strong>WhatsApp:</strong> ${encodeHTML(auditData.whatsapp || '')}
      </div>
    </div>

    <div class="summary-pills">
      <div class="pill pill-green">✔ ${okCount} criterios conformes</div>
      <div class="pill pill-red">✘ ${findings.length - okCount} criterios no conformes</div>
    </div>

    <div class="section-title">Detalle de Evaluación (${findings.length} criterios)</div>
    <table>
      <thead><tr>
        <th>Criterio</th>
        <th style="width:100px;text-align:center;">Categoría</th>
        <th style="width:90px;text-align:center;">Estado</th>
      </tr></thead>
      <tbody>${findingsRows}</tbody>
    </table>

    <div class="section-title">Plan de Trabajo / Recomendaciones (${recommendations.length})</div>
    ${recRows}

    <div class="footer">
      Reporte de Diagnóstico de Inocuidad · Generado por bpmauditor · ${fecha}
    </div>
  </div>

  <script>
    window.onload = function() {
      window.print();
    };
  <\/script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=900,height=700');
  if (!win) {
    alert('El navegador bloqueó la ventana emergente. Por favor, permita ventanas emergentes para este sitio e intente de nuevo.');
    return;
  }
  win.document.write(html);
  win.document.close();
}

if (els.btnPdf) {
  els.btnPdf.addEventListener('click', downloadPDF);
}


function mostrarErrorDatos() {
  els.scoreDisplay.textContent = '--%';
  els.scoreHeader.className = 'p-12 text-white text-center bg-slate-600';
  els.badge.textContent = 'ERROR EN EVALUACIÓN';
  els.findings.innerHTML = '<p class="text-slate-500 text-sm">No se pudieron obtener los hallazgos.</p>';
  els.actions.innerHTML = '<p class="text-slate-400 text-sm">Intente nuevamente más tarde.</p>';
  window.lucide?.createIcons();
}

/* ==========================================================================
 *  13.  PAYPAL – VINCULAR BOTONES DEL DOM
 * ========================================================================== */

document.querySelectorAll('[data-paypal="subscribe"]').forEach((btn) => {
  btn.addEventListener('click', handlePaypalSubscribe);
});

/* ==========================================================================
 *  14.  INIT – AUTENTICACIÓN ANÓNIMA + ICONOS
 * ========================================================================== */

if (auth) {
  onAuthStateChanged(auth, (u) => {
    if (u) {
      user = u;
    } else {
      signInAnonymously(auth).catch((err) => console.error('[auth] Error anónimo:', err));
    }
  });
}

window.lucide?.createIcons();
