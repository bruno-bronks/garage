-- Fatia F-01 — colunas que a tela de recepção já grava e o núcleo não tinha.
--
-- POR QUE EXISTE: ao ligar `public/reception-page.js` ao Core, o formulário
-- mostrou campos sem destino. AGENTS.md é explícito — "não apagar o sistema
-- atual; migrar por fatias e preservar regressões" — então ou o núcleo passa a
-- carregar esses dados, ou a migração perde informação que a oficina já usa.
--
-- O que entra, e de onde vem no formulário atual:
--   veiculo.modelo_ref     <- select "Representação 3D disponível"
--   ordem_servico.recebido_por <- "Recebido por *" (obrigatório na tela)
--   ordem_servico.combustivel  <- select "Combustível na entrada"
--   ordem_servico.observacoes  <- "Condições gerais / observações de entrada"
--
-- `recebido_por` é TEXTO LIVRE, e não referência a usuario(id), de propósito:
-- na recepção quem recebe o carro pode não ter conta no sistema. Isto é
-- registro do que foi declarado, NÃO prova de identidade — a identidade
-- autenticada da ação continua sendo `auditoria.ator_id`. Confundir os dois
-- seria repetir o erro de D-10 numa coluna.
--
-- Nullable em todas: as linhas gravadas antes desta migration existem e são
-- válidas. NOT NULL aqui exigiria inventar valor para o passado.

ALTER TABLE veiculo ADD COLUMN modelo_ref TEXT;

ALTER TABLE ordem_servico ADD COLUMN recebido_por TEXT;
ALTER TABLE ordem_servico ADD COLUMN combustivel TEXT;
ALTER TABLE ordem_servico ADD COLUMN observacoes TEXT;
