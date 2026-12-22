# Plan de Pruebas y Validación Acumulativo (`TEST_PLAN.md`)

Este documento recoge **todas las pruebas de validación y regresión** que deben ejecutarse ante cualquier cambio, corrección o nueva funcionalidad en **CarAudio Fixer**.

> **Regla obligatoria de mantenimiento**: Este documento es **acumulativo por versiones**. Al lanzar una versión nueva, nunca se deben borrar las pruebas de versiones anteriores; se debe ejecutar la regresión completa desde `v1.0.0` y añadir una nueva sección con las pruebas de la nueva versión.

---

## Checklist Previo a Cualquier Entrega

- [ ] Todos los ficheros estáticos obligatorios existen en la raíz (`index.html`, `404.html`, `.nojekyll`, `manifest.webmanifest`, `sw.js`, `README.md`, `TEST_PLAN.md`, `.github/workflows/deploy.yml`).
- [ ] Ninguna acción de análisis, reparación o descarga realiza peticiones `POST`/`PUT` a servidores externos (100% Client-Side).
- [ ] No aparecen errores en la consola del navegador (`DevTools -> Console`) durante la carga inicial ni durante la conversión.
- [ ] Todas las pruebas de regresión desde `v1.0.0` hasta la versión actual pasan satisfactoriamente.

---

## Pruebas de Validación — Versión `v1.1.0` (Arquitectura 100% Sin Servidores / GitHub Pages)

### TP-1.1-01: Verificación de Cero Tráfico a Servidores al Analizar, Reparar y Exportar
- **Objetivo**: Garantizar que ningún byte de audio sale del navegador del usuario.
- **Pasos**:
  1. Abrir la aplicación y abrir `DevTools -> Network` (Red), limpiando el registro de peticiones (`Clear`).
  2. Cargar un archivo MP3 propio o pulsar **"Cargar pista de prueba con fallos"**.
  3. Pulsar **"Reparar pista"** y después **"Descargar ZIP para USB"**.
- **Resultado esperado**:
  - En la pestaña **Network** no existe **ninguna** subida de datos ni petición HTTP externa a ningún backend o API; únicamente URLs locales `blob:` en memoria del navegador.

### TP-1.1-02: Funcionamiento 100% Offline (Modo Avión / Sin Internet tras primera carga)
- **Objetivo**: Validar que la PWA alojada en GitHub Pages funciona sin servidores incluso desconectando Internet.
- **Pasos**:
  1. Abrir la app por primera vez y esperar 2 segundos a que el Service Worker (`caraudio-fixer-v1.1.0`) quede activado.
  2. En `DevTools -> Network` marcar el modo **Offline** (o desconectar el Wi-Fi) y recargar la página (`F5`).
  3. Cargar una pista de prueba, repararla y descargar tanto el MP3 individual como el ZIP.
- **Resultado esperado**:
  - La app recarga perfectamente sin conexión.
  - La insignia superior cambia automáticamente a **`Modo Offline Activo · 100% Local`**.
  - La reparación MP3 y la generación del archivo `USB_Auto_MP3_Reparados.zip` funcionan al 100% sin red.

### TP-1.1-03: Codificación en Segundo Plano mediante Web Worker (`js/mp3-worker.js`)
- **Objetivo**: Confirmar que la conversión MP3 CBR se ejecuta en un hilo Web Worker compatible con GitHub Pages (sin errores de `SharedArrayBuffer` ni `COOP/COEP`) y sin congelar la interfaz.
- **Pasos**:
  1. Cargar 2 o más archivos de audio de varios minutos.
  2. Pulsar **"Reparar todos"** y moverse por la interfaz / hacer scroll mientras avanza la barra de progreso.
- **Resultado esperado**:
  - La interfaz permanece completamente fluida mientras el progreso sube al `100%`.
  - No aparece ningún error de `SharedArrayBuffer` ni de seguridad CORS en consola.

### TP-1.1-04: Generador ZIP Nativo (`js/zip-builder.js`) sin librerías externas
- **Objetivo**: Verificar que el nuevo empaquetador ZIP en JavaScript puro genera archivos `.zip` estándar legibles por Windows, macOS y Linux.
- **Pasos**:
  1. Reparar al menos 2 canciones y pulsar **"Descargar ZIP para USB"**.
  2. Extraer `USB_Auto_MP3_Reparados.zip` con el descompresor nativo del sistema operativo.
- **Resultado esperado**:
  - El archivo `.zip` se descomprime sin errores de CRC32 y todos los `.mp3` extraídos se reproducen íntegramente.

### TP-1.1-05: Carga de Carpeta USB Completa (`Seleccionar carpeta USB`)
- **Objetivo**: Validar la importación masiva de una carpeta local con múltiples subarchivos.
- **Pasos**:
  1. Pulsar **"Seleccionar carpeta USB"** y elegir una carpeta del ordenador que contenga archivos de audio (y opcionalmente otros archivos como `.txt` o `.jpg`).
- **Resultado esperado**:
  - La app filtra e importa únicamente los archivos de audio soportados, ignorando imágenes o documentos ajenos, y muestra el diagnóstico individual de cada canción.

### TP-1.1-06: Compatibilidad con Subrutas de GitHub Pages (`/<repositorio>/`)
- **Objetivo**: Asegurar que la app no rompe rutas cuando se aloja en `https://usuario.github.io/nombre-repo/` en vez de en la raíz `/`.
- **Pasos**:
  1. Servir el proyecto dentro de una subcarpeta (ej. `http://localhost:8080/car-mp3-fixer/`) o desplegarlo en un repositorio de GitHub Pages.
- **Resultado esperado**:
  - Todos los CSS, módulos JS, iconos, Web Worker (`./mp3-worker.js`), `manifest.webmanifest` y `sw.js` cargan con código `200` usando rutas relativas sin errores `404`.

---

## Pruebas de Validación — Versión `v1.0.0` (Regresión Base)

### TP-1.0-01: Carga inicial, UI y Diseño Responsivo
- **Objetivo**: Comprobar que la interfaz carga limpia, moderna y adaptable a móvil y escritorio.
- **Pasos**:
  1. Servir la app mediante servidor HTTP local (`python -m http.server 8080`) o GitHub Pages.
  2. Abrir en navegador de escritorio (`>= 1080px`) y en vista móvil (`375px` en DevTools).
- **Resultado esperado**:
  - Se muestra la cabecera con insignia de versión PWA, zona Drag & Drop, panel `Perfil Estéreo Auto` y contadores en `0`.
  - En móvil las columnas se apilan sin desbordamiento horizontal.

### TP-1.0-02: Validación PWA y Service Worker
- **Objetivo**: Garantizar que la app es instalable y funciona como PWA.
- **Pasos**:
  1. Abrir Chrome/Edge DevTools → pestaña **Application**.
  2. Revisar secciones **Manifest** y **Service Workers**.
- **Resultado esperado**:
  - El manifiesto carga el nombre `CarAudio Fixer`, colores e iconos `192x192` y `512x512` sin advertencias críticas.
  - `sw.js` aparece en estado `activated and is running`.
  - En **Cache Storage** existe la caché correspondiente a la versión activa con los recursos locales guardados.

### TP-1.0-03: Diagnóstico con Generador Integrado ("Falso MP3 + 48 kHz + Caracteres Especiales")
- **Objetivo**: Verificar que el analizador binario detecta múltiples incompatibilidades reales sin necesitar archivos externos.
- **Pasos**:
  1. Pulsar el botón **"Cargar pista de prueba con fallos"**.
- **Resultado esperado**:
  - Se añade el archivo `Canción Éxito #1 (Falso MP3 48kHz) 🚗🎵.mp3` a la cola.
  - El contador `Con problemas` sube a `1`.
  - La tarjeta muestra la etiqueta `WAV / RIFF`, advierte del falso MP3 y de los símbolos/acentos en el nombre, y propone como salida limpia `Cancion Exito 1 Falso MP3 48kHz.mp3`.

### TP-1.0-04: Diagnóstico de Archivos MP3 Reales (VBR / ID3v2.4 / 48 kHz / Estándar)
- **Objetivo**: Validar la inspección de cabeceras MPEG e ID3v2 sobre archivos reales del usuario.
- **Pasos**:
  1. Arrastrar un MP3 problemático (o un archivo `.wav` / `.m4a` / `.ogg`) a la zona de carga.
  2. Arrastrar un MP3 ya compatible (`CBR`, `44100 Hz`, `ID3v2.3`, nombre ASCII limpio).
- **Resultado esperado**:
  - En el archivo problemático se listan las causas concretas (ej. VBR, `48000 Hz`, `ID3v2.4` o portada > `150 KB`).
  - En el archivo ya compatible aparece la insignia verde `Estándar compatible`.

### TP-1.0-05: Reparación y Normalización a MP3 CBR 44.1 kHz + ID3v2.3
- **Objetivo**: Confirmar que el motor recodifica el audio a un MP3 genuino y compatible con estéreos de auto.
- **Pasos**:
  1. Cargar la pista de prueba con fallos (o cualquier audio problemático).
  2. Seleccionar `192 kbps CBR`, mantener activadas las casillas de limpiar nombres e `ID3v2.3`.
  3. Pulsar **"Reparar pista"** (o **"Reparar todos"**).
  4. Una vez completado al `100%`, reproducir en el mini-reproductor integrado, descargar el `.mp3` resultante y volver a arrastrarlo dentro de la app para re-analizarlo.
- **Resultado esperado**:
  - La barra de progreso avanza sin congelar la pantalla hasta mostrar `Listo para USB Auto`.
  - El audio se escucha nítido en el reproductor integrado.
  - Al volver a subir el archivo descargado a la app, el analizador lo reconoce como **`MP3 (MPEG-1 Layer III)`**, **`44100 Hz`**, **`CBR ~192 kbps`**, **`ID3v2.3.0`** y marca **`Estándar compatible`** con **0 incompatibilidades**.

### TP-1.0-06: Empaquetado Masivo en ZIP para USB
- **Objetivo**: Comprobar la descarga conjunta con nombres sanitizados y sin colisiones.
- **Pasos**:
  1. Cargar 2 o más pistas (puedes pulsar dos veces **"Cargar pista de prueba con fallos"** para verificar también que no se sobrescriban nombres idénticos).
  2. Pulsar **"Reparar todos"**.
  3. Pulsar **"Descargar ZIP para USB"**.
- **Resultado esperado**:
  - Se descarga `USB_Auto_MP3_Reparados.zip`.
  - Al descomprimirlo, contiene todos los `.mp3` con nombres ASCII limpios (ej. `Cancion Exito 1 Falso MP3 48kHz.mp3` y `Cancion Exito 1 Falso MP3 48kHz_2.mp3`) listos para copiar a un pendrive FAT32.

### TP-1.0-07: Flujo de GitHub Actions (`.github/workflows/deploy.yml`)
- **Objetivo**: Verificar que el repositorio despliega automáticamente en GitHub Pages.
- **Pasos**:
  1. Subir el contenido del ZIP a la rama `main` de un repositorio en GitHub y activar Pages con **GitHub Actions**.
- **Resultado esperado**:
  - El job `deploy` finaliza en verde tras superar el paso de validación estática y publica la URL pública HTTPS con soporte PWA completo.
