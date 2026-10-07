-- ============================================================
-- EXTENSIÓN DEL ESQUEMA ORIGINAL (mgyj_market_db) - CONFIGURACIÓN OFICIAL
-- No modifica ni borra nada de 01_schema_original.sql.
-- Solo agrega columnas que el frontend (Figma) necesita y que
-- el modelo original no tenía: avatar, datos de empresa,
-- imágenes/specs de producto, vistas, ubicación y rating de
-- comentarios. Ejecutar DESPUÉS de 01_schema_original.sql.
-- ============================================================

USE mgyj_market_db;

-- El formulario del frontend no pide número de documento,
-- así que dejamos de exigirlo para poder registrar usuarios.
ALTER TABLE users
  MODIFY COLUMN user_document_number VARCHAR(30) NULL;

-- Datos de perfil que usa el frontend (foto, cuenta empresa)
ALTER TABLE users
  ADD COLUMN user_avatar_url   MEDIUMTEXT NULL           AFTER user_phone_number,
  ADD COLUMN user_is_company   TINYINT NOT NULL DEFAULT 0 AFTER user_avatar_url,
  ADD COLUMN user_company_name VARCHAR(150) NULL          AFTER user_is_company,
  ADD COLUMN user_company_rut  VARCHAR(50)  NULL          AFTER user_company_name;

-- Si la tabla products existe, le añade los campos del frontend. Si no existe, se crea de forma básica.
CREATE TABLE IF NOT EXISTS products (
  prod_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  prod_name VARCHAR(150) NOT NULL,
  prod_stock INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

ALTER TABLE products
  ADD COLUMN prod_images         JSON NULL                     AFTER prod_stock,
  ADD COLUMN prod_specifications JSON NULL                     AFTER prod_images,
  ADD COLUMN prod_location       VARCHAR(150) DEFAULT 'Colombia' AFTER prod_specifications,
  ADD COLUMN prod_views          INT NOT NULL DEFAULT 0        AFTER prod_location;

-- Crear tabla de comentarios si el archivo 1 no alcanzó a crearla completa
CREATE TABLE IF NOT EXISTS comments (
  comm_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  comm_content TEXT NOT NULL,
  comm_rating TINYINT NULL
) ENGINE=InnoDB;
