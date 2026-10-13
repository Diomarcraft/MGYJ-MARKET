# Publicar MGYJ MARKET en AWS Lightsail — guía paso a paso

Esta guía está pensada para alguien que **nunca ha usado AWS**. Sigue los pasos en orden; cada uno dice qué vas a
ver, qué hacer y cómo saber que salió bien. Tiempo total: **1 a 2 horas** la primera vez.

**Qué vas a tener al final:** tu tienda en internet con candado de seguridad (HTTPS), en un servidor tuyo en AWS, con
copia de seguridad diaria y una forma sencilla de publicar cambios.

**Cómo funciona por dentro (no necesitas entenderlo para seguir la guía):** un solo servidor Ubuntu corre tres
"contenedores" con Docker:

| Contenedor | Qué hace |
|---|---|
| `app` | La tienda (servidor Node + la página web) |
| `db` | La base de datos MySQL |
| `caddy` | Pone el candado HTTPS y recibe las visitas |

---

## Antes de empezar: lo que necesitas a mano

- [ ] Una **tarjeta de crédito o débito** internacional (AWS hace un cobro de verificación de ~USD 1 que devuelve).
- [ ] Tu **celular** (AWS verifica con SMS o llamada).
- [ ] Acceso a tu cuenta de **GitHub** con permisos de administrador del repositorio `MGYJ-MARKET`.
- [ ] Acceso al **Gmail** de la tienda (mgyjmarket@gmail.com) para crear una contraseña de aplicación.
- [ ] Opcional ahora, necesario para cobrar: acceso al panel de **Wompi**.
- [ ] Un lugar seguro para anotar contraseñas (un gestor como Bitwarden, o al menos un documento privado).

## Cuánto cuesta

- Las cuentas nuevas de AWS reciben **USD 100 en créditos** (hasta **USD 200** si completas 5 tareas de bienvenida),
  válidos por **6 meses**.
- El servidor recomendado (2 GB de RAM) cuesta alrededor de **USD 12 al mes**; las copias automáticas (*snapshots*)
  unos centavos o pocos dólares más. Con los créditos, los primeros meses te salen gratis.
- ⚠️ **Muy importante:** si eliges el "plan gratuito" al crear la cuenta, cuando pasen los 6 meses (o se acaben los
  créditos) **debes pasar la cuenta a plan pago**; si no, AWS la cierra y **borra el servidor con la tienda**. Pon
  ahora mismo un recordatorio en tu calendario para dentro de 5 meses.

---

## PASO 0 · Unir los cambios a `main` en GitHub

**Por qué:** el servidor descarga la versión que está en la rama `main`. Todo lo nuevo está en `mejoras-lanzamiento`.

1. Abre <https://github.com/Diomarcraft/MGYJ-MARKET/compare/main...mejoras-lanzamiento?expand=1>.
2. Escribe un título (por ejemplo "Lanzamiento") y pulsa **Create pull request**.
3. Abajo aparece un recuadro de **checks** (las pruebas automáticas). Espera unos 5 minutos hasta que salgan con
   ✅ verde.
   - Si sale ❌ rojo: haz clic en **Details**, copia el error y envíamelo antes de seguir.
4. Pulsa **Merge pull request** → **Confirm merge**.

✅ **Comprobación:** en la página principal del repositorio, con la rama `main` seleccionada, debes ver los archivos
`AWS.md` y `Dockerfile` y la carpeta `deploy`.

---

## PASO 1 · Crear la cuenta de AWS

1. Entra a <https://aws.amazon.com> → botón **Create an AWS Account** (o "Crear una cuenta de AWS").
2. **Correo y nombre de la cuenta:** usa un correo al que siempre tengas acceso (ideal el de la tienda). Nombre de la
   cuenta: `MGYJ MARKET`. AWS te manda un código al correo: escríbelo.
3. **Contraseña del usuario raíz:** crea una larga y guárdala en tu gestor. Este "usuario raíz" es el dueño de todo.
4. **Plan:** AWS te pregunta si quieres el **Free plan** (gratuito, con créditos) o el **Paid plan**.
   - Elige **Free plan** si quieres probar sin riesgo de cobro.
   - Elige **Paid plan** si ya sabes que vas a quedarte: igual recibes los créditos y no hay riesgo de que borren la
     cuenta a los 6 meses.
5. **Datos de contacto:** tipo *Personal* o *Business* (si tienes empresa), tu dirección en Colombia.
6. **Tarjeta:** AWS hará un cargo de verificación pequeño que luego devuelve.
7. **Verificación del celular:** elige SMS, escribe el código.
8. **Plan de soporte:** elige **Basic support – Free**.
9. Al terminar, pulsa **Go to the AWS Management Console** e inicia sesión como **Root user** con tu correo.

✅ **Comprobación:** ves la "Consola de AWS" con una barra de búsqueda arriba.

### 1.1 · Protege la cuenta con verificación en dos pasos (5 minutos, muy recomendado)

1. Arriba a la derecha, clic en el nombre de tu cuenta → **Security credentials**.
2. En **Multi-factor authentication (MFA)** → **Assign MFA device** → nombre `celular` → **Authenticator app**.
3. Escanea el código QR con Google Authenticator o Microsoft Authenticator y escribe dos códigos seguidos.

### 1.2 · Idioma (opcional)

Abajo a la izquierda de la consola puedes cambiar el idioma a **Español**. Esta guía usa los nombres en inglés entre
paréntesis cuando hace falta.

---

## PASO 2 · Alerta de gastos (para que nunca te llegue un cobro sorpresa)

1. En la barra de búsqueda de arriba escribe **Budgets** y entra.
2. **Create budget** → elige **Use a template (simplified)** → **Monthly cost budget**.
3. **Budget name:** `Tope MGYJ`. **Budgeted amount:** `10` (USD).
4. **Email recipients:** tu correo.
5. **Create budget**.

✅ **Comprobación:** aparece "Tope MGYJ" en la lista. AWS te escribirá si el gasto del mes se acerca a USD 10.
(Crear un presupuesto también es una de las tareas que dan USD 20 de crédito extra.)

---

## PASO 3 · Crear el servidor en Lightsail

1. En la barra de búsqueda escribe **Lightsail** y entra. La primera vez puede pedirte elegir idioma: elige Español.
2. Pulsa **Create instance** (Crear instancia).
3. **Ubicación de la instancia:** pulsa **Change AWS Region and Availability Zone** y elige **Virginia (us-east-1)**.
   Es una de las regiones con mejor velocidad hacia Colombia. La zona (us-east-1a) puede quedar como está.
4. **Plataforma:** **Linux/Unix**.
5. **Blueprint (plantilla):** pestaña **Operating System (OS) only** → **Ubuntu 24.04 LTS**.
   - No elijas plantillas con apps (WordPress, Node.js, etc.): el instalador pone todo lo necesario.
6. **Script de lanzamiento** y **llave SSH:** déjalos como están (no hace falta nada).
7. **Tipo de red:** elige **Dual-stack** (IPv4 + IPv6).
   - ⚠️ **No** elijas "IPv6-only": GitHub y otros servicios no funcionarían bien y el instalador fallaría.
8. **Plan de la instancia:** elige el de **2 GB de memoria** (alrededor de USD 12/mes).
   - El de 1 GB (~USD 7) también funciona, pero la primera instalación tarda más y va justo de memoria.
9. **Nombre de la instancia:** `mgyj-market`.
10. Pulsa **Create instance**.

✅ **Comprobación:** en la lista de instancias aparece `mgyj-market` y en 1–2 minutos su estado pasa de "Pending" a
**"Running"** (en ejecución).

---

## PASO 4 · IP fija y puertos abiertos

**Por qué:** la IP del servidor cambia si se reinicia, a menos que le asignes una fija. Y Lightsail trae cerrado el
puerto 443, que es el del candado HTTPS.

### 4.1 · IP fija (Static IP)

1. Haz clic en el nombre `mgyj-market` para abrir la instancia.
2. Pestaña **Networking** (Redes).
3. En **IPv4 networking** pulsa **Attach static IP** (o "Create static IP").
4. Nombre: `ip-mgyj` → **Create and attach**.
5. Anota la IP que aparece (por ejemplo `3.90.12.34`). La vas a necesitar.

> La IP fija es gratis mientras esté conectada a un servidor. Si algún día borras el servidor, borra también la IP fija
> para que no te cobren.

### 4.2 · Abrir el puerto HTTPS

1. En la misma pestaña **Networking**, baja a **IPv4 Firewall**.
2. Verás reglas para **SSH (22)** y **HTTP (80)**. Pulsa **+ Add rule**.
3. En **Application** elige **HTTPS**. El puerto 443 se llena solo → **Create**.
4. Haz lo mismo en **IPv6 Firewall** si aparece (agrega HTTPS).

✅ **Comprobación:** en IPv4 Firewall quedan tres reglas: **SSH 22, HTTP 80 y HTTPS 443**.

---

## PASO 5 · Preparar la contraseña de aplicación de Gmail (para los correos de la tienda)

Puedes saltarte este paso y hacerlo después, pero sin él no saldrán correos (recuperar contraseña, compras, envíos).

1. Entra a <https://myaccount.google.com> con el Gmail de la tienda.
2. Activa la **Verificación en dos pasos** si no la tiene (Seguridad → Verificación en dos pasos).
3. Abre <https://myaccount.google.com/apppasswords>.
4. Nombre: `MGYJ servidor` → **Crear**. Google muestra 16 letras (por ejemplo `abcd efgh ijkl mnop`).
5. Cópiala en tu gestor de contraseñas. **No la compartas por chat.** (Los espacios no importan; el instalador los
   quita.)

---

## PASO 6 · Abrir la terminal del servidor y copiar el instalador

### 6.1 · Abrir la terminal

1. En Lightsail, abre tu instancia `mgyj-market` → botón **Connect using SSH** (Conectar mediante SSH).
2. Se abre una ventana negra: es la terminal del servidor. Verás algo como `ubuntu@ip-172-26-…:~$`.

> **Cómo pegar en esta terminal:** abajo a la derecha de la ventana hay un ícono de **portapapeles**. Haz clic, pega tu
> texto en el recuadro que aparece, y luego en la terminal haz **clic derecho → Pegar** (o Ctrl+Shift+V).

### 6.2 · Copiar el instalador desde GitHub

1. En tu computador, abre en GitHub (con tu sesión iniciada) el archivo
   `deploy/aws/instalar.sh` de la rama `main`.
2. Pulsa el botón **Raw** (arriba a la derecha del contenido). Se ve solo el texto.
3. Selecciona todo (**Ctrl+A**) y copia (**Ctrl+C**).

### 6.3 · Crear el archivo en el servidor

En la terminal del servidor escribe y presiona Enter:

```bash
nano instalar.sh
```

Se abre un editor de texto dentro de la terminal.

1. Pega el contenido (portapapeles abajo a la derecha → clic derecho en la terminal → Pegar).
   Puede tardar unos segundos en aparecer todo.
2. Guarda: **Ctrl+O** y luego **Enter**.
3. Sal del editor: **Ctrl+X**.

✅ **Comprobación:** escribe `head -3 instalar.sh` y Enter. Debe mostrar la línea `#!/usr/bin/env bash` y unas
líneas de comentario.

---

## PASO 7 · Ejecutar el instalador

En la terminal escribe:

```bash
sudo bash instalar.sh
```

El instalador avanza por 7 partes. Vas a ver mucho texto pasar: es normal. Te detendrá en estos momentos:

### 7.1 · La llave de GitHub (parte 3 de 7)

Tu repositorio es privado, así que el servidor necesita permiso para descargarlo. El instalador muestra una línea larga
que empieza por `ssh-ed25519 AAAA…` y termina en `mgyj-servidor`.

1. Selecciona esa línea completa con el mouse y cópiala (en esta terminal, seleccionar ya copia; si no, Ctrl+Shift+C).
2. En GitHub, abre el repositorio → **Settings** (pestaña de arriba) → menú izquierdo **Deploy keys** →
   **Add deploy key**.
3. **Title:** `servidor-aws`. **Key:** pega la línea.
4. **NO marques** "Allow write access" (el servidor solo debe poder leer).
5. **Add key**.
6. Vuelve a la terminal y presiona **Enter**.

Si dice "GitHub todavía no acepta la llave", revisa que la pegaste completa **en el repositorio** (no en tu perfil
personal) y presiona Enter otra vez.

### 7.2 · Las preguntas (parte 5 de 7)

1. **Dominio [3-90-12-34.sslip.io]:** solo presiona **Enter** para usar el sugerido. Es una dirección gratuita que
   apunta a tu IP y funciona con HTTPS mientras compras tu propio dominio.
2. **Tu correo:** escribe el correo con el que vas a administrar la tienda. Quien se registre con él será el
   **administrador**.
3. **Correo de Gmail que envía los avisos:** Enter si es `mgyjmarket@gmail.com`.
4. **Contraseña de aplicación:** pega la del paso 5 (no se ve mientras escribes: es normal) y Enter.
   Si no la tienes aún, solo Enter.

### 7.3 · La construcción (parte 6 de 7)

Ahora el servidor construye la tienda. **Tarda de 5 a 15 minutos** (más en el plan de 1 GB). Verás líneas como
`Building`, `npm ci`, `vite build`. No cierres la ventana.

### 7.4 · Final

Al terminar verás un recuadro:

```
 Listo. En 1-2 minutos abre:  https://3-90-12-34.sslip.io
```

✅ **Comprobación:** escribe estos dos comandos:

```bash
cd /srv/mgyj/deploy/aws
sudo docker compose ps
```

Deben aparecer tres servicios (`app`, `db`, `caddy`) con estado **running** (y `db` además **healthy**).

Para ver qué está haciendo la tienda:

```bash
sudo docker compose logs --tail 40 app
```

Debes ver líneas como `🆕 La base … está vacía: creando estructura`, varias `✅ … aplicado` y al final
`🚀 MGYJ Market escuchando`. También aparecerá la "Revisión de producción" con avisos (por ejemplo, que Wompi está en
modo prueba): son recordatorios, no errores.

---

## PASO 8 · Entrar a tu tienda y crear tu cuenta de administrador

1. Abre en el navegador la dirección `https://…sslip.io` que te dio el instalador.
   - Si la primera vez dice que no se puede conectar, espera 1–2 minutos (Caddy está sacando el certificado) y recarga.
2. Pulsa **Registrarse** y crea tu cuenta **con el mismo correo que diste en el paso 7.2**.
   La contraseña debe cumplir la política (10+ caracteres, letras y números).
3. Al entrar, en el menú de tu nombre debe aparecer **Panel de administración**.
4. Ve a **Mi perfil → Verificación en dos pasos → Activar**, escanea el QR con tu app de autenticación y **guarda los
   8 códigos de respaldo**. Sin esto el panel de administración no abre.

✅ **Comprobación:** puedes abrir el **Panel de administración**.

---

## PASO 9 · Configurar Wompi (pagos)

### 9.1 · Llaves de prueba (sandbox)

1. En el panel de Wompi, ve a **Desarrolladores** → **Llaves del API** (ambiente **Sandbox / pruebas**).
2. Copia: llave pública (`pub_test_…`), llave privada (`prv_test_…`), secreto de integridad (`test_integrity_…`) y
   secreto de eventos (`test_events_…`).

### 9.2 · Ponerlas en el servidor

En la terminal del servidor:

```bash
sudo nano /srv/mgyj/deploy/aws/.env
```

Con las flechas del teclado ve a las líneas `WOMPI_…` y pega cada llave después del `=` (sin espacios). Guarda con
**Ctrl+O**, **Enter**, y sal con **Ctrl+X**. Luego aplica los cambios:

```bash
cd /srv/mgyj && sudo bash deploy/aws/actualizar.sh
```

**Comprobar que las llaves quedaron bien copiadas** (no cobra nada):

```bash
cd /srv/mgyj/deploy/aws && sudo docker compose exec app node scripts/verificar-wompi.js
```

### 9.3 · Avisos de pago

En Wompi → **Desarrolladores** → **URL de eventos** escribe:

```
https://TU-DIRECCION/api/payments/webhook
```

(reemplaza `TU-DIRECCION` por tu `…sslip.io` o tu dominio).

### 9.4 · Compra de prueba

1. Con otra cuenta (no la de admin), publica o compra un producto de prueba.
2. Paga con una **tarjeta de prueba de Wompi** (aparecen en la documentación de Wompi).
3. Revisa en **Mis compras** que el pedido quede **Pagado** y que llegue el correo.

Cuando todo funcione y quieras cobrar dinero real: cambia en el `.env` `WOMPI_ENV=production` y las 4 llaves por las de
producción (`pub_prod_…`), actualiza la URL de eventos en el Wompi de producción y ejecuta `actualizar.sh`.

---

## PASO 10 · Copias de seguridad

El instalador ya dejó programada una **copia diaria a las 3 a. m.** (base de datos, fotos y documentos) en el mismo
servidor (`/var/backups/mgyj`). Para tener una copia **fuera** del servidor (por si el servidor se daña):

1. En Lightsail, abre la instancia → pestaña **Snapshots**.
2. **Automatic snapshots** → **Enable automatic snapshots** → elige una hora (por ejemplo 08:00 UTC = 3 a. m. Colombia).

Esto guarda una copia de todo el disco cada día (se conservan las últimas 7). Cuesta poco (se cobra por GB guardado).

**Probar una copia manual ahora:**

```bash
sudo bash /srv/mgyj/deploy/aws/respaldo.sh
```

Debe terminar con `✅ … copia guardada en /var/backups/mgyj`.

---

## PASO 11 · Tu propio dominio (cuando lo compres)

1. Compra el dominio (por ejemplo `mgyjmarket.co`) en tu proveedor (GoDaddy, Namecheap, etc.).
2. En la zona DNS del dominio crea:
   - Registro **A**: nombre `@` → valor: **tu IP fija** (paso 4.1).
   - Registro **A**: nombre `www` → la misma IP (opcional).
3. Espera de 5 minutos a unas horas a que se propague. Compruébalo abriendo `http://mgyjmarket.co`.
4. En el servidor:

   ```bash
   sudo nano /srv/mgyj/deploy/aws/.env      # cambia DOMINIO=mgyjmarket.co
   cd /srv/mgyj && sudo bash deploy/aws/actualizar.sh
   ```

5. Caddy saca el certificado HTTPS del dominio nuevo solo. Actualiza la **URL de eventos de Wompi** con el dominio.

---

## Día a día

| Quiero… | Comando (en la terminal del servidor) |
|---|---|
| Publicar lo último de `main` | `cd /srv/mgyj && sudo bash deploy/aws/actualizar.sh` |
| Ver qué hace la tienda | `cd /srv/mgyj/deploy/aws && sudo docker compose logs -f app` (salir: Ctrl+C) |
| Ver si todo está encendido | `cd /srv/mgyj/deploy/aws && sudo docker compose ps` |
| Reiniciar la tienda | `cd /srv/mgyj/deploy/aws && sudo docker compose restart app` |
| Cambiar un ajuste | `sudo nano /srv/mgyj/deploy/aws/.env` y luego `actualizar.sh` |
| Copia de seguridad ya | `sudo bash /srv/mgyj/deploy/aws/respaldo.sh` |
| Ver espacio en disco | `df -h /` |

**Flujo para publicar cambios del equipo:** cada quien trabaja en su rama → pull request → pruebas en verde → merge a
`main` → en el servidor `actualizar.sh` (hace una copia antes y aplica las migraciones solas).

---

## Si algo sale mal

| Síntoma | Causa probable y solución |
|---|---|
| La página no abre con https | Falta el puerto **443** en el firewall (paso 4.2). Revisa `sudo docker compose logs caddy`. |
| "GitHub todavía no acepta la llave" | La deploy key va en el **repositorio** (Settings → Deploy keys), con la línea completa. |
| La construcción se corta o dice "Killed" | Falta memoria: usa el plan de 2 GB o vuelve a ejecutar `sudo bash instalar.sh` (deja la swap activa y continúa). |
| `docker compose ps` muestra `app` reiniciándose | Mira `sudo docker compose logs --tail 80 app` y envíame lo que diga. |
| No llegan correos | `SMTP_PASSWORD` debe ser una contraseña de **aplicación** de Gmail; revisa el `.env` y ejecuta `actualizar.sh`. |
| Los pagos quedan "pendientes" | URL de eventos de Wompi (paso 9.3) y `WOMPI_EVENTS_SECRET` en el `.env`. |
| No puedo entrar al panel admin | Activa la verificación en dos pasos en tu perfil (paso 8). |
| Olvidé el correo de admin | En el `.env` está `INITIAL_ADMIN_EMAIL`. Solo funciona si aún no existe ningún admin. |

**Para pedir ayuda:** copia la salida de `sudo docker compose ps` y de `sudo docker compose logs --tail 80 app`
(**nunca** compartas el contenido del archivo `.env`: tiene contraseñas).

---

## Glosario rápido

- **Instancia:** el servidor (un computador en la nube).
- **IP fija (static IP):** la dirección numérica de tu servidor, que no cambia.
- **Firewall / puertos:** las "puertas" por las que entra tráfico. 22 = terminal, 80 = web, 443 = web segura.
- **Docker / contenedor:** forma de empaquetar la tienda con todo lo que necesita para que funcione igual en cualquier
  servidor.
- **`.env`:** archivo con los ajustes y contraseñas del servidor. No se sube a GitHub.
- **Deploy key:** llave que deja al servidor **leer** tu repositorio privado, sin poder modificarlo.
- **Snapshot:** foto completa del disco del servidor para restaurarlo si algo sale mal.

> **¿EC2 en vez de Lightsail?** El mismo instalador funciona en EC2 con Ubuntu 24.04: abre los puertos 22, 80 y 443 en el
> *Security Group* y asígnale una *Elastic IP*.
