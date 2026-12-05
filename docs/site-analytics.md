# Medição das páginas de eventos

Escopo: /eventos/, /eventos-proposta/ e /obrigado/. A plataforma administrativa e outras páginas do domínio não foram instrumentadas.

## Estado

O código está configurado localmente para o fluxo G-XF9Z9R0W8S, informado pelo usuário. A ativação depende da publicação e da validação em Tempo real/DebugView. O usuário confirmou que ajustou as opções de medição otimizada solicitadas. A inspeção pública do GTM identificou AW-18586754751, sem G-... visível; isto não substitui uma auditoria autenticada do Google Analytics/GTM.

## Ativar GA4 sem duplicar a tag

1. Abrir analytics.google.com → Administrador → Coleta e modificação de dados → Fluxos de dados → fluxo Web de ritocafe.shop. Copiar o ID de medição G-... (não o número da propriedade).
2. Se não houver propriedade/fluxo, criar um fluxo Web para https://ritocafe.shop. A página inicial da campanha continua /eventos/.
3. Antes da ativação, revisar Medição otimizada no fluxo: manter visualizações de página, rolagem e engajamento; DESATIVAR cliques de saída e interações com formulários para este fluxo. Os links do WhatsApp incluem mensagens do visitante: coleta automática de link_url pode levar dados pessoais ao Analytics. O código customizado classifica o destino sem transmitir a URL, textos ou valores de campos.
4. Usar um único responsável pela configuração GA4: se não houver tag GA4 no GTM, preencher measurementId no arquivo canônico eventos-proposta/analytics-config.js e manter configureHere:true. Reutiliza o carregador Google existente. Se a tag base GA4 já for configurada no GTM, informar o mesmo ID e configureHere:false, deixando o page_view inicial a cargo do GTM. Não instalar outro script Google ou outro page_view manual.
5. Executar python3 tools/sync_eventos.py e publicar. O arquivo canônico replica para /eventos/; /obrigado/ carrega os dois arquivos de /eventos/.
6. Validar DebugView/Tag Assistant e Tempo real com sessão de teste: chegada a /eventos/, navegação, WhatsApp, formulário com falha, formulário com sucesso. Confirmar um page_view por carregamento e generate_lead apenas com confirmação. Atualizar /obrigado/ e acessar diretamente não deve gerar novo lead. Verificar recebimento do e-mail.
7. Marcar generate_lead como evento principal. whatsapp_click representa intenção de contato, não conversa confirmada. Não importar generate_lead como uma segunda conversão primária no Google Ads se já existe a conversão direta AW/label para o mesmo envio.

Não é possível garantir 100% dos visitantes/hits: bloqueadores, consentimento, restrições do navegador, falhas de rede e fechamento precoce podem impedir coleta. O marcador de deduplicação indica enfileiramento no navegador, não recibo de entrega do Analytics. Validar o processamento real após publicação.

## Eventos

| Evento | Momento |
| --- | --- |
| page_view | Configuração base GA4, uma vez por carregamento |
| whatsapp_click | Clique nos links WhatsApp (incluindo resumo e rodapé) |
| instagram_click | Clique em Instagram Rito/parceiro |
| navigation_click / cta_click / button_click | Demais links e botões identificados |
| gallery_interaction | Abrir foto, próxima/anterior, fechar, pausar galeria |
| occasion_select / drink_select | Seletores de ocasião/bebida e controles relacionados |
| quote_update | Mudança concluída de pessoas/bebidas/cookies, sem cada movimento do slider |
| quote_summary / quote_edit | Frente e verso da carta no mobile |
| lead_form_start | Primeira interação no formulário por carregamento |
| lead_form_attempt | Tentativa válida de envio, antes da resposta do servidor |
| lead_form_error | Falha de configuração ou envio, sem detalhes pessoais |
| generate_lead | Marcador de envio confirmado válido na página de agradecimento |
| section_view | Seção entra na área central da tela, uma vez por carregamento |

Parâmetros customizados seguros: action_id, section_id, form_id, error_type, control_id, source_page. Criar dimensões personalizadas de escopo evento para os parâmetros necessários nos relatórios. Não registrar IDs únicos de leads como dimensão. Identificadores de botões são estáticos; elementos de galeria gerados e clonados herdam identificação. Arraste de galeria e rolagem não são cliques em botões.

## Formulário

Campos: nome, WhatsApp, e-mail, ocasião, público estimado e data (ou “Ainda não defini a data”). Na proposta, público acompanha a calculadora; alterar na calculadora atualiza o campo. O servidor atual já aceita eventType, people e date e os inclui no e-mail. Não é necessário republicar a Edge Function por estes campos. Alterações apenas locais enquanto não publicadas pelo GitHub Pages.

## Meta — próxima etapa

Ainda sem Pixel instalado por este ajuste. Precisamos do ID do Pixel/dataset e validar o domínio na conta apropriada. GA4 não envia automaticamente seus eventos para otimização Meta. Mapear PageView às visitas e Lead apenas ao envio confirmado (mesma proteção da página de agradecimento). Clique no WhatsApp deve ser outro evento de intenção, nunca o mesmo Lead confirmado. Não ativar coleta automática/avançada de dados pessoais ou Conversions API sem configuração específica. Testar em “Testar eventos” antes de configurar a campanha.

## Mobile e análise comportamental

mobile.css aplica controles de toque de pelo menos 44px, menu em duas linhas, campos em coluna única, fontes de formulário de 16px, melhor área de navegação da galeria e margens para a navegação fixa. O hero recebe prioridade alta; imagens abaixo da primeira tela usam lazy loading. Ainda é necessária revisão visual em aparelhos reais: checks de código não substituem teste em iPhone/Android e métricas de carregamento reais.

Eventos adicionais: scroll_depth (25/50/75/90%, uma vez por carregamento), engagement_milestone (15/30/60/120 segundos ativos com aba visível e foco), lead_field_focus, lead_field_complete, lead_validation_error, lead_form_exit, gallery_swipe, clients_swipe, drink_swipe. A saída do formulário é um sinal de partida da página após interação, não abandono definitivo; pagehide não é garantido em todos os navegadores. Swipes dependem dos eventos de ponteiro e podem não capturar todo gesto nativo após pointercancel. Autoplay não dispara eventos de swipe.

Novos parâmetros: field_id, exit_reason, scroll_percent e active_seconds, enviados como categorias curtas, sem conteúdo digitado. Focar em campos não envia valores. Para analisar abandono, montar exploração de funil: contato visto (section_view, section_id=contato) → lead_form_start → lead_form_attempt → generate_lead, segmentando por categoria do dispositivo e origem/mídia. Comparar whatsapp_click como caminho alternativo; não somar automaticamente cliques e leads como pessoas únicas. Não transformar todos os eventos de interação em eventos principais.

## Pixel Meta implementado

Pixel: 1166930612487727. Arquivo canônico eventos-proposta/meta-pixel.js replicado para eventos/. A página obrigado carrega /eventos/meta-pixel.js. Não adicionar o mesmo Pixel via GTM ou outra integração. autoConfig está desligado no código; manter Eventos automáticos e Correspondência avançada automática desligados na interface Meta. Não coleta manualmente os valores do formulário. A biblioteca Meta continua coletando seus metadados padrão de navegação/cookies.

- PageView: uma vez por carregamento nas três páginas públicas.
- WhatsAppClick (customizado): cada clique em WhatsApp. Não comprova que a mensagem foi enviada.
- FormProgress (customizado): uma vez por caminho/aba quando nome, e-mail e telefone têm valores válidos. Não envia esses valores. Dados válidos no navegador não equivalem a lead qualificado comercialmente.
- HighIntent (customizado): primeiro clique no WhatsApp OU os três campos de contato válidos, uma vez por caminho/aba. Sinal intermediário para testar otimização com mais volume; não representa fechamento nem lead enviado.
- Lead (padrão): apenas com marcador válido da resposta do servidor na página de agradecimento, com deduplicação local por ID e eventID estável. Acesso direto ou refresh não cria outro Lead; não dispara no clique do formulário. Não depende do GA4 nem do Google Ads.

API de Conversões não instalada nesta etapa. eventID prepara uma chave estável para integração futura, mas não substitui a proteção local contra reenvio de eventos do navegador. SessionStorage indisponível impede eventos que exigem deduplicação. Enfileiramento fbq não é garantia de entrega. Bloqueadores e restrições de navegadores podem impedir a coleta.

Após publicar, em Testar eventos no Gerenciador de Eventos, abrir /eventos/, validar PageView, clicar WhatsApp e validar WhatsAppClick + HighIntent, preencher contatos e validar FormProgress, enviar e validar Lead. Recarregar /obrigado/ deve gerar apenas PageView, sem novo Lead. Para testar novamente HighIntent na mesma aba/caminho, iniciar nova sessão de navegação privada; abrir nova aba pode copiar SessionStorage da aba de origem.

Para otimizar pela intenção intermediária, criar uma conversão personalizada do evento HighIntent e selecionar essa conversão na campanha com destino site. O evento precisa estar recebido e a fonte de dados vinculada à conta de anúncios correta. Não criar conversão por toda visita à /obrigado/, pois a URL pode ser acessada diretamente. Comparar custo por HighIntent, custo por Lead, contatos reais e propostas. Evitar otimizar para qualquer clique/rolagem: aumentar volume do sinal não garante qualidade comercial nem resolve sozinho limitações de orçamento.
