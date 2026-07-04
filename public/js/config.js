/* ==========================================================================
 *  CONFIGURACIÓN SEGURA – bpmauditor
 *  No modificar sin autorización. Las credenciales deben inyectarse
 *  mediante variables de entorno en tiempo de despliegue.
 * ========================================================================== */

// ─── PayPal ────────────────────────────────────────────────────────────────
// El plan_id se almacena aquí; la URL completa se construye SÓLO en
// app.js para evitar exponer el enlace directo en el DOM.
export const PAYPAL_PLAN_ID  = 'P-3E8016521U632650BNHCYG2I';
export const PAYPAL_BASE_URL = 'https://www.paypal.com/webapps/billing/plans/subscribe';

// ─── Formspree ────────────────────────────────────────────────────────────
// Reemplazar con el ID real del formulario en Formspree.
export const FORMSPREE_ID = 'xvzgeeep';

// ─── App ID ───────────────────────────────────────────────────────────────
// Puede inyectarse desde el servidor mediante window.__app_id.
export const APP_ID = (typeof globalThis.__app_id !== 'undefined' && globalThis.__app_id)
  ? globalThis.__app_id
  : 'default-app-id';

// ─── Firebase ─────────────────────────────────────────────────────────────
// La configuración debe inyectarse desde el servidor mediante la variable
// global window.__firebase_config (string JSON). Si no está presente,
// Firebase se omite sin romper la aplicación.
let firebaseConfig = null;

try {
  if (typeof globalThis.__firebase_config !== 'undefined' && globalThis.__firebase_config) {
    firebaseConfig = JSON.parse(globalThis.__firebase_config);
  }
} catch (err) {
  console.warn('[config] Firebase config no disponible o inválida.');
}

export { firebaseConfig };
