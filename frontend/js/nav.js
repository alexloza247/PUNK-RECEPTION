/* Punk Reception — navegación común de las páginas protegidas (vanilla JS). */
'use strict';

var NAV_LINKS = [
  { href: 'avisos.html', label: 'Avisos' },
  { href: 'reportes.html', label: 'Reportes' },
  { href: 'proyectos.html', label: 'Proyectos' },
  { href: 'pagos.html', label: 'Pagos' },
  { href: 'docentes.html', label: 'Docentes' }
];

/** Exige sesión: sin token redirige a index.html. Devuelve true si hay sesión. */
function requireAuth() {
  if (!getToken()) {
    window.location.href = 'index.html';
    return false;
  }
  return true;
}

function logout() {
  limpiarSesion();
  window.location.href = 'index.html';
}

/** Construye el nav en cada página protegida; marca el enlace activo. */
function buildNav(paginaActiva) {
  var nav = document.getElementById('mainNav');
  if (!nav) return;
  var usuario = getUsuario() || {};
  var nombre = [usuario.nombre, usuario.apellidos].filter(Boolean).join(' ') || 'Usuario';
  var rol = usuario.rol || '';
  var esTutor = rol === 'Padre/Tutor';
  var alumnos = esTutor ? getAlumnos() : [];
  var activo = getAlumnoActivo();
  if (esTutor && alumnos.length && !activo) {
    activo = alumnos[0];
    setAlumnoActivo(activo);
  }

  var enlaces = NAV_LINKS.map(function (l) {
    var cls = 'nav-link' + (l.href === paginaActiva ? ' active font-weight-bold text-warning' : '');
    return '<li class="nav-item"><a class="' + cls + '" href="' + l.href + '">' + l.label + '</a></li>';
  }).join('');

  var selectorAlumno = '';
  if (esTutor && alumnos.length) {
    var opciones = alumnos.map(function (a) {
      var sel = activo && String(a.id_alumno) === String(activo.id_alumno) ? ' selected' : '';
      return '<option value="' + a.id_alumno + '"' + sel + '>' +
        escapeHtml(a.nombre + ' ' + (a.apellidos || '')) + '</option>';
    }).join('');
    selectorAlumno =
      '<select id="alumnoSelector" class="form-control form-control-sm ml-lg-2 my-2 my-lg-0" ' +
      'style="max-width:200px" aria-label="Alumno activo">' + opciones + '</select>';
  }

  nav.className = 'navbar navbar-expand-lg navbar-dark fixed-top';
  nav.innerHTML =
    '<div class="container">' +
      '<a class="navbar-brand" href="avisos.html">' +
        '<img src="images/punk.png" alt="Robot Punk" class="logo-rp mr-2">Robot Punk</a>' +
      '<button class="navbar-toggler" type="button" data-toggle="collapse" data-target="#navbarResponsive" ' +
        'aria-controls="navbarResponsive" aria-expanded="false" aria-label="Mostrar navegación">' +
        '<span class="navbar-toggler-icon"></span></button>' +
      '<div class="collapse navbar-collapse" id="navbarResponsive">' +
        '<ul class="navbar-nav ml-auto">' + enlaces + '</ul>' +
        '<div class="d-flex flex-column flex-lg-row align-items-lg-center ml-lg-3">' +
          selectorAlumno +
          '<span id="userRoleLabel" class="text-white small mx-lg-2 my-1 my-lg-0">' +
            escapeHtml(nombre) + (rol ? ' · ' + escapeHtml(rol) : '') + '</span>' +
          '<button id="logoutBtn" type="button" class="btn btn-sm btn-outline-light">Cerrar sesión</button>' +
        '</div>' +
      '</div>' +
    '</div>';

  var btnSalir = document.getElementById('logoutBtn');
  if (btnSalir) btnSalir.addEventListener('click', logout);

  var sel = document.getElementById('alumnoSelector');
  if (sel) {
    sel.addEventListener('change', function () {
      var elegido = alumnos.find(function (a) { return String(a.id_alumno) === sel.value; });
      if (elegido) {
        setAlumnoActivo(elegido);
        var etiqueta = document.getElementById('reportStudentName');
        if (etiqueta) etiqueta.textContent = elegido.nombre + ' ' + (elegido.apellidos || '');
        // Recargar para aplicar el filtro del alumno activo en la página actual.
        window.location.reload();
      }
    });
  }
}

/** Nombre del alumno activo (para recibos y encabezados), o del usuario. */
function nombreAlumnoActivo() {
  var activo = getAlumnoActivo();
  if (activo) return [activo.nombre, activo.apellidos].filter(Boolean).join(' ');
  var usuario = getUsuario() || {};
  return [usuario.nombre, usuario.apellidos].filter(Boolean).join(' ') || 'Alumno';
}
