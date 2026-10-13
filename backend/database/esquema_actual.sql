-- ============================================================
-- MGYJ MARKET: estructura completa + catálogos (SIN datos de usuarios).
-- Generado con: cd backend && npm run db:schema-snapshot
-- No lo edites a mano: crea una migración y vuelve a generarlo.
-- ============================================================
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `accesses`;
CREATE TABLE `accesses` (
  `acce_id` bigint NOT NULL AUTO_INCREMENT,
  `acce_user_id` bigint NOT NULL,
  `acce_username` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `acce_password_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `acce_is_active` tinyint NOT NULL DEFAULT '1',
  `acce_failed_attempts` int NOT NULL DEFAULT '0',
  `acce_locked_until` datetime(6) DEFAULT NULL,
  `acce_last_login_at` datetime(6) DEFAULT NULL,
  `acce_password_changed_at` datetime(6) DEFAULT NULL,
  `acce_token_version` int NOT NULL DEFAULT '0',
  `acce_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `acce_created_by` bigint DEFAULT NULL,
  `acce_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `acce_updated_by` bigint DEFAULT NULL,
  `acce_totp_secret` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `acce_totp_enabled` tinyint(1) NOT NULL DEFAULT '0',
  `acce_totp_last_step` bigint DEFAULT NULL,
  `acce_totp_recovery` text COLLATE utf8mb4_unicode_ci,
  `acce_password_history` text COLLATE utf8mb4_unicode_ci,
  PRIMARY KEY (`acce_id`),
  UNIQUE KEY `acce_user_id` (`acce_user_id`),
  UNIQUE KEY `acce_username` (`acce_username`),
  CONSTRAINT `accesses_ibfk_1` FOREIGN KEY (`acce_user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `admin_audit_log`;
CREATE TABLE `admin_audit_log` (
  `aud_id` bigint NOT NULL AUTO_INCREMENT,
  `aud_admin_id` bigint NOT NULL,
  `aud_action` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `aud_target_type` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `aud_target_id` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `aud_details` text COLLATE utf8mb4_unicode_ci,
  `aud_ip` varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `aud_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`aud_id`),
  KEY `aud_admin_idx` (`aud_admin_id`,`aud_id`),
  KEY `aud_created_idx` (`aud_created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `cart_items`;
CREATE TABLE `cart_items` (
  `cari_id` bigint NOT NULL AUTO_INCREMENT,
  `cari_cart_id` bigint NOT NULL,
  `cari_prod_id` bigint NOT NULL,
  `cari_variant_id` bigint NOT NULL DEFAULT '0',
  `cari_quantity` int NOT NULL DEFAULT '1',
  `cari_unit_price` decimal(12,2) NOT NULL,
  `cari_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`cari_id`),
  UNIQUE KEY `cari_cart_prod_var_uq` (`cari_cart_id`,`cari_prod_id`,`cari_variant_id`),
  KEY `cari_prod_id` (`cari_prod_id`),
  CONSTRAINT `cart_items_ibfk_1` FOREIGN KEY (`cari_cart_id`) REFERENCES `carts` (`cart_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `cart_items_ibfk_2` FOREIGN KEY (`cari_prod_id`) REFERENCES `products` (`prod_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `cart_items_chk_1` CHECK ((`cari_quantity` > 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `carts`;
CREATE TABLE `carts` (
  `cart_id` bigint NOT NULL AUTO_INCREMENT,
  `cart_user_id` bigint NOT NULL,
  `cart_is_active` tinyint NOT NULL DEFAULT '1',
  `cart_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `cart_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`cart_id`),
  KEY `cart_user_id` (`cart_user_id`),
  CONSTRAINT `carts_ibfk_1` FOREIGN KEY (`cart_user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `categories`;
CREATE TABLE `categories` (
  `cate_id` bigint NOT NULL AUTO_INCREMENT,
  `cate_code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cate_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cate_description` text COLLATE utf8mb4_unicode_ci,
  `cate_is_active` tinyint NOT NULL DEFAULT '1',
  `cate_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `cate_created_by` bigint DEFAULT NULL,
  `cate_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `cate_updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`cate_id`),
  UNIQUE KEY `cate_code` (`cate_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `categories` VALUES
(1, 'ELEC', 'Electrónica', 'Productos electrónicos', 1, '2026-09-26 19:36:41.376041', NULL, '2026-10-05 10:43:40.315465', NULL),
(2, 'ROPA', 'Ropa', 'Prendas de vestir', 1, '2026-09-26 19:36:41.376041', NULL, NULL, NULL),
(3, 'CALZ', 'Calzado', 'Zapatos y accesorios', 1, '2026-09-26 19:36:41.376041', NULL, NULL, NULL),
(4, 'HOGA', 'Hogar', 'Productos para el hogar', 1, '2026-09-26 19:36:41.376041', NULL, NULL, NULL),
(5, 'DEPO', 'Deportes', 'Artículos deportivos', 1, '2026-09-26 19:36:41.376041', NULL, '2026-10-05 10:43:40.318706', NULL),
(6, 'BELLE', 'Belleza', 'Productos de belleza y cuidado personal', 1, '2026-09-26 19:36:41.376041', NULL, NULL, NULL),
(7, 'LIBR', 'Libros', 'Libros y material de lectura', 1, '2026-09-26 19:36:41.376041', NULL, NULL, NULL),
(8, 'JUGU', 'Juguetes', 'Juguetes y entretenimiento', 1, '2026-09-26 19:36:41.376041', NULL, NULL, NULL),
(9, 'ACCE', 'Accesorios', 'Accesorios personales', 1, '2026-09-26 19:36:41.376041', NULL, NULL, NULL),
(10, 'OTRO', 'Otros', 'Otros productos', 1, '2026-09-26 19:36:41.376041', NULL, NULL, NULL);

DROP TABLE IF EXISTS `comments`;
CREATE TABLE `comments` (
  `comm_id` bigint NOT NULL AUTO_INCREMENT,
  `comm_user_id` bigint NOT NULL,
  `comm_prod_id` bigint NOT NULL,
  `comm_content` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `comm_rating` tinyint DEFAULT NULL,
  `comm_is_active` tinyint NOT NULL DEFAULT '1',
  `comm_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `comm_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `comm_deleted_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`comm_id`),
  KEY `comm_user_id` (`comm_user_id`),
  KEY `comm_prod_id` (`comm_prod_id`),
  CONSTRAINT `comments_ibfk_1` FOREIGN KEY (`comm_user_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `comments_ibfk_2` FOREIGN KEY (`comm_prod_id`) REFERENCES `products` (`prod_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `company_history`;
CREATE TABLE `company_history` (
  `cohi_id` bigint NOT NULL AUTO_INCREMENT,
  `cohi_title` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cohi_description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `cohi_event_date` date NOT NULL,
  `cohi_is_active` tinyint NOT NULL DEFAULT '1',
  `cohi_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`cohi_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `conversations`;
CREATE TABLE `conversations` (
  `conv_id` bigint NOT NULL AUTO_INCREMENT,
  `conv_buyer_id` bigint NOT NULL,
  `conv_seller_id` bigint NOT NULL,
  `conv_is_active` tinyint NOT NULL DEFAULT '1',
  `conv_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `conv_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`conv_id`),
  UNIQUE KEY `conv_buyer_id` (`conv_buyer_id`,`conv_seller_id`),
  KEY `conv_seller_id` (`conv_seller_id`),
  CONSTRAINT `conversations_ibfk_1` FOREIGN KEY (`conv_buyer_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `conversations_ibfk_2` FOREIGN KEY (`conv_seller_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `coupon_redemptions`;
CREATE TABLE `coupon_redemptions` (
  `cred_id` bigint NOT NULL AUTO_INCREMENT,
  `cred_coupon_id` bigint NOT NULL,
  `cred_user_id` bigint NOT NULL,
  `cred_order_id` bigint NOT NULL,
  `cred_amount` int NOT NULL,
  `cred_status` enum('PENDING','USED','RELEASED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `cred_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`cred_id`),
  UNIQUE KEY `cred_order_uq` (`cred_order_id`),
  KEY `cred_coupon_status_idx` (`cred_coupon_id`,`cred_status`),
  KEY `cred_user_idx` (`cred_user_id`,`cred_coupon_id`),
  CONSTRAINT `fk_cred_coupon` FOREIGN KEY (`cred_coupon_id`) REFERENCES `coupons` (`cpn_id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_cred_order` FOREIGN KEY (`cred_order_id`) REFERENCES `orders` (`ord_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `coupons`;
CREATE TABLE `coupons` (
  `cpn_id` bigint NOT NULL AUTO_INCREMENT,
  `cpn_code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cpn_description` varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cpn_type` enum('PERCENT','FIXED') COLLATE utf8mb4_unicode_ci NOT NULL,
  `cpn_value` int NOT NULL,
  `cpn_min_subtotal` int NOT NULL DEFAULT '0',
  `cpn_max_discount` int DEFAULT NULL,
  `cpn_starts_at` datetime(6) DEFAULT NULL,
  `cpn_ends_at` datetime(6) DEFAULT NULL,
  `cpn_max_uses` int DEFAULT NULL,
  `cpn_max_uses_per_user` int NOT NULL DEFAULT '1',
  `cpn_is_active` tinyint(1) NOT NULL DEFAULT '1',
  `cpn_created_by` bigint DEFAULT NULL,
  `cpn_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`cpn_id`),
  UNIQUE KEY `cpn_code_uq` (`cpn_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `document_types`;
CREATE TABLE `document_types` (
  `doty_id` bigint NOT NULL AUTO_INCREMENT,
  `doty_code` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `doty_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `doty_description` text COLLATE utf8mb4_unicode_ci,
  `doty_is_active` tinyint NOT NULL DEFAULT '1',
  `doty_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `doty_created_by` bigint DEFAULT NULL,
  `doty_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `doty_updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`doty_id`),
  UNIQUE KEY `doty_code` (`doty_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `document_types` VALUES
(1, 'CC', 'Citizenship Card', 'Cédula de ciudadanía', 1, '2026-09-26 19:36:41.305902', NULL, '2026-10-05 10:43:40.297273', NULL),
(2, 'TI', 'Identity Card', 'Tarjeta de identidad', 1, '2026-09-26 19:36:41.305902', NULL, NULL, NULL),
(3, 'CE', 'Foreign Identity Card', 'Cédula de extranjería', 1, '2026-09-26 19:36:41.305902', NULL, '2026-10-05 10:43:40.303843', NULL),
(4, 'PP', 'Passport', 'Pasaporte', 1, '2026-09-26 19:36:41.305902', NULL, NULL, NULL);

DROP TABLE IF EXISTS `genders`;
CREATE TABLE `genders` (
  `gend_id` bigint NOT NULL AUTO_INCREMENT,
  `gend_code` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gend_name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `gend_description` text COLLATE utf8mb4_unicode_ci,
  `gend_is_active` tinyint NOT NULL DEFAULT '1',
  `gend_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `gend_created_by` bigint DEFAULT NULL,
  `gend_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `gend_updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`gend_id`),
  UNIQUE KEY `gend_code` (`gend_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `genders` VALUES
(1, 'MAN', 'Man', 'Hombre', 1, '2026-09-26 19:36:41.297083', NULL, NULL, NULL),
(2, 'WOMAN', 'Woman', 'Mujer', 1, '2026-09-26 19:36:41.297083', NULL, NULL, NULL),
(3, 'NB', 'Non-binary', 'No binario', 1, '2026-09-26 19:36:41.297083', NULL, NULL, NULL),
(4, 'PNS', 'Prefer not to say', 'Prefiere no decir', 1, '2026-09-26 19:36:41.297083', NULL, NULL, NULL),
(5, 'OTHER', 'Other', 'Otro', 1, '2026-09-29 08:32:25.545316', NULL, NULL, NULL);

DROP TABLE IF EXISTS `login_attempts`;
CREATE TABLE `login_attempts` (
  `lgat_id` bigint NOT NULL AUTO_INCREMENT,
  `lgat_acce_id` bigint DEFAULT NULL,
  `lgat_identifier_hash` char(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lgat_ip` varchar(45) COLLATE utf8mb4_unicode_ci NOT NULL,
  `lgat_success` tinyint NOT NULL DEFAULT '0',
  `lgat_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`lgat_id`),
  KEY `lgat_acce_time_idx` (`lgat_acce_id`,`lgat_created_at`),
  KEY `lgat_ip_time_idx` (`lgat_ip`,`lgat_created_at`),
  KEY `lgat_ident_ip_time_idx` (`lgat_identifier_hash`,`lgat_ip`,`lgat_created_at`),
  CONSTRAINT `fk_lgat_access` FOREIGN KEY (`lgat_acce_id`) REFERENCES `accesses` (`acce_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `messages`;
CREATE TABLE `messages` (
  `mess_id` bigint NOT NULL AUTO_INCREMENT,
  `mess_conv_id` bigint NOT NULL,
  `mess_sender_id` bigint NOT NULL,
  `mess_content` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `mess_is_read` tinyint NOT NULL DEFAULT '0',
  `mess_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `mess_read_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`mess_id`),
  KEY `mess_conv_id` (`mess_conv_id`),
  KEY `mess_sender_id` (`mess_sender_id`),
  CONSTRAINT `messages_ibfk_1` FOREIGN KEY (`mess_conv_id`) REFERENCES `conversations` (`conv_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `messages_ibfk_2` FOREIGN KEY (`mess_sender_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `moderations`;
CREATE TABLE `moderations` (
  `mode_id` bigint NOT NULL AUTO_INCREMENT,
  `mode_admin_id` bigint NOT NULL,
  `mode_action` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `mode_reason` text COLLATE utf8mb4_unicode_ci,
  `mode_affected_user_id` bigint DEFAULT NULL,
  `mode_prod_id` bigint DEFAULT NULL,
  `mode_comm_id` bigint DEFAULT NULL,
  `mode_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`mode_id`),
  KEY `mode_admin_id` (`mode_admin_id`),
  KEY `mode_affected_user_id` (`mode_affected_user_id`),
  KEY `mode_prod_id` (`mode_prod_id`),
  KEY `mode_comm_id` (`mode_comm_id`),
  CONSTRAINT `moderations_ibfk_1` FOREIGN KEY (`mode_admin_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `moderations_ibfk_2` FOREIGN KEY (`mode_affected_user_id`) REFERENCES `users` (`user_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `moderations_ibfk_3` FOREIGN KEY (`mode_prod_id`) REFERENCES `products` (`prod_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `moderations_ibfk_4` FOREIGN KEY (`mode_comm_id`) REFERENCES `comments` (`comm_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `notifications`;
CREATE TABLE `notifications` (
  `noti_id` bigint NOT NULL AUTO_INCREMENT,
  `noti_user_id` bigint NOT NULL,
  `noti_mess_id` bigint DEFAULT NULL,
  `noti_title` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `noti_content` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `noti_is_read` tinyint NOT NULL DEFAULT '0',
  `noti_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`noti_id`),
  KEY `noti_user_id` (`noti_user_id`),
  KEY `noti_mess_id` (`noti_mess_id`),
  CONSTRAINT `notifications_ibfk_1` FOREIGN KEY (`noti_user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `notifications_ibfk_2` FOREIGN KEY (`noti_mess_id`) REFERENCES `messages` (`mess_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `order_claims`;
CREATE TABLE `order_claims` (
  `clm_id` bigint NOT NULL AUTO_INCREMENT,
  `clm_order_id` bigint NOT NULL,
  `clm_buyer_id` bigint NOT NULL,
  `clm_reason` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `clm_description` varchar(1000) COLLATE utf8mb4_unicode_ci NOT NULL,
  `clm_status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'OPEN',
  `clm_resolution_note` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `clm_refund_reference` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `clm_resolved_by` bigint DEFAULT NULL,
  `clm_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `clm_resolved_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`clm_id`),
  KEY `clm_order_idx` (`clm_order_id`,`clm_status`),
  KEY `clm_status_idx` (`clm_status`,`clm_created_at`),
  KEY `fk_clm_buyer` (`clm_buyer_id`),
  KEY `fk_clm_resolver` (`clm_resolved_by`),
  CONSTRAINT `fk_clm_buyer` FOREIGN KEY (`clm_buyer_id`) REFERENCES `users` (`user_id`),
  CONSTRAINT `fk_clm_order` FOREIGN KEY (`clm_order_id`) REFERENCES `orders` (`ord_id`),
  CONSTRAINT `fk_clm_resolver` FOREIGN KEY (`clm_resolved_by`) REFERENCES `users` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `order_items`;
CREATE TABLE `order_items` (
  `oit_id` bigint NOT NULL AUTO_INCREMENT,
  `oit_order_id` bigint NOT NULL,
  `oit_product_id` bigint NOT NULL,
  `oit_variant_id` bigint DEFAULT NULL,
  `oit_variant_label` varchar(90) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `oit_seller_id` bigint DEFAULT NULL,
  `oit_quantity` int NOT NULL,
  `oit_unit_price` bigint NOT NULL,
  `oit_withdrawal_id` bigint DEFAULT NULL,
  PRIMARY KEY (`oit_id`),
  KEY `fk_order_items_order_idx` (`oit_order_id`),
  KEY `fk_order_items_product` (`oit_product_id`),
  KEY `fk_order_items_withdrawal` (`oit_withdrawal_id`),
  CONSTRAINT `fk_order_items_order` FOREIGN KEY (`oit_order_id`) REFERENCES `orders` (`ord_id`) ON DELETE CASCADE,
  CONSTRAINT `fk_order_items_product` FOREIGN KEY (`oit_product_id`) REFERENCES `products` (`prod_id`),
  CONSTRAINT `fk_order_items_withdrawal` FOREIGN KEY (`oit_withdrawal_id`) REFERENCES `withdrawals` (`wdrl_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `order_refunds`;
CREATE TABLE `order_refunds` (
  `oref_id` bigint NOT NULL AUTO_INCREMENT,
  `oref_order_id` bigint NOT NULL,
  `oref_buyer_id` bigint NOT NULL,
  `oref_amount` bigint NOT NULL,
  `oref_origin` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `oref_status` enum('PENDING','DONE') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `oref_reference` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `oref_processed_by` bigint DEFAULT NULL,
  `oref_processed_at` datetime(6) DEFAULT NULL,
  `oref_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`oref_id`),
  UNIQUE KEY `oref_order_origin_uq` (`oref_order_id`,`oref_origin`),
  KEY `oref_status_idx` (`oref_status`),
  KEY `fk_oref_buyer` (`oref_buyer_id`),
  CONSTRAINT `fk_oref_buyer` FOREIGN KEY (`oref_buyer_id`) REFERENCES `users` (`user_id`) ON UPDATE CASCADE,
  CONSTRAINT `fk_oref_order` FOREIGN KEY (`oref_order_id`) REFERENCES `orders` (`ord_id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `order_seller_ratings`;
CREATE TABLE `order_seller_ratings` (
  `osr_id` bigint NOT NULL AUTO_INCREMENT,
  `osr_order_id` bigint NOT NULL,
  `osr_seller_id` bigint NOT NULL,
  `osr_buyer_id` bigint NOT NULL,
  `osr_score` tinyint NOT NULL,
  `osr_comment` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `osr_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`osr_id`),
  UNIQUE KEY `osr_order_seller_UNIQUE` (`osr_order_id`,`osr_seller_id`),
  KEY `osr_seller_idx` (`osr_seller_id`),
  KEY `fk_osr_buyer` (`osr_buyer_id`),
  CONSTRAINT `fk_osr_buyer` FOREIGN KEY (`osr_buyer_id`) REFERENCES `users` (`user_id`),
  CONSTRAINT `fk_osr_order` FOREIGN KEY (`osr_order_id`) REFERENCES `orders` (`ord_id`),
  CONSTRAINT `fk_osr_seller` FOREIGN KEY (`osr_seller_id`) REFERENCES `users` (`user_id`),
  CONSTRAINT `order_seller_ratings_chk_1` CHECK ((`osr_score` between 1 and 5))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `order_shipments`;
CREATE TABLE `order_shipments` (
  `shp_id` bigint NOT NULL AUTO_INCREMENT,
  `shp_order_id` bigint NOT NULL,
  `shp_seller_id` bigint NOT NULL,
  `shp_carrier` varchar(60) COLLATE utf8mb4_unicode_ci NOT NULL,
  `shp_tracking_number` varchar(60) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `shp_note` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `shp_shipped_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`shp_id`),
  UNIQUE KEY `shp_order_seller_uq` (`shp_order_id`,`shp_seller_id`),
  KEY `shp_seller_idx` (`shp_seller_id`),
  CONSTRAINT `fk_shp_order` FOREIGN KEY (`shp_order_id`) REFERENCES `orders` (`ord_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_shp_seller` FOREIGN KEY (`shp_seller_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `order_shipping_charges`;
CREATE TABLE `order_shipping_charges` (
  `osc_order_id` bigint NOT NULL,
  `osc_seller_id` bigint NOT NULL,
  `osc_amount` int NOT NULL,
  `osc_rule` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL,
  PRIMARY KEY (`osc_order_id`,`osc_seller_id`),
  KEY `fk_osc_seller` (`osc_seller_id`),
  CONSTRAINT `fk_osc_order` FOREIGN KEY (`osc_order_id`) REFERENCES `orders` (`ord_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_osc_seller` FOREIGN KEY (`osc_seller_id`) REFERENCES `users` (`user_id`) ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `orders`;
CREATE TABLE `orders` (
  `ord_id` bigint NOT NULL AUTO_INCREMENT,
  `ord_buyer_id` bigint NOT NULL,
  `ord_status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `ord_subtotal` bigint NOT NULL,
  `ord_shipping` bigint NOT NULL DEFAULT '0',
  `ord_discount` bigint NOT NULL DEFAULT '0',
  `ord_total` bigint NOT NULL,
  `ord_amount_in_cents` bigint DEFAULT NULL,
  `ord_stock_reserved` tinyint NOT NULL DEFAULT '0',
  `ord_payment_method` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ord_address` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ord_city` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ord_phone` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ord_region` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ord_wompi_reference` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ord_wompi_transaction_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `ord_paid_at` datetime(6) DEFAULT NULL,
  `ord_delivered_at` datetime(6) DEFAULT NULL,
  `ord_delivered_by` bigint DEFAULT NULL,
  `ord_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `ord_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `ord_cancelled_at` datetime(6) DEFAULT NULL,
  `ord_cancel_reason` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`ord_id`),
  UNIQUE KEY `ord_wompi_reference_UNIQUE` (`ord_wompi_reference`),
  KEY `fk_orders_buyer_idx` (`ord_buyer_id`),
  KEY `ord_status_created_idx` (`ord_status`,`ord_created_at`),
  CONSTRAINT `fk_orders_buyer` FOREIGN KEY (`ord_buyer_id`) REFERENCES `users` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `password_recoveries`;
CREATE TABLE `password_recoveries` (
  `pasr_id` bigint NOT NULL AUTO_INCREMENT,
  `pasr_user_id` bigint NOT NULL,
  `pasr_token` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pasr_requested_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `pasr_expires_at` datetime(6) NOT NULL,
  `pasr_used_at` datetime(6) DEFAULT NULL,
  `pasr_is_active` tinyint NOT NULL DEFAULT '1',
  PRIMARY KEY (`pasr_id`),
  UNIQUE KEY `pasr_token` (`pasr_token`),
  KEY `pasr_user_id` (`pasr_user_id`),
  CONSTRAINT `password_recoveries_ibfk_1` FOREIGN KEY (`pasr_user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `payments`;
CREATE TABLE `payments` (
  `pay_id` bigint NOT NULL AUTO_INCREMENT,
  `pay_order_id` bigint NOT NULL,
  `pay_buyer_id` bigint NOT NULL,
  `pay_provider` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'WOMPI',
  `pay_environment` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pay_wompi_transaction_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pay_reference` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pay_amount_in_cents` bigint NOT NULL,
  `pay_expected_amount_in_cents` bigint NOT NULL,
  `pay_currency` varchar(3) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'COP',
  `pay_status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pay_status_message` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `pay_method_type` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `pay_amount_mismatch` tinyint NOT NULL DEFAULT '0',
  `pay_last_source` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pay_finalized_at` datetime(6) DEFAULT NULL,
  `pay_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `pay_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`pay_id`),
  UNIQUE KEY `pay_wompi_transaction_UNIQUE` (`pay_wompi_transaction_id`),
  KEY `fk_payments_order_idx` (`pay_order_id`),
  KEY `fk_payments_buyer_idx` (`pay_buyer_id`),
  CONSTRAINT `fk_payments_buyer` FOREIGN KEY (`pay_buyer_id`) REFERENCES `users` (`user_id`),
  CONSTRAINT `fk_payments_order` FOREIGN KEY (`pay_order_id`) REFERENCES `orders` (`ord_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `payout_accounts`;
CREATE TABLE `payout_accounts` (
  `poac_id` bigint NOT NULL AUTO_INCREMENT,
  `poac_user_id` bigint NOT NULL,
  `poac_type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `poac_bank_name` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `poac_provider_bank_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `poac_account_type` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `poac_account_number` varchar(40) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `poac_phone` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `poac_number_encrypted` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `poac_number_last4` varchar(4) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `poac_holder_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `poac_holder_doc_type` varchar(5) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'CC',
  `poac_holder_document` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `poac_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `poac_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`poac_id`),
  UNIQUE KEY `poac_user_UNIQUE` (`poac_user_id`),
  CONSTRAINT `fk_payout_user` FOREIGN KEY (`poac_user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `permissions`;
CREATE TABLE `permissions` (
  `perm_id` bigint NOT NULL AUTO_INCREMENT,
  `perm_code` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `perm_name` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `perm_description` text COLLATE utf8mb4_unicode_ci,
  `perm_is_active` tinyint NOT NULL DEFAULT '1',
  `perm_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `perm_created_by` bigint DEFAULT NULL,
  `perm_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `perm_updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`perm_id`),
  UNIQUE KEY `perm_code` (`perm_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `permissions` VALUES
(1, 'USER_VIEW', 'Consultar usuarios', 'Permite consultar usuarios', 1, '2026-09-26 19:36:41.386181', NULL, NULL, NULL),
(2, 'USER_MANAGE', 'Administrar usuarios', 'Permite administrar usuarios', 1, '2026-09-26 19:36:41.386181', NULL, NULL, NULL),
(3, 'PRODUCT_VIEW', 'Consultar productos', 'Permite consultar productos', 1, '2026-09-26 19:36:41.386181', NULL, NULL, NULL),
(4, 'PRODUCT_MANAGE', 'Administrar productos', 'Permite administrar productos', 1, '2026-09-26 19:36:41.386181', NULL, NULL, NULL),
(5, 'REPORT_MANAGE', 'Administrar reportes', 'Permite gestionar reportes', 1, '2026-09-26 19:36:41.386181', NULL, NULL, NULL),
(6, 'MODERATION_MANAGE', 'Administrar moderaci??n', 'Permite realizar acciones de moderaci??n', 1, '2026-09-26 19:36:41.386181', NULL, NULL, NULL);

DROP TABLE IF EXISTS `platform_settings`;
CREATE TABLE `platform_settings` (
  `pset_id` bigint NOT NULL AUTO_INCREMENT,
  `pset_key` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pset_value` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pset_changed_by` bigint DEFAULT NULL,
  `pset_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`pset_id`),
  KEY `pset_key_idx` (`pset_key`,`pset_id`),
  KEY `fk_pset_user` (`pset_changed_by`),
  CONSTRAINT `fk_pset_user` FOREIGN KEY (`pset_changed_by`) REFERENCES `users` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `product_questions`;
CREATE TABLE `product_questions` (
  `pq_id` bigint NOT NULL AUTO_INCREMENT,
  `pq_prod_id` bigint NOT NULL,
  `pq_user_id` bigint NOT NULL,
  `pq_question` varchar(500) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pq_answer` varchar(1000) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `pq_answered_at` datetime(6) DEFAULT NULL,
  `pq_is_hidden` tinyint(1) NOT NULL DEFAULT '0',
  `pq_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`pq_id`),
  KEY `pq_prod_idx` (`pq_prod_id`,`pq_is_hidden`,`pq_id`),
  KEY `pq_user_idx` (`pq_user_id`),
  CONSTRAINT `fk_pq_prod` FOREIGN KEY (`pq_prod_id`) REFERENCES `products` (`prod_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_pq_user` FOREIGN KEY (`pq_user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `product_variants`;
CREATE TABLE `product_variants` (
  `pvar_id` bigint NOT NULL AUTO_INCREMENT,
  `pvar_prod_id` bigint NOT NULL,
  `pvar_value1` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `pvar_value2` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT '',
  `pvar_stock` int NOT NULL DEFAULT '0',
  `pvar_is_active` tinyint(1) NOT NULL DEFAULT '1',
  PRIMARY KEY (`pvar_id`),
  UNIQUE KEY `pvar_combo_uq` (`pvar_prod_id`,`pvar_value1`,`pvar_value2`),
  CONSTRAINT `fk_pvar_prod` FOREIGN KEY (`pvar_prod_id`) REFERENCES `products` (`prod_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `pvar_stock_chk` CHECK ((`pvar_stock` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `products`;
CREATE TABLE `products` (
  `prod_id` bigint NOT NULL AUTO_INCREMENT,
  `prod_seller_id` bigint NOT NULL,
  `prod_cate_id` bigint NOT NULL,
  `prod_code` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `prod_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `prod_description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `prod_price` decimal(12,2) NOT NULL,
  `prod_stock` int NOT NULL DEFAULT '0',
  `prod_images` json DEFAULT NULL,
  `prod_specifications` json DEFAULT NULL,
  `prod_location` varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT 'Colombia',
  `prod_views` int NOT NULL DEFAULT '0',
  `prod_is_active` tinyint NOT NULL DEFAULT '1',
  `prod_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `prod_created_by` bigint DEFAULT NULL,
  `prod_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `prod_updated_by` bigint DEFAULT NULL,
  `prod_deleted_at` datetime(6) DEFAULT NULL,
  `prod_variant_label1` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `prod_variant_label2` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  PRIMARY KEY (`prod_id`),
  UNIQUE KEY `prod_code` (`prod_code`),
  KEY `prod_seller_id` (`prod_seller_id`),
  KEY `prod_cate_id` (`prod_cate_id`),
  KEY `idx_products_name` (`prod_name`),
  CONSTRAINT `products_ibfk_1` FOREIGN KEY (`prod_seller_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `products_ibfk_2` FOREIGN KEY (`prod_cate_id`) REFERENCES `categories` (`cate_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `products_chk_1` CHECK ((`prod_price` >= 0)),
  CONSTRAINT `products_chk_2` CHECK ((`prod_stock` >= 0))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `purchase_items`;
CREATE TABLE `purchase_items` (
  `puri_id` bigint NOT NULL AUTO_INCREMENT,
  `puri_purc_id` bigint NOT NULL,
  `puri_prod_id` bigint NOT NULL,
  `puri_seller_id` bigint NOT NULL,
  `puri_quantity` int NOT NULL,
  `puri_unit_price` decimal(12,2) NOT NULL,
  PRIMARY KEY (`puri_id`),
  KEY `puri_purc_id` (`puri_purc_id`),
  KEY `puri_prod_id` (`puri_prod_id`),
  KEY `puri_seller_id` (`puri_seller_id`),
  CONSTRAINT `purchase_items_ibfk_1` FOREIGN KEY (`puri_purc_id`) REFERENCES `purchases` (`purc_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `purchase_items_ibfk_2` FOREIGN KEY (`puri_prod_id`) REFERENCES `products` (`prod_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `purchase_items_ibfk_3` FOREIGN KEY (`puri_seller_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `purchase_ratings`;
CREATE TABLE `purchase_ratings` (
  `pura_id` bigint NOT NULL AUTO_INCREMENT,
  `pura_purc_id` bigint NOT NULL,
  `pura_user_id` bigint NOT NULL,
  `pura_score` tinyint NOT NULL,
  `pura_comment` text COLLATE utf8mb4_unicode_ci,
  `pura_is_active` tinyint NOT NULL DEFAULT '1',
  `pura_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`pura_id`),
  UNIQUE KEY `pura_purc_id` (`pura_purc_id`,`pura_user_id`),
  KEY `pura_user_id` (`pura_user_id`),
  CONSTRAINT `purchase_ratings_ibfk_1` FOREIGN KEY (`pura_purc_id`) REFERENCES `purchases` (`purc_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `purchase_ratings_ibfk_2` FOREIGN KEY (`pura_user_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `purchase_ratings_chk_1` CHECK ((`pura_score` between 1 and 5))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `purchases`;
CREATE TABLE `purchases` (
  `purc_id` bigint NOT NULL AUTO_INCREMENT,
  `purc_buyer_id` bigint NOT NULL,
  `purc_total` decimal(12,2) NOT NULL DEFAULT '0.00',
  `purc_status` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `purc_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `purc_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`purc_id`),
  KEY `purc_buyer_id` (`purc_buyer_id`),
  CONSTRAINT `purchases_ibfk_1` FOREIGN KEY (`purc_buyer_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `reports`;
CREATE TABLE `reports` (
  `repo_id` bigint NOT NULL AUTO_INCREMENT,
  `repo_user_id` bigint NOT NULL,
  `repo_type` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `repo_description` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `repo_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`repo_id`),
  KEY `repo_user_id` (`repo_user_id`),
  CONSTRAINT `reports_ibfk_1` FOREIGN KEY (`repo_user_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `roles`;
CREATE TABLE `roles` (
  `role_id` bigint NOT NULL AUTO_INCREMENT,
  `role_code` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role_name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `role_description` text COLLATE utf8mb4_unicode_ci,
  `role_is_active` tinyint NOT NULL DEFAULT '1',
  `role_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `role_created_by` bigint DEFAULT NULL,
  `role_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `role_updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`role_id`),
  UNIQUE KEY `role_code` (`role_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `roles` VALUES
(1, 'BUYER', 'Buyer', 'Comprador', 1, '2026-09-26 19:36:41.286076', NULL, NULL, NULL),
(2, 'SELLER', 'Seller', 'Vendedor', 1, '2026-09-26 19:36:41.286076', NULL, NULL, NULL),
(3, 'ADMIN', 'Administrator', 'Administrador', 1, '2026-09-26 19:36:41.286076', NULL, NULL, NULL);

DROP TABLE IF EXISTS `roles_permissions`;
CREATE TABLE `roles_permissions` (
  `role_id` bigint NOT NULL,
  `perm_id` bigint NOT NULL,
  PRIMARY KEY (`role_id`,`perm_id`),
  KEY `perm_id` (`perm_id`),
  CONSTRAINT `roles_permissions_ibfk_1` FOREIGN KEY (`role_id`) REFERENCES `roles` (`role_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `roles_permissions_ibfk_2` FOREIGN KEY (`perm_id`) REFERENCES `permissions` (`perm_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `roles_permissions` VALUES
(1, 1),
(2, 1),
(3, 1),
(1, 2),
(3, 2),
(1, 3),
(2, 3),
(3, 3),
(1, 4),
(2, 4),
(3, 4),
(1, 5),
(3, 5),
(1, 6),
(3, 6);

DROP TABLE IF EXISTS `seller_ratings`;
CREATE TABLE `seller_ratings` (
  `sera_id` bigint NOT NULL AUTO_INCREMENT,
  `sera_purc_id` bigint NOT NULL,
  `sera_seller_id` bigint NOT NULL,
  `sera_buyer_id` bigint NOT NULL,
  `sera_score` tinyint NOT NULL,
  `sera_comment` text COLLATE utf8mb4_unicode_ci,
  `sera_is_active` tinyint NOT NULL DEFAULT '1',
  `sera_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`sera_id`),
  UNIQUE KEY `sera_purc_id` (`sera_purc_id`,`sera_seller_id`),
  KEY `sera_seller_id` (`sera_seller_id`),
  KEY `sera_buyer_id` (`sera_buyer_id`),
  CONSTRAINT `seller_ratings_ibfk_1` FOREIGN KEY (`sera_purc_id`) REFERENCES `purchases` (`purc_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `seller_ratings_ibfk_2` FOREIGN KEY (`sera_seller_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `seller_ratings_ibfk_3` FOREIGN KEY (`sera_buyer_id`) REFERENCES `users` (`user_id`) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT `seller_ratings_chk_1` CHECK ((`sera_score` between 1 and 5))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `seller_sales`;
CREATE TABLE `seller_sales` (
  `sale_id` bigint NOT NULL AUTO_INCREMENT,
  `sale_order_id` bigint NOT NULL,
  `sale_order_item_id` bigint DEFAULT NULL,
  `sale_kind` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'ITEM',
  `sale_payment_id` bigint NOT NULL,
  `sale_wompi_transaction_id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sale_buyer_id` bigint NOT NULL,
  `sale_seller_id` bigint NOT NULL,
  `sale_gross_amount` bigint NOT NULL,
  `sale_commission_rate` decimal(6,4) NOT NULL,
  `sale_commission_amount` bigint NOT NULL,
  `sale_net_amount` bigint NOT NULL,
  `sale_payment_status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sale_status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sale_available_at` datetime(6) NOT NULL,
  `sale_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `sale_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`sale_id`),
  UNIQUE KEY `sale_order_item_UNIQUE` (`sale_order_item_id`),
  KEY `fk_sales_order_idx` (`sale_order_id`),
  KEY `fk_sales_payment_idx` (`sale_payment_id`),
  KEY `fk_sales_seller_idx` (`sale_seller_id`,`sale_status`),
  KEY `fk_sales_buyer_idx` (`sale_buyer_id`),
  KEY `sale_order_status_idx` (`sale_order_id`,`sale_status`),
  KEY `sale_kind_idx` (`sale_order_id`,`sale_seller_id`,`sale_kind`),
  CONSTRAINT `fk_sales_buyer` FOREIGN KEY (`sale_buyer_id`) REFERENCES `users` (`user_id`),
  CONSTRAINT `fk_sales_item` FOREIGN KEY (`sale_order_item_id`) REFERENCES `order_items` (`oit_id`),
  CONSTRAINT `fk_sales_order` FOREIGN KEY (`sale_order_id`) REFERENCES `orders` (`ord_id`),
  CONSTRAINT `fk_sales_payment` FOREIGN KEY (`sale_payment_id`) REFERENCES `payments` (`pay_id`),
  CONSTRAINT `fk_sales_seller` FOREIGN KEY (`sale_seller_id`) REFERENCES `users` (`user_id`),
  CONSTRAINT `seller_sales_chk_1` CHECK ((`sale_gross_amount` = (`sale_commission_amount` + `sale_net_amount`)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `seller_shipping`;
CREATE TABLE `seller_shipping` (
  `ssh_seller_id` bigint NOT NULL,
  `ssh_national_cop` int NOT NULL,
  `ssh_local_cop` int NOT NULL,
  `ssh_free_from_cop` int DEFAULT NULL,
  `ssh_updated_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`ssh_seller_id`),
  CONSTRAINT `fk_ssh_seller` FOREIGN KEY (`ssh_seller_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `seller_verifications`;
CREATE TABLE `seller_verifications` (
  `sver_id` bigint NOT NULL AUTO_INCREMENT,
  `sver_user_id` bigint NOT NULL,
  `sver_status` enum('PENDING','APPROVED','REJECTED') COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `sver_full_name` varchar(150) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sver_doc_type` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sver_doc_number` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sver_front_file` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sver_back_file` varchar(80) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sver_rut_file` varchar(80) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sver_review_note` varchar(500) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `sver_reviewed_by` bigint DEFAULT NULL,
  `sver_reviewed_at` datetime(6) DEFAULT NULL,
  `sver_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`sver_id`),
  KEY `sver_user_idx` (`sver_user_id`,`sver_id`),
  KEY `sver_status_idx` (`sver_status`),
  CONSTRAINT `fk_sver_user` FOREIGN KEY (`sver_user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `seller_wallets`;
CREATE TABLE `seller_wallets` (
  `wal_id` bigint NOT NULL AUTO_INCREMENT,
  `wal_user_id` bigint NOT NULL,
  `wal_currency` varchar(3) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'COP',
  `wal_available_balance` bigint NOT NULL DEFAULT '0',
  `wal_pending_balance` bigint NOT NULL DEFAULT '0',
  `wal_processing_balance` bigint NOT NULL DEFAULT '0',
  `wal_withdrawn_total` bigint NOT NULL DEFAULT '0',
  `wal_sales_gross_total` bigint NOT NULL DEFAULT '0',
  `wal_commission_total` bigint NOT NULL DEFAULT '0',
  `wal_net_total` bigint NOT NULL DEFAULT '0',
  `wal_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `wal_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`wal_id`),
  UNIQUE KEY `wal_user_UNIQUE` (`wal_user_id`),
  CONSTRAINT `fk_wallet_user` FOREIGN KEY (`wal_user_id`) REFERENCES `users` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `sexes`;
CREATE TABLE `sexes` (
  `sexe_id` bigint NOT NULL AUTO_INCREMENT,
  `sexe_code` varchar(10) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sexe_name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `sexe_description` text COLLATE utf8mb4_unicode_ci,
  `sexe_is_active` tinyint NOT NULL DEFAULT '1',
  `sexe_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  `sexe_created_by` bigint DEFAULT NULL,
  `sexe_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `sexe_updated_by` bigint DEFAULT NULL,
  PRIMARY KEY (`sexe_id`),
  UNIQUE KEY `sexe_code` (`sexe_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `sexes` VALUES
(1, 'M', 'Male', 'Masculino', 1, '2026-09-26 19:36:41.292041', NULL, NULL, NULL),
(2, 'F', 'Female', 'Femenino', 1, '2026-09-26 19:36:41.292041', NULL, NULL, NULL),
(3, 'NS', 'Not specified', 'No especificado', 1, '2026-09-26 19:36:41.292041', NULL, NULL, NULL);

DROP TABLE IF EXISTS `user_activities`;
CREATE TABLE `user_activities` (
  `uact_id` bigint NOT NULL AUTO_INCREMENT,
  `uact_user_id` bigint NOT NULL,
  `uact_action` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `uact_description` text COLLATE utf8mb4_unicode_ci,
  `uact_ip_address` varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `uact_created_at` datetime(6) DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`uact_id`),
  KEY `uact_user_id` (`uact_user_id`),
  CONSTRAINT `user_activities_ibfk_1` FOREIGN KEY (`uact_user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `user_consents`;
CREATE TABLE `user_consents` (
  `cons_id` bigint NOT NULL AUTO_INCREMENT,
  `cons_user_id` bigint NOT NULL,
  `cons_type` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cons_version` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `cons_reference_id` bigint DEFAULT NULL,
  `cons_ip` varchar(45) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `cons_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`cons_id`),
  KEY `cons_user_type_idx` (`cons_user_id`,`cons_type`),
  CONSTRAINT `fk_cons_user` FOREIGN KEY (`cons_user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `user_favorites`;
CREATE TABLE `user_favorites` (
  `fav_user_id` bigint NOT NULL,
  `fav_prod_id` bigint NOT NULL,
  `fav_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`fav_user_id`,`fav_prod_id`),
  KEY `fav_prod_idx` (`fav_prod_id`),
  CONSTRAINT `fk_fav_prod` FOREIGN KEY (`fav_prod_id`) REFERENCES `products` (`prod_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_fav_user` FOREIGN KEY (`fav_user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `users`;
CREATE TABLE `users` (
  `user_id` bigint NOT NULL AUTO_INCREMENT,
  `user_first_name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_last_name` varchar(50) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_document` bigint DEFAULT NULL,
  `user_document_number` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_email` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `user_phone_number` varchar(20) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_department` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_city` varchar(100) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_city_dane_code` varchar(10) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_address` varchar(200) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_avatar_url` mediumtext COLLATE utf8mb4_unicode_ci,
  `user_is_company` tinyint NOT NULL DEFAULT '0',
  `user_company_name` varchar(150) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_company_rut` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_sexe_id` bigint DEFAULT NULL,
  `user_gend_id` bigint DEFAULT NULL,
  `user_gender_other` varchar(50) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `user_is_active` tinyint NOT NULL DEFAULT '1',
  `user_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `user_created_by` bigint DEFAULT NULL,
  `user_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  `user_updated_by` bigint DEFAULT NULL,
  `user_whatsapp_opt_in` tinyint(1) NOT NULL DEFAULT '0',
  `user_whatsapp_opt_in_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`user_id`),
  UNIQUE KEY `user_email_UNIQUE` (`user_email`),
  UNIQUE KEY `user_document_number_UNIQUE` (`user_document_number`),
  KEY `user_sexe_id` (`user_sexe_id`),
  KEY `user_gend_id` (`user_gend_id`),
  CONSTRAINT `users_ibfk_1` FOREIGN KEY (`user_sexe_id`) REFERENCES `sexes` (`sexe_id`) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT `users_ibfk_2` FOREIGN KEY (`user_gend_id`) REFERENCES `genders` (`gend_id`) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `users_document_types`;
CREATE TABLE `users_document_types` (
  `usdt_id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` bigint NOT NULL,
  `doty_id` bigint NOT NULL,
  PRIMARY KEY (`usdt_id`),
  UNIQUE KEY `usdt_user_UNIQUE` (`user_id`),
  KEY `doty_id` (`doty_id`),
  CONSTRAINT `users_document_types_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `users_document_types_ibfk_2` FOREIGN KEY (`doty_id`) REFERENCES `document_types` (`doty_id`) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `users_roles`;
CREATE TABLE `users_roles` (
  `usro_id` bigint NOT NULL AUTO_INCREMENT,
  `user_id` bigint NOT NULL,
  `role_id` bigint NOT NULL,
  PRIMARY KEY (`usro_id`),
  UNIQUE KEY `usro_user_role_UNIQUE` (`user_id`,`role_id`),
  KEY `role_id` (`role_id`),
  CONSTRAINT `users_roles_ibfk_1` FOREIGN KEY (`user_id`) REFERENCES `users` (`user_id`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `users_roles_ibfk_2` FOREIGN KEY (`role_id`) REFERENCES `roles` (`role_id`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `wallet_transactions`;
CREATE TABLE `wallet_transactions` (
  `wtx_id` bigint NOT NULL AUTO_INCREMENT,
  `wtx_wallet_id` bigint NOT NULL,
  `wtx_type` varchar(30) COLLATE utf8mb4_unicode_ci NOT NULL,
  `wtx_bucket` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `wtx_amount` bigint NOT NULL,
  `wtx_available_after` bigint NOT NULL,
  `wtx_pending_after` bigint NOT NULL,
  `wtx_processing_after` bigint NOT NULL,
  `wtx_sale_id` bigint DEFAULT NULL,
  `wtx_withdrawal_id` bigint DEFAULT NULL,
  `wtx_idempotency_key` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `wtx_description` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `wtx_created_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`wtx_id`),
  UNIQUE KEY `wtx_idempotency_UNIQUE` (`wtx_idempotency_key`),
  KEY `fk_wtx_wallet_idx` (`wtx_wallet_id`,`wtx_created_at`),
  KEY `fk_wtx_sale` (`wtx_sale_id`),
  KEY `fk_wtx_withdrawal` (`wtx_withdrawal_id`),
  CONSTRAINT `fk_wtx_sale` FOREIGN KEY (`wtx_sale_id`) REFERENCES `seller_sales` (`sale_id`),
  CONSTRAINT `fk_wtx_wallet` FOREIGN KEY (`wtx_wallet_id`) REFERENCES `seller_wallets` (`wal_id`),
  CONSTRAINT `fk_wtx_withdrawal` FOREIGN KEY (`wtx_withdrawal_id`) REFERENCES `withdrawals` (`wdrl_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `webhook_events`;
CREATE TABLE `webhook_events` (
  `wev_id` bigint NOT NULL AUTO_INCREMENT,
  `wev_provider` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL,
  `wev_event` varchar(40) COLLATE utf8mb4_unicode_ci NOT NULL,
  `wev_dedupe_key` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `wev_object_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `wev_object_status` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `wev_status` varchar(12) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'RECEIVED',
  `wev_attempts` int NOT NULL DEFAULT '1',
  `wev_error` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `wev_payload` json DEFAULT NULL,
  `wev_received_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `wev_processed_at` datetime(6) DEFAULT NULL,
  PRIMARY KEY (`wev_id`),
  UNIQUE KEY `wev_dedupe_UNIQUE` (`wev_dedupe_key`),
  KEY `wev_object_idx` (`wev_object_id`),
  KEY `wev_received_idx` (`wev_received_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP TABLE IF EXISTS `withdrawals`;
CREATE TABLE `withdrawals` (
  `wdrl_id` bigint NOT NULL AUTO_INCREMENT,
  `wdrl_seller_id` bigint NOT NULL,
  `wdrl_gross_amount` bigint NOT NULL,
  `wdrl_commission` bigint NOT NULL,
  `wdrl_net_amount` bigint NOT NULL,
  `wdrl_status` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'PENDING',
  `wdrl_mode` varchar(20) COLLATE utf8mb4_unicode_ci NOT NULL DEFAULT 'LEGACY',
  `wdrl_reference` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `wdrl_provider_payout_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `wdrl_provider_transaction_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `wdrl_provider_status` varchar(30) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `wdrl_failure_reason` varchar(255) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `wdrl_payout_snapshot` json DEFAULT NULL,
  `wdrl_requested_at` datetime(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  `wdrl_processed_at` datetime(6) DEFAULT NULL,
  `wdrl_updated_at` datetime(6) DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP(6),
  PRIMARY KEY (`wdrl_id`),
  UNIQUE KEY `wdrl_reference_UNIQUE` (`wdrl_reference`),
  KEY `fk_withdrawals_seller_idx` (`wdrl_seller_id`),
  KEY `wdrl_provider_payout_idx` (`wdrl_provider_payout_id`),
  CONSTRAINT `fk_withdrawals_seller` FOREIGN KEY (`wdrl_seller_id`) REFERENCES `users` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DROP VIEW IF EXISTS `product_catalog`;
CREATE ALGORITHM=UNDEFINED VIEW `product_catalog` AS select `p`.`prod_id` AS `prod_id`,`p`.`prod_code` AS `prod_code`,`p`.`prod_name` AS `prod_name`,`p`.`prod_description` AS `prod_description`,`p`.`prod_price` AS `prod_price`,`p`.`prod_stock` AS `prod_stock`,`c`.`cate_name` AS `cate_name`,`u`.`user_id` AS `seller_id`,`u`.`user_first_name` AS `user_first_name`,`u`.`user_last_name` AS `user_last_name` from ((`products` `p` join `categories` `c` on((`p`.`prod_cate_id` = `c`.`cate_id`))) join `users` `u` on((`p`.`prod_seller_id` = `u`.`user_id`))) where (`p`.`prod_is_active` = 1);

DROP VIEW IF EXISTS `system_statistics`;
CREATE ALGORITHM=UNDEFINED VIEW `system_statistics` AS select (select count(0) from `users` where (`users`.`user_is_active` = 1)) AS `total_active_users`,(select count(0) from `products` where (`products`.`prod_is_active` = 1)) AS `total_active_products`,(select count(0) from `purchases`) AS `total_purchases`,(select count(0) from `conversations` where (`conversations`.`conv_is_active` = 1)) AS `total_active_conversations`,(select count(0) from `messages`) AS `total_messages`,(select coalesce(sum(`purchases`.`purc_total`),0) from `purchases`) AS `total_sales`;

DROP VIEW IF EXISTS `v_platform_commissions`;
CREATE ALGORITHM=UNDEFINED VIEW `v_platform_commissions` AS select cast(`s`.`sale_created_at` as date) AS `sale_date`,count(0) AS `sales_count`,sum(`s`.`sale_gross_amount`) AS `gross_total`,sum(`s`.`sale_commission_amount`) AS `commission_total`,sum(`s`.`sale_net_amount`) AS `sellers_net_total` from `seller_sales` `s` where (`s`.`sale_status` <> 'REVERSED') group by cast(`s`.`sale_created_at` as date);

SET FOREIGN_KEY_CHECKS = 1;
