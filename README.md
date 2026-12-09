# Juana Love Macramé — tienda online + panel

Tienda para España (precios en euros) con panel de administración tipo Tiendanube.

- **Tienda:** `/` · **Panel:** `/admin`
- **Pagos:** PayPal (se confirma solo), Bizum, transferencia (IBAN) y efectivo al recoger.
- **Entrega:** envío dentro de España o recogida en persona.
- **Hosting gratis en Netlify:** la página, el panel, los datos y las fotos quedan en Netlify (Functions + Blobs). No hace falta otra base de datos.

## Publicar en Netlify (gratis)

1. Crear una cuenta en <https://app.netlify.com> entrando con GitHub.
2. **Add new site → Import an existing project → GitHub** y elegir el repo `paginace`.
   Netlify lee `netlify.toml` solo: no hay que tocar nada de la configuración de compilación.
3. Antes de publicar, en **Site configuration → Environment variables**, cargar:

   | Variable | Valor |
   |---|---|
   | `ADMIN_PASSWORD` | La contraseña del panel. **Obligatoria**: sin ella el panel no abre. Usar una larga. |
   | `PAYPAL_CLIENT_ID` | Client ID de PayPal (ver abajo). Opcional. |
   | `PAYPAL_SECRET` | Secret de PayPal. Opcional. |
   | `PAYPAL_ENV` | `sandbox` para pruebas, `live` para cobrar de verdad. |

4. **Deploy.** El link queda tipo `https://juanalove.netlify.app` (el nombre se cambia en *Site configuration → Change site name*).
5. Entrar a `/admin` con la contraseña y completar **Configuración**:
   - Datos de pago: teléfono de Bizum, IBAN y titular.
   - Envíos: costo, monto para envío gratis, dirección de recogida.
   - **Datos legales** (nombre, NIF/NIE, dirección). Los exige la ley española (LSSI) y salen en Aviso legal y Privacidad.
   - WhatsApp, email e Instagram.
6. Reemplazar los productos y las fotos de ejemplo por los reales.

Las variables de entorno se cambian después en Netlify, y para que se apliquen hay que volver a publicar: **Deploys → Trigger deploy**.

### PayPal

1. Entrar a <https://developer.paypal.com> con la cuenta PayPal **Business** de la tienda.
2. **Apps & Credentials** → crear una app.
3. Copiar *Client ID* y *Secret* a las variables de Netlify (nunca pegarlos en un chat ni en el código).
4. Probar primero con `PAYPAL_ENV=sandbox` y las credenciales de la pestaña *Sandbox*. Cuando funcione, cambiar a las de *Live* y `PAYPAL_ENV=live`.

Sin credenciales, PayPal no aparece en el checkout y los demás medios siguen funcionando.

## Cómo funciona

- `lib/core.js`: toda la lógica (productos, pedidos, stock, panel, PayPal). La usan las tres versiones.
- `netlify/functions/api.mjs`: versión Netlify (guarda en Netlify Blobs).
- `server.js`: versión para probar en la compu (`npm install && npm start` → <http://localhost:3000>, contraseña `juana2026` o la de `ADMIN_PASSWORD`). Guarda en `data/`.
- `demo/`: versión de muestra que corre todo en el navegador (`bash demo/build.sh` → `demo/site/`).
- `public/`: tienda (`index.html`, `store.js`, `store.css`) y panel (`admin/`).

Si dos compras llegan al mismo tiempo, cada guardado verifica la versión de los datos y se reintenta si chocan. Así no se vende dos veces la misma unidad.

## Límites del plan gratis

- Netlify Free tiene topes mensuales de uso. Una tienda chica no debería llegar, pero si se pasa, Netlify pausa el sitio hasta el mes siguiente.
- Las fotos se achican en el navegador antes de subirse (máx. 1600 px), para ocupar poco.
- Los datos viven en Netlify Blobs: para tener una copia, se pueden exportar las ventas desde el panel (Ventas → Exportar CSV).

## Pendiente fuera de la página

- Alta como autónoma en España (o la figura que corresponda) y cómo facturar: consultarlo con un gestor.
- Revisar los textos legales con alguien de confianza antes de vender.
- Usar fotos propias de las prendas.
