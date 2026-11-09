# 18 — Feedback de usuários e operação

Cada relato registra tenant/OS quando permitido, contexto, versão da UI/modelo/prompt/corpus, categoria, impacto e evidência sanitizada. Feedback não altera diretamente labels do dataset nem confirma uma falha mecânica.

Categorias: identificação incorreta; leitura ilegível; falso positivo/negativo de avaria; lado errado; fonte técnica inaplicável; hipótese sem suporte; UX/acessibilidade; divergência de sincronização; valor/escopo; falha operacional.

Triagem por produto + profissional de domínio: segurança imediata, bug reproduzível, limitação conhecida, melhoria ou solicitação fora de cobertura. Registrar discordância entre anotadores. Usuário pode reportar erro sem que isso treine automaticamente um modelo com seus dados.

Fluxo: captar → classificar → reproduzir → ligar FR/spec/teste → corrigir ou planejar → avaliar em corpus separado → informar conclusão. Dados pessoais só são coletados quando necessários e com política definida. Não copiar fotos/relatórios reais para issue pública.

Medir taxa de correção por categoria, tempo de triagem e reincidência. Não otimizar somente satisfação: uma resposta confiante e errada pode ser mais perigosa que uma abstenção correta.
