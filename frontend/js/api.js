/* Punk Reception — capa de acceso a la API (vanilla JS, sin dependencias). */
'use strict';

// URL base de la API: editable desde el login y guardada en localStorage.
// Sin URL de producción hardcodeada; por defecto el backend local.
var API_URL = (localStorage.getItem('punk_api_url') || 'http://localhost:3000').replace(/\/+$/, '');

function getApiUrl() {
  return (localStorage.getItem('punk_api_url') || 'http://localhost:3000').replace(/\/+$/, '');
}

function setApiUrl(url) {
  var limpio = String(url || '').trim().replace(/\/+$/, '');
  if (limpio) localStorage.setItem('punk_api_url', limpio);
  API_URL = getApiUrl();
}

function getToken() { return localStorage.getItem('punk_token'); }
function getUsuario() {
  try { return JSON.parse(localStorage.getItem('punk_usuario') || 'null'); } catch (e) { return null; }
}
function getAlumnos() {
  try { return JSON.parse(localStorage.getItem('punk_alumnos') || '[]'); } catch (e) { return []; }
}
function getAlumnoActivo() {
  try { return JSON.parse(localStorage.getItem('punk_alumno_activo') || 'null'); } catch (e) { return null; }
}
function setAlumnoActivo(alumno) {
  if (alumno) localStorage.setItem('punk_alumno_activo', JSON.stringify(alumno));
  else localStorage.removeItem('punk_alumno_activo');
}
function limpiarSesion() {
  ['punk_token', 'punk_usuario', 'punk_alumnos', 'punk_alumno_activo'].forEach(function (k) {
    localStorage.removeItem(k);
  });
}

/**
 * Llamada a la API con el token JWT (localStorage 'punk_token').
 * - 401: sesión inválida/expirada -> limpia la sesión y redirige a index.html,
 *   salvo que options.skipAuthRedirect sea true (p. ej. el propio login).
 * - Lanza Error con el mensaje del backend (data.error) cuando la respuesta no es OK.
 */
async function apiFetch(path, options) {
  options = options || {};
  var headers = { 'Content-Type': 'application/json' };
  var token = getToken();
  if (token) headers['Authorization'] = 'Bearer ' + token;
  if (options.headers) Object.assign(headers, options.headers);

  var res = await fetch(getApiUrl() + path, {
    method: options.method || 'GET',
    headers: headers,
    body: options.body !== undefined ? (typeof options.body === 'string' ? options.body : JSON.stringify(options.body)) : undefined
  });

  if (res.status === 401) {
    if (!options.skipAuthRedirect) {
      limpiarSesion();
      window.location.href = 'index.html';
    }
    var errData = {};
    try { errData = await res.json(); } catch (e) { /* sin cuerpo JSON */ }
    var err401 = new Error(errData.error || 'No autorizado (401)');
    err401.status = 401;
    throw err401;
  }

  var data = null;
  var texto = await res.text();
  if (texto) { try { data = JSON.parse(texto); } catch (e) { data = texto; } }

  if (!res.ok) {
    var err = new Error((data && data.error) || ('Error HTTP ' + res.status));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function escapeHtml(valor) {
  return String(valor === null || valor === undefined ? '' : valor).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function formatearFecha(valor) {
  if (!valor) return '';
  var d = new Date(valor);
  if (isNaN(d.getTime())) return String(valor);
  return d.toLocaleDateString('es-MX', { year: 'numeric', month: 'short', day: 'numeric' });
}

function formatearMoneda(valor) {
  var n = Number(valor || 0);
  return '$' + n.toFixed(2);
}
