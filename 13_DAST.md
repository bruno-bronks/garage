# 13 — DAST e testes dinâmicos

Somente em staging explicitamente autorizado, com dados sintéticos e contas segregadas por papel/tenant. Não apontar scanners para provedores OEM, IA ou bancos de terceiros sem autorização específica.

## Cobertura

Sessão expirada/revogação; CSRF/CORS; BOLA/IDOR; mass assignment; papel insuficiente; repetição de pagamento; revisão de orçamento antiga; corrida na entrega; upload malicioso; MIME falso/polyglot; GLB com recursos externos; SSRF por URL técnica/MCP; HTML/SVG de fornecedor; prompt injection em PDF/OCR; vazamento de segredo/log; paginação/filtros cruzados; signed URL reutilizada fora do escopo.

Use ZAP ou ferramenta equivalente, complementada por testes autenticados e cenários de negócio manuais. DAST genérico não percebe sozinho que um job não foi autorizado. Ferramentas e versões são fixadas no relatório.

## Execução

Enumerar alvos/escopo/janela; capturar baseline; executar varredura passiva e depois ativa conforme autorização; confirmar achados; ligar a FR/INV; corrigir; retestar; registrar falsos positivos com justificativa. Dados produzidos ficam identificados e têm rotina de limpeza aprovada; nunca apagar dados reais para “zerar” o ambiente.

## Saída

Relatório de achados confirmados, severidade, reprodução sanitizada, correção, revalidação e riscos remanescentes. G13 só passa com evidência, não por ausência de erros HTTP no smoke test.
