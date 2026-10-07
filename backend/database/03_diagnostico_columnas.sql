-- ============================================================
-- DIAGNÓSTICO: revisa si el backend puede ver todas las columnas
-- que agregó 02_extend_schema.sql. Ejecuta este SELECT primero.
-- ============================================================
SELECT
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='user_avatar_url')   AS user_avatar_url,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='user_is_company')   AS user_is_company,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='user_company_name') AS user_company_name,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='users' AND column_name='user_company_rut')  AS user_company_rut,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='products' AND column_name='prod_images')          AS prod_images,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='products' AND column_name='prod_specifications')  AS prod_specifications,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='products' AND column_name='prod_location')        AS prod_location,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='products' AND column_name='prod_views')           AS prod_views,
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='comments' AND column_name='comm_rating')          AS comm_rating;

-- Cada columna de arriba debe dar 1. Si alguna da 0, ejecuta SOLO
-- la(s) línea(s) correspondiente(s) de abajo (son seguras de repetir:
-- si ya existe la columna, simplemente da un error que puedes ignorar).

-- ALTER TABLE users ADD COLUMN user_avatar_url MEDIUMTEXT NULL AFTER user_phone_number;
-- ALTER TABLE users ADD COLUMN user_is_company TINYINT NOT NULL DEFAULT 0 AFTER user_avatar_url;
-- ALTER TABLE users ADD COLUMN user_company_name VARCHAR(150) NULL AFTER user_is_company;
-- ALTER TABLE users ADD COLUMN user_company_rut VARCHAR(50) NULL AFTER user_company_name;
-- ALTER TABLE products ADD COLUMN prod_images JSON NULL AFTER prod_stock;
-- ALTER TABLE products ADD COLUMN prod_specifications JSON NULL AFTER prod_images;
-- ALTER TABLE products ADD COLUMN prod_location VARCHAR(150) DEFAULT 'Colombia' AFTER prod_specifications;
-- ALTER TABLE products ADD COLUMN prod_views INT NOT NULL DEFAULT 0 AFTER prod_location;
-- ALTER TABLE comments ADD COLUMN comm_rating TINYINT NULL AFTER comm_content;
