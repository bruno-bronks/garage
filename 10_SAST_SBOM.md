# 10 — SAST, SCA, segredos e SBOM

Status: plano. Nenhum relatório SAST/SCA/SBOM foi gerado nesta entrega documental.

## Pipeline proposto

1. Secret scanning no diff e no histórico relevante; bloquear credencial real, não publicar seu valor na saída.
2. SAST de TS/JS/Python (por exemplo CodeQL e/ou Semgrep, evitando duas regras idênticas como falsa independência).
3. SCA do lockfile, imagem base, bibliotecas vendorizadas e dependências de build. Incluir Three.js vendorizado, não só `package.json`.
4. SBOM CycloneDX ou SPDX por imagem/artefato; escolher uma representação canônica e versão aceita pelo consumidor.
5. Assinar artefato e provenance ligados ao commit, builder e entradas. SLSA é referência de requisitos, não selo obtido por escrever o nome.
6. Inventariar modelos, prompts, corpus, embeddings, licença dos GLBs e fontes OEM em manifests específicos associados ao SBOM.

## Resultado mínimo

Digest da imagem; commit; lockfile; ferramenta/versão; relatório normalizado; componentes/licenças; vulnerabilidades exploráveis e tratamento; assinatura/provenance; responsável; data. Não incluir chaves, fotos ou relatórios de clientes no SBOM público.

## Tratamento

Crítico/alto explorável bloqueia promoção. Exceção documentada somente com responsável, controle compensatório, escopo e expiração; risco de tenant, execução remota ou segredo exposto exige correção/isolamento imediato. Detectar licença não equivale a possuir direito de distribuir um GLB ou manual.

Atualizações são PRs com impacto em contrato, renderização e avaliações. Nenhum auto-merge de SDK de IA sem regressão do corpus. Auditoria de dependências e teste de segurança têm finalidades diferentes e ambos permanecem necessários.
