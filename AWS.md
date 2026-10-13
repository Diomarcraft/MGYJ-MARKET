# Publicar MGYJ MARKET en AWS (Lightsail)

Todo corre en **un solo servidor**: la tienda, MySQL, las fotos y el HTTPS automático. Un instalador hace casi todo; tú
creas el servidor, pegas el instalador y respondes 4 preguntas.

**Costo:** las cuentas nuevas de AWS traen créditos (USD 100, hasta 200 con las tareas de bienvenida) por 6 meses.
Después, el servidor recomendado cuesta alrededor de **USD 12 al mes** (2 GB de RAM), o unos USD 7 (1 GB, más justo).
Revisa los precios actuales en la consola antes de elegir.

> ⚠️ En el plan gratuito de AWS, si al terminar los 6 meses no pasas la cuenta a **plan pago**, AWS la cierra y borra los
> recursos. Pon un recordatorio.

Archivos que se usan (ya están en el repositorio): `deploy/aws/instalar.sh`, `docker-compose.yml`, `Caddyfile`,
`actualizar.sh`, `respaldo.sh` y el `Dockerfile` de la raíz.

---

## Paso 0 · Unir los cambios a `main`

El servidor descarga la rama `main`. En GitHub une el pull request de `mejoras-lanzamiento` a `main`
(con las pruebas en verde).

## Paso 1 · Cuenta de AWS y alerta de gastos

1. Crea la cuenta en <https://aws.amazon.com> (pide tarjeta).
2. Busca **Budgets** → **Create budget** → *Monthly cost budget* → USD **10** → tu correo.
   Así te enteras antes de cualquier cobro. (Además es una de las tareas que dan créditos extra.)

## Paso 2 · Crear el servidor

1. Busca **Lightsail** → **Create instance**.
2. **Región:** *Virginia (us-east-1)*: buena velocidad hacia Colombia.
3. **Plataforma:** Linux/Unix → **OS Only** → **Ubuntu 24.04 LTS**.
4. **Plan:** el de **2 GB de RAM** (recomendado). El de 1 GB funciona pero va justo.
5. Nombre: `mgyj-market` → **Create instance**.

## Paso 3 · IP fija y puertos

En la instancia → pestaña **Networking**:

1. **Attach static IP** → créala y asígnala. (Es gratis mientras esté conectada al servidor.)
2. En **IPv4 Firewall** → **Add rule** → **HTTPS** (TCP 443). Deben quedar: SSH 22, HTTP 80 y **HTTPS 443**.

## Paso 4 · Instalar

1. En la instancia, pulsa **Connect using SSH**: se abre una terminal en el navegador.
2. En GitHub (con tu sesión iniciada) abre `deploy/aws/instalar.sh` → botón **Raw** → selecciona todo y cópialo.
3. En la terminal del servidor escribe `nano instalar.sh`, pega (clic derecho → pegar), guarda con **Ctrl+O**, **Enter**
   y sal con **Ctrl+X**.
4. Ejecuta:

   ```bash
   sudo bash instalar.sh
   ```

5. El instalador te muestra una **llave** que empieza por `ssh-ed25519`. Cópiala y agrégala en GitHub:
   repositorio → **Settings → Deploy keys → Add deploy key**, título `servidor-aws`, **sin** marcar *Allow write access*.
   Vuelve a la terminal y presiona Enter.
6. Responde las preguntas:
   - **Dominio:** deja el sugerido (algo como `3-90-12-34.sslip.io`). Funciona con HTTPS mientras compras tu dominio.
   - **Tu correo:** quien se registre con él será el administrador.
   - **Gmail y contraseña de aplicación** (puedes dejarlo para después).
7. La primera construcción tarda de 5 a 10 minutos. Al final verás la dirección de tu tienda.

## Paso 5 · Tu cuenta de administrador

1. Abre `https://<tu dominio>` y **regístrate con el correo que diste**: quedas como administrador.
2. **Perfil → Verificación en dos pasos → Activar** (el panel admin la exige).

## Paso 6 · Wompi y demás ajustes

Los ajustes están en `/srv/mgyj/deploy/aws/.env`:

```bash
sudo nano /srv/mgyj/deploy/aws/.env      # pega tus llaves de Wompi (sandbox primero), SMTP, etc.
cd /srv/mgyj && sudo bash deploy/aws/actualizar.sh
```

En el panel de Wompi → **Desarrolladores → URL de eventos**: `https://<tu dominio>/api/payments/webhook`.
Haz una compra de prueba. Cuando todo funcione, cambia a `WOMPI_ENV=production` con las llaves `prod_`.

## Paso 7 · Copias de seguridad

- El instalador ya deja una **copia diaria** a las 3 a. m. (base de datos, fotos y documentos) en `/var/backups/mgyj`.
- Como esa copia queda en el mismo servidor, activa también en Lightsail: instancia → **Snapshots** →
  **Enable automatic snapshots**. Es una copia diaria de todo el disco, con un costo pequeño.

## Paso 8 · Tu dominio (cuando lo tengas)

1. En tu proveedor de dominio crea un registro **A**: `@` → la IP fija del paso 3 (y otro `www` si quieres).
2. En el servidor: `sudo nano /srv/mgyj/deploy/aws/.env` → `DOMINIO=mgyjmarket.co` → `sudo bash deploy/aws/actualizar.sh`.
3. El certificado HTTPS se renueva solo. Actualiza la URL de eventos de Wompi con el dominio nuevo.

---

## Día a día

| Quiero… | Comando (en el servidor) |
|---|---|
| Publicar lo último de `main` | `cd /srv/mgyj && sudo bash deploy/aws/actualizar.sh` |
| Ver qué está pasando | `cd /srv/mgyj/deploy/aws && sudo docker compose logs -f app` |
| Reiniciar la tienda | `cd /srv/mgyj/deploy/aws && sudo docker compose restart app` |
| Hacer una copia ya | `sudo bash /srv/mgyj/deploy/aws/respaldo.sh` |
| Ver si todo está encendido | `cd /srv/mgyj/deploy/aws && sudo docker compose ps` |

## Si algo sale mal

| Síntoma | Qué revisar |
|---|---|
| La página no abre por https | ¿Agregaste el puerto **443** en el firewall de Lightsail (paso 3)? Mira `docker compose logs caddy`. |
| "GitHub todavía no acepta la llave" | La deploy key se agrega en **el repositorio**, no en tu perfil; pega la línea completa. |
| La construcción se detiene sin memoria | Usa el plan de 2 GB, o vuelve a ejecutar `instalar.sh` (deja la swap activa). |
| Los pagos quedan pendientes | URL de eventos de Wompi y `WOMPI_EVENTS_SECRET` en el `.env`. |
| No llegan correos | `SMTP_PASSWORD`: debe ser una contraseña de **aplicación** de Gmail. |

> **¿EC2 en vez de Lightsail?** El mismo instalador funciona en una instancia EC2 con Ubuntu 24.04. En el *Security Group*
> abre los puertos 22, 80 y 443, y asígnale una *Elastic IP*.
