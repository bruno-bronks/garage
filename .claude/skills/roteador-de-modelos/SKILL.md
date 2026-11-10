---
name: roteador-de-modelos
description: Escolhe qual modelo Claude usar para uma tarefa, com esforço e custo estimado. Use quando for delegar trabalho a um subagente, quando perguntarem "qual modelo usar", "isso precisa de Opus?", "dá para usar Haiku aqui?", ou antes de abrir vários agentes em paralelo. Também use ao revisar se uma rota de código está pagando mais do que precisa.
---

# Roteador de modelos

Decide **qual modelo Claude** uma tarefa pede, **com que esforço**, e **por quê** —
de forma determinística, sem gastar uma chamada de API para decidir.

## Por que determinístico

Classificar a tarefa com um modelo para escolher qual modelo usar paga uma
chamada para economizar em outra. Num projeto de orçamento zero
(`adr/ADR-013`) isso não fecha, e torna a decisão irreproduzível: a mesma
tarefa poderia ser roteada diferente em duas execuções, sem ninguém saber por
quê.

As regras moram em `lib/router/roteador.mjs`, na constante `SINAIS`, como
tabela legível. Um roteador cujas regras não dá para ler é um roteador em que
não dá para discordar.

## Como usar

```bash
node scripts/rotear.mjs "investigar a condição de corrida na reserva de sequência"
node scripts/rotear.mjs --arquivos 40 --linhas 12000 "refatorar os componentes de pátio"
node scripts/rotear.mjs --teto media "decidir a arquitetura de cache"
```

Ou no código:

```js
import {rotearTarefa} from './lib/router/roteador.mjs';
const r = rotearTarefa({descricao: 'mexer na validação do token de sessão'});
// => nivel: 'complexa', modelo: 'claude-opus-5-5', esforco: 'high'
```

## As três regras que mandam nas outras

1. **Na dúvida, sobe.** Sinal fraco ou ausente nunca vira "é simples". O erro
   de rotear para baixo é silencioso — vem como resposta pior, não como
   exceção. O de rotear para cima aparece na fatura, onde é visível.

2. **Risco irreversível ignora tamanho.** Trocar uma string é trivial; trocar
   a string que decide autorização entre contas não é. Autenticação, isolamento
   entre contas, dinheiro, migração destrutiva, dado pessoal e produção escalam
   para `complexa` sozinhos, qualquer que seja o número de linhas.

3. **O nível `maxima` nunca é alcançado sozinho.** Fable 5.1 custa 2,5x o Opus
   na entrada e na saída. Só com `nivelMinimo: 'maxima'` explícito.

## Níveis

| Nível | Modelo | Esforço | Para que |
|---|---|---|---|
| `simples` | `claude-haiku-5-5` | `low` | Transformação mecânica: formatar, renomear local, classificar, extrair |
| `media` | `claude-sonnet-5-5` | `medium` | Implementação com padrão estabelecido, teste, correção de defeito conhecido |
| `complexa` | `claude-opus-5-5` | `high` | Arquitetura, concorrência, causa raiz desconhecida, **qualquer coisa com risco** |
| `maxima` | `claude-fable-5-1` | `high` | Só por pedido explícito |

## O que ele NÃO faz

Não mede qualidade. Ele não sabe se o nível barato dá conta da tarefa — aplica
regras que uma pessoa escreveu. **Saber** exigiria medir com uma eval sobre
tráfego real, e isso segue `not_run`. Não apresente a saída do roteador como
evidência de que o modelo escolhido é suficiente; ela é evidência de qual regra
foi aplicada.

A estimativa de custo também é estimativa: ignora cache de prompt (que reduz a
entrada em até 10x) e não separa tokens de raciocínio, cobrados como saída
mesmo quando não exibidos. Serve para comparar alternativas, não para prever
fatura.

## Ao delegar a um subagente

Rode o roteador antes de abrir o agente e passe o modelo que ele indicou. Se
discordar da indicação, **diga por quê** — o roteador existe para a decisão ser
discutível, não para ser obedecida.

Quando o teto rebaixar uma tarefa marcada como risco, o roteador devolve um
aviso. Esse aviso não é ruído: significa que alguém escolheu gastar menos num
lugar onde errar não tem volta.

## Tabela de preços

Copiada da documentação em `CACHE_EM` (ver `lib/router/modelos.mjs`), não
consultada ao vivo. Passados 90 dias, o roteador acrescenta um aviso pedindo
reconferência. Preço desatualizado num roteador cujo propósito é gastar menos
leva a escolher errado com confiança.
