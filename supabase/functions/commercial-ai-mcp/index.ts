import 'jsr:@supabase/functions-js/edge-runtime.d.ts'

import { createMcpHandler, McpServer } from 'npm:@modelcontextprotocol/server@^2.0.0'
import { pipeline } from 'npm:@supabase/middleware@1'
import { withOAuthProtectedResource, withSupabase } from 'npm:@supabase/server@1'
import { z } from 'npm:zod@^4.3.6'

const UUID = z.string().uuid()
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const TIME = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/)
const PROSPECT_STAGES = ['mapped','contacted','replied','visit','proposal','confirmed','client','paused','lost'] as const
const EVENT_STAGES = ['new','assessment','proposal','confirmed','completed','lost','cancelled'] as const
const CHANNELS = ['WhatsApp','Ligação','Visita','Instagram','E-mail','Outro'] as const
const prospectFields = 'id,company_name,segment,contact_name,phone,instagram,address,city,stage,source,next_action,next_action_on,first_contact_on,commercial_model,notes,created_at,updated_at'
const eventFields = 'id,title,stage,event_date,starts_at,ends_at,location,contact_name,phone,expected_guests,service_format,proposal_value,next_action,next_action_on,notes,schedule_event_id,created_at,updated_at'

const textResult = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value) }] })
const cleanSearch = (value: string) => value.trim().replace(/[%_,().]/g, ' ').replace(/\s+/g, ' ')
const compact = (value: Record<string, unknown>) => Object.fromEntries(Object.entries(value).filter(([,item]) => item !== undefined))

Deno.serve(
  pipeline(
    [withOAuthProtectedResource(), withSupabase({ auth: 'user' })],
    async (request, { supabase }) => {
      const { data: identity, error: identityError } = await supabase.rpc('assert_commercial_ai_mcp_session')
      if (identityError || !identity?.[0]) {
        return new Response(JSON.stringify({ error: identityError?.message || 'Perfil commercial_ai inválido.' }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        })
      }

      const handler = createMcpHandler(() => {
        const server = new McpServer({ name: 'rito-diretor-comercial-ia', version: '1.0.0' })

        const audited = <T extends Record<string, unknown>>(
          toolName: string,
          entityType: string | null,
          operation: (args: T) => Promise<unknown>,
        ) => async (args: T) => {
          const requestId = typeof args.request_id === 'string' ? args.request_id : crypto.randomUUID()
          try {
            const result = await operation(args)
            const entityId = (result as any)?.data?.id || (result as any)?.id || (args as any).id || (args as any).prospect_id || (args as any).opportunity_id || null
            await supabase.rpc('log_commercial_ai_mcp_tool', {
              p_tool_name: toolName, p_request_id: requestId, p_success: true,
              p_entity_type: entityType, p_entity_id: entityId,
              p_details: { keys: Object.keys(args).filter((key) => !['notes','summary'].includes(key)) },
            })
            return textResult(result)
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Falha inesperada.'
            await supabase.rpc('log_commercial_ai_mcp_tool', {
              p_tool_name: toolName, p_request_id: requestId, p_success: false,
              p_entity_type: entityType, p_entity_id: (args as any).id || (args as any).prospect_id || (args as any).opportunity_id || null,
              p_details: {}, p_error_message: message,
            })
            throw new Error(message)
          }
        }

        server.registerTool('list_prospects', {
          description: 'Lista prospects do CRM comercial. Não acessa pedidos, estoque ou financeiro.',
          inputSchema: z.object({ stage: z.enum(PROSPECT_STAGES).optional(), limit: z.number().int().min(1).max(100).default(50), offset: z.number().int().min(0).default(0), request_id: UUID.optional() }),
          annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        }, audited('list_prospects', null, async ({ stage, limit, offset }: any) => {
          let query = supabase.from('commercial_prospects').select(prospectFields).order('next_action_on', { ascending: true, nullsFirst: false }).range(offset, offset + limit - 1)
          if (stage) query = query.eq('stage', stage)
          const { data, error } = await query
          if (error) throw new Error(error.message)
          return data
        }))

        server.registerTool('search_prospects', {
          description: 'Pesquisa prospects por empresa, contato, telefone ou Instagram.',
          inputSchema: z.object({ query: z.string().trim().min(2).max(100), limit: z.number().int().min(1).max(50).default(20), request_id: UUID.optional() }),
          annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        }, audited('search_prospects', null, async ({ query, limit }: any) => {
          const term = cleanSearch(query)
          if (term.length < 2) throw new Error('Pesquisa inválida.')
          const { data, error } = await supabase.from('commercial_prospects').select(prospectFields)
            .or(`company_name.ilike.%${term}%,contact_name.ilike.%${term}%,phone.ilike.%${term}%,instagram.ilike.%${term}%`).limit(limit)
          if (error) throw new Error(error.message)
          return data
        }))

        server.registerTool('create_prospect', {
          description: 'Cadastra prospect com prevenção de duplicidade. Repetir a mesma idempotency_key é seguro.',
          inputSchema: z.object({
            idempotency_key: UUID, company_name: z.string().trim().min(2).max(160), segment: z.string().trim().max(100).optional(),
            contact_name: z.string().trim().max(100).optional(), phone: z.string().trim().max(40).optional(), instagram: z.string().trim().max(100).optional(),
            address: z.string().trim().max(240).optional(), city: z.string().trim().min(2).max(100).default('Campinas/SP'), stage: z.enum(PROSPECT_STAGES).default('mapped'),
            source: z.string().trim().max(100).optional(), next_action: z.string().trim().max(120).optional(), next_action_on: DATE.optional(),
            first_contact_on: DATE.optional(), commercial_model: z.string().trim().max(100).optional(), notes: z.string().trim().max(4000).optional(), request_id: UUID.optional(),
          }).refine((v) => !v.next_action_on || !!v.next_action, { message: 'Informe next_action quando houver next_action_on.' }),
          annotations: { destructiveHint: false, openWorldHint: false },
        }, audited('create_prospect', 'prospect', async (args: any) => {
          const { data, error } = await supabase.rpc('create_commercial_prospect_idempotent', {
            p_idempotency_key: args.idempotency_key, p_company_name: args.company_name, p_segment: args.segment,
            p_contact_name: args.contact_name, p_phone: args.phone, p_instagram: args.instagram, p_address: args.address,
            p_city: args.city, p_stage: args.stage, p_source: args.source, p_next_action: args.next_action,
            p_next_action_on: args.next_action_on, p_first_contact_on: args.first_contact_on,
            p_commercial_model: args.commercial_model, p_notes: args.notes,
          })
          if (error) throw new Error(error.message)
          return data
        }))

        server.registerTool('update_prospect', {
          description: 'Atualiza campos comerciais de um prospect. Não permite exclusão nem alteração de autoria.',
          inputSchema: z.object({
            id: UUID, company_name: z.string().trim().min(2).max(160).optional(), segment: z.string().trim().max(100).nullable().optional(),
            contact_name: z.string().trim().max(100).nullable().optional(), phone: z.string().trim().max(40).nullable().optional(), instagram: z.string().trim().max(100).nullable().optional(),
            address: z.string().trim().max(240).nullable().optional(), city: z.string().trim().min(2).max(100).optional(), stage: z.enum(PROSPECT_STAGES).optional(),
            source: z.string().trim().max(100).nullable().optional(), next_action: z.string().trim().max(120).nullable().optional(), next_action_on: DATE.nullable().optional(),
            first_contact_on: DATE.nullable().optional(), commercial_model: z.string().trim().max(100).nullable().optional(), notes: z.string().trim().max(4000).nullable().optional(), request_id: UUID.optional(),
          }),
          annotations: { destructiveHint: false, openWorldHint: false },
        }, audited('update_prospect', 'prospect', async ({ id, request_id: _request, ...changes }: any) => {
          if (!Object.keys(changes).length) throw new Error('Informe ao menos um campo para atualizar.')
          const { data, error } = await supabase.from('commercial_prospects').update(compact(changes)).eq('id', id).select(prospectFields).single()
          if (error) throw new Error(error.message)
          return data
        }))

        server.registerTool('list_event_opportunities', {
          description: 'Lista oportunidades de eventos pontuais do Comercial.',
          inputSchema: z.object({ stage: z.enum(EVENT_STAGES).optional(), from_date: DATE.optional(), to_date: DATE.optional(), limit: z.number().int().min(1).max(100).default(50), request_id: UUID.optional() }),
          annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        }, audited('list_event_opportunities', null, async ({ stage, from_date, to_date, limit }: any) => {
          let query = supabase.from('commercial_event_opportunities').select(eventFields).order('event_date', { ascending: true, nullsFirst: false }).limit(limit)
          if (stage) query = query.eq('stage', stage)
          if (from_date) query = query.gte('event_date', from_date)
          if (to_date) query = query.lte('event_date', to_date)
          const { data, error } = await query
          if (error) throw new Error(error.message)
          return data
        }))

        server.registerTool('create_event_opportunity', {
          description: 'Cadastra oportunidade de evento sem criar compromisso na Agenda.',
          inputSchema: z.object({
            idempotency_key: UUID, title: z.string().trim().min(2).max(120), stage: z.enum(EVENT_STAGES).default('new'), event_date: DATE.optional(),
            starts_at: TIME.optional(), ends_at: TIME.optional(), location: z.string().trim().max(240).optional(), contact_name: z.string().trim().max(100).optional(),
            phone: z.string().trim().max(40).optional(), expected_guests: z.number().int().min(0).max(100000).default(0), service_format: z.string().trim().max(100).optional(),
            proposal_value: z.number().min(0).max(999999999999).default(0), next_action: z.string().trim().max(120).optional(), next_action_on: DATE.optional(),
            notes: z.string().trim().max(4000).optional(), request_id: UUID.optional(),
          }).refine((v) => !v.next_action_on || !!v.next_action, { message: 'Informe next_action quando houver next_action_on.' }),
          annotations: { destructiveHint: false, openWorldHint: false },
        }, audited('create_event_opportunity', 'event_opportunity', async (args: any) => {
          const { data, error } = await supabase.rpc('create_commercial_event_idempotent', {
            p_idempotency_key: args.idempotency_key, p_title: args.title, p_stage: args.stage, p_event_date: args.event_date,
            p_starts_at: args.starts_at, p_ends_at: args.ends_at, p_location: args.location, p_contact_name: args.contact_name,
            p_phone: args.phone, p_expected_guests: args.expected_guests, p_service_format: args.service_format,
            p_proposal_value: args.proposal_value, p_next_action: args.next_action, p_next_action_on: args.next_action_on, p_notes: args.notes,
          })
          if (error) throw new Error(error.message)
          return data
        }))

        server.registerTool('update_event_opportunity', {
          description: 'Atualiza uma oportunidade comercial. Confirmar aqui não cria compromisso na Agenda.',
          inputSchema: z.object({
            id: UUID, title: z.string().trim().min(2).max(120).optional(), stage: z.enum(EVENT_STAGES).optional(), event_date: DATE.nullable().optional(),
            starts_at: TIME.nullable().optional(), ends_at: TIME.nullable().optional(), location: z.string().trim().max(240).nullable().optional(), contact_name: z.string().trim().max(100).nullable().optional(),
            phone: z.string().trim().max(40).nullable().optional(), expected_guests: z.number().int().min(0).max(100000).optional(), service_format: z.string().trim().max(100).nullable().optional(),
            proposal_value: z.number().min(0).max(999999999999).optional(), next_action: z.string().trim().max(120).nullable().optional(), next_action_on: DATE.nullable().optional(),
            notes: z.string().trim().max(4000).nullable().optional(), request_id: UUID.optional(),
          }),
          annotations: { destructiveHint: false, openWorldHint: false },
        }, audited('update_event_opportunity', 'event_opportunity', async ({ id, request_id: _request, ...changes }: any) => {
          if (!Object.keys(changes).length) throw new Error('Informe ao menos um campo para atualizar.')
          const { data, error } = await supabase.from('commercial_event_opportunities').update(compact(changes)).eq('id', id).select(eventFields).single()
          if (error) throw new Error(error.message)
          return data
        }))

        server.registerTool('list_pending_followups', {
          description: 'Lista próximos contatos pendentes ou atrasados de prospects e eventos.',
          inputSchema: z.object({ through_date: DATE.default(new Date().toISOString().slice(0,10)), overdue_only: z.boolean().default(false), limit: z.number().int().min(1).max(100).default(50), request_id: UUID.optional() }),
          annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        }, audited('list_pending_followups', null, async ({ through_date, overdue_only, limit }: any) => {
          const today = new Date().toISOString().slice(0,10)
          const upper = overdue_only ? (through_date < today ? through_date : new Date(Date.now()-86400000).toISOString().slice(0,10)) : through_date
          const [prospects, events] = await Promise.all([
            supabase.from('commercial_prospects').select('id,company_name,contact_name,phone,stage,next_action,next_action_on').not('next_action_on','is',null).lte('next_action_on',upper).not('stage','in','("lost","paused")').order('next_action_on').limit(limit),
            supabase.from('commercial_event_opportunities').select('id,title,contact_name,phone,stage,event_date,next_action,next_action_on').not('next_action_on','is',null).lte('next_action_on',upper).not('stage','in','("completed","lost","cancelled")').order('next_action_on').limit(limit),
          ])
          if (prospects.error) throw new Error(prospects.error.message)
          if (events.error) throw new Error(events.error.message)
          return [...(prospects.data || []).map((x:any)=>({ type:'prospect',...x })), ...(events.data || []).map((x:any)=>({ type:'event_opportunity',...x }))]
            .sort((a:any,b:any)=>String(a.next_action_on).localeCompare(String(b.next_action_on))).slice(0,limit)
        }))

        server.registerTool('record_prospect_interaction', {
          description: 'Registra interação e próxima ação no histórico do prospect como Diretor Comercial IA.',
          inputSchema: z.object({
            idempotency_key: UUID, prospect_id: UUID, contacted_at: z.string().datetime({ offset: true }), channel: z.enum(CHANNELS), contact_name: z.string().trim().min(1).max(100),
            summary: z.string().trim().min(1).max(4000), stage: z.enum(PROSPECT_STAGES), no_next_action: z.boolean(), next_action: z.string().trim().max(100).optional(),
            next_action_on: DATE.optional(), expected_updated_at: z.string().datetime({ offset: true }), request_id: UUID.optional(),
          }).superRefine((v,ctx)=>{ if(!v.no_next_action && (!v.next_action || !v.next_action_on)) ctx.addIssue({ code:'custom', message:'Informe next_action e next_action_on.' }) }),
          annotations: { destructiveHint: false, openWorldHint: false },
        }, audited('record_prospect_interaction', 'prospect', async (args: any) => {
          const { data, error } = await supabase.rpc('record_commercial_followup_v3', {
            p_id: args.idempotency_key, p_prospect_id: args.prospect_id, p_contacted_at: args.contacted_at, p_channel: args.channel,
            p_contact_name: args.contact_name, p_summary: args.summary, p_stage: args.stage, p_no_next: args.no_next_action,
            p_next_action: args.next_action, p_next_date: args.next_action_on, p_expected_updated_at: args.expected_updated_at,
          })
          if (error) throw new Error(error.message)
          return { id: data, prospect_id: args.prospect_id }
        }))

        server.registerTool('record_event_interaction', {
          description: 'Registra interação e próxima ação no histórico da oportunidade como Diretor Comercial IA.',
          inputSchema: z.object({
            idempotency_key: UUID, opportunity_id: UUID, contacted_at: z.string().datetime({ offset: true }), channel: z.string().trim().min(1).max(40),
            contact_name: z.string().trim().max(100).optional(), summary: z.string().trim().min(1).max(4000), stage: z.enum(EVENT_STAGES),
            next_action: z.string().trim().max(120).optional(), next_action_on: DATE.optional(), request_id: UUID.optional(),
          }),
          annotations: { destructiveHint: false, openWorldHint: false },
        }, audited('record_event_interaction', 'event_opportunity', async (args: any) => {
          const { data, error } = await supabase.rpc('record_commercial_event_followup_idempotent', {
            p_idempotency_key: args.idempotency_key, p_opportunity_id: args.opportunity_id, p_contacted_at: args.contacted_at,
            p_channel: args.channel, p_contact_name: args.contact_name, p_summary: args.summary, p_stage: args.stage,
            p_next_action: args.next_action, p_next_date: args.next_action_on,
          })
          if (error) throw new Error(error.message)
          return data
        }))

        server.registerTool('get_commercial_agenda', {
          description: 'Consulta a projeção segura da Agenda, sem valores financeiros e sem permitir criar compromissos.',
          inputSchema: z.object({ from_date: DATE.optional(), to_date: DATE.optional(), limit: z.number().int().min(1).max(100).default(50), request_id: UUID.optional() }),
          annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        }, audited('get_commercial_agenda', null, async ({ from_date, to_date, limit }: any) => {
          const { data, error } = await supabase.rpc('get_commercial_agenda')
          if (error) throw new Error(error.message)
          return (data || []).filter((item:any)=>(!from_date || item.event_date>=from_date)&&(!to_date || item.event_date<=to_date)).slice(0,limit)
        }))

        server.registerTool('get_commercial_metrics', {
          description: 'Retorna métricas de funil e follow-up, sem acessar faturamento, pedidos ou estoque.',
          inputSchema: z.object({ request_id: UUID.optional() }),
          annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
        }, audited('get_commercial_metrics', null, async () => {
          const today = new Date().toISOString().slice(0,10)
          const [prospects, events, lateProspects, lateEvents] = await Promise.all([
            supabase.from('commercial_prospects').select('stage'),
            supabase.from('commercial_event_opportunities').select('stage'),
            supabase.from('commercial_prospects').select('*',{ count:'exact', head:true }).lt('next_action_on',today).not('stage','in','("lost","paused")'),
            supabase.from('commercial_event_opportunities').select('*',{ count:'exact', head:true }).lt('next_action_on',today).not('stage','in','("completed","lost","cancelled")'),
          ])
          for (const result of [prospects,events,lateProspects,lateEvents]) if (result.error) throw new Error(result.error.message)
          const countBy = (rows:any[]) => rows.reduce((acc:any,row:any)=>{ acc[row.stage]=(acc[row.stage]||0)+1; return acc },{})
          return { prospects_by_stage: countBy(prospects.data || []), event_opportunities_by_stage: countBy(events.data || []), overdue_followups: (lateProspects.count||0)+(lateEvents.count||0), generated_at: new Date().toISOString() }
        }))

        return server
      })
      return handler.fetch(request)
    },
  ),
)
