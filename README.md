# CarAudio Fixer — Reparador MP3 Universal para Auto (PWA 100% Serverless)

Aplicación web progresiva (**PWA**) moderna, **100% estática y sin servidores (Client-Side Only)**, diseñada específicamente para alojarse gratis en **GitHub Pages**. Diagnostica y repara archivos de audio que los estéreos de automóvil o lectores USB no reconocen sin subir jamás ningún archivo fuera de tu navegador.

## Arquitectura 100% Sin Servidores para GitHub Pages

- **Cero Backend / Cero Subidas**: Todo ocurre en la memoria RAM del dispositivo del usuario mediante `Web Audio API`, `OfflineAudioContext`, `Web Workers` y generación binaria local.
- **Compatible con Subrutas de GitHub Pages (`usuario.github.io/nombre-repo/`)**: Todas las rutas (`./`), el `manifest.webmanifest`, el alcance del Service Worker (`scope: './'`), `.nojekyll` y `404.html` están preparados para funcionar tanto en un dominio raíz como en una subcarpeta de repositorio en GitHub Pages.
- **Sin problemas de cabeceras `COOP/COEP`**: A diferencia de soluciones basadas en `SharedArrayBuffer` (que fallan en GitHub Pages porque GitHub no permite configurar cabeceras HTTP personalizadas), nuestro motor utiliza un **Web Worker estándar** (`js/mp3-worker.js`) totalmente compatible con el hosting estático de GitHub.
- **Empaquetador ZIP Nativo sin dependencias (`js/zip-builder.js`)**: Construye el archivo `.zip` directamente en JavaScript puro (con CRC32 nativo) sin servidores ni librerías externas.

---

## Despliegue directo en GitHub Pages

1. Descomprime el ZIP del proyecto y sube todos sus archivos (incluida la carpeta oculta `.github` y el archivo `.nojekyll`) a la rama `main` de tu repositorio en GitHub.
2. En GitHub, entra en **Settings → Pages**.
3. En **Build and deployment → Source**, elige **GitHub Actions**.
4. Cada `push` ejecutará `.github/workflows/deploy.yml` y publicará la PWA estática automáticamente en `https://<tu-usuario>.github.io/<tu-repositorio>/`.

---

## Ejecución en local (entorno de pruebas estático)

Para simular exactamente el servidor de archivos estáticos de GitHub Pages en tu ordenador:

```bash
# Con Python 3
python -m http.server 8080

# O con Node.js
npx serve .
```

Abre `http://localhost:8080` en tu navegador.

---

## Historial de Versiones (Changelog Acumulativo)

> *Nota de mantenimiento: Este historial es acumulativo. Cada nueva versión debe añadirse encima de las anteriores conservando íntegramente el registro de todas las versiones previas.*

### v1.1.0 — Optimización 100% Serverless para GitHub Pages + Web Worker + ZIP Nativo
- **Arquitectura Estática para GitHub Pages**:
  - Añadido archivo `.nojekyll` para evitar que el motor Jekyll de GitHub bloquee o procese rutas estáticas.
  - Añadido `404.html` estático de redirección limpia hacia `./index.html` y ajuste explícito de `scope: './'` en Service Worker para compatibilidad total con URLs tipo `https://usuario.github.io/repositorio/`.
  - Actualizado `.github/workflows/deploy.yml` para validar todos los nuevos módulos estáticos antes de publicar en GitHub Pages.
- **Procesamiento en Segundo Plano sin `SharedArrayBuffer` (`js/mp3-worker.js`)**:
  - Creación de un Web Worker dedicado que ejecuta la codificación MP3 CBR fuera del hilo principal sin requerir cabeceras `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` (imposibles de configurar en GitHub Pages), manteniendo la interfaz a 60 fps e incluyendo respaldo automático en hilo principal.
- **Generador ZIP 100% Nativo (`js/zip-builder.js`)**:
  - Sustitución de la dependencia externa `JSZip` por un empaquetador binario ZIP propio en JavaScript puro con cálculo CRC32 nativo, reduciendo dependencias externas y garantizando la exportación por lotes offline.
- **Nuevas Utilidades en Interfaz (`index.html`, `js/app.js`, `css/styles.css`)**:
  - Añadido botón **"Seleccionar carpeta USB"** (`webkitdirectory`) para analizar y reparar carpetas enteras del pendrive de una sola vez.
  - Añadido indicador dinámico de estado **Sin Servidor / Modo Offline Activo** y banner informativo de privacidad Client-Side.
  - Actualización de caché PWA en `sw.js` a `caraudio-fixer-v1.1.0`.

### v1.0.0 — Lanzamiento Inicial (Base Funcional + PWA + GitHub CI/CD)
- **Arquitectura & GitHub**:
  - Creación de estructura base sin dependencias de compilación complejas para despliegue directo.
  - Añadido workflow `.github/workflows/deploy.yml` para validación automática de ficheros críticos y publicación continua en GitHub Pages.
- **PWA (Progressive Web App)**:
  - Añadido `manifest.webmanifest` con iconos `192x192`, `512x512` y SVG escalable.
  - Añadido Service Worker (`sw.js`) con caché de activos locales y librerías CDN (`lamejs` y `JSZip`) para uso offline e instalación en escritorio/móvil.
- **Motor de Diagnóstico (`js/mp3-analyzer.js`)**:
  - Inspección binaria de cabeceras `RIFF`, `ftyp`, `OggS`, `fLaC`, `ID3v2.x` y tramas MPEG.
  - Detección de VBR (`Xing` / `VBRI`), frecuencia distinta de `44100 Hz`, portadas mayores de `150 KB` y caracteres problemáticos en el nombre del archivo.
- **Motor de Reparación (`js/mp3-converter.js`)**:
  - Remuestreo automático a `44100 Hz` con `OfflineAudioContext`.
  - Codificación MP3 CBR (`128 / 192 / 320 kbps`) en bloques asíncronos con barra de progreso en tiempo real.
  - Generador binario de etiquetas limpias `ID3v2.3` (`TIT2`, `TPE1`, `TALB`).
- **Interfaz y Experiencia de Usuario**:
  - Diseño oscuro moderno inspirado en consolas automotrices, soporte Drag & Drop, generador integrado de pista de prueba con fallos, reproductor de preescucha y exportación masiva en `.zip`.
- **Calidad y Documentación**:
  - Creación inicial de `README.md` y plan de validación acumulativo `TEST_PLAN.md`.
