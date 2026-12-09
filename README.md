# Juana Love Macramé — Tienda online + Panel

Tienda online propia con un panel de administración del estilo de Tiendanube.

- **Tienda (clientas):** `https://tu-dominio/`
- **Panel (administración):** `https://tu-dominio/admin`

## Qué incluye

**Tienda**
- Inicio con banner, nuevos ingresos, categorías destacadas y footer con la marca
- Catálogo con filtros por categoría, búsqueda, orden por precio y sección Sale automática
- Ficha de producto: galería, talles con stock, precio tachado, precio con descuento por transferencia, botón de WhatsApp
- Carrito lateral (bolsa) con aviso de cuánto falta para el envío gratis
- Checkout: datos, envío a domicilio o retiro, pago por transferencia / Mercado Pago / efectivo
- Pantalla de gracias con alias/CBU para copiar y botón para mandar el comprobante por WhatsApp

**Panel**
- Inicio: ventas del día y del mes, pagos por confirmar, pedidos por enviar, gráfico de 7 días, stock bajo
- Productos: lista con buscador y filtros, visible/oculto con un clic, carga con fotos (arrastrar para ordenar), precio, precio anterior, talles con stock, categoría, destacado
- Inventario: editar el stock de todo en una sola pantalla
- Categorías: crear, renombrar, borrar
- Ventas: pestañas (abiertas, pago pendiente, por enviar, archivadas, canceladas), detalle con botones "Marcar pago recibido", "Empaquetado", "Enviado", "Entregado", mensajes de WhatsApp ya armados para la clienta, notas internas, exportar a Excel (CSV)
- Al cancelar una venta el stock vuelve solo
- Clientes: se generan con cada compra (cantidad de compras y total gastado)
- Configuración: alias/CBU, % de descuento por transferencia, link de Mercado Pago, costo de envío, envío gratis desde, textos de la tienda, WhatsApp, Instagram

## Probarlo en la compu

Necesita Node.js 22.5 o superior.

```bash
npm install
npm start
```

Abrir http://localhost:3000 (tienda) y http://localhost:3000/admin (panel).
Contraseña de prueba del panel: `juana2026`. **Cambiarla antes de publicar** (ver abajo).

## Publicarlo en internet (Render, Railway o similar)

1. Crear el servicio web desde este repositorio.
2. Comando de build: `npm install`. Comando de inicio: `npm start`.
3. Variables de entorno:
   - `ADMIN_PASSWORD` = una contraseña segura para el panel
   - `DATA_DIR` = la carpeta de un **disco persistente** (ej. `/var/data`). Ahí quedan la base de datos y las fotos. Sin disco persistente, se borran en cada reinicio.
4. Conectar el dominio (ej. juanalove.com.ar).

## Antes de abrir la tienda

1. Entrar al panel → Configuración y cargar el alias, CBU, titular, WhatsApp e Instagram reales.
2. Borrar o editar los 3 productos de ejemplo y cargar los propios con fotos propias.
3. Revisar el costo de envío y el monto de envío gratis.
