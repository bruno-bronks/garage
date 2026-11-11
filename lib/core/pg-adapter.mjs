// OB-25 — adaptador PostgreSQL com a mesma superfície que o repositório já
// consome do D1: `prepare` / `bind` / `first` / `all` / `run` / `batch`.
//
// POR QUE ISTO CABE EM UM ARQUIVO: porque OB-21 segurou. Todo o SQL do projeto
// vive em `repositorio.mjs`; trocar o motor é escrever este adaptador, não
// varrer o código. A regra foi escrita para o isolamento entre contas — este é
// o efeito colateral que ela pagou.
//
// O QUE ESTE ARQUIVO NÃO FAZ: não cria conexão, não lê configuração, não sabe
// senha. Recebe um `pool` pronto. Quem o constrói decide host, TLS e
// credencial — e é lá que OB-31 (banco fechado para a internet) se cumpre, não
// aqui.
//
// ---------------------------------------------------------------------------
// O TENANT DO RLS NÃO PODE VIR DA ALEGAÇÃO DO CLIENTE
//
// Esta é a decisão central do arquivo, e a mais fácil de errar.
//
// A tentação é: ler `X-Tenant-Id`, pôr em `app.conta_id`, deixar o RLS filtrar.
// Isso INVERTE a proteção — o RLS passaria a liberar exatamente a conta que o
// atacante escolheu, e OB-28 (remover o filtro da aplicação e ainda assim não
// vazar) falharia, porque o banco estaria obedecendo ao atacante.
//
// Por isso são DUAS variáveis, definidas em momentos diferentes:
//
//   app.usuario_id — da sessão validada NO SERVIDOR, antes de qualquer leitura
//                    de negócio. É o que as políticas de `membership` usam.
//   app.conta_id   — definida SÓ DEPOIS de o membership provar que aquele ator
//                    pertence àquela conta. É o que as políticas de negócio usam.
//
// A alegação do cliente serve para escolher QUAL membership consultar. Nunca
// para definir o escopo do banco.
// ---------------------------------------------------------------------------

// `COUNT(*)` no PostgreSQL é `bigint`, e o driver devolve STRING para não
// perder precisão acima de 2^53. Sem esta linha, `COUNT(*)` volta '1' e
// qualquer comparação estrita com número falha — em teste E em produção.
//
// Converter é seguro AQUI porque todo bigint que este sistema lê é contagem,
// sequência, revisão, ano ou quilometragem: nenhum chega perto de 2^53. Se
// algum dia existir identificador ou valor monetário em bigint, esta linha
// precisa sair e o tratamento vira por coluna.
//
// Fica no ADAPTADOR, não no arnês de teste, de propósito: configurar só no
// teste faria o teste medir coisa diferente da produção — exatamente o defeito
// do `.catch?.()` que já apareceu uma vez neste projeto.
// A importação é TARDIA de propósito: com `import pg` no topo, este módulo
// deixaria de carregar sem `node_modules`, e a suíte perderia a propriedade de
// rodar só com a biblioteca padrão — `traduzirSql` é usado também no modo
// SQLite. Configurar uma vez, antes da primeira consulta, dá o mesmo efeito.
let tiposConfigurados = false;
async function configurarTipos() {
  if (tiposConfigurados) return;
  tiposConfigurados = true;
  try {
    const {default: pg} = await import('pg');
    pg.types.setTypeParser(pg.types.builtins.INT8, valor => Number(valor));
  } catch {
    // Sem o driver instalado nao ha tipos a configurar: e o caso dos testes
    // que exercitam o adaptador com um pool falso. Falhar aqui faria o
    // adaptador exigir `pg` para ser TESTADO, nao so para ser usado.
  }
}

const VARIAVEIS = Object.freeze(['app.usuario_id', 'app.conta_id']);

/**
 * Traduz o SQL que o repositório escreve (dialeto SQLite/D1) para PostgreSQL.
 *
 * As três construções abaixo foram MEDIDAS no código, não supostas — ver
 * `40_RELATORIO_PRE_FATIA_POSTGRESQL_E_RLS.md`, §2.3.
 */
export function traduzirSql(sql) {
  let texto = String(sql);

  // PRAGMA não existe: PostgreSQL impõe chave estrangeira sempre.
  texto = texto.replace(/PRAGMA\s+[^;]+;?/gi, '');

  // `INSERT OR IGNORE` -> `INSERT ... ON CONFLICT DO NOTHING`.
  let eraInsertOrIgnore = false;
  texto = texto.replace(/INSERT\s+OR\s+IGNORE\s+INTO/gi, () => {
    eraInsertOrIgnore = true;
    return 'INSERT INTO';
  });

  // `?` -> `$n`, pulando o que está dentro de literal de texto: uma
  // interrogação em 'e aí?' não é marcador, e trocá-la corromperia o dado.
  let n = 0;
  let saida = '';
  let dentroDeAspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === "'") {
      // '' dentro de literal é aspa escapada, não fim do literal.
      if (dentroDeAspas && texto[i + 1] === "'") {
        saida += "''";
        i++;
        continue;
      }
      dentroDeAspas = !dentroDeAspas;
      saida += c;
      continue;
    }
    if (c === '?' && !dentroDeAspas) {
      saida += `$${++n}`;
      continue;
    }
    saida += c;
  }
  texto = saida;

  // Parâmetro em `IS NULL` precisa de tipo explícito, senão o PostgreSQL
  // responde "could not determine data type of parameter" — e só quando
  // AQUELE filtro é exercitado, não na carga do módulo.
  texto = texto.replace(/(\$\d+)(\s+IS\s+NULL)/gi, '$1::text$2');

  if (eraInsertOrIgnore && !/ON\s+CONFLICT/i.test(texto)) {
    texto = `${texto.replace(/;\s*$/, '')} ON CONFLICT DO NOTHING`;
  }
  return texto;
}

const ehLeitura = sql => /^\s*(SELECT|WITH)/i.test(sql) || /RETURNING/i.test(sql);

/** Monta o objeto com a forma do binding D1, amarrado a UMA conexão. */
function criarDb(cliente) {
  async function executar(sql, valores) {
    // O erro do driver sobe INTEIRO, com `code` e `constraint`. Engoli-los
    // faria toda violação virar conflito genérico, e a tradução de domínio
    // em `repositorio.mjs` não teria como casar (40, §6).
    return cliente.query(traduzirSql(sql), valores);
  }

  function declaracao(sql, valores) {
    return {
      sql,
      valores,
      async first() {
        const r = await executar(sql, valores);
        return r.rows?.[0] ?? null;
      },
      async all() {
        const r = await executar(sql, valores);
        return {results: r.rows ?? []};
      },
      async run() {
        const r = await executar(sql, valores);
        // `rowCount` do pg ocupa o lugar de `meta.changes` do D1. Sem este
        // mapeamento, `revogarSessao` passaria a relatar zero para sempre —
        // sem erro, sem teste vermelho, sem ninguém perceber (40, §2.4).
        return {
          success: true,
          meta: {changes: Number(r.rowCount ?? 0)},
          results: ehLeitura(sql) ? (r.rows ?? []) : undefined,
        };
      },
    };
  }

  return {
    prepare(sql) {
      return {
        bind: (...valores) => declaracao(sql, valores),
        first: () => declaracao(sql, []).first(),
        all: () => declaracao(sql, []).all(),
        run: () => declaracao(sql, []).run(),
      };
    },

    /**
     * Tudo-ou-nada, como o `batch()` do D1 — mas aqui com transação de
     * verdade, que é um dos ganhos de sair do D1 (ADR-014).
     */
    async batch(declaracoes) {
      await cliente.query('BEGIN');
      try {
        const saidas = [];
        for (const d of declaracoes) saidas.push(await d.run());
        await cliente.query('COMMIT');
        return saidas;
      } catch (erro) {
        await cliente.query('ROLLBACK').catch(() => {});
        throw erro;
      }
    },
  };
}

/**
 * Cria o adaptador.
 *
 * @param {{pool: {connect: () => Promise<object>}}} opcoes pool do `pg`.
 */
export function criarAdaptadorPg({pool}) {
  if (!pool?.connect) throw new Error('adaptador PostgreSQL exige um pool com connect()');

  return {
    /**
     * Executa uma requisição inteira sobre UMA conexão.
     *
     * A conexão é dedicada porque `app.usuario_id` e `app.conta_id` são estado
     * de sessão: com o pool escolhendo conexão a cada consulta, metade das
     * consultas rodaria fora do escopo, e o RLS devolveria zero linhas de
     * forma intermitente — o pior modo de falha possível, porque parece bug de
     * dado e não de configuração.
     */
    async comRequisicao(fn) {
      await configurarTipos();
      const cliente = await pool.connect();
      const definir = (nome, valor) =>
        // `set_config(..., false)` = escopo de sessão, não de transação: o
        // valor precisa sobreviver entre as consultas da mesma requisição.
        cliente.query('SELECT set_config($1, $2, false)', [nome, String(valor ?? '')]);

      try {
        return await fn({
          db: criarDb(cliente),
          /** Da sessão validada no servidor. Nunca de cabeçalho. */
          definirAtor: usuarioId => definir('app.usuario_id', usuarioId),
          /** SÓ depois de o membership confirmar. Nunca da alegação do cliente. */
          definirConta: contaId => definir('app.conta_id', contaId),
        });
      } finally {
        // Conexão que volta ao pool carregando o tenant da requisição anterior
        // é vazamento entre contas pela porta dos fundos. A limpeza roda mesmo
        // quando o trabalho falhou, e o erro dela não mascara o original.
        try {
          await cliente.query(
            'SELECT set_config($1, $2, false), set_config($3, $4, false)',
            [VARIAVEIS[0], '', VARIAVEIS[1], ''],
          );
        } catch {
          // Conexão já quebrada: nada a limpar, e o pool a descarta.
        }
        cliente.release();
      }
    },
  };
}
