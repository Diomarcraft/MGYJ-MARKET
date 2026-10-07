-- ============================================================
-- BASE DE DATOS: MGYJ MARKET
-- MODELO MYSQL 8.0+
-- INTEGRACIÓN DEL SISTEMA DE AUTENTICACIÓN DE POSTGRESQL
-- ============================================================
--
-- CRITERIO DE DISEÑO:
-- 1. Se conserva el modelo original de MGYJ MARKET porque contiene
--    las entidades que necesita la interfaz: usuarios, productos,
--    categorías, carrito, compras, chat, mensajes, notificaciones,
--    calificaciones, comentarios, reportes y moderación.
-- 2. Del esquema PostgreSQL se incorporan solamente las entidades
--    de autenticación que complementan el proyecto.
-- 3. No se reemplaza "users" por auth.users de Supabase porque
--    perderíamos campos propios de MGYJ MARKET como nombre,
--    documento, sexo y género.
-- 4. La contraseña se almacena como HASH en accesses.
-- 5. Los nombres de las tablas y columnas originales se conservan
--    para facilitar la conexión con el backend y la interfaz.
-- ============================================================

DROP DATABASE IF EXISTS mgyj_market_db;
CREATE DATABASE mgyj_market_db
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE mgyj_market_db;
-- Sin esto, al importar desde algunos clientes las tildes quedan como "??".
SET NAMES utf8mb4;

-- ============================================================
-- 1. GÉNEROS
-- Sirve para almacenar las opciones de género que puede
-- seleccionar un usuario durante su registro.
-- ============================================================
CREATE TABLE genders (
    gend_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    gend_code VARCHAR(10) NOT NULL UNIQUE,
    gend_name VARCHAR(50) NOT NULL,
    gend_description TEXT,
    gend_is_active TINYINT NOT NULL DEFAULT 1,
    gend_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    gend_created_by BIGINT NULL,
    gend_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    gend_updated_by BIGINT NULL
) ENGINE=InnoDB;

-- ============================================================
-- 2. SEXOS
-- Sirve para guardar las opciones de sexo utilizadas en el
-- registro y perfil del usuario.
-- ============================================================
CREATE TABLE sexes (
    sexe_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    sexe_code VARCHAR(10) NOT NULL UNIQUE,
    sexe_name VARCHAR(50) NOT NULL,
    sexe_description TEXT,
    sexe_is_active TINYINT NOT NULL DEFAULT 1,
    sexe_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    sexe_created_by BIGINT NULL,
    sexe_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    sexe_updated_by BIGINT NULL
) ENGINE=InnoDB;

-- ============================================================
-- 3. TIPOS DE DOCUMENTO
-- Sirve para definir qué documento puede utilizar un usuario:
-- cédula, tarjeta de identidad, cédula de extranjería,
-- pasaporte, etc.
-- ============================================================
CREATE TABLE document_types (
    doty_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    doty_code VARCHAR(10) NOT NULL UNIQUE,
    doty_name VARCHAR(100) NOT NULL,
    doty_description TEXT,
    doty_is_active TINYINT NOT NULL DEFAULT 1,
    doty_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    doty_created_by BIGINT NULL,
    doty_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    doty_updated_by BIGINT NULL
) ENGINE=InnoDB;

-- ============================================================
-- 4. ROLES
-- Sirve para definir qué tipo de usuario utiliza el sistema:
-- comprador, vendedor o administrador.
-- ============================================================
CREATE TABLE roles (
    role_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    role_code VARCHAR(30) NOT NULL UNIQUE,
    role_name VARCHAR(50) NOT NULL,
    role_description TEXT,
    role_is_active TINYINT NOT NULL DEFAULT 1,
    role_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    role_created_by BIGINT NULL,
    role_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    role_updated_by BIGINT NULL
) ENGINE=InnoDB;

-- ============================================================
-- 5. PERMISOS
-- Sirve para definir acciones que un rol puede realizar,
-- por ejemplo administrar usuarios o productos.
-- ============================================================
CREATE TABLE permissions (
    perm_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    perm_code VARCHAR(100) NOT NULL UNIQUE,
    perm_name VARCHAR(100) NOT NULL,
    perm_description TEXT,
    perm_is_active TINYINT NOT NULL DEFAULT 1,
    perm_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    perm_created_by BIGINT NULL,
    perm_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    perm_updated_by BIGINT NULL
) ENGINE=InnoDB;

-- ============================================================
-- 6. ROLES Y PERMISOS
-- Es una tabla intermedia que relaciona roles con permisos.
-- Permite que un rol tenga varios permisos y que un permiso
-- pueda pertenecer a varios roles.
-- ============================================================
CREATE TABLE roles_permissions (
    role_id BIGINT NOT NULL,
    perm_id BIGINT NOT NULL,
    PRIMARY KEY (role_id, perm_id),
    FOREIGN KEY (role_id) REFERENCES roles(role_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (perm_id) REFERENCES permissions(perm_id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 7. USUARIOS
-- Es la tabla principal de personas registradas en MGYJ MARKET.
-- Guarda los datos visibles del perfil y se relaciona con sexo,
-- género y tipo de documento.
-- ============================================================
CREATE TABLE users (
    user_id BIGINT AUTO_INCREMENT PRIMARY KEY,

    user_first_name VARCHAR(50) NOT NULL,
    user_last_name VARCHAR(50) NOT NULL,

    user_document BIGINT NULL,
    user_document_number VARCHAR(30) NOT NULL,

    user_email VARCHAR(100) NOT NULL,
    user_phone_number VARCHAR(20) NULL,

    user_sexe_id BIGINT NULL,
    user_gend_id BIGINT NULL,

    user_is_active TINYINT NOT NULL DEFAULT 1,

    user_created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    user_created_by BIGINT NULL,

    user_updated_at DATETIME(6) NULL 
        ON UPDATE CURRENT_TIMESTAMP(6),
    user_updated_by BIGINT NULL,

    CONSTRAINT user_email_UNIQUE 
        UNIQUE (user_email),

    CONSTRAINT user_document_number_UNIQUE 
        UNIQUE (user_document_number),

    FOREIGN KEY (user_sexe_id) 
        REFERENCES sexes(sexe_id)
        ON DELETE SET NULL 
        ON UPDATE CASCADE,

    FOREIGN KEY (user_gend_id) 
        REFERENCES genders(gend_id)
        ON DELETE SET NULL 
        ON UPDATE CASCADE

) ENGINE=InnoDB;

-- ============================================================
-- 8. USUARIOS Y ROLES
-- Relaciona cada usuario con uno o varios roles del sistema.
-- ============================================================
CREATE TABLE users_roles (
    usro_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    role_id BIGINT NOT NULL,
    CONSTRAINT usro_user_role_UNIQUE UNIQUE (user_id, role_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (role_id) REFERENCES roles(role_id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 9. USUARIOS Y TIPOS DE DOCUMENTO
-- Relaciona al usuario con el tipo de documento que presentó.
-- Se mantiene una relación de un tipo de documento por usuario.
-- ============================================================
CREATE TABLE users_document_types (
    usdt_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT NOT NULL,
    doty_id BIGINT NOT NULL,
    CONSTRAINT usdt_user_UNIQUE UNIQUE (user_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (doty_id) REFERENCES document_types(doty_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 10. ACCESOS
-- Es la tabla utilizada para iniciar sesión.
-- Guarda el nombre de usuario, hash de contraseña, intentos
-- fallidos, bloqueo y fechas de acceso.
-- ============================================================
CREATE TABLE accesses (
    acce_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    acce_user_id BIGINT NOT NULL,
    acce_username VARCHAR(50) NOT NULL,
    acce_password_hash VARCHAR(255) NOT NULL,
    acce_is_active TINYINT NOT NULL DEFAULT 1,
    acce_failed_attempts INT NOT NULL DEFAULT 0,
    acce_locked_until DATETIME(6) NULL,
    acce_last_login_at DATETIME(6) NULL,
    acce_password_changed_at DATETIME(6) NULL,
    acce_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    acce_created_by BIGINT NULL,
    acce_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    acce_updated_by BIGINT NULL,
    UNIQUE (acce_user_id),
    UNIQUE (acce_username),
    FOREIGN KEY (acce_user_id) REFERENCES users(user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 11. RECUPERACIÓN DE CONTRASEÑA
-- Sirve para generar y controlar tokens temporales para
-- recuperar una contraseña olvidada.
-- ============================================================
CREATE TABLE password_recoveries (
    pasr_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    pasr_user_id BIGINT NOT NULL,
    pasr_token VARCHAR(255) NOT NULL UNIQUE,
    pasr_requested_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    pasr_expires_at DATETIME(6) NOT NULL,
    pasr_used_at DATETIME(6) NULL,
    pasr_is_active TINYINT NOT NULL DEFAULT 1,
    FOREIGN KEY (pasr_user_id) REFERENCES users(user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 12. CATEGORÍAS
-- Sirve para clasificar los productos publicados en la tienda.
-- ============================================================
CREATE TABLE categories (
    cate_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    cate_code VARCHAR(30) NOT NULL UNIQUE,
    cate_name VARCHAR(100) NOT NULL,
    cate_description TEXT,
    cate_is_active TINYINT NOT NULL DEFAULT 1,
    cate_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    cate_created_by BIGINT NULL,
    cate_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    cate_updated_by BIGINT NULL
) ENGINE=InnoDB;

-- ============================================================
-- 13. PRODUCTOS
-- Guarda los productos publicados por los vendedores:
-- nombre, descripción, precio, stock y categoría.
-- ============================================================
CREATE TABLE products (
    prod_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    prod_seller_id BIGINT NOT NULL,
    prod_cate_id BIGINT NOT NULL,
    prod_code VARCHAR(50) NOT NULL UNIQUE,
    prod_name VARCHAR(150) NOT NULL,
    prod_description TEXT NOT NULL,
    prod_price DECIMAL(12,2) NOT NULL,
    prod_stock INT NOT NULL DEFAULT 0,
    prod_is_active TINYINT NOT NULL DEFAULT 1,
    prod_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    prod_created_by BIGINT NULL,
    prod_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    prod_updated_by BIGINT NULL,
    prod_deleted_at DATETIME(6) NULL,
    CHECK (prod_price >= 0),
    CHECK (prod_stock >= 0),
    FOREIGN KEY (prod_seller_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (prod_cate_id) REFERENCES categories(cate_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

CREATE INDEX idx_products_name ON products(prod_name);

-- ============================================================
-- 14. CARRITOS
-- Representa el carrito de compras de un usuario.
-- ============================================================
CREATE TABLE carts (
    cart_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    cart_user_id BIGINT NOT NULL,
    cart_is_active TINYINT NOT NULL DEFAULT 1,
    cart_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    cart_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (cart_user_id) REFERENCES users(user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 15. PRODUCTOS DEL CARRITO
-- Guarda qué productos hay dentro del carrito y cuántas
-- unidades quiere comprar el usuario.
-- ============================================================
CREATE TABLE cart_items (
    cari_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    cari_cart_id BIGINT NOT NULL,
    cari_prod_id BIGINT NOT NULL,
    cari_quantity INT NOT NULL DEFAULT 1,
    cari_unit_price DECIMAL(12,2) NOT NULL,
    cari_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (cari_cart_id, cari_prod_id),
    CHECK (cari_quantity > 0),
    FOREIGN KEY (cari_cart_id) REFERENCES carts(cart_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (cari_prod_id) REFERENCES products(prod_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 16. COMPRAS
-- Registra cada compra realizada por un comprador y su estado.
-- ============================================================
CREATE TABLE purchases (
    purc_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    purc_buyer_id BIGINT NOT NULL,
    purc_total DECIMAL(12,2) NOT NULL DEFAULT 0,
    purc_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    purc_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    purc_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    FOREIGN KEY (purc_buyer_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 17. DETALLE DE LAS COMPRAS
-- Guarda los productos que pertenecen a cada compra,
-- cantidad, precio y vendedor.
-- ============================================================
CREATE TABLE purchase_items (
    puri_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    puri_purc_id BIGINT NOT NULL,
    puri_prod_id BIGINT NOT NULL,
    puri_seller_id BIGINT NOT NULL,
    puri_quantity INT NOT NULL,
    puri_unit_price DECIMAL(12,2) NOT NULL,
    FOREIGN KEY (puri_purc_id) REFERENCES purchases(purc_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (puri_prod_id) REFERENCES products(prod_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (puri_seller_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 18. CONVERSACIONES
-- Representa un chat entre comprador y vendedor.
-- ============================================================
CREATE TABLE conversations (
    conv_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    conv_buyer_id BIGINT NOT NULL,
    conv_seller_id BIGINT NOT NULL,
    conv_is_active TINYINT NOT NULL DEFAULT 1,
    conv_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    conv_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    UNIQUE (conv_buyer_id, conv_seller_id),
    FOREIGN KEY (conv_buyer_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (conv_seller_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 19. MENSAJES
-- Guarda cada mensaje enviado dentro de una conversación.
-- ============================================================
CREATE TABLE messages (
    mess_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    mess_conv_id BIGINT NOT NULL,
    mess_sender_id BIGINT NOT NULL,
    mess_content TEXT NOT NULL,
    mess_is_read TINYINT NOT NULL DEFAULT 0,
    mess_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    mess_read_at DATETIME(6) NULL,
    FOREIGN KEY (mess_conv_id) REFERENCES conversations(conv_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (mess_sender_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 20. NOTIFICACIONES
-- Sirve para mostrar avisos al usuario, por ejemplo un nuevo
-- mensaje, actualización o actividad relacionada con su cuenta.
-- ============================================================
CREATE TABLE notifications (
    noti_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    noti_user_id BIGINT NOT NULL,
    noti_mess_id BIGINT NULL,
    noti_title VARCHAR(100) NOT NULL,
    noti_content TEXT NOT NULL,
    noti_is_read TINYINT NOT NULL DEFAULT 0,
    noti_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (noti_user_id) REFERENCES users(user_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (noti_mess_id) REFERENCES messages(mess_id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 21. CALIFICACIONES DE LA COMPRA
-- Permite al usuario valorar una compra realizada.
-- ============================================================
CREATE TABLE purchase_ratings (
    pura_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    pura_purc_id BIGINT NOT NULL,
    pura_user_id BIGINT NOT NULL,
    pura_score TINYINT NOT NULL,
    pura_comment TEXT,
    pura_is_active TINYINT NOT NULL DEFAULT 1,
    pura_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (pura_purc_id, pura_user_id),
    CHECK (pura_score BETWEEN 1 AND 5),
    FOREIGN KEY (pura_purc_id) REFERENCES purchases(purc_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (pura_user_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 22. CALIFICACIONES DE VENDEDORES
-- Permite que un comprador califique específicamente al vendedor.
-- ============================================================
CREATE TABLE seller_ratings (
    sera_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    sera_purc_id BIGINT NOT NULL,
    sera_seller_id BIGINT NOT NULL,
    sera_buyer_id BIGINT NOT NULL,
    sera_score TINYINT NOT NULL,
    sera_comment TEXT,
    sera_is_active TINYINT NOT NULL DEFAULT 1,
    sera_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    UNIQUE (sera_purc_id, sera_seller_id),
    CHECK (sera_score BETWEEN 1 AND 5),
    FOREIGN KEY (sera_purc_id) REFERENCES purchases(purc_id)
        ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY (sera_seller_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (sera_buyer_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 23. COMENTARIOS
-- Permite que un usuario escriba comentarios sobre productos.
-- ============================================================
CREATE TABLE comments (
    comm_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    comm_user_id BIGINT NOT NULL,
    comm_prod_id BIGINT NOT NULL,
    comm_content TEXT NOT NULL,
    comm_is_active TINYINT NOT NULL DEFAULT 1,
    comm_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    comm_updated_at DATETIME(6) NULL ON UPDATE CURRENT_TIMESTAMP(6),
    comm_deleted_at DATETIME(6) NULL,
    FOREIGN KEY (comm_user_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (comm_prod_id) REFERENCES products(prod_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 24. ACTIVIDAD DE USUARIOS
-- Registra acciones importantes realizadas por los usuarios,
-- útil para auditoría y seguimiento.
-- ============================================================
CREATE TABLE user_activities (
    uact_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    uact_user_id BIGINT NOT NULL,
    uact_action VARCHAR(100) NOT NULL,
    uact_description TEXT,
    uact_ip_address VARCHAR(45),
    uact_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (uact_user_id) REFERENCES users(user_id)
        ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 25. HISTORIAL DE LA EMPRESA
-- Guarda acontecimientos o información histórica que puede
-- mostrarse en la sección "Sobre nosotros".
-- ============================================================
CREATE TABLE company_history (
    cohi_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    cohi_title VARCHAR(150) NOT NULL,
    cohi_description TEXT NOT NULL,
    cohi_event_date DATE NOT NULL,
    cohi_is_active TINYINT NOT NULL DEFAULT 1,
    cohi_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6)
) ENGINE=InnoDB;

-- ============================================================
-- 26. REPORTES
-- Permite registrar reportes realizados dentro del sistema,
-- por ejemplo sobre usuarios, productos o comportamientos.
-- ============================================================
CREATE TABLE reports (
    repo_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    repo_user_id BIGINT NOT NULL,
    repo_type VARCHAR(100) NOT NULL,
    repo_description TEXT NOT NULL,
    repo_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (repo_user_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- 27. MODERACIONES
-- Registra las acciones realizadas por un administrador sobre
-- usuarios, productos o comentarios.
-- ============================================================
CREATE TABLE moderations (
    mode_id BIGINT AUTO_INCREMENT PRIMARY KEY,
    mode_admin_id BIGINT NOT NULL,
    mode_action VARCHAR(50) NOT NULL,
    mode_reason TEXT,
    mode_affected_user_id BIGINT NULL,
    mode_prod_id BIGINT NULL,
    mode_comm_id BIGINT NULL,
    mode_created_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (mode_admin_id) REFERENCES users(user_id)
        ON DELETE RESTRICT ON UPDATE CASCADE,
    FOREIGN KEY (mode_affected_user_id) REFERENCES users(user_id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (mode_prod_id) REFERENCES products(prod_id)
        ON DELETE SET NULL ON UPDATE CASCADE,
    FOREIGN KEY (mode_comm_id) REFERENCES comments(comm_id)
        ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ============================================================
-- VISTAS PARA LA INTERFAZ
-- ============================================================

-- Vista utilizada para mostrar el catálogo de productos.
CREATE OR REPLACE VIEW product_catalog AS
SELECT
    p.prod_id,
    p.prod_code,
    p.prod_name,
    p.prod_description,
    p.prod_price,
    p.prod_stock,
    c.cate_name,
    u.user_id AS seller_id,
    u.user_first_name,
    u.user_last_name
FROM products p
INNER JOIN categories c ON p.prod_cate_id = c.cate_id
INNER JOIN users u ON p.prod_seller_id = u.user_id
WHERE p.prod_is_active = 1;

-- Vista utilizada por el panel administrativo para consultar
-- estadísticas generales del sistema.
CREATE OR REPLACE VIEW system_statistics AS
SELECT
    (SELECT COUNT(*) FROM users WHERE user_is_active = 1) AS total_active_users,
    (SELECT COUNT(*) FROM products WHERE prod_is_active = 1) AS total_active_products,
    (SELECT COUNT(*) FROM purchases) AS total_purchases,
    (SELECT COUNT(*) FROM conversations WHERE conv_is_active = 1) AS total_active_conversations,
    (SELECT COUNT(*) FROM messages) AS total_messages,
    (SELECT COALESCE(SUM(purc_total), 0) FROM purchases) AS total_sales;

-- ============================================================
-- DATOS BÁSICOS
-- ============================================================

INSERT INTO roles (role_code, role_name, role_description) VALUES
('BUYER', 'Buyer', 'Comprador'),
('SELLER', 'Seller', 'Vendedor'),
('ADMIN', 'Administrator', 'Administrador');

INSERT INTO sexes (sexe_code, sexe_name, sexe_description) VALUES
('M', 'Male', 'Masculino'),
('F', 'Female', 'Femenino'),
('NS', 'Not specified', 'No especificado');

INSERT INTO genders (gend_code, gend_name, gend_description) VALUES
('MAN', 'Man', 'Hombre'),
('WOMAN', 'Woman', 'Mujer'),
('NB', 'Non-binary', 'No binario'),
('PNS', 'Prefer not to say', 'Prefiere no decir');

INSERT INTO document_types (doty_code, doty_name, doty_description) VALUES
('CC', 'Citizenship Card', 'Cédula de ciudadanía'),
('TI', 'Identity Card', 'Tarjeta de identidad'),
('CE', 'Foreign Identity Card', 'Cédula de extranjería'),
('PP', 'Passport', 'Pasaporte');

-- ============================================================
-- COMPROBACIÓN
-- ============================================================
SHOW TABLES;

-- ============================================================
-- DATOS DE PRUEBA: 1.000 REGISTROS
-- ============================================================
-- Este bloque se ejecuta DESPUÉS de crear las tablas.
--
-- Contraseña de prueba de los usuarios:
-- 123456
--
-- Se generan 1.000 registros en las tablas principales sin
-- romper las relaciones entre claves primarias y foráneas.
-- Las tablas catálogo conservan pocos registros porque no
-- tendría sentido tener 1.000 roles, sexos o tipos de documento.
-- ============================================================

USE mgyj_market_db;

-- ------------------------------------------------------------
-- 1. CATEGORÍAS DE PRUEBA
-- ------------------------------------------------------------
INSERT INTO categories
(cate_code, cate_name, cate_description)
VALUES
('ELEC', 'Electrónica', 'Productos electrónicos'),
('ROPA', 'Ropa', 'Prendas de vestir'),
('CALZ', 'Calzado', 'Zapatos y accesorios'),
('HOGA', 'Hogar', 'Productos para el hogar'),
('DEPO', 'Deportes', 'Artículos deportivos'),
('BELLE', 'Belleza', 'Productos de belleza y cuidado personal'),
('LIBR', 'Libros', 'Libros y material de lectura'),
('JUGU', 'Juguetes', 'Juguetes y entretenimiento'),
('ACCE', 'Accesorios', 'Accesorios personales'),
('OTRO', 'Otros', 'Otros productos');

-- ------------------------------------------------------------
-- 2. PERMISOS
-- ------------------------------------------------------------
INSERT INTO permissions
(perm_code, perm_name, perm_description)
VALUES
('USER_VIEW', 'Consultar usuarios', 'Permite consultar usuarios'),
('USER_MANAGE', 'Administrar usuarios', 'Permite administrar usuarios'),
('PRODUCT_VIEW', 'Consultar productos', 'Permite consultar productos'),
('PRODUCT_MANAGE', 'Administrar productos', 'Permite administrar productos'),
('REPORT_MANAGE', 'Administrar reportes', 'Permite gestionar reportes'),
('MODERATION_MANAGE', 'Administrar moderación', 'Permite realizar acciones de moderación');

-- ------------------------------------------------------------
-- 3. RELACIÓN ROLES-PERMISOS
-- role_id 1 = comprador
-- role_id 2 = vendedor
-- role_id 3 = administrador
-- ------------------------------------------------------------
INSERT INTO roles_permissions (role_id, perm_id)
SELECT 1, perm_id FROM permissions;

INSERT INTO roles_permissions (role_id, perm_id)
SELECT 2, perm_id
FROM permissions
WHERE perm_code IN ('USER_VIEW', 'PRODUCT_VIEW', 'PRODUCT_MANAGE');

INSERT INTO roles_permissions (role_id, perm_id)
SELECT 3, perm_id FROM permissions;





