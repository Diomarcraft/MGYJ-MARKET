# Guía para el equipo — cómo trabajar en MGYJ MARKET

Pasos para instalar el proyecto en tu computador, hacer cambios y subirlos a GitHub sin dañar el trabajo de los demás.

---

## 1. Antes de empezar (solo la primera vez)

1. **Acepta la invitación** al repositorio: te llegó al correo, o la encuentras en https://github.com/notifications.
2. **Instala:**
   - **Git:** https://git-scm.com/download/win (deja las opciones por defecto).
   - **Node.js 20 o superior (LTS):** https://nodejs.org
   - **MySQL:** por ejemplo con **XAMPP** (https://www.apachefriends.org).
   - **Visual Studio Code** (recomendado): https://code.visualstudio.com
3. **Dile a Git quién eres** (en una terminal; usa el mismo correo de tu cuenta de GitHub):

   ```bash
   git config --global user.name "Tu Nombre"
   git config --global user.email "tu-correo@ejemplo.com"
   ```

---

## 2. Descargar el proyecto

```bash
git clone https://github.com/Diomarcraft/MGYJ-MARKET.git
cd MGYJ-MARKET
```

La primera vez, Git abre una ventana para iniciar sesión en GitHub: inicia sesión con tu cuenta.

Instala las dependencias de las dos partes:

```bash
cd backend
npm install
cd ../figma_frontend
npm install
cd ..
```

---

## 3. Base de datos

### Opción recomendada: copia de la base del equipo
Pídele al dueño del proyecto un **respaldo de la base** (`mgyj_market_db.sql`, exportado desde phpMyAdmin), por un medio **privado**: Drive o mensaje directo, **nunca en GitHub**, porque tiene datos de usuarios.

1. En phpMyAdmin crea la base `mgyj_market_db`, con cotejamiento `utf8mb4_unicode_ci`.
2. Entra a la base → **Importar** → elige el archivo.
3. Aplica las migraciones nuevas:

   ```bash
   cd backend
   npm run db:migrate
   ```

### Opción alternativa: desde los scripts
Ejecuta en orden los archivos de `backend/database/`: `01`, `02`, `04`, `05`, `06`, `07`, `08`, `09` (el `03` es solo de diagnóstico). Luego corre `npm run db:migrate`, que aplica del `10` en adelante.

Importa siempre con codificación **utf8mb4**; si no, las tildes se guardan como "??":

```bash
mysql -u root -p --default-character-set=utf8mb4 < backend/database/01_schema_original.sql
```

---

## 4. Archivo de configuración `.env`

El archivo `backend/.env` **no está en GitHub**: tiene contraseñas y llaves, así que cada uno crea el suyo.

1. Copia `backend/.env.example` y renombra la copia a `backend/.env`.
2. Ajusta tus datos de MySQL (`DB_USER`, `DB_PASSWORD`, `DB_NAME=mgyj_market_db`).
3. Genera tu propio `JWT_SECRET` y tu propia `PAYOUT_ENCRYPTION_KEY`:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
   ```

4. Las llaves de **Wompi (sandbox)** y del correo (SMTP) pídeselas al dueño del proyecto por privado. Sin SMTP la app funciona igual: el enlace de recuperación de contraseña sale en la consola.

**Nunca subas tu `.env` a GitHub ni pegues llaves en el código.**

---

## 5. Correr la app

```bash
cd backend
npm run dev
```

Abre **http://localhost:4000**. El mismo servidor entrega el frontend y la API, con recarga automática al guardar cambios.

Pruebas (antes de subir cambios importantes):

```bash
cd backend
npm test          # rápidas, no necesitan base de datos
npm run test:db   # contra MySQL (crea y borra una base temporal)
cd ../figma_frontend
npm run typecheck # revisión de tipos (TypeScript estricto)
npm run build     # verifica que el frontend compile
```

Pruebas de navegador (abren Microsoft Edge y usan la tienda como un cliente: registro,
publicar, editar, comprar, panel admin; además revisan accesibilidad y la vista de celular):

```bash
cd e2e
npm install       # solo la primera vez
npm test          # sin ventana (~4 minutos); usa su propia base mgyj_e2e_navegador
npm run test:ver  # viendo el navegador
```

Si una prueba falla, en `e2e/test-results/` queda una captura de pantalla de lo que vio.
GitHub corre todas estas pruebas solas en cada pull request (pestaña **Checks**).

---

## 6. Cómo trabajar todos los días

### Regla de oro: nadie trabaja directo en `main`
`main` es la versión que funciona. Cada cambio se hace en una **rama** propia y se une a `main` con un **Pull Request**.

**1. Antes de empezar, actualiza tu copia:**

```bash
git checkout main
git pull
```

**2. Crea una rama para tu tarea** (nombre corto y claro):

```bash
git checkout -b arreglo-carrito
```

**3. Trabaja y guarda versiones (commits) seguido:**

```bash
git status                       # ver qué cambiaste
git add .                        # preparar los cambios
git commit -m "Corrige el total del carrito con envío"
```

**4. Sube tu rama a GitHub:**

```bash
git push -u origin arreglo-carrito
```

(Después de la primera vez, en esa rama basta con `git push`).

**5. Abre un Pull Request:**
- En https://github.com/Diomarcraft/MGYJ-MARKET aparece el botón **"Compare & pull request"**.
- Describe qué cambiaste y cómo probarlo.
- Pide a un compañero que lo revise. Cuando esté aprobado → **Merge pull request**.

**6. Vuelve a `main` y actualiza:**

```bash
git checkout main
git pull
```

---

## 7. Si hay un conflicto

Pasa cuando dos personas cambian las mismas líneas. Git marca el archivo así:

```
<<<<<<< HEAD
lo que tenías tú
=======
lo que llegó de GitHub
>>>>>>> main
```

1. Abre el archivo (VS Code muestra botones: *Accept Current*, *Accept Incoming*, *Accept Both*).
2. Deja el código correcto y borra las marcas `<<<<<<<`, `=======`, `>>>>>>>`.
3. Guarda y termina:

   ```bash
   git add .
   git commit -m "Resuelve conflicto en el carrito"
   git push
   ```

Si no estás seguro, **pregunta antes de forzar nada**. Nunca uses `git push --force` en `main`.

---

## 8. Buenas prácticas del equipo

- **Commits pequeños** y con mensajes claros en español ("Agrega filtro por ciudad", no "cambios").
- **Haz `git pull`** antes de empezar a trabajar cada día.
- **Prueba antes de subir:** `npm run build` en `figma_frontend` y `npm test` en `backend`.
- **No subas** `.env`, contraseñas, llaves, la carpeta `node_modules/` ni fotos de `backend/uploads/` (el `.gitignore` ya los excluye).
- **Cambios en la base de datos:** agrega un archivo nuevo en `backend/database/` (por ejemplo `14_...sql`) que no borre datos y se pueda correr dos veces, y regístralo en `backend/scripts/migrate.js`. No modifiques los scripts anteriores.
- **Avisa en el grupo** cuando hagas merge de algo grande, para que los demás hagan `git pull`.
