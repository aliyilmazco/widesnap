<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="../images/logo-dark.svg"><img src="../images/logo-light.svg" width="112" alt="WideSnap"></picture>
</p>

<h1 align="center">WideSnap</h1>

<p align="center">
  <b>Capturas de página inteira, anotações e gravação de abas, direto no Chrome.</b><br>
  Nada é enviado. Cada captura fica no seu navegador.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea"><img src="https://img.shields.io/badge/Adicionar%20ao%20Chrome-F97316?style=for-the-badge&amp;logo=googlechrome&amp;logoColor=white" height="36" alt="Adicionar ao Chrome"></a>
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea"><img src="https://img.shields.io/chrome-web-store/v/onicbgkgciahihhpfajilabieiemfnea?label=Chrome%20Web%20Store" alt="Chrome Web Store"></a>
  <a href="https://github.com/aliyilmazco/widesnap/actions/workflows/ci.yml"><img src="https://github.com/aliyilmazco/widesnap/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Chrome-130%2B-4285F4" alt="Chrome 130+">
  <a href="../../LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="MIT"></a>
</p>

<p align="center">
  <a href="../../README.md">English</a> ·
  <a href="README.tr.md">Türkçe</a> ·
  <a href="README.es.md">Español</a> ·
  <a href="README.de.md">Deutsch</a> ·
  <a href="README.fr.md">Français</a> ·
  <b>Português</b>
</p>

<p align="center">
  <picture><source media="(prefers-color-scheme: dark)" srcset="../images/hero-dark.png"><img src="../images/hero-light.png" width="840" alt="Uma página longa capturada de cima a baixo, ao lado do editor do WideSnap, onde ela aparece marcada com números, uma seta, um destaque e um telefone desfocado"></picture>
</p>

<p align="center">
  <a href="#recursos">Recursos</a> ·
  <a href="#instalação">Instalação</a> ·
  <a href="#atalhos">Atalhos</a> ·
  <a href="#privacidade">Privacidade</a> ·
  <a href="#limites">Limites</a> ·
  <a href="#documentação">Documentação</a>
</p>

Com um clique, o WideSnap rola a página, junta tudo em uma única imagem e abre no editor. Anote, coloque uma moldura e exporte como PNG, JPG, WebP ou PDF. A mesma janela grava uma aba em vídeo e permite cortar o resultado.

<table>
  <tr>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/popup-dark.png"><img src="../images/popup-light.png" width="420" alt="Capture a página inteira, a área visível ou um vídeo"></picture><br><sub><b>Capture</b> a página inteira, a área visível ou um vídeo</sub></td>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/full-page-dark.png"><img src="../images/full-page-light.png" width="420" alt="Junte uma página longa em uma única imagem"></picture><br><sub><b>Junte</b> uma página longa em uma única imagem</sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/export-dark.png"><img src="../images/export-light.png" width="420" alt="Emoldure o resultado e exporte em quatro formatos"></picture><br><sub><b>Emoldure</b> o resultado e exporte em quatro formatos</sub></td>
    <td align="center" width="50%"><picture><source media="(prefers-color-scheme: dark)" srcset="../images/video-dark.png"><img src="../images/video-light.png" width="420" alt="Corte uma gravação e salve como WebM ou GIF"></picture><br><sub><b>Corte</b> uma gravação e salve como WebM ou GIF</sub></td>
  </tr>
</table>

## Recursos

- **Página inteira em uma imagem:** percorre páginas longas e áreas com rolagem própria, sem repetir barras fixas
- **Área visível e região:** captura o que está na tela ou uma área selecionada com o mouse ou o teclado
- **Captura com atraso:** uma contagem regressiva dá tempo de preparar a página
- **14 ferramentas de edição:** selecionar, recortar, desenhar, seta, retângulo, elipse, texto, destacar, desfoque, destaque, lupa, carimbo, rótulo numérico e medir
- **Desfoque para dados privados:** desfoque suave ou pixelado, incorporado ao arquivo exportado
- **Molduras de exportação:** Sem moldura, Cartão social, Folha de revisão e Destaque, com margem ajustável
- **Gravação de abas:** a aba ativa ou uma área selecionada em 480p, 720p ou 1080p, com áudio opcional da aba
- **Editor de vídeo:** corte, repita em loop e mude a velocidade; salve como WebM ou como GIF de até 15 segundos
- **Rascunhos e histórico:** as anotações são salvas enquanto você trabalha e as capturas recentes reabrem pela janela da extensão
- **Claro, escuro e seis idiomas:** segue o tema do sistema e o idioma do Chrome

## Instalação

Instale o WideSnap pela **[Chrome Web Store](https://chromewebstore.google.com/detail/widesnap/onicbgkgciahihhpfajilabieiemfnea)**. É preciso ter o Chrome 130 ou mais recente, ou um navegador baseado em Chromium com as mesmas APIs de extensão.

<details>
<summary><b>Compilar a partir do código-fonte</b></summary>

<br>

Você precisa do Node.js `24.18.0` e do npm `11.11.1`.

```bash
git clone https://github.com/aliyilmazco/widesnap.git
cd widesnap
npm ci
npm run build
```

Depois abra `chrome://extensions`, ative o **Modo do desenvolvedor**, clique em **Carregar sem compactação** e escolha a pasta `dist`. Testes, verificações e estrutura do projeto estão no [guia de desenvolvimento](../development.md) (em inglês).

</details>

## Atalhos

| Ação | Windows, Linux, ChromeOS | macOS |
| --- | --- | --- |
| Capturar a página inteira | `Ctrl+Shift+S` | `⌘⇧S` |
| Capturar a área visível | `Ctrl+Shift+V` | `⌘⇧V` |
| Capturar uma região | `Ctrl+Shift+E` | `⌘⇧E` |
| Pausar ou retomar uma gravação | `Ctrl+Shift+P` | `⌘⇧P` |

A captura de região só começa pelo atalho. Você pode mudar as teclas, ou criar uma para parar a gravação, em `chrome://extensions/shortcuts`.

## Privacidade

- Capturas, rascunhos, histórico e gravações ficam no seu navegador. Não há servidor do WideSnap nem análise de uso, e a extensão não faz requisições de rede.
- O WideSnap só consegue ler uma página depois que você inicia uma captura. Ele nunca pede acesso a todos os sites.
- As gravações ficam guardadas por 24 horas e depois são limpas, a menos que você as exclua antes.
- As preferências podem ser sincronizadas entre os seus dispositivos pela sincronização do Chrome.

O texto completo está na [política de privacidade](../../PRIVACY.md) (em inglês).

<details>
<summary><b>Para que serve cada permissão</b></summary>

<br>

| Permissão | Uso |
| --- | --- |
| `activeTab` | ler a aba atual depois de um clique ou atalho seu |
| `downloads` | salvar os arquivos que você exporta |
| `storage` | guardar configurações, rascunhos e histórico |
| `scripting` | adicionar à página o assistente de captura quando necessário |
| `unlimitedStorage` | guardar capturas grandes e histórico |
| `tabCapture`, `offscreen` (opcional) | gravar uma aba; o Chrome pergunta na primeira vez |

</details>

## Limites

- Nas páginas do próprio Chrome e nas páginas de extensões, só a captura da área visível funciona.
- Páginas muito dinâmicas, listas virtualizadas e conteúdo incorporado de outros sites ainda podem gerar uma junção imperfeita.
- O WideSnap não funciona em janelas anônimas, então nada delas vai parar no seu histórico.

## Documentação

Os guias estão em inglês.

| Guia | Conteúdo |
| --- | --- |
| [Desenvolvimento](../development.md) | preparação, testes, estrutura do projeto e novos idiomas |
| [Arquitetura](../architecture.md) | como funcionam captura, junção, armazenamento e gravação |
| [Contribuir](../../CONTRIBUTING.md) | como propor uma mudança |
| [Política de privacidade](../../PRIVACY.md) | o que é guardado, onde e por quanto tempo |
| [Segurança](../../SECURITY.md) | como relatar uma vulnerabilidade em particular |
| [Suporte](../../SUPPORT.md) | onde tirar dúvidas |
| [Registro de alterações](../../CHANGELOG.md) | o que mudou em cada versão |

## Licença

[MIT](../../LICENSE). Os avisos dos pacotes incluídos estão em [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md).
