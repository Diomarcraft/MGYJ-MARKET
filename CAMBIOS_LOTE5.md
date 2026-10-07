# Lote 5 — conexión a MySQL + páginas que se traban

## 1. "Se apaga la base de datos" al volver de Wompi (encontrado y arreglado)

Esta es la causa real, y tiene arreglo directo: cuando el navegador
pasa un rato en la página de Wompi, tu backend no recibe ninguna
petición durante ese tiempo. Muchos MySQL locales (XAMPP incluido)
cierran solas las conexiones que llevan un rato sin usarse
(`wait_timeout`). El *pool* de conexiones de Node no se enteraba de
que esa conexión ya estaba muerta, así que la primera petición al
volver (cargar productos, iniciar sesión) le tocaba a una conexión
muerta y fallaba — hasta que el pool se daba cuenta y la reemplazaba,
por eso "después de un rato" volvía a funcionar solo.

Arreglado en `backend/src/config/database.js`: activé `keep-alive` en
el pool, que manda una señal periódica para que esas conexiones nunca
lleguen a quedar inactivas tanto tiempo. Esto debería resolverlo del
todo — ya no debería pasar más.

(Para que quede claro: no es un bug de "no dejar iniciar sesión" por
seguridad ni por intentos fallidos — es justo esto, la conexión a la
base de datos quedándose muda un rato.)

## 2. "Se traba la página" al publicar/eliminar/pausar (encontrado y arreglado)

Encontré el mismo tipo de bug que ya habíamos corregido en
`EditarProducto.tsx`, esta vez en `MisProductos.tsx`: los botones
Eliminar y Pausar/Activar llamaban a la función que habla con el
servidor **sin esperar su respuesta**. Entonces la lista de productos
se refrescaba antes de que el cambio realmente hubiera terminado de
guardarse, dejando la pantalla con datos viejos — y como nada más
disparaba otro refresco, quedaba así hasta que recargabas la página a
mano. Ahora ambos botones esperan la respuesta real, muestran un
mensaje si algo falla, y se deshabilitan brevemente mientras procesan
(para que no se puedan tocar dos veces por accidente).

Esto, sumado al arreglo de la conexión a MySQL (punto 1), debería
eliminar casi todos los "se traba, toca actualizar" que estabas viendo.

## 3. Especificaciones técnicas que no aparecen (parcialmente resuelto — necesito que lo vuelvas a probar)

Ya arreglé el bug confirmado la vez pasada (`EditarProducto.tsx` no
esperaba la respuesta del servidor al guardar, así que un fallo quedaba
en silencio). Revisé de nuevo todo el camino de principio a fin —
el formulario, el contexto, el controlador, el modelo, y hasta el tipo
de columna en la base de datos (`prod_specifications` es `JSON`, sin
ningún límite raro) — y no until encontré otro bug concreto en el código
que explique que sigan sin guardarse.

Con el arreglo de este lote y del anterior, si el guardado llega a
fallar ahora **sí te va a aparecer un mensaje de error en pantalla**
(ya no falla en silencio). Por favor, prueba de nuevo así:

1. Abre el producto del balón, dale Editar.
2. En "Especificaciones técnicas", llena **las dos casillas** de una
   fila (Característica, ej. "Color" — Y Valor, ej. "Blanco/Azul";
   si dejas una vacía, esa fila no se guarda a propósito).
3. Dale "Guardar Cambios".
4. Si aparece un mensaje de error rojo, **mándame el texto exacto** —
   con eso ya tengo un error real que perseguir en vez de adivinar.
   Si NO aparece ningún error pero igual no se guardan, dímelo también
   y seguimos investigando con esa pista.

## Archivos modificados
- `backend/src/config/database.js` (keep-alive del pool de MySQL).
- `figma_frontend/src/app/components/MisProductos.tsx` (esperar
  eliminar/pausar, mostrar errores, deshabilitar botón mientras procesa).
