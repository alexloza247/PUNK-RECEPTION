# Guía de despliegue — Punk Reception

Despliegue en la nube del sistema Punk Reception: base de datos MySQL
gestionada, API REST Node.js/Express y frontend estático. Son 4 pasos,
en este orden.

> No se incluye ninguna credencial real: usa tus propios valores en cada
> servicio. Las únicas cuentas documentadas son las demo del README
> (`1234`, solo para el entorno académico).

## 1. MySQL en la nube

Crea la base de datos gestionada en **Railway, Aiven o Clever Cloud**:

1. Crea un servicio MySQL en el proveedor elegido.
2. Importa el archivo `PUNK_RECEPTION_MySQL.sql` del repositorio (desde
   la consola del proveedor, un cliente MySQL o phpMyAdmin, según el
   servicio). Se crea la base `PUNK_RECEPTION` con sus 14 tablas y datos
   semilla.
3. Copia los datos de conexión del servicio: **host, puerto, usuario y
   contraseña**.
4. Si el proveedor exige SSL, activa `DB_SSL=true` (ver paso 2). Si no lo
   exige, deja `DB_SSL=false`.

## 2. Backend en Render o Railway

Despliega la API REST Node.js/Express:

1. Crea un **Web Service** (Render) o un servicio (Railway) desde el
   repositorio de GitHub.
2. Configura:
   - **Root Directory:** `backend`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
3. Añade estas **variables de entorno** (con tus valores reales; la URL
   del frontend es la del paso 3):

   | Variable | Valor |
   | --- | --- |
   | `PORT` | El puerto que indique el proveedor (p. ej. `10000` en Render) |
   | `DB_HOST` | Host de MySQL del paso 1 |
   | `DB_PORT` | Puerto de MySQL del paso 1 |
   | `DB_USER` | Usuario de MySQL del paso 1 |
   | `DB_PASS` | Contraseña de MySQL del paso 1 |
   | `DB_NAME` | `PUNK_RECEPTION` |
   | `DB_SSL` | `true` si el proveedor exige SSL, `false` si no |
   | `JWT_SECRET` | Un secreto largo y aleatorio, solo tuyo |
   | `FRONTEND_URL` | URL pública del frontend (paso 3) |

4. Despliega y anota la **URL pública de la API**. Comprueba
   `GET <URL-de-la-API>/api/health` (debe responder que el servicio
   está activo).

## 3. Frontend en Netlify, Vercel o GitHub Pages

Publica el frontend estático:

1. Publica **la carpeta `frontend/`** del repositorio:
   - **Netlify:** arrastra la carpeta o conecta el repo con *Publish
     directory* en `frontend`.
   - **Vercel:** conecta el repo con *Root Directory* en `frontend`.
   - **GitHub Pages:** publica la carpeta `frontend/` (p. ej. desde la
     rama `main`).
2. Anota la **URL pública del frontend** y úsala como `FRONTEND_URL`
   en el backend (paso 2); sin ella, el CORS bloqueará las peticiones.
3. Abre el frontend en el navegador, ve al **login** y escribe la
   **URL pública de la API** (paso 2) en el campo de URL de la API.
4. Inicia sesión con una cuenta demo para verificar la conexión de
   extremo a extremo.

## 4. GitHub limpio y colaborativo

- **`.gitignore`:** el repositorio excluye `node_modules/` y
  `backend/.env`. Nunca se suben dependencias ni credenciales.
- **Ramas por integrante:** cada integrante trabaja en su propia rama
  (p. ej. `sergio/<tarea>` y `alejandro/<tarea>`).
- **Commits de ambos:** cada integrante hace sus propios commits con
  mensajes claros; el historial debe reflejar el trabajo de los dos.
- **Nunca `.env` ni `node_modules`:** si alguno se cuela por accidente,
  elimínalo del historial antes de subirlo y rota las credenciales
  afectadas.
- **PR a `main`:** los cambios llegan a `main` mediante *pull request*,
  revisada por el otro integrante, no con pushes directos.
- **Historial de ambos integrantes:** `main` debe mostrar commits de
  Sergio Jaciel Jiménez González y de Alejandro Lozano Avila.
