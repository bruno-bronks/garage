# 22 — Visualização 3D, AR, VR e motion

## Quatro níveis de fidelidade, sempre identificados

1. Carroceria externa de catálogo: aproximação visual, sem garantia da variante real.
2. Esquema funcional interno: componentes e relações genéricas, rotulado ilustrativo.
3. Motor/conjunto segmentado: geometria compatível e mapping semântico revisado para a variante/revisão.
4. AR registrada: sobreposição no veículo físico com calibração e rastreamento verificados na tarefa/dispositivo.

Não avançar de nível apenas alterando uma legenda. A baseline opera nos dois primeiros e admite vínculo manual de malha específica; não demonstrou todos os motores OEM ou AR/VR.

## Pipeline de assets

Origem/licença → checksum original → variante conhecida/limites → GLB 2.0 com recursos incorporados → validação de geometria/materiais/normais → segmentação semântica → LOD/derivados → QA por vistas/dispositivos → publicação imutável por hash/CDN. Manter original separado dos derivados. Draco/Meshopt exigem decoder e validação; o importador atual os rejeita, portanto não ativar compressão incompatível silenciosamente.

Carro aparentemente sem capô/teto exige conferir geometria presente, materiais, alpha, normais, backface culling, câmera e orientação. DoubleSide não cria uma peça que não existe. Transparência deve preservar visualização de peças internas sem afirmar que as posições são exatas. Clonar materiais para overlays e restaurar o material original correto.

## Contrato de mapping

Campos mínimos: tenant ou catálogo licenciado, vehicle_variant_revision_id, engine_code confirmado, asset_hash, asset_revision, component_semantic_id, mesh/primitive IDs, transform, units, axis_convention, origin, scale, source_document_revision/page, reviewed_by, reviewed_at, validation_status e limites. Qualquer divergência invalida precisão e retorna ao esquema ilustrativo. O lado é definido na posição do ocupante olhando para a frente, independentemente da câmera.

Uma bbox em foto não é coordenada 3D. Projetar para a malha exige estimativa/validação de câmera, pose, peça visível e transformações; oclusão e ambiguidade produzem candidato para revisão. Foto única não revela interior/parte oculta. Reconstrução multi-view é pipeline externo separado, com direitos de imagem e validação, sem inferir conexões do fabricante.

## Estado e destaque

Número do caso/avaria + texto + cor. Causa proposta e causa confirmada têm estados distintos. Múltiplos casos podem apontar ao mesmo componente; remover destaque somente quando todos os casos relevantes estiverem validados. Seleção manual para exploração é visualmente distinta do defeito registrado. Não pintar peça externa para representar uma falha interna desconhecida.

## AR

Fase inicial: alinhamento manual/marker em bancada, depois registro e tracking. Calibrar em objeto de referência conhecido; medir erro espacial e drift por dispositivo/iluminação/oclusão. O limiar aceitável depende de peça e tarefa e precisa de validação de engenharia; não inventar tolerância universal. Tracking perdido suspende overlay e informa o operador. A câmera não comprova continuidade elétrica, compressão, pressão ou estado de alta tensão.

## VR e motion

VR permite explorar, ampliar e separar conjuntos, consultar evidências e treinar procedimentos aprovados. Não identifica defeito por existir um ambiente imersivo. Motion inclui transições de câmera, seleção e animação didática de fluxos; respeitar reduced-motion, conforto e feedback de tracking. “Motions” como produto específico permanece decisão aberta; nenhum fornecedor com esse nome foi assumido.

## Performance e QA

Progressive loading e LOD; texturas com orçamento por dispositivo; suspender animação fora da tela; descarregar geometry/material/texture; cancelamento de carregamento; fallback 2D; contexto WebGL perdido; testes com carros claros/escuros e zoom. Medir download, memória GPU e tempo até interação; o pacote atual volumoso não é orçamento-alvo. Diagramas reais exigem referência, geometria e revisão profissional antes de alegar exatidão.
