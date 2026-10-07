# Registro de usuarios — cambios aplicados

## Qué pedías
Rehacer el formulario de registro (el mismo layout que tu maqueta:
Datos personales, Acceso al sistema, Roles) pero:
- con los roles reales de MGYJ MARKET (Comprador / Vendedor) en vez de
  los roles genéricos,
- usando los componentes propios del proyecto (Input, Select, Checkbox,
  Button, Badge de `figma_frontend/src/app/components/ui`),
- agregando nombre y RUT de empresa cuando el rol es Vendedor y marca
  "Soy una empresa",
- con los colores de la marca (`#1a2e5a` azul marino y `#2d7a3a` verde,
  tomados del logo y de los botones que ya usan Admin/Carrito/Catálogo).

## Archivos nuevos
- `figma_frontend/src/app/components/RegistroUsuario.tsx` — el
  formulario completo, reemplaza el bloque de registro que estaba
  embebido dentro de `App.tsx`.

## Archivos modificados
**Frontend**
- `App.tsx`: la vista de registro ahora renderiza `<RegistroUsuario />`;
  se quitó todo el estado y el `handleRegisterSubmit` que ya no se usan.
- `context/UserContext.tsx`: `register()` ahora envía los campos
  nuevos (documento, sexo, género, usuario) y devuelve
  `{ ok, error, fields }` para poder marcar el campo exacto que falló
  (correo repetido, usuario repetido, documento repetido, etc.), en
  vez de solo `true/false`.
- `lib/api.ts`: `ApiError` ahora trae `fields` (los errores por campo
  que manda el backend).

**Backend**
- `models/catalog.model.js` + `controllers/catalog.controller.js` +
  `routes/catalog.routes.js` (nuevos): exponen
  `GET /api/catalogs` con tipos de documento, sexos y géneros —el
  formulario los pide al cargar, igual que hacía tu proyecto de
  "registro-usuarios".
- `app.js`: registra la ruta `/api/catalogs`.
- `validators/user.validator.js`: valida todos los campos nuevos
  (documento, usuario, sexo) y las reglas de empresa (nombre y RUT
  obligatorios si es vendedor + empresa). Devuelve un mensaje y un
  mapa `fields` por campo.
- `models/user.model.js`: `createUserTx` ahora también guarda el tipo
  y número de documento, sexo y género; se agregó `documentExists`.
- `models/auth.model.js`: el login acepta correo **o** nombre de
  usuario; se agregó `usernameExists` para el chequeo de duplicados.
- `controllers/auth.controller.js`: `register` valida por campo,
  revisa duplicados (correo, usuario, documento) devolviendo 409 con
  el campo exacto, y guarda todos los datos nuevos.

## Nada de esquema nuevo
No hace falta correr ninguna migración: las columnas de documento,
sexo y género (`user_document_number`, `user_sexe_id`, `user_gend_id`,
`users_document_types`) y las de empresa (`user_is_company`,
`user_company_name`, `user_company_rut`) ya existían en tu
`01_schema_original.sql` / `02_extend_schema.sql`. Solo se empezaron a
usar desde el registro.

## Para probarlo
```bash
cd backend && npm install && npm run dev
cd figma_frontend && npm install && npm run dev
```
Abre el front, ve a "Registrarse": vas a ver Datos personales (con
tipo/número de documento, sexo y género cargados desde tu MySQL),
Acceso al sistema (usuario + contraseña) y Roles (Comprador/Vendedor
con las tarjetas de la app); si eliges Vendedor y marcas "Soy una
empresa" aparecen Nombre de la empresa y RUT.
