/* Punk Reception — lógica compartida (vanilla JS, sin jQuery).
 * Adaptación del main.js original: selección de alumno y descarga de recibos.
 */
'use strict';

document.addEventListener('DOMContentLoaded', function () {
  // Selección de alumno desde elementos [data-user-name] (compatibilidad
  // con el comportamiento original): actualiza la etiqueta de usuario y
  // el nombre del alumno en los reportes, y guarda el alumno activo.
  document.addEventListener('click', function (event) {
    var opcion = event.target.closest ? event.target.closest('[data-user-name]') : null;
    var etiqueta = document.getElementById('userRoleLabel');
    if (!opcion || !etiqueta) return;
    event.preventDefault();
    etiqueta.textContent = opcion.dataset.userName;
    var nombreReporte = document.getElementById('reportStudentName');
    if (nombreReporte) nombreReporte.textContent = opcion.dataset.userName;
    document.querySelectorAll('[data-user-name]').forEach(function (el) {
      var sel = el === opcion;
      el.classList.toggle('active', sel);
      el.setAttribute('aria-current', String(sel));
    });
    var idAlumno = opcion.getAttribute('data-user-id');
    if (idAlumno) {
      var alumnos = getAlumnos();
      var elegido = alumnos.find(function (a) { return String(a.id_alumno) === String(idAlumno); });
      if (elegido) setAlumnoActivo(elegido);
    }
  });

  // Refleja el alumno activo en el encabezado de reportes, si existe.
  var nombreReporte = document.getElementById('reportStudentName');
  if (nombreReporte) {
    var activo = getAlumnoActivo();
    if (activo) nombreReporte.textContent = [activo.nombre, activo.apellidos].filter(Boolean).join(' ');
  }
});

/** Nombre del alumno para el recibo: alumno activo > usuario en sesión. */
function nombreAlumnoRecibo() {
  if (typeof nombreAlumnoActivo === 'function') return nombreAlumnoActivo();
  var activo = getAlumnoActivo();
  if (activo) return [activo.nombre, activo.apellidos].filter(Boolean).join(' ');
  var usuario = getUsuario() || {};
  return [usuario.nombre, usuario.apellidos].filter(Boolean).join(' ') || 'Alumno';
}

// Descarga / impresión de recibos en ventana imprimible (RF4.1, RF4.2).
function descargarRecibo(folio, concepto, monto, fecha) {
  var nombreAlumno = nombreAlumnoRecibo();
  var ventana = window.open('', '_blank');
  if (!ventana) {
    alert('Permite las ventanas emergentes para descargar el recibo.');
    return;
  }
  ventana.document.write(
    '<html><head><title>Recibo ' + escapeHtml(folio) + ' - Robot Punk</title>' +
    '<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@4.6.2/dist/css/bootstrap.min.css">' +
    '<style>body { padding: 40px; font-family: sans-serif; }</style></head><body>' +
    '<div class="card border-dark">' +
      '<div class="card-header bg-dark text-white d-flex justify-content-between">' +
        '<h4>ROBOT PUNK - COMPROBANTE DE PAGO</h4><h4>Folio: ' + escapeHtml(folio) + '</h4>' +
      '</div>' +
      '<div class="card-body">' +
        '<p><strong>Academia de Robótica Robot Punk</strong></p>' +
        '<p><strong>Alumno:</strong> ' + escapeHtml(nombreAlumno) + '</p>' +
        '<p><strong>Concepto:</strong> ' + escapeHtml(concepto) + '</p>' +
        '<p><strong>Fecha de Pago:</strong> ' + escapeHtml(fecha) + '</p>' +
        '<p><strong>Monto Pagado:</strong> ' + escapeHtml(monto) + '</p>' +
        '<hr>' +
        '<p class="text-success"><strong>Estatus: PAGADO Y COMPROBADO</strong></p>' +
        '<button class="btn btn-primary no-print" onclick="window.print()">Imprimir o Guardar en PDF</button>' +
      '</div>' +
    '</div></body></html>'
  );
  ventana.document.close();
}
