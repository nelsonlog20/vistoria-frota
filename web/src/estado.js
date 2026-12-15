// Estado compartilhado entre as telas
import { historicoEstavel } from './util.js';

export const estado = { usuario: null };
const NIVEL = { vistoriador: 1, gestor: 2, admin: 3 };
export const pode = perfil => NIVEL[estado.usuario?.perfil] >= NIVEL[perfil];
export async function ir(hash) {
  // Se uma janela acabou de fechar, o history.back() dela ainda pode estar em andamento:
  // mudar o endereço antes disso faria o "voltar" desfazer a navegação.
  await historicoEstavel();
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
