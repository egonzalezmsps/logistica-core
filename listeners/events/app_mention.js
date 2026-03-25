import { callLLM } from '../../agent/llm-caller.js';
import { feedbackBlock } from '../views/feedback_block.js';
import { systemPrompt } from '../../agent/prompts.js';

/**
 * Handles the event when the app is mentioned in a Slack conversation
 * and generates an AI response.
 *
 * @param {Object} params
 * @param {import("@slack/types").AppMentionEvent} params.event - The app mention event.
 * @param {import("@slack/web-api").WebClient} params.client - Slack web client.
 * @param {import("@slack/logger").Logger} params.logger - Logger instance.
 * @param {import("@slack/bolt").SayFn} params.say - Function to send messages.
 *
 * @see {@link https://docs.slack.dev/reference/events/app_mention/}
 */
export const appMentionCallback = async ({ event, client, logger, say }) => {
  try {
    const { channel, text, team, user } = event;
    const thread_ts = event.thread_ts || event.ts;

    const userText = text.replace(/<@[^>]+>/g, '').trim();

    let channelName = '';
    let isPedidoChannel = false;
    let contextOrderId = null;
    try {
      const channelInfo = await client.conversations.info({ channel });
      channelName = channelInfo.channel.name || '';
      if (channelName.startsWith('pedido-')) {
        isPedidoChannel = true;
        contextOrderId = channelName.replace('pedido-', '').toUpperCase();
      }
    } catch (e) {
      logger.debug('No channel name found for order ID extraction', e);
    }

    // Si el usuario solo menciona a la app sin texto adicional, iniciamos la interacción con un saludo.
    if (!userText) {
      await client.chat.postMessage({
        channel: channel,
        ...(isPedidoChannel ? {} : { thread_ts }),
        text: `¡Hola <@${user}>! Soy tu asistente de compras. ¿Qué producto o servicio te gustaría pedir hoy?`
      });
      return;
    }

    if (!isPedidoChannel) {
      await client.assistant.threads.setStatus({
        channel_id: channel,
        thread_ts: thread_ts,
        status: 'procesando...',
        loading_messages: [
          'Analizando tu solicitud…',
          'Buscando la mejor respuesta…',
          'Procesando la información…',
          'Generando una respuesta adecuada…',
          'Finalizando los últimos detalles…',
        ],
      });
    }

    let streamer;
    if (isPedidoChannel) {
      let bufferedText = '';
      streamer = {
        append: async (payload) => {
          if (payload.markdown_text) {
            bufferedText += payload.markdown_text;
          }
        },
        stop: async ({ blocks } = {}) => {
          const finalBlocks = [];
          
          if (bufferedText.trim()) {
            finalBlocks.push({
              type: 'section',
              text: {
                type: 'mrkdwn',
                text: bufferedText.trim()
              }
            });
          }
          
          if (blocks && blocks.length > 0) {
            finalBlocks.push(...blocks);
          }

          if (finalBlocks.length > 0) {
            await client.chat.postMessage({
              channel: channel,
              text: bufferedText.trim() || 'Proceso completado',
              blocks: finalBlocks,
            });
          }
        }
      };
    } else {
      streamer = client.chatStream({
        channel: channel,
        recipient_team_id: team,
        recipient_user_id: user,
        thread_ts: thread_ts,
      });
    }

    // Recuperar el historial de mensajes
    let threadHistory;
    if (isPedidoChannel && !event.thread_ts) {
      threadHistory = await client.conversations.history({
        channel: channel,
        limit: 50,
      });
      // The history messages are returned in reverse chronological order (newest first). Needs reversing.
      threadHistory.messages = threadHistory.messages.reverse();
    } else {
      threadHistory = await client.conversations.replies({
        channel: channel,
        ts: thread_ts,
      });
    }

    // Mapear el historial al formato que entiende OpenAI
    const mappedHistory = threadHistory.messages
      // Filtrar mensajes que no tengan texto o que sean actualizaciones de Bolt (block kit de tareas)
      .filter(msg => msg.text && !msg.blocks?.some(b => b.type === 'actions'))
      .map(msg => ({
        role: msg.bot_id ? 'assistant' : 'user',
        content: msg.text.replace(/, with interactive elements/g, '').trim(),
      }));

    const prompts = [
      {
        role: 'system',
        content: systemPrompt,
      },
      ...mappedHistory
    ];

    const extraBlocks = [];
    
    if (contextOrderId) {
      prompts[0].content += `\n[SISTEMA]: Toma en cuenta que estás operando en el contexto de la orden con ID: ${contextOrderId}. Utiliza este ID si debes actualizar el pedido.`;
    }

    await callLLM(client, streamer, prompts, extraBlocks, { channel, thread_ts, user, orderId: contextOrderId });

    await streamer.stop({ blocks: [...extraBlocks, feedbackBlock] });
  } catch (e) {
    logger.error(`Failed to handle a user message event: ${e}`);
    await say(`:warning: Something went wrong! (${e})`);
  }
};
