# 12 — CI/CD

Desenho de pipeline, não workflow implementado.

PR → validação de documentação/contratos → type check → testes domínio/contrato → integração efêmera → SAST/SCA/segredos → build reproduzível → SBOM/provenance/assinatura → staging → E2E/carga/DAST → gate de release → PR no repositório GitOps → reconciliação → smoke tests/SLO.

## Regras

Build uma vez e promova o mesmo digest. Não recompilar para “o mesmo” release em produção. Credenciais curtas via identidade federada do runner; permissões mínimas; actions/plugins pinados; PRs externos sem acesso a segredos. Separar identidade de build da identidade que aprova promoção. Proteger branches e ambiente de produção.

Para monorepo, mapear mudança → serviço → testes/consumidores impactados. Uma alteração de contrato compartilhado pode demandar várias imagens. Testes de banco usam migrations reais e não somente mocks. Guardar relatórios e hashes com política de retenção.

## Migrations

Expandir schema compatível → publicar leitores/escritores compatíveis → backfill controlado e verificável → mudar leitura sob flag → verificar reconciliação → contrair schema em release posterior. Banco não é revertido automaticamente porque um deployment falhou. Plano de restore/preservação de novos dados é obrigatório.

## Baseline e Antigravity

O projeto atual usa helpers do hosting e Worker. O pacote alvo não exige executá-los fora do seu ambiente nem copiar credenciais temporárias. Preserve o lockfile e registre o build local/CI antes de remover adapters. O histórico teve sucesso com build remoto após falha de upload de pacote volumoso; tratar isso como evidência operacional, não como garantia do novo pipeline.
