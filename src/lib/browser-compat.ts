/**
 * Contrôle de compatibilité exécuté avant tout le reste, écrit pour les très anciens navigateurs (pas de
 * syntaxe moderne). PANU a besoin des modules JavaScript et des couleurs oklch (Chrome 111, Safari 16.4,
 * Firefox 128) : en dessous, ou avec Opera Mini en mode extrême, un message clair s'affiche au lieu d'un écran cassé.
 */
export const COMPAT_CHECK_SCRIPT =
  '(function(){try{var d=document,ok=("noModule" in d.createElement("script"))&&window.CSS&&CSS.supports&&CSS.supports("color","oklch(0% 0 0)");' +
  'var mini=Object.prototype.toString.call(window.operamini)==="[object OperaMini]";' +
  'if(!ok||mini){var m=d.getElementById("panu-compat");if(m){m.removeAttribute("hidden");m.style.display="block";' +
  'if(mini)m.innerHTML="Opera Mini en mode d\\u2019\\u00e9conomie extr\\u00eame ne peut pas faire fonctionner PANU. Passez Opera Mini en mode \\u00ab\\u00a0\\u00c9lev\\u00e9\\u00a0\\u00bb ou utilisez Chrome.";}}}catch(e){}})();';
