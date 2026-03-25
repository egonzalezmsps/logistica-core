import { OpenAI } from 'openai';
import { getUserRegion } from '../utils/get_user_region.js';
import { createOrder } from '../utils/order_storage.js';
import { generateOrderSummaryButton, generateOrderSummaryButtonDefinition } from './tools/approval.js';
import { checkOrdersDefinition, checkOrders } from './tools/check_orders.js';
import { rollDice, rollDiceDefinition } from './tools/dice.js';
import { updateOrderDefinition, updateOrder } from './tools/update_order.js';

// OpenAI LLM client
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

/**
 * Stream an LLM response to prompts with an example dice rolling function
 *
 * @param {import("@slack/web-api").ChatStreamer} streamer - Slack chat stream
 * @param {Array} prompts - OpenAI ResponseInputParam messages
 *
 * @see {@link https://docs.slack.dev/tools/bolt-js/web#sending-streaming-messages}
 * @see {@link https://platform.openai.com/docs/guides/text}
 * @see {@link https://platform.openai.com/docs/guides/streaming-responses}
 * @see {@link https://platform.openai.com/docs/guides/function-calling}
 */
export async function callLLM(client, streamer, prompts, extraBlocks = [], context = {}) {
  const toolCalls = [];

  const response = await openai.responses.create({
    model: 'gpt-4o-mini',
    input: prompts,
    tools: [rollDiceDefinition, generateOrderSummaryButtonDefinition, checkOrdersDefinition, updateOrderDefinition],
    tool_choice: 'auto',
    stream: true,
  });

  for await (const event of response) {
    // Stream markdown text from the LLM response as it arrives
    if (event.type === 'response.output_text.delta' && event.delta) {
      await streamer.append({
        markdown_text: event.delta,
      });
    }

    // Save function calls for later computation and a new task is shown
    if (event.type === 'response.output_item.done') {
      if (event.item.type === 'function_call') {
        toolCalls.push(event.item);

        if (event.item.name === 'roll_dice') {
          const args = JSON.parse(event.item.arguments);
          await streamer.append({
            chunks: [
              {
                type: 'task_update',
                id: event.item.call_id,
                title: `Rolling a ${args.count}d${args.sides}...`,
                status: 'in_progress',
              },
            ],
          });
        }
        // Removed request_approval task update to avoid "Preparando petición..." message
      }
    }
  }

  // Perform tool calls and marks tasks as completed
  if (toolCalls.length > 0) {
    let shouldRecurse = true;
    for (const call of toolCalls) {
      if (call.name === 'roll_dice') {
        const args = JSON.parse(call.arguments);

        prompts.push({
          id: call.id,
          call_id: call.call_id,
          type: 'function_call',
          name: 'roll_dice',
          arguments: call.arguments,
        });

        const result = rollDice(args);

        prompts.push({
          type: 'function_call_output',
          call_id: call.call_id,
          output: JSON.stringify(result),
        });

        if (result.error != null) {
          await streamer.append({
            chunks: [
              {
                type: 'task_update',
                id: call.call_id,
                title: result.error,
                status: 'error',
              },
            ],
          });
        } else {
          await streamer.append({
            chunks: [
              {
                type: 'task_update',
                id: call.call_id,
                title: result.description,
                status: 'complete',
              },
            ],
          });
        }
      } else if (call.name === 'check_orders') {
        const args = call.arguments ? JSON.parse(call.arguments) : {};
        
        prompts.push({
          id: call.id,
          call_id: call.call_id,
          type: 'function_call',
          name: 'check_orders',
          arguments: call.arguments || '{}',
        });

        // Llamamos al tool de storage enviando el userId del contexto
        const result = checkOrders(context.user);

        prompts.push({
          type: 'function_call_output',
          call_id: call.call_id,
          output: JSON.stringify(result),
        });
      } else if (call.name === 'update_order') {
        const args = JSON.parse(call.arguments);

        // Si la IA no logra inferir el orderId pero tenemos el context.orderId, lo usamos
        if (!args.orderId && context.orderId) {
          args.orderId = context.orderId;
        }

        prompts.push({
          id: call.id,
          call_id: call.call_id,
          type: 'function_call',
          name: 'update_order',
          arguments: JSON.stringify(args),
        });

        const result = await updateOrder(client, args);

        prompts.push({
          type: 'function_call_output',
          call_id: call.call_id,
          output: JSON.stringify(result),
        });

        await streamer.append({
          chunks: [
            {
              type: 'task_update',
              id: call.call_id,
              title: result.success ? `Solicitud ${args.orderId} actualizada.` : result.message,
              status: result.success ? 'complete' : 'error',
            },
          ],
        });
      } else if (call.name === 'generate_order_summary_button') {
        shouldRecurse = false;
        const args = JSON.parse(call.arguments);

        prompts.push({
          id: call.id,
          call_id: call.call_id,
          type: 'function_call',
          name: 'generate_order_summary_button',
          arguments: call.arguments,
        });

        const result = generateOrderSummaryButton(args);

        // Crear registro inicial en storage
        const newOrder = createOrder(context.user, args.product);

        // Generar lista de características para mostrar
        // Generar tabla tipo texto plano, sin encabezados, con la etiqueta en negritas
        // Generar tabla Block Kit tipo 'table' si hay campos
        let tableBlock = null;
        if (Array.isArray(args.fields) && args.fields.length > 0) {
          // Solo filas de datos, sin encabezados
          const dataRows = args.fields.map(f => [
            {
              type: 'rich_text',
              elements: [
                {
                  type: 'rich_text_section',
                  elements: [
                    { type: 'text', text: f.label, style: { bold: true } }
                  ]
                }
              ]
            },
            {
              type: 'rich_text',
              elements: [
                {
                  type: 'rich_text_section',
                  elements: [
                    { type: 'text', text: String(f.value) }
                  ]
                }
              ]
            }
          ]);
          tableBlock = {
            type: 'table',
            rows: dataRows
          };
        } else {
          tableBlock = {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: '_Sin productos_'
            }
          };
        }

        // Render summary block and submit button in the stream
        const payloadToSubmit = {
          orderId: newOrder.id,
          product: args.product,
          fields: args.fields,
          user: context.user,
          original_channel: context.channel,
          original_ts: context.thread_ts,
        };

        await streamer.append({
          chunks: [
            {
              type: 'markdown_text',
              text: 'He recopilado todos los detalles requeridos para tu solicitud.',
            }
          ],
        });

        extraBlocks.push(
          tableBlock,
          {
            type: 'actions',
            elements: [
              {
                type: 'button',
                text: {
                  type: 'plain_text',
                  text: 'Enviar Pedido',
                  emoji: true
                },
                style: 'primary',
                action_id: 'submit_order_to_channel',
                value: JSON.stringify(payloadToSubmit).substring(0, 2000)
              }
            ]
          }
        );

        // Enviar el resumen como texto plano para mejor visualización en Slack
        await streamer.append({
          chunks: [
            {
              type: 'markdown_text',
              text: `*Resumen de tu pedido: ${args.product}*\n\n¿Deseas enviar este pedido a Compras?`
            }
          ],
        });

        prompts.push({
          type: 'function_call_output',
          call_id: call.call_id,
          output: JSON.stringify(result),
        });
      }
    }
    
    if (shouldRecurse) {
      await callLLM(client, streamer, prompts, extraBlocks, context);
    }
  }
}
