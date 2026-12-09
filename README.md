# Guía de Despliegue y Auditoría Post-Implementación — `VETCONTROL` (Ubuntu 24.04 / 26.04 LTS)

Este documento reúne en orden secuencial todo el proceso operativo para desplegar **VETCONTROL (`v1.2.0`)** desde cero en servidores **Ubuntu 24.04 LTS** o **Ubuntu 26.04 LTS** con una base de datos limpia y HTTPS terminado en Nginx: eliminación de Node.js nativo antiguo e instalación de **Node.js `>= 20.0.0` + npm**, preparación del repositorio, creación y carga de la base de datos, creación del usuario con privilegios mínimos, configuración segura, integración con Nginx TLS, arranque de la aplicación (Node.js + PM2), revisión de estados, auditoría técnica de seguridad y remediación final.

> **Nota sobre `para una mejor lectura  de este MD`:** Tines que eremplazar **www.midominio.com** `por tu dominio, y puedes ajustarlo cun un visualizador de texto y remplazando de una vez www.midominio.com por tu dominio` 

## Paso 1: Eliminar Node.js Nativo e Instalar Requisitos Base (Node.js `>= 20.0.0` + npm)

### 1.1 Eliminar Node.js Nativo Antiguo (`v18.19.1`)

Este bloque desinstala la versión antigua incluida por defecto en Ubuntu. *(Al terminar este paso es normal que `node -v` indique `Command 'node' not found` hasta completar el punto **1.2**)*.

```bash
sudo -v
sudo DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a apt-get purge -y 'nodejs*' 'libnode*' npm 2>/dev/null || true
sudo DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a apt-get autoremove -y
```

### 1.2 Instalar Herramientas del Sistema, Node.js v20.18.1 LTS, npm y PM2

Ejecuta este bloque completo para instalar los paquetes base (incluyendo compiladores para `bcrypt`), descargar **Node.js v20.18.1 LTS** oficial y dejar operativos `node`, `npm` y `pm2`:

```bash
# 1. Instalar herramientas base, compiladores (necesarios para bcrypt) y servicios
sudo DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a apt-get update
sudo DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a apt-get install -y git curl ca-certificates xz-utils build-essential nginx mysql-server

# 2. Descargar e instalar Node.js v20.18.1 LTS oficial (arquitectura x86_64 / x64)
curl -fL "https://nodejs.org/dist/v20.18.1/node-v20.18.1-linux-x64.tar.xz" -o /tmp/node20.tar.xz
sudo tar --no-same-owner -xJf /tmp/node20.tar.xz -C /usr/local --strip-components=1
rm -f /tmp/node20.tar.xz

# 3. Enlazar binarios en /usr/bin (evita "sudo: npm/pm2: command not found"), instalar PM2 y habilitar MySQL
sudo ln -sf /usr/local/bin/node /usr/bin/node
sudo ln -sf /usr/local/bin/npm /usr/bin/npm
sudo ln -sf /usr/local/bin/npx /usr/bin/npx
hash -r
sudo /usr/local/bin/npm install -g pm2
sudo ln -sf /usr/local/bin/pm2 /usr/bin/pm2
sudo systemctl enable --now mysql

# 4. Verificar versiones instaladas
node -v && npm -v && pm2 -v && mysql --version && nginx -v
```

*(Nota: Si `uname -m` en tu servidor devuelve `aarch64` / ARM64, reemplaza `linux-x64.tar.xz` por `linux-arm64.tar.xz` en el punto 2).*

**Resultado esperado:** `node -v` debe imprimir `v20.18.1` y `npm -v` debe imprimir `10.8.2`. No avances al Paso 2 si alguno falla.

## Paso 2: Preparación del Proyecto e Instalación de Dependencias

*(Si partes de un servidor vacío donde aún no existe `/var/www/vetcontrol`, clónalo primero con `sudo mkdir -p /var/www/vetcontrol && sudo chown -R "$USER:$USER" /var/www/vetcontrol && git clone https://github.com/TU_USUARIO/VETCONTROL.git /var/www/vetcontrol`).*

Normaliza los permisos de archivos en `/var/www/vetcontrol` (excluyendo `.env`, `.git` y `node_modules` para no tocar credenciales existentes ni provocar errores de permisos) e instala las dependencias de producción:

```bash
cd /var/www/vetcontrol

# Normalizar permisos (755 carpetas, 644 archivos; preserva .env intacto)
find /var/www/vetcontrol -not -path '*/.git*' -not -path '*/node_modules*' -type d -exec chmod 755 {} +
find /var/www/vetcontrol -not -path '*/.git*' -not -path '*/node_modules*' -not -name '.env' -type f -exec chmod 644 {} +

# Instalar solo dependencias de producción
npm install --omit=dev
```

*(Asegúrate de que tus archivos `.pem` y `.key` estén fuera de `/var/www/vetcontrol` —en `/etc/ssl/certs/` y `/etc/ssl/private/`— y nunca dentro de una carpeta pública del proyecto).*

## Paso 3: Creación de la Base de Datos Limpia e Importación de `vetcontrol.sql`

Compatible tanto con **MySQL 8.0** (Ubuntu 24.04) como con **MySQL 8.4 LTS** (Ubuntu 26.04). Primero creamos la base de datos vacía `vetcontrol`, importamos el esquema y catálogos semilla desde `database/vetcontrol.sql` y verificamos que las 23 tablas, 5 vistas y 9 disparadores queden creados:

```bash
cd /var/www/vetcontrol

# 1. Crear la base de datos vacía con codificación utf8mb4
sudo mysql -e "CREATE DATABASE IF NOT EXISTS vetcontrol CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"

# 2. Importar el esquema oficial (tablas, vistas, triggers y catálogos base)
sudo mysql vetcontrol < /var/www/vetcontrol/database/vetcontrol.sql

# 3. Verificar estructura creada y conteo de catálogos/usuarios semilla
sudo mysql vetcontrol -e "
SELECT 'Tablas' AS Elemento, COUNT(*) AS Total, '23 (24 tras iniciar Node)' AS Esperado
  FROM information_schema.tables WHERE table_schema = 'vetcontrol' AND table_type = 'BASE TABLE'
UNION ALL
SELECT 'Vistas', COUNT(*), '5'
  FROM information_schema.views WHERE table_schema = 'vetcontrol'
UNION ALL
SELECT 'Triggers', COUNT(*), '9'
  FROM information_schema.triggers WHERE trigger_schema = 'vetcontrol'
UNION ALL
SELECT 'Roles', COUNT(*), '> 0' FROM Rol
UNION ALL
SELECT 'Especies', COUNT(*), '> 0' FROM Especie
UNION ALL
SELECT 'Servicios', COUNT(*), '> 0' FROM Servicio
UNION ALL
SELECT 'Usuarios', COUNT(*), '>= 1' FROM Usuario;"
```

*(Nota: la tabla `sessions` aún no aparece en este conteo porque `express-mysql-session` la crea automáticamente al arrancar Node.js en el Paso 6.2).*

## Paso 4: Creación del Usuario de Aplicación con Privilegios Mínimos

Una vez que todas las tablas existen en `vetcontrol`, creamos el usuario `vetcontrol_app` restringido a conexiones locales (`127.0.0.1`) y le asignamos los privilegios mínimos necesarios sobre las tablas existentes, además de los permisos para que `express-mysql-session` cree y administre la tabla `sessions`.

*(Cambia `TuClaveFuerteDB_2026!` por una contraseña segura propia y asegúrate de usar exactamente la misma en el Paso 5).*

```bash
sudo mysql << 'EOF'
CREATE USER IF NOT EXISTS 'vetcontrol_app'@'127.0.0.1'
  IDENTIFIED BY 'TuClaveFuerteDB_2026!';
ALTER USER 'vetcontrol_app'@'127.0.0.1'
  IDENTIFIED BY 'TuClaveFuerteDB_2026!';

-- Privilegios mínimos sobre la base de datos clínica
GRANT SELECT, INSERT, UPDATE, EXECUTE ON vetcontrol.* TO 'vetcontrol_app'@'127.0.0.1';
GRANT DELETE ON vetcontrol.CitaDet TO 'vetcontrol_app'@'127.0.0.1';
GRANT DELETE ON vetcontrol.HorarioVeterinario TO 'vetcontrol_app'@'127.0.0.1';

-- Permisos específicos para la tabla de sesiones HTTP (express-mysql-session)
GRANT CREATE, SELECT, INSERT, UPDATE, DELETE ON vetcontrol.sessions TO 'vetcontrol_app'@'127.0.0.1';

FLUSH PRIVILEGES;
EOF
```

## Paso 5: Configuración de Variables de Entorno (`.env`) y Semilla de Usuarios

Elimina cualquier `.env` previo (por si fue creado como `root`), genera el archivo limpio usando `'EOF'` para evitar la expansión de `$` en `DB_PASS`, añade un `SESSION_SECRET` criptográficamente seguro y restringe sus permisos a `600`:

```bash
sudo rm -f /var/www/vetcontrol/.env

cat << 'EOF' > /var/www/vetcontrol/.env
HOST=127.0.0.1
PORT=3000
APP_DOMAIN=www.midominio.com
ALLOWED_HOSTS=www.midominio.com,localhost,127.0.0.1
ALLOWED_ORIGINS=https://www.midominio.com
NODE_ENV=production

DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=vetcontrol_app
DB_PASS=TuClaveFuerteDB_2026!
DB_NAME=vetcontrol

COOKIE_SECURE=true
EOF

echo "SESSION_SECRET=$(openssl rand -hex 64)" >> /var/www/vetcontrol/.env

chmod 600 /var/www/vetcontrol/.env
ls -la /var/www/vetcontrol/.env
```

*(Asegúrate de que `DB_PASS` coincida exactamente con la contraseña definida en el Paso 4).*

**Inicialización de usuario administrador (ejecutar si `Usuarios` mostró `0` en el Paso 3):**

```bash
cd /var/www/vetcontrol && npm run seed:users
```

## Paso 6: Configuración de Nginx HTTPS y Arranque con PM2

### 6.1 Configurar Certificados SSL, Verificar `.conf` de Nginx y Activar HTTPS (Cierre H-05)

Debido a que `.env` tiene `COOKIE_SECURE=true`, Nginx **debe** escuchar en el puerto `443 ssl` con tu certificado `.pem` y llave `.key` para que el navegador guarde la cookie de sesión (`vetcontrol.sid`).

**1. Crear directorios SSL, guardar certificado/llave y asegurar permisos estrictos:**

```bash
sudo mkdir -p /etc/ssl/certs
sudo mkdir -p /etc/ssl/private

sudo nano /etc/ssl/certs/certificado.pem
sudo nano /etc/ssl/private/certificado.key

sudo chmod 600 /etc/ssl/private/certificado.key
sudo chmod 644 /etc/ssl/certs/certificado.pem

sudo chown root:root /etc/ssl/private/certificado.key
sudo chown root:root /etc/ssl/certs/certificado.pem

# Verificar que ambos archivos existan y tengan los permisos esperados
sudo ls -la /etc/ssl/certs/certificado.pem /etc/ssl/private/certificado.key
```

**2. Verificar los archivos `.conf` activos en Nginx y las rutas configuradas:**

```bash
# Listar sitios habilitados y enlaces simbólicos
ls -la /etc/nginx/sites-enabled/ /etc/nginx/conf.d/

# Inspeccionar el bloque server activo y las rutas SSL configuradas
sudo nginx -T 2>/dev/null | grep -E "configuration file|server_name|listen|ssl_certificate|proxy_pass"
```

**3. Actualizar `/etc/nginx/conf.d/vetcontrol.conf` con HTTPS (`443 ssl`) y desactivar `sites-enabled/default`:**

Si la inspección anterior muestra que `/etc/nginx/conf.d/vetcontrol.conf` solo escucha en `listen 80;` (sin `443 ssl` ni `ssl_certificate`) y que `/etc/nginx/sites-enabled/default` sigue activo, ejecuta este bloque para respaldar tu configuración actual, deshabilitar `default` y aplicar el bloque HTTPS endurecido:

```bash
# 1. Respaldar configuración anterior y desactivar el sitio default de Nginx
sudo cp /etc/nginx/conf.d/vetcontrol.conf /etc/nginx/conf.d/vetcontrol.conf.bak
sudo rm -f /etc/nginx/sites-enabled/default

# 2. Escribir la configuración HTTPS endurecida en /etc/nginx/conf.d/vetcontrol.conf
sudo tee /etc/nginx/conf.d/vetcontrol.conf > /dev/null << 'EOF'
server {
    listen 80;
    server_name www.midominio.com;
    return 301 https://$host$request_uri;
}

server {
    # Compatible con Nginx 1.24 (Ubuntu 24.04) y Nginx 1.26+ (Ubuntu 26.04)
    listen 443 ssl http2;
    server_name www.midominio.com;

    ssl_certificate     /etc/ssl/certs/certificado.pem;
    ssl_certificate_key /etc/ssl/private/certificado.key;
    ssl_protocols       TLSv1.2 TLSv1.3;

    server_tokens off;
    client_max_body_size 2M;

    # Encabezados de endurecimiento en capa web
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Frame-Options "DENY" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "geolocation=(), microphone=(), camera=()" always;

    # Bloquear acceso público a archivos y carpetas ocultas (.env, .git, etc.)
    location ~ /\.(?!well-known) {
        return 404;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
EOF
```

**4. Validar sintaxis, confirmar las nuevas directivas SSL y recargar Nginx** *(en Ubuntu 26.04, `nginx -t` puede mostrar un aviso benigno sobre `listen ... http2`; no impide que `syntax is ok` y `test is successful` pasen)*:

```bash
sudo nginx -t
sudo systemctl enable nginx
sudo systemctl reload nginx

# Confirmar que 443 ssl y los certificados quedaron activos
sudo nginx -T 2>/dev/null | grep -E "configuration file|server_name|listen|ssl_certificate|proxy_pass"
```

### 6.2 Validar Sintaxis y Lanzar el Backend con PM2

```bash
cd /var/www/vetcontrol

# Verificar sintaxis antes de levantar el proceso
node --check server.js

# Lanzar o reiniciar la aplicación con límite de memoria
pm2 delete vetcontrol-api 2>/dev/null || true
pm2 start server.js --name vetcontrol-api --max-memory-restart 300M
pm2 save

# Configurar arranque automático tras reinicio del servidor
pm2 startup
```

*(Si `pm2 startup` imprime un comando que comienza con `sudo env PATH=...`, cópialo y ejecútalo en la terminal).*

## Paso 7: Revisión Final de Estados de Servicios

Comprueba que las tres capas (`mysql`, `nginx` y `vetcontrol-api`) estén activas y respondiendo correctamente:

```bash
echo "=== 1. Estado de servicios del sistema ==="
systemctl is-active mysql nginx

echo "=== 2. Estado del proceso Node.js en PM2 ==="
pm2 status

echo "=== 3. Últimas líneas de logs de error de PM2 ==="
pm2 logs vetcontrol-api --err --lines 15 --nostream

echo "=== 4. Respuesta HTTP/HTTPS local desde Node.js y Nginx ==="
curl -s -o /dev/null -w "Node.js (127.0.0.1:3000)                 -> HTTP %{http_code}\n" http://127.0.0.1:3000/
curl -s -o /dev/null -w "Nginx HTTP  (redirección)               -> HTTP %{http_code}\n" -H "Host: www.midominio.com" http://127.0.0.1/
curl -sk -o /dev/null -w "Nginx HTTPS (www.midominio.com) -> HTTP %{http_code}\n" --resolve www.midominio.com:443:127.0.0.1 https://www.midominio.com/
```

**Resultado esperado:**

* `mysql`: `active`
* `nginx`: `active`
* `vetcontrol-api`: `online` (con `0` reinicios continuos y sin errores en el log)
* Respuestas HTTP: `200` en Node.js (`3000`), `301` en Nginx HTTP (`80`) y `200` en Nginx HTTPS (`443`).

## Paso 8: Auditoría de Seguridad Post-Despliegue

Ejecuta este bloque de pruebas automatizadas en el servidor Ubuntu para comprobar que las protecciones de seguridad y los hallazgos de auditoría (**H-01 a H-07**) quedaron cerrados en producción:

```bash
echo "========================================================="
echo "  AUDITORÍA DE SEGURIDAD POST-DESPLIEGUE — VETCONTROL"
echo "========================================================="

echo -e "\n[1] Permisos del archivo .env (esperado: -rw------- / 600):"
stat -c "%A (%a) %U:%G %n" /var/www/vetcontrol/.env

echo -e "\n[2] Auditoría de vulnerabilidades en dependencias npm:"
cd /var/www/vetcontrol && npm audit --omit=dev || true

echo -e "\n[3] Prueba H-04: Host Header Injection (esperado: HTTP 421):"
curl -s -o /dev/null -w "Resultado -> HTTP %{http_code}\n" \
  -H "Host: dominio-atacante.com" \
  http://127.0.0.1:3000/api/me

echo -e "\n[4] Prueba H-05: Bloqueo de dotfiles en Nginx HTTPS (esperado: HTTP 404):"
curl -sk -o /dev/null -w "/.env        -> HTTP %{http_code}\n" --resolve www.midominio.com:443:127.0.0.1 https://www.midominio.com/.env
curl -sk -o /dev/null -w "/.git/config -> HTTP %{http_code}\n" --resolve www.midominio.com:443:127.0.0.1 https://www.midominio.com/.git/config

echo -e "\n[5] Prueba H-01: Defensa Anti-CSRF (Origin externo -> HTTP 403 / Content-Type inválido -> HTTP 415):"
curl -s -o /dev/null -w "Origin externo       -> HTTP %{http_code}\n" -X POST \
  -H "Content-Type: application/json" \
  -H "Origin: https://dominio-no-autorizado.com" \
  -d '{"UsuarioID":"admin","Clave":"test"}' \
  http://127.0.0.1:3000/api/login

curl -s -o /dev/null -w "Content-Type texto   -> HTTP %{http_code}\n" -X POST \
  -H "Content-Type: text/plain" \
  -d 'UsuarioID=admin' \
  http://127.0.0.1:3000/api/login

echo -e "\n[6] Protección de rutas privadas sin sesión (esperado: HTTP 401):"
curl -s -o /dev/null -w "/api/me       -> HTTP %{http_code}\n" http://127.0.0.1:3000/api/me
curl -s -o /dev/null -w "/api/bitacora -> HTTP %{http_code}\n" http://127.0.0.1:3000/api/bitacora

echo -e "\n[7] Encabezados de seguridad HTTP en portada HTTPS y caché en API:"
curl -skI --resolve www.midominio.com:443:127.0.0.1 https://www.midominio.com/ | grep -iE "^(server|strict-transport-security|content-security-policy|x-frame-options|x-content-type-options|referrer-policy|permissions-policy):" || true
curl -sI http://127.0.0.1:3000/api/me | grep -iE "^(cache-control|pragma):" || true

echo -e "\n[8] Verificación de tabla de sesiones y firewall UFW:"
sudo mysql vetcontrol -e "SHOW TABLES LIKE 'sessions';"
sudo ufw status
```

## Paso 9: Remediación Post-Auditoría (Firewall UFW y Alertas `npm audit`)

Si en el **Paso 8** `sudo ufw status` devolvió `Status: inactive` o `npm audit` reportó alertas en dependencias transitivas, aplica estas acciones de cierre:

### 9.1 Activar el Firewall UFW sin Perder Acceso SSH

> **Advertencia:** Ejecuta `sudo ufw allow OpenSSH` **antes** de habilitar UFW para no cerrar tu sesión remota SSH actual.

```bash
# 1. Permitir acceso SSH (puerto 22) y tráfico web HTTP/HTTPS de Nginx (puertos 80 y 443)
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'

# 2. Bloquear por defecto cualquier otro puerto entrante (incluidos 3000 y 3306)
sudo ufw default deny incoming
sudo ufw default allow outgoing

# 3. Activar firewall y verificar reglas activas
sudo ufw --force enable
sudo ufw status verbose
```

**Resultado esperado:** `Status: active` con únicamente `OpenSSH` (`22/tcp`) y `Nginx Full` (`80,443/tcp`) permitidos hacia el exterior.

### 9.2 Gestión Segura de Alertas de `npm audit` (Sin `--force`)

* **No ejecutes `npm audit fix --force` en producción:** esa bandera degradaría `express-mysql-session` a `v2.1.8` (versión obsoleta) y forzaría un cambio de versión mayor en `bcrypt` (`v6.0.0`).
* **Contexto de las alertas reportadas (`tar`, `glob`, `rimraf`, `@mapbox/node-pre-gyp`):** Son herramientas de compilación/instalación utilizadas únicamente por `bcrypt@5` al ejecutar `npm install`; nunca se invocan durante las peticiones HTTP en tiempo de ejecución.
* **Parches seguros sin cambios disruptivos:** Ejecuta únicamente `npm audit fix` (sin `--force`) y reinicia el proceso:

```bash
cd /var/www/vetcontrol
npm audit fix --omit=dev || true
pm2 restart vetcontrol-api
```

*(Nota sobre encabezados en el punto `[7]` del Paso 8: Si observas encabezados repetidos como `x-frame-options: SAMEORIGIN` y `DENY`, es normal porque tanto Helmet en Express como Nginx los añaden; Nginx prevalece en el borde web y garantiza la protección).*

### Checklist Final de Cierre (Verificación Manual)

| \# | Control a Verificar | Criterio de Aceptación |
| ----- | ----- | ----- |
| 1 | **Pruebas con DNS Local (Actual)** | Al entrar a `https://www.midominio.com` usando DNS local, el navegador cifra por TLS (es normal el aviso de autoridad emisora si usas un certificado de origen de Cloudflare sin pasar por su proxy) y la cookie `vetcontrol.sid` tiene `HttpOnly`, `Secure` y `SameSite=Strict`. |
| 2 | **Transición a Cloudflare (Producción)** | Al eliminar la entrada del DNS local y activar el proxy de Cloudflare (nube naranja), configurar SSL/TLS en **Completa (estricta)**; el certificado de origen será validado sin advertencias en el navegador. |
| 3 | **Firewall / Security Group** | UFW activo (`Status: active`) con puertos `22`, `80` y `443` abiertos; puertos `3306` y `3000` cerrados hacia el exterior. |
| 4 | **Rotación de Clave Inicial (H-07)** | Iniciar sesión con `admin` y actualizar inmediatamente la contraseña temporal desde **Cambiar Contraseña**. |
| 5 | **Registro en Bitácora** | Confirmar en **Bitácora de Auditoría** que el inicio de sesión registró el evento con la IP del cliente. |

# Las credenciales iniciales generadas por el script de semilla (npm run seed:users) son:

> Usuario: admin

> Contraseña temporal: Vet123*

Al ingresar por primera vez en [https://vetcontrol.serviciosmts.com](https://vetcontrol.serviciosmts.com), ve a la sección Cambiar Contraseña para reemplazar esta clave temporal por una definitiva