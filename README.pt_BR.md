# WideSnap

[English](README.md) · [Türkçe](README.tr.md) · [Español](README.es.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · **Português**

Extensão do Chrome de código aberto para capturar capturas de página inteira, anotá-las em um editor integrado e exportar recursos caprichados para documentação, revisões e relatórios de bugs.

**[Instale o WideSnap pela Chrome Web Store](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**

## Recursos

- Captura de página inteira com fluxo de rolagem e junção
- Preservação completa de barras de navegação fixas e aderentes que reagem à rolagem em capturas de página inteira
- Captura da área visível pelo popup e de região pelo atalho, com seleção por ponteiro ou teclado dentro da sobreposição
- Captura atrasada com temporizador de contagem regressiva
- Gravação da aba ativa ou de uma área selecionada em WebM 480p, 720p ou 1080p por duas ações compactas do popup, com qualidade e áudio da guia em Configurações e controles `REC` ao vivo; ao parar, abre diretamente um editor local em tela cheia com corte, avanço em passos, loop, velocidade, áudio, volume, redefinição, download/exclusão do original, WebM editado e GIF de até 15 segundos, miniaturas recentes e temas claro/escuro que seguem o navegador nas páginas de edição e de resultado mantido
- Editor de anotações integrado com 14 ferramentas: seleção, recorte, desenho à mão livre, setas, retângulos, elipses, texto com fontes e fundos, destaque, desfoque, foco spotlight, lupa de aumento, carimbos, rótulos numerados e medição
- Os modos Desfoque suave e Pixelização mantêm alinhadas as seleções desenhadas em qualquer direção ou giradas; o desfoque usa uma base opaca de ocultação e as bordas exclusivas do editor não são exportadas
- Editor centrado na tela com paleta agrupada de 264 px no desktop, Configurações rápidas sem transbordamento e interface Product Craft consistente no popup e nas superfícies de captura e vídeo
- Alças e contornos de seleção que encolhem com a tela abaixo de 40% de zoom e preservam uma área de arraste de 10px
- Salvamento automático e retomada de rascunhos das capturas recentes
- Vários formatos de exportação: PNG, JPG, WebP e PDF
- Proteções de captura e exportação com falha segura: a preparação da página inteira é confirmada antes da junção, downloads interrompidos ou não verificados são informados, configurações sincronizadas inválidas voltam a valores seguros e vídeos locais corrompidos são rejeitados
- Predefinições de apresentação de exportação para os layouts simples, estúdio, papel e destaque
- Histórico local, configurações locais e atalhos de teclado
- Interface localizada em 6 idiomas, incluindo orientações para páginas restritas, captura alternativa e recuperação de vídeo, selecionada automaticamente conforme o idioma do navegador

## Pilha de tecnologia

- React 19
- TypeScript
- Vite
- CRXJS
- Konva / React Konva
- Vitest
- Playwright

## Primeiros passos

### Pré-requisitos

- Node.js `24.18.0`
- npm `11.11.1`
- Google Chrome 130 ou posterior, ou um navegador compatível baseado em Chromium que implemente as APIs de extensão do Chrome 130

### Instalação

```bash
npm ci
```

### Executar testes

```bash
npm test
npx playwright install chromium
npm run test:e2e
```

A suíte Playwright recompila a extensão de produção antes de carregá-la no Chromium incluído; assim, `npm run test:e2e` sempre testa o artefato `dist` atual.

Os testes E2E de captura usam uma cópia descartável da extensão com permissão temporária de host porque a automação não consegue obter uma concessão `activeTab` real pela barra de ferramentas ou pelos comandos. Os testes E2E do ciclo de vida de vídeo preparam registros sintéticos em `chrome.storage.session` e IndexedDB; portanto, não comprovam o aviso de permissão opcional, a captura real com `tabCapture`/MediaRecorder, o áudio da aba nem o recorte da área selecionada. Esses caminhos de produção, a captura `activeTab` pela barra/comandos do Chrome e o atalho de região somente por teclado ainda precisam ser verificados manualmente no Chrome oficial.

### Compilar

```bash
npm run build
```

### Validar tudo

```bash
npm run release:check
```

Para uma iteração local rápida, `npm run check` executa os testes unitários e a compilação de produção. Use `npm run release:check` antes de pull requests, tags e envios para a Chrome Web Store, pois ele também verifica o toolchain exato, metadados de publicação, segurança dos workflows, testes de tooling, avisos de terceiros, recursos da loja, lint e tipos de fonte/tooling, cobertura, reforço de artefatos, testes de fumaça, E2E de navegador e a auditoria de dependências.

### Carregar a extensão no Chrome

1. Execute `npm run build`.
2. Abra `chrome://extensions`.
3. Ative o `Modo do desenvolvedor`.
4. Clique em `Carregar sem compactação`.
5. Selecione o diretório `dist`.

## Desenvolvimento

```bash
npm run check
```

A extensão é compilada a partir do código-fonte e carregada no Chrome a partir da pasta `dist` gerada.

## Estrutura do projeto

- [`src/background`](src/background): orquestração de captura e junção
- [`src/content`](src/content): inspeção da página, definição de destino de rolagem, seleção de região
- [`src/editor`](src/editor): editor de anotações, tela e fluxos de exportação
- [`src/popup`](src/popup): interface do popup e ponto de entrada de atalhos
- [`src/shared`](src/shared): tipos compartilhados, armazenamento, histórico e mensagens
- [`src/test`](src/test): cobertura do Vitest para utilitários e comportamento
- [`e2e`](e2e): verificações Playwright da extensão compilada

## Arquitetura e boas práticas

- **Concorrência Manifest V3 com Web Locks:** Utiliza a API Web Locks (`navigator.locks`) com fila em memória de fallback em [`src/shared/storageLock.ts`](src/shared/storageLock.ts) para eliminar condições de corrida entre o service worker, o popup e o editor de tela.
- **Resiliência do ciclo de vida do Service Worker:** A coordenação de captura em segundo plano mantém diários de sessão duráveis, permitindo reidratação limpa do estado caso o Chromium encerre workers inativos.
- **Proteção do Content Script:** A seleção de região e os atalhos de teclado filtram eventos DOM não confiáveis por meio de verificações `isTrusted`, impedindo scripts da página de forjar ações do usuário.
- **Junção inteligente (Stitching) e manipulação de elementos fixos:** A captura de página inteira detecta contêineres de rolagem interna (`overflow: auto/scroll`) e oculta temporariamente elementos fixos/aderentes durante a captura para evitar duplicações.
- **Isolamento de mídia via documentos Offscreen:** A gravação de abas e o processamento de áudio operam estritamente dentro de um documento offscreen isolado em conformidade com o MV3.
- **Limpeza automática de armazenamento:** Sessões efêmeras de captura, rascunhos obsoletos e buffers de vídeo com mais de 24 horas são purgados automaticamente na manutenção de inicialização do service worker.

## Localização

A interface está totalmente traduzida em 6 idiomas e segue automaticamente o idioma do Chrome do usuário, com retorno para o inglês:

| Idioma | Localidade |
| --- | --- |
| English (padrão) | `en` |
| Türkçe | `tr` |
| Español | `es` |
| Deutsch | `de` |
| Français | `fr` |
| Português (Brasil) | `pt_BR` |

As traduções ficam em [`public/_locales/<locale>/messages.json`](public/_locales) e usam o formato de mensagens padrão `chrome.i18n`. Para adicionar um idioma, copie [`public/_locales/en/messages.json`](public/_locales/en/messages.json) para uma nova pasta de localidade e traduza cada valor `message`, mantendo intactos os marcadores `$PLACEHOLDER$`. O teste de paridade em [`src/test/i18nKeys.test.ts`](src/test/i18nKeys.test.ts) verifica automaticamente que cada localidade corresponde às chaves em inglês, de modo que uma nova tradução é validada assim que é adicionada.

## Privacidade

- Capturas, histórico e rascunhos do editor são armazenados no armazenamento local da extensão do Chrome.
- A coordenação da captura de tela ativa — aba/janela originais, URL/título da página, token do documento e estado atual — usa diários imutáveis ordenados por geração no `chrome.storage.session`. Ela permanece local no navegador e nunca é sincronizada. Quando passa de cinco minutos, fica obsoleta. Após a conclusão ou limpeza por obsolescência, os instantâneos com conteúdo e os eventos terminais superados são removidos quando possível dentro de um limite; somente as pequenas marcas mais recentes de fronteira e de proprietário exato necessárias para rejeitar gravações atrasadas permanecem até o Chrome limpar o armazenamento da sessão.
- A coordenação de vídeo ativa e os avisos de captura de curta duração usam o mesmo padrão de diário de sessão apenas local. A coordenação de vídeo fica inativa ao concluir, falhar ou ser cancelada; os avisos são retirados após o consumo, a substituição ou dez minutos. Os instantâneos retirados e eventos terminais superados são compactados, enquanto apenas as marcas mínimas de fronteira/encerramento necessárias contra gravações atrasadas permanecem durante a sessão do navegador. O valor local legado `captureFeedback` é usado somente para migração e removido quando possível dentro de um limite depois que uma fronteira durável é salva.
- Um alocador de sequência separado no IndexedDB local mantém apenas os metadados internos do gerador de incremento automático para ordenar os proprietários dos diários de capturas de tela, vídeo, área selecionada e avisos entre contextos e reinicializações do service worker. Todas as linhas temporárias de alocação são excluídas na mesma transação; o alocador não contém conteúdo de captura, página, mídia ou sessão.
- Rascunhos de recuperação exclusivos de captura que não estão vinculados ao histórico tornam-se elegíveis para limpeza quando passam de 24 horas e são removidos pela próxima manutenção de inicialização do service worker.
- As gravações de vídeo originais tornam-se elegíveis para limpeza local após 24 horas e são removidas na próxima inicialização do service worker ou acesso ao resultado. O popup lista os resultados mantidos para reabri-los diretamente no editor de vídeo. Depois de baixar o original, o WideSnap permite excluir a cópia local imediatamente ou mantê-la até essa limpeza; downloads interrompidos ou não verificados preservam o original. Baixar um WebM editado ou GIF também preserva o original; nada é enviado ao WideSnap.
- Preferências e configurações das ferramentas do editor usam o armazenamento da extensão do Chrome e podem sincronizar pelo perfil do Chrome do usuário quando o Chrome Sync está ativado.
- A extensão não inclui um serviço de backend.
- Os dados da extensão são usados somente para captura, anotação, exportação, histórico local, recuperação de rascunhos e configurações; o uso de informações recebidas das APIs do Google segue a Política de Dados do Usuário da Chrome Web Store, incluindo os requisitos de Uso Limitado.
- O script de conteúdo de inspeção da página é injetado sob demanda durante os fluxos de captura, em vez de ser pré-registrado para executar automaticamente durante a navegação normal.
- A extensão não solicita permissões de host `<all_urls>` persistentes para a navegação comum.
- A extensão não pode ser ativada no modo de navegação anônima, impedindo que capturas e metadados entrem no armazenamento compartilhado com a navegação normal.
- Consulte [`PRIVACY.md`](PRIVACY.md) para a política de privacidade completa.
- Revise as permissões em [`manifest.json`](manifest.json) antes de publicar ou bifurcar.

## Permissões

- `activeTab`: acesso temporário para capturar a aba atual após um clique explícito ou comando de teclado
- `downloads`: salvar os arquivos exportados
- `storage`: manter configurações e histórico local, além da coordenação de captura local e de curta duração
- `scripting`: injetar o auxiliar de captura empacotado apenas quando a inspeção da página ou a seleção de região é necessária
- `unlimitedStorage`: reduzir a pressão de armazenamento para capturas grandes e o histórico local
- `offscreen` e `tabCapture` opcionais: gravam apenas a aba ativa escolhida pelo usuário, ou uma área selecionada dela, após explicação e permissão em tempo de execução. Ao terminar, os recursos do gravador e da mídia são liberados; o documento offscreen sem mídia pode ficar pronto para reutilização segura até ser descartado pelo Chrome

## Limitações

- Páginas controladas pelo navegador, como URLs internas do Chrome e páginas de extensões, só permitem a captura de área visível; a captura de página inteira e de região é bloqueada pelas APIs do Chromium.
- Alguns sites altamente dinâmicos, layouts virtualizados ou incorporações de origem cruzada ainda podem precisar de correções para casos extremos.
- A qualidade da captura de página inteira depende do que o Chromium permite que os scripts de conteúdo e as APIs de captura acessem.

## Código aberto

- Licença: [`MIT`](LICENSE)
- Guia de contribuição: [`CONTRIBUTING.md`](CONTRIBUTING.md)
- Política de segurança: [`SECURITY.md`](SECURITY.md)
- Política de privacidade: [`PRIVACY.md`](PRIVACY.md)
- Código de conduta: [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)
- Guia de suporte: [`SUPPORT.md`](SUPPORT.md)
- Registro de alterações: [`CHANGELOG.md`](CHANGELOG.md)
- Guia de publicação: [`PUBLISHING.md`](PUBLISHING.md)
- Avisos de terceiros: [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)

## Ideias para o roteiro

- Automação de publicação mais robusta para o empacotamento da Chrome Web Store
- Cobertura E2E de navegador mais ampla para os fluxos de página inteira e região
- Melhor tratamento de páginas restritas e superfícies sem suporte
- Predefinições de exportação adicionais e ferramentas de editor voltadas à colaboração

## Licença

Distribuído sob a Licença MIT. Consulte [`LICENSE`](LICENSE).
