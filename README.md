<div align="center">
  <h1>🏋️ GymTrack PWA</h1>
  <p><b>Aplicación Web Progresiva para planificar rutinas, registrar series y seguir tu progreso en el gimnasio.</b></p>

  <p>
    <a href="https://gym-pwa-iota.vercel.app">
      <img src="https://img.shields.io/badge/Demo-En%20Producción-00C853?style=for-the-badge&logo=vercel&logoColor=white" alt="Demo en Vercel" />
    </a>
    <img src="https://img.shields.io/badge/Versión-4.2-0A66C2?style=for-the-badge" alt="Versión 4.2" />
    <img src="https://img.shields.io/badge/PWA-Instalable-5A0FC8?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA Instalable" />
  </p>
</div>

---

## 🎯 ¿Qué problema resuelve?

Muchas personas van al gimnasio sin un plan claro de sus rutinas y series, o dependen de que un entrenador esté disponible en cada momento. **GymTrack** nace para solucionar ese problema: permite llevar tus rutinas en el bolsillo, registrar cada serie en tiempo real y consultar cómo ejecutar cada ejercicio desde el celular.

Actualmente está **en producción** y en uso activo por mí, amigos y familia.

---

## ✨ Características principales

- **Gestión de rutinas y sesiones:** Organización de entrenamientos, ejercicios y series personalizadas.
- **Notas técnicas persistentes (v4.1):** Guarda indicaciones y detalles clave de cada ejercicio directamente en la base de datos.
- **Analítica semanal en Historial (v4.2):** Visualización del volumen y progreso semanal por grupo muscular.
- **Experiencia PWA completa:** Instalable directamente en el celular, con onboarding integrado, manifiesto y Service Worker (`sw.js`).
- **Base de datos en la nube:** Persistencia confiable con PostgreSQL en NeonDB y migraciones versionadas.

---

## 🛠️ Stack Tecnológico

| Capa | Tecnologías |
| :--- | :--- |
| **Frontend** | HTML5, CSS3, JavaScript (ES Modules), PWA (`manifest.json` + `sw.js`) |
| **Backend** | PHP (Serverless Functions en Vercel) |
| **Base de datos** | PostgreSQL en **NeonDB** (PL/pgSQL) |
| **Despliegue** | Vercel |

---

## 📂 Estructura del proyecto

```text
gym-pwa/
├── api/             # Endpoints serverless en PHP
├── css/             # Estilos de la aplicación
├── db/migraciones/  # Scripts SQL y control de esquema
├── icons/           # Iconos para instalación PWA
├── js/              # Lógica modular del cliente
├── index.html       # Punto de entrada principal
├── manifest.json    # Configuración de la PWA
├── sw.js            # Service Worker
└── vercel.json      # Configuración de despliegue y rutas
