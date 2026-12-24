# WideSnap

[English](README.md) · [Türkçe](README.tr.md) · **Español** · [Deutsch](README.de.md) · [Français](README.fr.md) · [Português](README.pt_BR.md)

Extensión de Chrome de código abierto para capturar capturas de página entera, anotarlas en un editor integrado y exportar recursos pulidos para documentación, revisiones e informes de errores.

**[Instala WideSnap desde Chrome Web Store](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**

## Características

- Captura de página entera con flujo de desplazamiento y unión
- Conservación completa de barras de navegación fijas y adhesivas que cambian con el desplazamiento en capturas de página entera
- Captura del área visible desde el popup y de región mediante atajo, con selección por puntero o teclado dentro de la superposición
- Captura retardada con temporizador de cuenta regresiva
- Grabación de la pestaña activa o de un área seleccionada en WebM a 480p, 720p o 1080p desde dos acciones compactas del popup, con calidad y audio de pestaña en Ajustes y controles `REC` en vivo; al detenerse, abre directamente un editor local a pantalla completa con recorte, avance por pasos, bucle, velocidad, audio, volumen, restablecimiento, descarga/eliminación del original, WebM editado y GIF de hasta 15 segundos, miniaturas recientes y temas claro/oscuro que siguen al navegador en las páginas de edición y resultados conservados
- Editor de anotaciones integrado con 14 herramientas: selección, recorte, dibujo a mano alzada, flechas, rectángulos, elipses, texto con fuentes y fondos, resaltado, desenfoque, foco de atención, lupa de aumento, sellos, etiquetas numeradas y medición
- Los modos Desenfoque suave y Pixelado mantienen alineadas las selecciones trazadas en cualquier dirección o rotadas; el desenfoque usa una base opaca de ocultación y los bordes exclusivos del editor no se exportan
- Editor centrado en el lienzo con una paleta agrupada de 264 px en escritorio, Ajustes rápidos sin desbordamientos y una interfaz Product Craft coherente en el popup y las superficies de captura y vídeo
- Controles y contornos de selección que se reducen con el lienzo por debajo del 40 % de zoom y conservan un área de arrastre de 10 px
- Guardado automático y reanudación de borradores para las capturas recientes
- Varios formatos de exportación: PNG, JPG, WebP y PDF
- Protecciones de captura y exportación de cierre seguro: la preparación de página entera se confirma antes de unir, las descargas interrumpidas o no verificadas se notifican, los ajustes sincronizados no válidos vuelven a valores seguros y los vídeos locales dañados se rechazan
- Preajustes de presentación de exportación para diseños simple, estudio, papel y foco
- Historial local, ajustes locales y atajos de teclado
- Interfaz localizada en 6 idiomas, incluidos los avisos de páginas restringidas, captura alternativa y recuperación de vídeo, seleccionada automáticamente según el idioma del navegador

## Tecnologías

- React 19
- TypeScript
- Vite
- CRXJS
- Konva / React Konva
- Vitest
- Playwright

## Primeros pasos

### Requisitos previos

- Node.js `24.18.0`
- npm `11.11.1`
- Google Chrome 130 o posterior, u otro navegador compatible basado en Chromium que implemente las API de extensiones de Chrome 130

### Instalación

```bash
npm ci
```

### Ejecutar pruebas

```bash
npm test
npx playwright install chromium
npm run test:e2e
```

La suite de Playwright recompila la extensión de producción antes de cargarla en su Chromium incluido, por lo que `npm run test:e2e` siempre prueba el artefacto `dist` actual.

Las pruebas E2E de captura usan una copia desechable de la extensión con permiso temporal de host porque la automatización no puede obtener una concesión `activeTab` real desde la barra de herramientas o los comandos. Las pruebas E2E del ciclo de vida de vídeo preparan registros sintéticos de `chrome.storage.session` e IndexedDB, por lo que no demuestran el aviso de permiso opcional, la captura real con `tabCapture`/MediaRecorder, el audio de la pestaña ni el recorte del área seleccionada. Estas rutas de producción, la captura `activeTab` desde la barra de Chrome/los comandos y el atajo de región solo por teclado aún deben verificarse manualmente en Chrome de marca.

### Compilar

```bash
npm run build
```

### Validar todo

```bash
npm run release:check
```

Para una iteración local rápida, `npm run check` ejecuta las pruebas unitarias y la compilación de producción. Usa `npm run release:check` antes de pull requests, etiquetas y subidas a Chrome Web Store porque también verifica el toolchain exacto, los metadatos de publicación, la seguridad de los workflows, las pruebas de tooling, los avisos de terceros, los recursos de la tienda, el linting y los tipos de fuente/tooling, la cobertura, el endurecimiento de artefactos, las comprobaciones de humo, las pruebas E2E y la auditoría de dependencias.

### Cargar la extensión en Chrome

1. Ejecuta `npm run build`.
2. Abre `chrome://extensions`.
3. Activa el `Modo de desarrollador`.
4. Haz clic en `Cargar descomprimida`.
5. Selecciona el directorio `dist`.

## Desarrollo

```bash
npm run check
```

La extensión se compila desde el código fuente y se carga en Chrome desde la carpeta `dist` generada.

## Estructura del proyecto

- [`src/background`](src/background): orquestación de captura y unión
- [`src/content`](src/content): inspección de la página, selección de destino de desplazamiento y selección de región
- [`src/editor`](src/editor): editor de anotaciones, lienzo y flujos de exportación
- [`src/popup`](src/popup): interfaz del popup y punto de entrada de atajos
- [`src/shared`](src/shared): tipos compartidos, almacenamiento, historial y mensajería
- [`src/test`](src/test): cobertura de Vitest para utilidades y comportamiento
- [`e2e`](e2e): comprobaciones de Playwright sobre la extensión compilada

## Arquitectura y buenas prácticas

- **Concurrencia Manifest V3 con Web Locks:** Utiliza la API Web Locks (`navigator.locks`) con una cola en memoria de respaldo en [`src/shared/storageLock.ts`](src/shared/storageLock.ts) para evitar condiciones de carrera entre el service worker, el popup y el editor del lienzo.
- **Resiliencia del ciclo de vida del Service Worker:** La coordinación de captura en segundo plano mantiene diarios de sesión y asignación de secuencias duraderas, permitiendo una restauración de estado limpia (rehydration) si Chromium suspende workers inactivos.
- **Seguridad del Content Script:** La selección de región y los atajos de teclado filtran eventos DOM no confiables mediante comprobaciones `isTrusted`, evitando que scripts de la página simulen acciones del usuario.
- **Unión inteligente (Stitching) y gestión de elementos fijos:** La captura de página completa detecta contenedores de desplazamiento interno (`overflow: auto/scroll`) además del scroll de la página; oculta temporalmente elementos fijos o adhesivos para evitar duplicados y los restaura sin problemas.
- **Aislamiento multimedia con documentos Offscreen:** La grabación de pestañas y el procesamiento de audio operan estrictamente dentro de un ciclo de vida de documento offscreen aislado conforme a MV3.
- **Recolección automática de almacenamiento:** Las sesiones de captura temporales, los borradores obsoletos y los búferes de vídeo de más de 24 horas se purgan automáticamente en el mantenimiento de inicio del service worker.

## Localización

La interfaz está totalmente traducida a 6 idiomas y sigue automáticamente el idioma de Chrome del usuario, con reserva a inglés:

| Idioma | Configuración regional |
| --- | --- |
| English (predeterminado) | `en` |
| Türkçe | `tr` |
| Español | `es` |
| Deutsch | `de` |
| Français | `fr` |
| Português (Brasil) | `pt_BR` |

Las traducciones se encuentran en [`public/_locales/<locale>/messages.json`](public/_locales) y usan el formato de mensajes estándar `chrome.i18n`. Para añadir un idioma, copia [`public/_locales/en/messages.json`](public/_locales/en/messages.json) en una nueva carpeta de configuración regional y traduce cada valor `message`, manteniendo intactos los marcadores `$PLACEHOLDER$`. La prueba de paridad en [`src/test/i18nKeys.test.ts`](src/test/i18nKeys.test.ts) verifica automáticamente que cada configuración regional coincide con las claves en inglés, por lo que una nueva traducción se valida en cuanto se añade.

## Privacidad

- Las capturas, el historial y los borradores del editor se almacenan en el almacenamiento local de la extensión de Chrome.
- La coordinación de capturas de pantalla activa —pestaña/ventana originales, URL/título de la página, token del documento y estado actual— usa diarios inmutables ordenados por generación en `chrome.storage.session`. Permanece local en el navegador y nunca se sincroniza. Cuando supera los cinco minutos queda obsoleta. Tras completarse o limpiarse por obsolescencia, las instantáneas con contenido y los eventos terminales superados se eliminan de forma oportunista y acotada; solo las pequeñas marcas más recientes de frontera y propietario exacto necesarias para rechazar escrituras retrasadas permanecen hasta que Chrome borra el almacenamiento de sesión.
- La coordinación de vídeo activa y los avisos de captura de corta duración usan el mismo patrón de diario de sesión solo local. La coordinación de vídeo queda inactiva al terminar, fallar o cancelarse; los avisos se retiran al consumirse, ser sustituidos o superar los diez minutos. Las instantáneas retiradas y los eventos terminales superados se compactan, y durante la sesión del navegador solo se conservan las marcas mínimas de frontera/cierre necesarias para rechazar escrituras retrasadas. El valor local heredado `captureFeedback` se usa únicamente para migración y se elimina de forma oportunista y acotada después de guardar una frontera duradera.
- Un asignador de secuencia independiente en IndexedDB local conserva solo los metadatos internos de su generador autoincremental para ordenar los propietarios de los diarios de capturas, vídeo, área seleccionada y avisos entre contextos y reinicios del service worker. Todas las filas temporales de asignación se eliminan en la misma transacción; el asignador no contiene contenido de captura, página, multimedia ni sesión.
- Los borradores de recuperación solo de captura que no están vinculados al historial pasan a ser aptos para limpieza cuando superan las 24 horas y se eliminan durante el siguiente mantenimiento al iniciar el service worker.
- Las grabaciones de vídeo originales pasan a ser aptas para limpieza local después de 24 horas y se eliminan al iniciar de nuevo el service worker o al acceder al resultado. El popup enumera los resultados conservados para reabrirlos directamente en el editor de vídeo. Al descargar el original, WideSnap permite eliminar la copia local de inmediato o conservarla hasta esa limpieza; las descargas interrumpidas o no verificadas mantienen el original. Descargar un WebM editado o GIF también conserva el original; ninguno se sube a WideSnap.
- Las preferencias y los ajustes de las herramientas del editor usan el almacenamiento de la extensión de Chrome y pueden sincronizarse a través del perfil de Chrome del usuario cuando Chrome Sync está activado.
- La extensión no incluye un servicio de backend.
- Los datos de la extensión se usan solo para captura, anotación, exportación, historial local, recuperación de borradores y ajustes; el uso de información recibida de las APIs de Google cumple la Política de Datos de Usuario de Chrome Web Store, incluidos los requisitos de Uso Limitado.
- El script de contenido de inspección de la página se inyecta bajo demanda durante los flujos de captura en lugar de registrarse previamente para ejecutarse automáticamente durante la navegación normal.
- La extensión no solicita permisos de host `<all_urls>` persistentes para la navegación normal.
- La extensión no puede activarse en modo Incógnito, lo que evita que capturas y metadatos entren en el almacenamiento compartido con la navegación normal.
- Consulta [`PRIVACY.md`](PRIVACY.md) para conocer la política de privacidad completa.
- Revisa los permisos en [`manifest.json`](manifest.json) antes de publicar o bifurcar.

## Permisos

- `activeTab`: acceso temporal para capturar la pestaña actual tras un clic explícito o un comando de teclado
- `downloads`: guardar los archivos exportados
- `storage`: conservar los ajustes y el historial local, y mantener coordinación de captura local y de corta duración
- `scripting`: inyectar el ayudante de captura empaquetado solo cuando se necesita inspección de la página o selección de región
- `unlimitedStorage`: reducir la presión de almacenamiento para capturas grandes y el historial local
- `offscreen` y `tabCapture` opcionales: graban solo la pestaña activa elegida por el usuario, o un área seleccionada de ella, después de la explicación y el permiso en tiempo de ejecución. Al terminar se liberan el grabador y los recursos multimedia; el documento offscreen sin contenido multimedia puede quedar listo para reutilizarse de forma segura hasta que Chrome lo descarte

## Limitaciones

- Las páginas controladas por el navegador, como las URL internas de Chrome y las páginas de extensiones, solo admiten la captura de área visible; la captura de página entera y de región está bloqueada por las API de Chromium.
- Algunos sitios muy dinámicos, diseños virtualizados o incrustaciones de origen cruzado pueden necesitar aún correcciones para casos límite.
- La calidad de la captura de página entera depende de lo que Chromium permita acceder a los scripts de contenido y a las API de captura.

## Código abierto

- Licencia: [`MIT`](LICENSE)
- Guía de contribución: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Política de seguridad: [`SECURITY.md`](SECURITY.md)
- Política de privacidad: [`PRIVACY.md`](PRIVACY.md)
- Código de conducta: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- Guía de soporte: [`SUPPORT.md`](SUPPORT.md)
- Registro de cambios: [`CHANGELOG.md`](CHANGELOG.md)
- Guía de publicación: [`PUBLISHING.md`](PUBLISHING.md)
- Avisos de terceros: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)

## Ideas para la hoja de ruta

- Automatización de publicación más robusta para el empaquetado de Chrome Web Store
- Cobertura de navegador E2E más amplia para los flujos de página completa y región
- Mejor gestión de páginas restringidas y superficies no compatibles
- Preajustes de exportación adicionales y herramientas de editor orientadas a la colaboración

## Licencia

Distribuido bajo la Licencia MIT. Consulta [`LICENSE`](LICENSE).
