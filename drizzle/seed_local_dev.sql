-- FIXTURE DE DESENVOLVIMENTO LOCAL. Nao e dado real e nao vai para producao.
--
-- A-02 de 36: a primeira prova NAO migra dados reais da oficina. Tudo aqui e
-- sintetico e rotulado como tal. Nomes e telefone sao inventados.
--
-- Uso (PowerShell, na raiz do projeto):
--   npx wrangler d1 execute DB --local --persist-to .wrangler/state `
--     --config dist/server/wrangler.json --file=./drizzle/seed_local_dev.sql

INSERT OR IGNORE INTO conta(id, nome, criado_em)
  VALUES ('conta-dev', 'Oficina de Desenvolvimento', '2026-11-09T12:00:00.000Z');

INSERT OR IGNORE INTO filial(id, conta_id, nome, criado_em)
  VALUES ('filial-dev', 'conta-dev', 'Matriz', '2026-11-09T12:00:00.000Z');

-- Dois usuarios de proposito: com um so, a regra de quatro olhos nunca seria
-- exercitada, e a entrega passaria sempre marcada como sem segregacao.
INSERT OR IGNORE INTO usuario(id, email, nome, criado_em) VALUES
  ('user-dev-gestor',  'gestor@local.invalid',  'Gestor de Teste',  '2026-11-09T12:00:00.000Z'),
  ('user-dev-revisor', 'revisor@local.invalid', 'Revisor de Teste', '2026-11-09T12:00:00.000Z');

INSERT OR IGNORE INTO membership(id, usuario_id, conta_id, filial_id, papel, criado_em) VALUES
  ('mb-dev-gestor',  'user-dev-gestor',  'conta-dev', NULL, 'gestor',  '2026-11-09T12:00:00.000Z'),
  ('mb-dev-revisor', 'user-dev-revisor', 'conta-dev', NULL, 'revisor', '2026-11-09T12:00:00.000Z');

INSERT OR IGNORE INTO cliente(id, conta_id, nome, telefone, email, criado_em, atualizado_em)
  VALUES ('cliente-dev', 'conta-dev', 'Cliente Ficticio', '11900000000', NULL,
          '2026-11-09T12:00:00.000Z', '2026-11-09T12:00:00.000Z');

INSERT OR IGNORE INTO veiculo(id, conta_id, cliente_id, placa, marca, modelo, cor, ano, km, criado_em)
  VALUES ('veiculo-dev', 'conta-dev', 'cliente-dev', 'ABC1D23', 'VW', 'Polo', 'Prata', 2020, 50000,
          '2026-11-09T12:00:00.000Z');
