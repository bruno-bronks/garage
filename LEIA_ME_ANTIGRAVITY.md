# Bronk’s Garage — código e modelos para o Antigravity

Exportação da versão 30 em 09/11/2026. Commit: `2b01de05447e235c7e5505eee697c47f62adc825`.

## Conteúdo e abertura

Este pacote contém os arquivos versionados do projeto, incluindo código, testes, lockfile, scripts, configuração de hospedagem e 14 arquivos GLB em `public/assets/`. Os caminhos originais foram preservados. Não mover os modelos para outra pasta sem atualizar o catálogo.

1. Extraia o ZIP no computador e abra a pasta `bronks-garage` no Antigravity.
2. Extraia o pacote de documentação de engenharia entregue separadamente. Coloque AGENTS.md na raiz e preserve os demais documentos juntos em docs/, ajustando links relativos se necessário.
3. Comece pelo prompt ANTIGRAVITY_START.md. Exija leitura, confronto com a baseline e revisão das specs antes de implementar.
4. O README.md original contém registros históricos, inclusive descrições antigas. Para o estado atual use a auditoria da documentação e o código; não trate cada parágrafo antigo como descrição atual.

## Execução local — após a análise das especificações

Requisito declarado: Node.js >=22.13.0 e npm. Em um clone limpo o perfil padrão é portable. No terminal da pasta do projeto:

```bash
npm run install:ci
node --test tests/*.test.mjs
npm run dev
```

O comando dev configura porta 5173 no perfil portable; use a URL efetivamente informada pelo terminal. Para gerar build, use `npm run build` após configurar as dependências e integrações necessárias. Não foi executada instalação/build novo no computador de destino nesta exportação; compatibilidade e disponibilidade de pacotes devem ser verificadas nele.

## Integrações e dados

- Não há chaves reais neste pacote. `.env.example` é somente um exemplo. Configure segredos no backend conforme a documentação; não cole chaves no chat do agente ou no frontend.
- O backend usa Cloudflare Workers e binding D1 DB. Uma exportação do código não exporta os segredos nem o banco hospedado. Integrações, identidade e cofre precisam de configuração própria no novo ambiente.
- A configuração `.openai/hosting.json` preserva a identidade do projeto existente; não é uma credencial e não deve ser usada para publicar outra instalação sem revisar o destino.
- Cadastros operacionais locais ficam no navegador; fotos e modelos importados podem estar no IndexedDB. Esses dados não fazem parte do repositório. Use os recursos de exportação do sistema e preserve também os anexos. O JSON dos cadastros sozinho não inclui os binários do IndexedDB.
- Os GLBs desta exportação são os arquivos versionados, não todos os modelos que possam ter sido importados em um navegador. Preservar atribuições e revisar licenças antes da distribuição comercial.

## Verificação desta entrega

149 testes existentes aprovados, zero falhas. GLBs com cabeçalho GLB 2.0 e tamanho declarado conferidos. ZIP testado e manifesto SHA-256 incluído. Não houve alteração do aplicativo, publicação ou certificação de fidelidade 3D/OEM. Não foram incluídos Git, node_modules, caches, build ou estado local de execução; as dependências são instaladas a partir do lockfile.
