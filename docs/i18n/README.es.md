<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="../images/logo-dark.svg"><img src="../images/logo-light.svg" width="112" alt="WideSnap"></picture>
</p>

<h1 align="center">WideSnap</h1>

<p align="center">
  <b>Capturas de página completa, anotaciones y grabación de pestañas, en Chrome.</b><br>
  No se sube nada. Cada captura se queda en tu navegador.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea"><img src="https://img.shields.io/badge/A%C3%B1adir%20a%20Chrome-F97316?style=for-the-badge&amp;logo=googlechrome&amp;logoColor=white" height="36" alt="Añadir a Chrome"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea"><img src="https://img.shields.io/chrome-web-store/v/onicbgkgciahihhpfajilabieiemfnea?label=Chrome%20Web%20Store" alt="Chrome Web Store"></a>
  <a href="https://github.com/aliyilmazco/widesnap/actions/workflows/ci.yml"><img src="https://github.com/aliyilmazco/widesnap/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Chrome-130%2B-4285F4" alt="Chrome 130+">
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT"></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <b>Español</b> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.fr.md">Français</a> ·
  <a href="README.pt-BR.md">Português</a>
</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="../images/hero-dark.png"><img src="../images/hero-light.png" width="840" alt="Una página web larga capturada de arriba abajo, junto al editor de WideSnap, donde aparece marcada con números, una flecha, un resaltado y un teléfono desenfocado"></picture>
</p>

<p align="center">
  <a href="#características">Características</a> ·
  <a href="#instalación">Instalación</a> ·
  <a href="#atajos">Atajos</a> ·
  <a href="#privacidad">Privacidad</a> ·
  <a href="#límites">Límites</a> ·
  <a href="#documentación">Documentación</a>
</p>

Con un clic, WideSnap recorre la página, la une en una sola imagen y la abre en un editor. Anótala, ponle un marco y expórtala como PNG, JPG, WebP o PDF. Desde la misma ventana puedes grabar una pestaña en vídeo y recortar el resultado.

<table>
  <tr>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/popup-dark.png"><img src="../images/popup-light.png" width="420" alt="Captura la página completa, el área visible o un vídeo"></picture><br><sub><b>Captura</b> la página completa, el área visible o un vídeo</sub></td>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/full-page-dark.png"><img src="../images/full-page-light.png" width="420" alt="Une una página larga en una sola imagen"></picture><br><sub><b>Une</b> una página larga en una sola imagen</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/export-dark.png"><img src="../images/export-light.png" width="420" alt="Enmarca el resultado y expórtalo en cuatro formatos"></picture><br><sub><b>Enmarca</b> el resultado y expórtalo en cuatro formatos</sub></td>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/video-dark.png"><img src="../images/video-light.png" width="420" alt="Recorta una grabación y guárdala como WebM o GIF"></picture><br><sub><b>Recorta</b> una grabación y guárdala como WebM o GIF</sub></td>
  </tr>
</table>

## Características

- **Página completa unida:** recorre páginas largas y áreas con desplazamiento propio, y evita que se repitan las barras fijas
- **Área visible y región:** captura lo que ves en pantalla o una zona que seleccionas con el ratón o el teclado
- **Captura con retraso:** una cuenta atrás te da tiempo para preparar la página
- **14 herramientas de edición:** seleccionar, recortar, dibujar, flecha, rectángulo, elipse, texto, resaltado, desenfoque, foco, lupa, sello, etiqueta numérica y medición
- **Desenfoque para datos privados:** desenfoque suave o pixelado, integrado en el archivo exportado
- **Marcos de exportación:** Sin marco, Tarjeta social, Hoja de revisión y Foco, con margen ajustable
- **Grabación de pestañas:** la pestaña activa o una zona seleccionada en 480p, 720p o 1080p, con audio opcional
- **Editor de vídeo:** recorta, repite en bucle y cambia la velocidad; guarda como WebM o como GIF de hasta 15 segundos
- **Borradores e historial:** las anotaciones se guardan mientras trabajas y las capturas recientes se reabren desde la ventana emergente
- **Claro, oscuro y seis idiomas:** sigue el tema del sistema y el idioma de Chrome

## Instalación

Instala WideSnap desde **[Chrome Web Store](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**. Necesita Chrome 130 o posterior, o un navegador basado en Chromium con las mismas API de extensiones.

<details>
<summary><b>Compilar desde el código fuente</b></summary>

<br>

Necesitas Node.js `24.18.0` y npm `11.11.1`.

```bash
git clone https://github.com/aliyilmazco/widesnap.git
cd widesnap
npm ci
npm run build
```

Después abre `chrome://extensions`, activa el **Modo de desarrollador**, haz clic en **Cargar descomprimida** y elige la carpeta `dist`. Las pruebas, las comprobaciones y la estructura del proyecto están en la [guía de desarrollo](../development.md) (en inglés).

</details>

## Atajos

| Acción | Windows, Linux, ChromeOS | macOS |
| --- | --- | --- |
| Capturar la página completa | `Ctrl+Shift+S` | `⌘⇧S` |
| Capturar el área visible | `Ctrl+Shift+V` | `⌘⇧V` |
| Capturar una región | `Ctrl+Shift+E` | `⌘⇧E` |
| Pausar o reanudar una grabación | `Ctrl+Shift+P` | `⌘⇧P` |

La captura de región solo se inicia con su atajo. Puedes cambiar las teclas, o añadir una para detener la grabación, en `chrome://extensions/shortcuts`.

## Privacidad

- Las capturas, los borradores, el historial y las grabaciones se guardan en tu navegador. No hay servidor de WideSnap ni analíticas, y la extensión no hace peticiones de red.
- WideSnap solo puede leer una página después de que inicies una captura. Nunca pide acceso a todos los sitios.
- Las grabaciones se conservan 24 horas y luego se limpian, salvo que las borres antes.
- Las preferencias pueden sincronizarse entre tus dispositivos con la sincronización de Chrome.

El texto completo está en la [política de privacidad](../../PRIVACY.md) (en inglés).

<details>
<summary><b>Para qué sirve cada permiso</b></summary>

<br>

| Permiso | Uso |
| --- | --- |
| `activeTab` | leer la pestaña actual cuando haces clic o usas un atajo |
| `downloads` | guardar los archivos que exportas |
| `storage` | guardar ajustes, borradores e historial |
| `scripting` | añadir a la página el asistente de captura cuando hace falta |
| `unlimitedStorage` | guardar capturas grandes e historial |
| `tabCapture`, `offscreen` (opcional) | grabar una pestaña; Chrome te pregunta la primera vez |

</details>

## Límites

- En las páginas propias de Chrome y en las de extensiones solo funciona la captura del área visible.
- Las páginas muy dinámicas, las listas virtualizadas y el contenido incrustado de otros sitios pueden unirse de forma imperfecta.
- WideSnap no funciona en ventanas de incógnito, así que nada de ellas puede acabar en tu historial.

## Documentación

Las guías están en inglés.

| Guía | Contenido |
| --- | --- |
| [Desarrollo](../development.md) | preparación, pruebas, estructura y cómo añadir un idioma |
| [Arquitectura](../architecture.md) | cómo funcionan la captura, la unión, el almacenamiento y la grabación |
| [Contribuir](../../CONTRIBUTING.md) | cómo proponer un cambio |
| [Política de privacidad](../../PRIVACY.md) | qué se guarda, dónde y durante cuánto tiempo |
| [Seguridad](../../SECURITY.md) | cómo informar de una vulnerabilidad en privado |
| [Soporte](../../SUPPORT.md) | dónde preguntar |
| [Registro de cambios](../../CHANGELOG.md) | qué cambió en cada versión |

## Licencia

[MIT](../../LICENSE). Los avisos de los paquetes incluidos están en [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
