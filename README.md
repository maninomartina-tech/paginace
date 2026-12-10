# Juana Love Macramé — tienda online + panel

Tienda con dos regiones y panel de administración tipo Tiendanube.

- **Tienda:** `/` · **Panel:** `/admin`
- **Al entrar, la clienta elige Argentina o Europa.** Cada región tiene sus propios precios, stock, medios de pago, envíos y textos legales. Links directos: `/?r=ar` y `/?r=eu`.
- **Argentina (pesos):** Mercado Pago (con link de pago), transferencia (alias/CBU) y efectivo al retirar. Envíos a todo el país. Botón de arrepentimiento.
- **Europa (euros):** PayPal (se confirma solo), Bizum, transferencia (IBAN) y efectivo al recoger. Envíos en España.
- Las regiones se activan o desactivan en Configuración → General. Con una sola activa, la tienda no pregunta.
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
5. Entrar a `/admin` con la contraseña y completar **Configuración** (pestañas General, Europa y Argentina):
   - Europa: teléfono de Bizum, IBAN, envíos, WhatsApp y **datos legales** (nombre, NIF/NIE, dirección; los exige la LSSI).
   - Argentina: link de pago de Mercado Pago, alias/CBU, envíos, WhatsApp y **datos del vendedor** (nombre, CUIT, domicilio; los pide la Ley 24.240).
6. Reemplazar los productos y las fotos de ejemplo por los reales. Cada producto lleva un precio por región (vacío = no se vende en esa región) y stock separado por región.

Las variables de entorno se cambian después en Netlify, y para que se apliquen hay que volver a publicar: **Deploys → Trigger deploy**.

### PayPal

1. Entrar a <https://developer.paypal.com> con la cuenta PayPal **Business** de la tienda.
2. **Apps & Credentials** → crear una app.
3. Copiar *Client ID* y *Secret* a las variables de Netlify (nunca pegarlos en un chat ni en el código).
4. Probar primero con `PAYPAL_ENV=sandbox` y las credenciales de la pestaña *Sandbox*. Cuando funcione, cambiar a las de *Live* y `PAYPAL_ENV=live`.

Sin credenciales, PayPal no aparece en el checkout y los demás medios siguen funcionando.

### Mails automáticos (Resend, gratis hasta 3.000 por mes)
La clienta recibe un mail al comprar (detalle + cómo pagar, con alias/CBU o IBAN), otro cuando se confirma el pago (con los códigos de las gift cards) y otro cuando el pedido se marca como enviado. A la tienda le llega un aviso de cada venta nueva al email de Configuración.
1. Crear una cuenta en resend.com.
2. **Domains → Add domain →** `juanalovemacrame.com`. Resend muestra unos registros DNS (TXT/MX): cargarlos en Cloudflare → DNS → Registros, con la nube gris (Solo DNS). Esperar a que el dominio quede "Verified".
3. **API Keys → Create API key** (permiso "Sending access").
4. En Netlify → Environment variables: `RESEND_API_KEY` = la clave. Opcional: `MAIL_FROM` = `Juana Love Macramé <pedidos@juanalovemacrame.com>` (es el valor por defecto).
5. Volver a publicar (Deploys → Trigger deploy). En el panel → Configuración → "Mails automáticos" tiene que decir "Activados".

### Mercado Pago (cobro directo, se confirma solo)
1. Entrar a mercadopago.com.ar/developers con la cuenta de Mercado Pago **donde querés recibir la plata** → **Tus integraciones → Crear aplicación** (tipo: pagos online, Checkout Pro).
2. En la aplicación → **Credenciales de producción** → copiar el **Access Token** (empieza con `APP_USR-`). No compartirlo con nadie.
3. En Netlify → Environment variables: `MP_ACCESS_TOKEN` = ese Access Token. Volver a publicar.
4. En el panel → Configuración → Argentina, dejar activado "Mercado Pago": tiene que decir "Conectado".
5. Probar con una compra real de bajo monto y devolverla desde Mercado Pago.

La tienda le avisa a Mercado Pago a qué dirección mandar la confirmación (`/api/mp/webhook`), así que no hace falta configurar nada más. Si el sitio se abre desde varias direcciones, conviene fijar `SITE_URL` = `https://juanalovemacrame.com`.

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
