#!/bin/bash
# Genera la versión demo (sin servidor) a partir de public/. Uso: bash demo/build.sh
set -e
cd "$(dirname "$0")/.."
O=demo/site; rm -rf $O; mkdir -p $O/img
cp public/img/* $O/img/
cp lib/core.js demo/demo-adapter.js $O/
mkdir -p $O/fonts && cp public/fonts/* $O/fonts/
sed -i 's|url(/fonts/|url(|g' $O/fonts/fonts.css
BAR='<div style="background:#2B2019;color:#F4EEE5;font:12px DM Sans,Inter,sans-serif;text-align:center;padding:7px 10px">DEMO · los datos quedan solo en tu navegador · <a href="index.html" style="color:#E7DACA;text-decoration:underline">Tienda</a> · <a href="admin.html" style="color:#E7DACA;text-decoration:underline">Panel (contraseña: juana2026)</a> · <a href="#" onclick="resetDemo();return false" style="color:#E7DACA;text-decoration:underline">Reiniciar demo</a></div>'
# Tienda
sed -e 's|href="/store.css"|href="store.css"|; s|src="/store.js"|src="store.js"|; s|href="/img/|href="img/|g; s|href="/fonts/|href="fonts/|g' \
    -e 's|<title>Juana Love Macramé</title>|<title>Juana Love Macramé</title>\n<meta name="claude:search" content="Demo de tienda online de prendas de macramé tejidas a mano en colores tierra, con catálogo, carrito lateral y checkout. Incluye un panel de administración tipo Tiendanube para cargar productos y gestionar ventas.">|' \
    -e "s|<body>|<body>\n$BAR|" -e 's|<script src="store.js"></script>|<script src="core.js"></script>\n<script src="demo-adapter.js"></script>\n<script src="store.js"></script>|' public/index.html > $O/index.html
# La demo no manda datos a Google Tag Manager (queda solo la marca del contenedor para el panel)
python3 - <<PY
import re
p="$O/index.html"; s=open(p).read()
s=re.sub(r'<!-- Google Tag Manager.*?<!-- Fin Google Tag Manager -->', '<!-- GTM-M534VB82 (desactivado en la demo) -->', s, flags=re.S)
open(p,"w").write(s)
PY
sed -e "s|'/img/|'img/|g" public/store.js > $O/store.js
cp public/store.css $O/store.css
# Panel
sed -e 's|href="/admin/admin.css"|href="admin.css"|; s|src="/admin/admin.js"|src="core.js"></script><script src="demo-adapter.js"></script><script src="admin.js"|; s|href="/img/|href="img/|g; s|href="/" target|href="index.html" target|g; s|href="/fonts/|href="fonts/|g' \
    -e 's|<title>Administrador · Juana Love</title>|<title>Administrador · Juana Love</title>\n<meta name="claude:search" content="Panel de administración de una tienda de macramé, estilo Tiendanube: inicio con ventas, productos con fotos y talles, inventario, categorías, ventas, clientes y configuración de pagos y envíos.">|' \
    -e "s|<body>|<body>\n$BAR|" public/admin/index.html > $O/admin.html
sed -e "s|'/img/logo.png'|'img/logo.png'|g; s|href=\"/#/producto/|href=\"index.html#/producto/|g; s|max = 1600|max = 1000|; s|resizeImage(f, 2000)|resizeImage(f, 1400)|" public/admin/admin.js > $O/admin.js
sed -e 's|min-height: 100vh|min-height: calc(100vh - 30px)|g' public/admin/admin.css > $O/admin.css
python3 - <<PY
p="$O/index.html"; s=open(p).read()
btn='<a href="admin.html" style="position:fixed;left:16px;bottom:16px;z-index:80;background:#5B3A29;color:#fff;font:600 14px DM Sans,sans-serif;padding:12px 18px;border-radius:999px;box-shadow:0 6px 20px rgba(0,0,0,.25);text-decoration:none">Abrir panel de administración →</a>'
open(p,"w").write(s.replace("</body>", btn+"\n</body>"))
PY
echo ok
