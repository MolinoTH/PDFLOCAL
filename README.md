# PDF Local

Alternativa a iLovePDF que funciona sin internet. Los archivos no salen de tu equipo: todo se procesa en el navegador y la página tiene bloqueadas las conexiones de red (`connect-src 'none'`).

## Cómo abrirla

Si la descargas de GitHub: **Code → Download ZIP** y descomprime toda la carpeta.

Doble clic en `index.html`. Se abre en Chrome o Edge. No hace falta instalar nada ni tener internet.

Si quieres tenerla a mano, crea un acceso directo a `index.html` en el escritorio o márcala como favorito en el navegador.

## Herramientas

| Herramienta | Qué hace |
|---|---|
| Unir PDF | Combina varios PDF en el orden que elijas (arrastrando) |
| Organizar páginas | Mueve, gira, duplica y elimina páginas; también mezcla páginas de varios PDF |
| Dividir PDF | Por rangos (`1-3, 4-8`), cada N páginas o una página por archivo (ZIP) |
| Extraer páginas | Selecciona páginas con clic o escribiendo rangos; en un PDF o en PDF separados |
| Eliminar páginas | Quita las páginas seleccionadas |
| Rotar PDF | Gira todas las páginas de uno o varios PDF |
| Comprimir PDF | Sin pérdida (conserva texto) o convirtiendo las páginas a imagen (baja/recomendada/alta) |
| PDF a JPG / PNG | Cada página a imagen, 72 a 300 ppp |
| Imagen a PDF | JPG, PNG o WEBP a PDF; tamaño de página, orientación y margen |
| Numerar páginas | Posición, formato ("Página 1 de 10"), número inicial y omitir portada |
| Marca de agua | Texto, tamaño, color, opacidad, ángulo y páginas |
| Desbloquear PDF | Quita la contraseña de apertura (hay que conocerla: sirve la de usuario o la de propietario) y las restricciones de impresión, copia y edición. Soporta RC4 de 40/128 bits, AES-128 y AES-256 |

Atajos en Organizar: clic para seleccionar, Mayús + clic para un rango y Supr para eliminar.

## Limitaciones

- Las demás herramientas no abren PDF con contraseña: primero pásalos por “Desbloquear PDF”.
- Desbloquear no adivina contraseñas olvidadas, y no abre PDF protegidos con certificado digital (en lugar de contraseña).
- La compresión fuerte convierte cada página en imagen, así que el texto deja de ser seleccionable. Funciona mejor con documentos escaneados.
- No tiene OCR, firma, conversión a Word ni edición de texto.

El descifrado está en `desbloquear.js`, escrito para esta app: MD5 y RC4 en JavaScript, y AES y SHA-2 con la Web Crypto del navegador.

## Librerías (incluidas en `lib/`, todas de código abierto)

- [pdf-lib](https://github.com/Hopding/pdf-lib) 1.17.1 (MIT): crea y modifica PDF
- [PDF.js](https://github.com/mozilla/pdf.js) 3.11.174 (Apache 2.0): muestra las páginas
- [JSZip](https://github.com/Stuk/jszip) 3.10.1 (MIT/GPLv3): empaqueta varios archivos en ZIP

Las licencias de estas librerías están en `lib/licencias/`.
