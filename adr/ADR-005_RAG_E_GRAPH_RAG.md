# ADR-005 — RAG híbrido filtrado por aplicabilidade antes de GraphRAG.

Status: PROPOSTO. Data: 09/11/2026. Revisores: arquitetura, owner de domínio, segurança/plataforma conforme impacto. Não há aprovação presumida.

## Contexto
Pergunta de variante específica exige fonte correta; similaridade ou resumo global pode ser enganoso.

## Alternativas
Alternativas: LLM sem fontes, vector-only sem filtro, RAG híbrido, GraphRAG adicional por benchmark.

## Decisão proposta
Índice inicial com FTS/vetores e fontes licenciadas; grafo só se mostrar ganho multi-hop.

## Consequências e condição de revisão
Corpus/licenças/anotação custam operação; entidade extraída é candidata, não conexão física validada.

## Evidências necessárias
Contrato e ownership; cenários negativos/concorrentes; custo/latência medidos quando aplicável; migração/retorno; fonte/licença; revisão de segurança. Registrar a decisão final e o motivo de rejeitar alternativas, não apenas trocar PROPOSTO por APROVADO automaticamente.
