# MCP remoto · Diretor Comercial IA

## Endpoint

`https://wmsrwvlhivuycqmzjeea.supabase.co/functions/v1/commercial-ai-mcp`

O endpoint usa MCP Streamable HTTP e OAuth 2.1 com PKCE. A Edge Function aceita a
requisição pública apenas para descoberta OAuth; cada ferramenta exige um access
token de usuário, validado pelo `@supabase/server`. As consultas e gravações usam
o cliente Supabase do usuário e, portanto, passam pelas políticas RLS.

## Ativação no Supabase

No Dashboard do projeto:

1. Abra **Authentication → OAuth Server**.
2. Ative **OAuth 2.1 Server**.
3. Ative **Dynamic Client Registration**.
4. Defina **Authorization Path** como `/oauth/consent`.
5. Confirme a **Site URL** como `https://ritocafe.shop`.
6. Em **Authentication → JWT Signing Keys**, confirme uma chave assimétrica
   ES256 ou RS256; tokens HS256 legados não são aceitos pelo middleware.

A tela de consentimento fica em `https://ritocafe.shop/oauth/consent/` e só
aprova a identidade `comercial.ia@ritocafe.shop`.

## Conexão no ChatGPT

1. No ChatGPT web, abra **Settings → Plugins** (ou **Connectors**, conforme a
   interface disponível) e escolha adicionar um MCP personalizado.
2. Informe o endpoint acima.
3. Escolha OAuth como autenticação e solicite a leitura das ferramentas.
4. Entre com `comercial.ia@ritocafe.shop` na tela da Rito e autorize.
5. Confirme que aparecem exatamente as 12 ferramentas comerciais.

Nenhuma senha ou token deve ser colado na configuração do ChatGPT.

## Renovação e revogação

O Supabase emite access e refresh tokens no fluxo OAuth. A renovação é feita pelo
cliente. Para revogar, remova a concessão OAuth ou encerre a sessão da identidade
no Dashboard. O MCP verifica `auth.sessions` em cada chamada e rejeita uma sessão
removida, mesmo antes do vencimento natural do access token.

## Testes

- `node --test tests/commercial-ai-mcp.test.cjs`
- `supabase/tests/commercial_ai_mcp_reversible.sql` contém o teste de cadastro
  positivo, repetição idempotente e status inválido. Ele termina com `rollback`.
- Uma chamada sem token ao endpoint deve retornar `401` e o header
  `WWW-Authenticate` com o documento `oauth-protected-resource`.

O MCP não expõe ferramentas de exclusão, agenda mutável, pedidos, financeiro,
estoque ou usuários. Toda execução gera registro em
`commercial_ai_mcp_audit` com autoria fixa `Diretor Comercial IA`.
