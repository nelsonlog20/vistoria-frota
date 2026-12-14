// Estado compartilhado entre as telas
export const estado = { usuario: null };
const NIVEL = { vistoriador: 1, gestor: 2, admin: 3 };
export const pode = perfil => NIVEL[estado.usuario?.perfil] >= NIVEL[perfil];
export function ir(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
