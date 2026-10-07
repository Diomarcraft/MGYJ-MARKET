> **¿Vas a trabajar en el proyecto?** Lee primero la [guía para el equipo](GUIA_EQUIPO.md): instalación, base de datos, `.env` y cómo hacer cambios con ramas y Pull Requests.

# MGYJ Market — Frontend (Figma) + Backend (Node/Express/MySQL)

Este paquete conecta tu frontend de Figma con tu base de datos MySQL
`mgyj_market` mediante una API propia en Node.js/Express (sin
Supabase). El diseño y el comportamiento del frontend no cambiaron:
solo se reemplazó de dónde vienen los datos.

## Estructura

```
proyecto/
├── backend/           API Node.js + Express + MySQL (ver backend/README.md)
└── figma_frontend/    El mismo frontend de Figma, ahora hablando con la API
```

## Puesta en marcha (en orden)

### 1. Base de datos

```bash
mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS mgyj_market"
mysql -u root -p mgyj_market < backend/database/01_schema_original.sql
mysql -u root -p mgyj_market < backend/database/02_extend_schema.sql
# luego, en orden: 04_performance_index.sql, 05_perfil_generos_pagos.sql,
# 06_billetera_vendedores.sql, 07_wallet_ledger_wompi.sql,
# 08_settings_webhooks_delivery.sql y 09_stock_ratings_claims.sql
# (stock, calificaciones, reclamos e imágenes: ver CAMBIOS_LOTE7.md)
# (billetera + Wompi: ver CAMBIOS_LOTE6_BILLETERA_WOMPI.md)
```

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env      # edita usuario/contraseña de tu MySQL
npm run dev
```

Debe quedar escuchando en `http://localhost:4000`. Verifica en el
navegador `http://localhost:4000/api/health`.

### 3. Frontend

```bash
cd figma_frontend
npm install
cp .env.example .env      # ya viene apuntando a http://localhost:4000/api
npm run dev
```

Abre la URL que te muestre Vite (normalmente `http://localhost:5173`).
Regístrate como comprador o vendedor y ya deberías ver los datos
viniendo de tu MySQL.

## Qué se cambió exactamente en el frontend

Se reemplazó `src/lib/supabase.ts` por `src/lib/api.ts` (un cliente
`fetch` con JWT), y se reescribieron los únicos 9 archivos que
llamaban a Supabase directamente: `UserContext.tsx`,
`ProductContext.tsx`, `CartContext.tsx`, `Admin.tsx`, `Perfil.tsx`,
`PublicarProducto.tsx`, `Mensajes.tsx`, `Notificaciones.tsx` y
`App.tsx`. Ningún componente visual, estilo o flujo de pantallas fue
tocado — todos siguen recibiendo exactamente la misma forma de datos
que antes.

Detalles importantes en `backend/README.md`: mapeo de roles y
categorías entre tu esquema MySQL y el frontend, y cómo se reemplazó
el "tiempo real" de Supabase por *polling* (sondeo corto) para
mensajes y notificaciones.
