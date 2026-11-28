# Punk Reception

Sistema de gestión escolar para la academia de robótica **Robot Punk**.
Permite a padres/tutores consultar avisos, reportes de conducta, proyectos
y pagos de sus hijos; a los docentes publicar noticias, eventos, reportes y
proyectos; y a los administradores gestionar pagos, profesores y la
información general de la academia.

> Proyecto académico integrador. No es un sistema en producción: las
> cuentas semilla usan contraseñas en texto plano (`1234`); ver
> [Limitación conocida](#limitación-conocida-contraseñas-en-texto-plano).

## Integrantes

| Integrante |
| --- |
| Sergio Jaciel Jiménez González |
| Alejandro Lozano Avila |

## Arquitectura

Arquitectura desacoplada en tres capas:

- **Frontend estático** — HTML, CSS y JavaScript (Bootstrap 4.6.2), sin
  framework de build. Consume la API con `fetch` y envía el JWT en la
  cabecera `Authorization: Bearer <token>`. El rol Padre/Tutor incluye un
  selector de alumno activo para consultar solo la información de ese alumno.
- **API REST** — Node.js con Express (`backend/server.js`). Autenticación
  con JWT (vigencia de 8 horas), CORS restringido por `FRONTEND_URL` y
  configuración por variables de entorno. Acceso a datos con
  `mysql2/promise`, con SSL a la base de datos si `DB_SSL=true`.
- **Base de datos** — MySQL con 14 tablas (`PUNK_RECEPTION_MySQL.sql`):
  Tutor, Administrador, Profesor, Costo, Alumno, Noticia, Evento, Grupo,
  Pago_Recibo, Inscripcion, Responsable, Proyecto, Reporte y Participacion.

```mermaid
flowchart LR
    U[Navegador del usuario] --> F[Frontend estático\nHTML/CSS/JS + Bootstrap 4.6.2\nNetlify / Vercel / GitHub Pages]
    F -->|fetch + Authorization: Bearer JWT| A[API REST\nNode.js / Express\nRender / Railway]
    A -->|mysql2/promise\nSSL si DB_SSL=true| D[(MySQL en la nube\nRailway / Aiven / Clever Cloud)]
```

### Modelo de despliegue

| Capa | Modelo | Servicio |
| --- | --- | --- |
| Frontend estático | PaaS | Netlify, Vercel o GitHub Pages |
| API REST | PaaS | Render o Railway |
| Base de datos MySQL | PaaS (DB gestionada) | Railway, Aiven o Clever Cloud |
| Alternativa | IaaS | VPS propio (p. ej. DigitalOcean, AWS EC2) con Node.js, MySQL y servidor web configurados manualmente |

Se recomienda el modelo **PaaS** (API, frontend y base de datos gestionada):
menos configuración, certificados HTTPS automáticos y despliegue desde Git.
El modelo **IaaS** es solo una alternativa cuando se necesita control total
del servidor, a cambio de administrar sistema operativo, actualizaciones y
certificados.

## Endpoints de la API

Base: `http://localhost:3000` en local, o la URL pública de la API en
despliegue. Todas las rutas empiezan por `/api`.

| Método | Ruta | Autenticación | Rol / acceso |
| --- | --- | --- | --- |
| GET | `/api/health` | Pública | — |
| POST | `/api/auth/login` | Pública | Padre/Tutor, Profesor/Docente, Administrador |
| GET | `/api/noticias` | Pública | — |
| POST, PUT, DELETE | `/api/noticias` | JWT | Administrador y Profesor/Docente |
| GET | `/api/eventos` | Pública | — |
| POST, PUT, DELETE | `/api/eventos` | JWT | Administrador y Profesor/Docente |
| GET | `/api/reportes` | JWT | Todos; Tutor filtrado a sus alumnos |
| POST, PUT, DELETE | `/api/reportes` | JWT | Profesor/Docente y Administrador |
| GET | `/api/proyectos` | JWT | Todos; Tutor filtrado a sus alumnos |
| POST, PUT, DELETE | `/api/proyectos` | JWT | Profesor/Docente y Administrador |
| GET | `/api/pagos` | JWT | Todos; Tutor filtrado a sus alumnos |
| POST, PUT, DELETE | `/api/pagos` | JWT | Solo Administrador |
| GET | `/api/profesores` | JWT | Todos |
| POST, PUT, DELETE | `/api/profesores` | JWT | Solo Administrador |
| GET | `/api/alumnos` | JWT | Todos; Tutor solo los suyos |
| GET | `/api/grupos` | JWT | Todos |
| GET | `/api/costos` | JWT | Todos |
| GET | `/api/mis-alumnos` | JWT | Solo Padre/Tutor |

Ejemplo de login:

```bash
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"correo": "carlos.mendoza@email.com", "contrasena": "1234"}'
```

Ejemplo de petición autenticada:

```bash
curl http://localhost:3000/api/reportes \
  -H "Authorization: Bearer <token>"
```

## Seguridad

- **Variables de entorno:** la configuración sensible (credenciales de la
  base de datos, `JWT_SECRET` y `FRONTEND_URL`) vive en `backend/.env` y
  nunca se sube al repositorio. Solo se versiona `backend/.env.example`
  con placeholders.
- **CORS por lista blanca:** el backend solo acepta peticiones del origen
  indicado en `FRONTEND_URL`.
- **JWT:** el login emite un token con vigencia de 8 horas que el frontend
  envía como `Authorization: Bearer <token>`. Las rutas protegidas exigen
  un token válido.
- **Control de roles:** el middleware de roles (`soloRoles`) restringe cada
  operación de escritura al rol indicado en la tabla de endpoints.
- **Filtrado por tutor:** un Padre/Tutor solo ve los datos (reportes,
  proyectos, pagos y alumnos) asociados a sus propios alumnos.
- **Validación:** el backend responde `400` ante datos inválidos o
  incompletos y `404` cuando el recurso no existe.
- **Consultas parametrizadas:** todas las consultas SQL usan parámetros
  (`mysql2/promise`), lo que protege contra inyección SQL.
- **`.gitignore`:** excluye `node_modules/` y `backend/.env`, por lo que
  ni las dependencias ni las credenciales se suben a GitHub.

### Limitación conocida: contraseñas en texto plano

Las contraseñas semilla (`1234`) se guardan **en texto plano** en la base
de datos, tal como vienen en `PUNK_RECEPTION_MySQL.sql`. Es una limitación
conocida de este proyecto académico y **no debe usarse en producción**.
Mejora futura: almacenar las contraseñas con hash **bcrypt** (p. ej.
`bcrypt.hash()` al crear usuarios y `bcrypt.compare()` en el login) y
migrar las cuentas semilla existentes.

## Instalación local

### Requisitos

- Node.js 18 o superior y npm.
- XAMPP (Apache + MySQL + phpMyAdmin) o un MySQL local.
- Un navegador moderno. Para servir el frontend: Python 3 o la extensión
  Live Server de VS Code.

### 1. Base de datos (XAMPP)

1. Inicia Apache y MySQL desde el panel de control de XAMPP.
2. Abre phpMyAdmin (`http://localhost/phpmyadmin`).
3. Pestaña **Importar** → elige el archivo `PUNK_RECEPTION_MySQL.sql`
   del repositorio → **Continuar**.
4. Se crea la base de datos `PUNK_RECEPTION` con sus 14 tablas y datos
   semilla (tutores, administradores, profesores, alumnos, noticias,
   eventos, grupos, costos, pagos, proyectos y reportes).

### 2. Backend (API REST)

```bash
cd backend
npm install
```

Copia el archivo de ejemplo y rellena tus valores locales (sin comillas):

```bash
cp .env.example .env
```

Contenido de `backend/.env` (placeholders, no son valores reales):

```env
PORT=3000
DB_HOST=localhost
DB_PORT=3306
DB_USER=tu_usuario_mysql
DB_PASS=tu_contrasena_mysql
DB_NAME=PUNK_RECEPTION
DB_SSL=false
JWT_SECRET=tu_secreto_jwt_seguro_aqui
FRONTEND_URL=http://localhost:8000
```

Arranca la API:

```bash
npm start
```

La API queda en `http://localhost:3000`. Comprueba que responde con
`GET http://localhost:3000/api/health`.

> `package.json` incluye el script `"start": "node server.js"`.

### 3. Frontend (estático)

Sirve la carpeta `frontend/` con Python o con Live Server:

```bash
cd frontend
python3 -m http.server 8000
```

Abre `http://localhost:8000` en el navegador. En la pantalla de login,
escribe la URL de la API en el campo correspondiente
(`http://localhost:3000` en local). El puerto `8000` debe coincidir con
el valor de `FRONTEND_URL` en `backend/.env` para que el CORS lo permita.

### 4. Cuentas demo

Todas con contraseña **`1234`** (texto plano; solo para el entorno
académico):

| Correo | Contraseña | Rol |
| --- | --- | --- |
| `carlos.mendoza@email.com` | `1234` | Padre/Tutor |
| `admin.ana@robotpunk.com` | `1234` | Administrador |
| `jorge.gomez@robotpunk.com` | `1234` | Profesor/Docente |

## Estructura del repositorio

```text
punk-reception/
├── README.md                    # Este documento
├── GUIA_DESPLIEGUE.md           # Despliegue en la nube (4 pasos)
├── PUNK_RECEPTION_MySQL.sql     # Esquema MySQL: 14 tablas + datos semilla
├── backend/
│   ├── server.js                # API REST Node.js/Express + JWT + CORS
│   ├── db.js                    # Conexión MySQL (mysql2/promise, SSL opcional)
│   ├── middleware/              # Autenticación JWT y control de roles
│   ├── package.json             # Dependencias y script "start": "node server.js"
│   ├── .env.example             # Plantilla de variables de entorno
│   └── .env                     # Variables reales (NO se sube a Git)
├── frontend/
│   ├── index.html               # Login (con campo para la URL de la API)
│   ├── avisos.html              # Noticias y eventos
│   ├── reportes.html            # Reportes de conducta y desempeño
│   ├── proyectos.html           # Galería de proyectos
│   ├── pagos.html               # Pagos y recibos
│   ├── docentes.html            # Directorio de profesores
│   └── js/
│       ├── api.js               # Cliente fetch + token JWT
│       ├── nav.js               # Navegación y sesión
│       └── main.js              # Lógica de las vistas
└── legacy-php/                  # Código PHP anterior, solo como referencia
```

## Notas

- **Fallback temporal en creaciones de Profesor:** al crear noticias,
  eventos, reportes o proyectos desde el rol Profesor, el backend usa de
  forma temporal `id_admin=1` o `id_profesor=1` cuando el identificador
  del creador no viene en la petición. Es un atajo provisional: lo correcto
  es tomar el id del usuario autenticado a partir de su JWT.
- **Noticias y eventos públicos en el backend:** `GET /api/noticias` y
  `GET /api/eventos` no requieren autenticación, por lo que cualquier
  visitante puede leer los avisos; solo su creación, edición y eliminación
  exigen JWT y rol Administrador o Profesor/Docente.
- **Despliegue en la nube:** ver [`GUIA_DESPLIEGUE.md`](GUIA_DESPLIEGUE.md).
- **Credenciales:** nunca se incluyen secretos reales en este repositorio.
  Las únicas credenciales documentadas son las cuentas demo (`1234`) del
  entorno académico local.
