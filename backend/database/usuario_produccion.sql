-- ============================================================
-- Usuario de MySQL SOLO para la app (no uses root en producción).
-- Ejecútalo UNA vez como root en el servidor de producción, cambiando
-- la contraseña por una larga y aleatoria. Luego en backend/.env:
--   DB_USER=mgyj_app
--   DB_PASSWORD=<la misma contraseña>
--
-- Generar una contraseña:
--   node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"
-- ============================================================

-- 'localhost' = la app corre en el mismo servidor que MySQL.
-- Si MySQL está en otra máquina, cambia 'localhost' por la IP privada del servidor de la app.
CREATE USER IF NOT EXISTS 'mgyj_app'@'localhost' IDENTIFIED BY 'CAMBIA_ESTA_CONTRASEÑA';

-- Lo que la app necesita en el día a día: leer y escribir datos.
GRANT SELECT, INSERT, UPDATE, DELETE ON mgyj_market_db.* TO 'mgyj_app'@'localhost';

-- Las migraciones (npm run db:migrate) crean tablas y columnas. Si prefieres
-- que la app no pueda hacerlo, corre las migraciones con otro usuario y
-- omite esta línea.
GRANT CREATE, ALTER, INDEX, REFERENCES ON mgyj_market_db.* TO 'mgyj_app'@'localhost';

-- Para `npm run backup` con mysqldump (copia consistente sin bloquear).
GRANT LOCK TABLES, SHOW VIEW, TRIGGER, EVENT ON mgyj_market_db.* TO 'mgyj_app'@'localhost';
GRANT PROCESS ON *.* TO 'mgyj_app'@'localhost';

FLUSH PRIVILEGES;
