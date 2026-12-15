# Vistoria da Frota no aplicativo Android (WebView)

Checklist para quem desenvolve o aplicativo Android que abre a Vistoria da Frota num WebView. O sistema web já está preparado (versão 1.1.0). Os itens abaixo dependem do aplicativo e, sem eles, partes do sistema não funcionam.

O endereço do sistema é `http://<IP-do-servidor>:<porta>`, definido na publicação pelo portal. Não fixe o endereço no código do app: leia-o de configuração.

O sistema abre **sem o login do portal** (`login_portal = false` no manifesto): a primeira tela no app é o login do próprio sistema, e quem vistoria não precisa de conta no portal.

## Obrigatórios

| # | O que o app faz | Sem isso |
|---|---|---|
| A1 | Implementa `WebChromeClient.onShowFileChooser`. Quando `fileChooserParams.isCaptureEnabled` for verdadeiro, abre a câmera traseira (`MediaStore.ACTION_IMAGE_CAPTURE` gravando num `Uri` do `FileProvider`); nos outros casos, usa `fileChooserParams.createIntent()` | Os botões de foto não fazem nada, e as 4 fotos são obrigatórias. A importação da planilha `.xlsx` (gestor) também não abre |
| A2 | Em todo cancelamento (câmera fechada, permissão negada, erro), chama `filePathCallback.onReceiveValue(null)` | O WebView não abre a câmera de novo até o app ser reiniciado |
| A3 | Pede a permissão `CAMERA` em tempo de execução antes de abrir a câmera | A câmera falha em silêncio |
| A4 | Libera HTTP sem criptografia só para o servidor (`network_security_config` com `cleartextTrafficPermitted="true"` para o endereço do servidor) | No Android 9 ou mais novo, a página não carrega |
| A5 | `settings.javaScriptEnabled = true` e `settings.domStorageEnabled = true` | O sistema não abre; o rascunho e a fila offline (IndexedDB) não funcionam |
| A6 | Registra um `DownloadListener` que baixa pelo `DownloadManager` repassando os cookies: `addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url))` e o `User-Agent` do WebView | O botão **PDF** não faz nada (o WebView não exibe PDF). Sem os cookies, o sistema recusa o download (401) |
| A7 | Chama `CookieManager.getInstance().flush()` em `onPause()` | Quando o Android encerra o app, a pessoa precisa entrar de novo no portal e no sistema |
| A8 | Em `shouldOverrideUrlLoading`, mantém dentro do WebView os endereços do sistema | Links do sistema abrem no navegador externo, sem a sessão do app |
| A9 | Botão voltar: `if (webView.canGoBack()) webView.goBack() else` comportamento padrão | O voltar fecha o app no meio da vistoria. O sistema usa o histórico para trocar de tela e fechar janelas |
| A10 | `android:windowSoftInputMode="adjustResize"` na Activity | O teclado cobre campos como hodômetro e observações |

## Recomendados

- **Encerramento do app durante a câmera.** Aparelhos com pouca memória podem encerrar o app enquanto a câmera está aberta. O sistema guarda o rascunho, as fotos e a avaria em preenchimento no aparelho e retoma de onde parou ao recarregar. No app, use `webView.saveState()`/`restoreState()` e guarde o `Uri` da foto em `onSaveInstanceState` para entregá-la quando a Activity voltar.
- **Telas de borda a borda (Android 15).** A página usa `env(safe-area-inset-*)`. Se a versão do WebView do aparelho não informar essas margens, aplique os `WindowInsets` como padding no WebView para o cabeçalho não ficar sob a barra de status.
- **Tamanho de fonte.** Mantenha o `textZoom` padrão (acessibilidade). O layout foi ajustado para fonte grande, mas teste em 130% e 200%.
- **Diálogos JavaScript.** O sistema não usa mais `alert()` nem `confirm()`. Mesmo assim, registrar um `WebChromeClient` (já necessário para o A1) mantém os diálogos padrão funcionando.
- **Envio da fila offline.** Vistorias salvas sem conexão são enviadas quando o app está aberto e a internet volta (a cada 60 s ou no evento `online`). Com o app fechado não há envio. Oriente quem vistoria a abrir o app ao voltar para uma área com sinal.
- **Identificação.** Acrescentar um sufixo ao `User-Agent` (ex.: `VistoriaFrotaAndroid/1.0`) ajuda a separar nos logs os acessos pelo app.

## Como testar

1. Instalar com o endereço do sistema publicado no portal.
2. Abrir o app: a primeira tela deve ser o login do sistema (sem passar pelo login do portal).
3. Fazer uma vistoria completa: 4 fotos, uma avaria nova com foto e o hodômetro menor que o anterior (precisa aparecer a janela de confirmação).
4. Com a câmera aberta, forçar o encerramento do app (Opções do desenvolvedor → "Não manter atividades"). Ao voltar, a vistoria e a avaria em preenchimento devem continuar lá.
5. Ligar o modo avião, salvar uma vistoria (fica na fila), desligar o modo avião e conferir o envio automático.
6. Abrir o detalhe de uma vistoria e baixar o PDF.
7. Usar o botão voltar com a foto ampliada aberta: deve fechar a foto, não sair da tela.
8. Sair pelo menu (**Sair**) ou esperar a sessão do sistema vencer (12 horas sem uso): ao tocar em qualquer ação, o app deve voltar ao login do sistema, e a vistoria em andamento deve continuar guardada.
