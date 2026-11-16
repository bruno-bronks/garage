# 34 — Assets GLB e licenças

Leitura de metadados e hash dos GLBs recuperados; não houve renderização, validação física, auditoria de todos os nomes de malha ou confirmação de correspondência OEM nesta rodada. Ausência de URL HTTP nos metadados não prova segurança completa do asset.

| Arquivo | Bytes | Malhas | Nodes | URI HTTP externa | SHA-256 |
|---|---:|---:|---:|---|---|
| `accent-2013.glb` | 25705284 | 64 | 64 | não encontrado | `36f2918e355ea16e04604db22bb2ea02cb9eacce4d7439e8d5a0fa96774e0f03` |
| `bmw-x5-2019.glb` | 6103044 | 47 | 47 | não encontrado | `336ed94fbd8a952c2cc8681c0b7edc77f95f14f8e8f441a2613c75b0147e5426` |
| `byd-original.glb` | 8026776 | 1 | 1 | não encontrado | `71dcae10f555e06ff8531ed2e802378b71a400672eee7ec9392aef6777c1224f` |
| `byd-studio.glb` | 9747088 | 1 | 1 | não encontrado | `0c7ba42eb2f3c1c764b94cc203dad7c85328c9a31ccbe68b9e7fad20a649ab03` |
| `chevrolet-onix.glb` | 8747252 | 126 | 126 | não encontrado | `c20be79987fbac3a4e9b8cd2b50b8f10933894fdbe39650278a8d06506d919e9` |
| `cobalt-ltz-2014.glb` | 18554288 | 150 | 150 | não encontrado | `1bbff6c20fc262a6689bd6d22975fbd8b441a40dabd073df1942c7186cf0dc5a` |
| `corolla-e180-2014.glb` | 19974588 | 59 | 59 | não encontrado | `ac03d095415468a1912e6efb467c7eb7400a094537eeb50c5d1f4f5b66400daa` |
| `evoque-2011.glb` | 2814348 | 55 | 55 | não encontrado | `eaea4da36378974ea27c9d34e3e5520b773d3617c498c14ea70d7a90b3683cda` |
| `fit-sport-2009.glb` | 9615728 | 146 | 146 | não encontrado | `0f97f1794601d883d55e7dfe1d21fe02c8b55f0abce7e4008488962bc000fee7` |
| `jetta-2024.glb` | 11439620 | 139 | 139 | não encontrado | `ab0e81a2c2f33d1083271024d75618a6904dbb0127b3e9c46ecc82dbafb8f7df` |
| `peugeot-206-2000.glb` | 11382836 | 44 | 44 | não encontrado | `3844390ab7108bd107f979b79b5df47583e8b6d2fd4ac7704853bc6991893b7f` |
| `polo-gti-2011.glb` | 8854340 | 178 | 178 | não encontrado | `b6d249d1dd9fe3a96ebb5c60574f3aa93646ea70bb4d938ca11e28889199b057` |
| `saveiro-2022.glb` | 10546504 | 100 | 100 | não encontrado | `2d0914c37a8262ca69c6b9f73698cebfdec85d5ff83d1eb0b28cd688d654d038` |
| `versa-2015.glb` | 20821152 | 302 | 302 | não encontrado | `00d7d6e2d2baf2a70085fbb051661b1cf4dcd057a6aa60b9888134f092c0c7a4` |

## Direitos e fidelidade

Há créditos de origem do BYD no aplicativo. Antes de redistribuir comercialmente qualquer arquivo, validar autor, licença exata, versão, atribuição, permissão de derivados e restrições; status por asset: PENDENTE de auditoria documental. Não inferir licença pelo nome do arquivo ou pelo acesso ao download. Não foram incluídos GLBs neste pacote de documentação.

Contagem de malhas/nodes não comprova segmentação por peça, interior completo, topologia correta ou pinagem. Cada mapping precisa de identificação da variante/motor, asset revision, semântica e revisão conforme 22_3D_AR_VR_MOTION.md.

---

# Registro de auditoria de licença

Aberto em 16/11/2026. **Procedência informada pelo responsável: os arquivos
vieram de clientes.**

## Por que isso ainda não libera

Procedência não é permissão, e são três coisas distintas:

1. **Entregar não é autorizar.** Um cliente enviar o arquivo não concede uso,
   derivação nem publicação.
2. **O cliente pode não deter os direitos.** Se ele obteve de um banco de
   modelos, as restrições daquele banco continuam valendo — e muitos proíbem
   uso comercial ou redistribuição.
3. **São veículos de marcas reais.** A aparência de um veículo tem proteção
   própria em várias jurisdições, independente de quem modelou a malha.

A regra do próprio documento continua valendo: *"Não inferir licença pelo nome
do arquivo ou pelo acesso ao download."*

## Estado em 16/11/2026

Os 14 GLBs **não estão versionados** (`.gitignore`) e **não estão na VPS**.
Desde `d916825`, `/assets/` exige sessão (`auth_request`), o que muda o alcance
de "a internet inteira" para "quem tem conta" — **mitigação, não auditoria**.
Se a licença for restritiva, servir a usuários autenticados de um sistema
comercial continua sendo uso comercial.

## O que fecha o gate, por arquivo

| Campo | O que precisa estar escrito |
|---|---|
| **Quem entregou** | Cliente identificável, e quando |
| **Permissão escrita** | Mensagem, contrato ou e-mail em que o cliente autoriza uso no sistema. Verbal não serve: quem autoriza hoje pode não lembrar amanhã |
| **Origem declarada pelo cliente** | Onde ELE obteve. "Não sei" é resposta válida e **bloqueia** |
| **Licença da origem** | O texto da licença daquele banco/autor, se houver |
| **Permite uso comercial** | Sim / Não / Desconhecido |
| **Permite exibição a terceiros** | O cliente dono do carro verá o modelo; outros clientes também? |

## Regra de decisão

**Só vai ao ar o asset com permissão escrita E licença de origem compatível.**
`Desconhecido` tem o mesmo efeito que `Não`: não publica.

Não é rigor excessivo — é a mesma disciplina que o projeto aplica a `not_run`
em teste. Ausência de evidência não vira evidência de ausência de restrição.

## Caminho mais curto, se a auditoria travar

Substituir por modelos de licença inequívoca (CC0, ou modelados internamente).
A fidelidade cai; a tela já funciona sem 3D, com inspeção por lista. Perder
precisão visual é menos grave que redistribuir sem direito.

## Registro

| Arquivo | Quem entregou | Permissão escrita | Origem declarada | Licença da origem | Uso comercial | Status |
|---|---|---|---|---|---|---|
| `accent-2013.glb` |  |  |  |  |  | PENDENTE |
| `bmw-x5-2019.glb` |  |  |  |  |  | PENDENTE |
| `byd-original.glb` |  |  |  |  |  | PENDENTE |
| `byd-studio.glb` |  |  |  |  |  | PENDENTE |
| `chevrolet-onix.glb` |  |  |  |  |  | PENDENTE |
| `cobalt-ltz-2014.glb` |  |  |  |  |  | PENDENTE |
| `corolla-e180-2014.glb` |  |  |  |  |  | PENDENTE |
| `evoque-2011.glb` |  |  |  |  |  | PENDENTE |
| `fit-sport-2009.glb` |  |  |  |  |  | PENDENTE |
| `jetta-2024.glb` |  |  |  |  |  | PENDENTE |
| `peugeot-206-2000.glb` |  |  |  |  |  | PENDENTE |
| `polo-gti-2011.glb` |  |  |  |  |  | PENDENTE |
| `saveiro-2022.glb` |  |  |  |  |  | PENDENTE |
| `versa-2015.glb` |  |  |  |  |  | PENDENTE |

Enquanto houver `PENDENTE`, o asset **não é publicado** — nem versionado, nem
copiado para a VPS.
