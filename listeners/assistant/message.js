import { callLLM } from '../../agent/llm-caller.js';
import { feedbackBlock } from '../views/feedback_block.js';
import { systemPrompt } from '../../agent/prompts.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Handles when users send messages or select a prompt in an assistant thread
 * and generate AI responses.
 *
 * @param {Object} params
 * @param {import("@slack/web-api").WebClient} params.client - Slack web client.
 * @param {import("@slack/bolt").Context} params.context - Event context.
 * @param {import("@slack/logger").Logger} params.logger - Logger instance.
 * @param {import("@slack/types").MessageEvent} params.message - The incoming message.
 * @param {import("@slack/bolt").SayFn} params.say - Function to send messages.
 * @param {Function} params.setStatus - Function to set assistant status.
 *
 * @see {@link https://docs.slack.dev/reference/events/message}
 */
export const message = async ({ client, context, logger, message, say, setStatus }) => {
  /**
   * Messages sent to the Assistant can have a specific message subtype.
   *
   * Here we check that the message has "text" and was sent to a thread to
   * skip unexpected message subtypes.
   *
   * @see {@link https://docs.slack.dev/reference/events/message#subtypes}
   */
  if (!('text' in message) || !('thread_ts' in message) || !message.text || !message.thread_ts) {
    return;
  }

  try {
    const { channel, thread_ts } = message;
    const { userId, teamId } = context;

    // The first example shows a message with thinking steps that has different chunks to construct and update a plan alongside text outputs.
    if (message.text === 'Wonder a few deep thoughts.') {
      await setStatus({
        status: 'procesando...',
        loading_messages: [
          'Analizando tu solicitud…',
          'Buscando la mejor respuesta…',
          'Procesando la información…',
          'Generando una respuesta adecuada…',
          'Finalizando los últimos detalles…',
        ],
      });

      await sleep(4000);

      const streamer = client.chatStream({
        channel: channel,
        recipient_team_id: teamId,
        recipient_user_id: userId,
        thread_ts: thread_ts,
        task_display_mode: 'plan',
      });

      await streamer.append({
        chunks: [
          {
            type: 'markdown_text',
            text: 'Hello.\nI have received the task. ',
          },
          {
            type: 'markdown_text',
            text: 'This task appears manageable.\nThat is good.',
          },
          {
            type: 'task_update',
            id: '001',
            title: 'Understanding the task...',
            status: 'in_progress',
            details: '- Identifying the goal\n- Identifying constraints',
          },
          {
            type: 'task_update',
            id: '002',
            title: 'Performing acrobatics...',
            status: 'pending',
          },
        ],
      });

      await sleep(4000);

      await streamer.append({
        chunks: [
          {
            type: 'plan_update',
            title: 'Adding the final pieces...',
          },
          {
            type: 'task_update',
            id: '001',
            title: 'Understanding the task...',
            status: 'complete',
            details: '\n- Pretending this was obvious',
            output: "We'll continue to ramble now",
          },
          {
            type: 'task_update',
            id: '002',
            title: 'Performing acrobatics...',
            status: 'in_progress',
          },
        ],
      });

      await sleep(4000);

      await streamer.stop({
        chunks: [
          {
            type: 'plan_update',
            title: 'Decided to put on a show',
          },
          {
            type: 'task_update',
            id: '002',
            title: 'Performing acrobatics...',
            status: 'complete',
            details: '- Jumped atop ropes\n- Juggled bowling pins\n- Rode a single wheel too',
          },
          {
            type: 'markdown_text',
            text: 'The crowd appears to be astounded and applauds :popcorn:',
          },
        ],
        blocks: [feedbackBlock],
      });
    } else {
      // This second example shows a generated text response for the provided prompt
      await setStatus({
        status: 'procesando...',
        loading_messages: [
          'Analizando tu solicitud…',
          'Buscando la mejor respuesta…',
          'Procesando la información…',
          'Generando una respuesta adecuada…',
          'Finalizando los últimos detalles…',
        ],
      });

      const streamer = client.chatStream({
        channel: channel,
        recipient_team_id: teamId,
        recipient_user_id: userId,
        thread_ts: thread_ts,
        task_display_mode: 'timeline',
      });

      // Recuperar el historial de mensajes del hilo de Slack (thread)
      const threadHistory = await client.conversations.replies({
        channel: channel,
        ts: thread_ts,
      });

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
      
      let contextOrderId = null;
      try {
        const channelInfo = await client.conversations.info({ channel });
        const channelName = channelInfo.channel.name || '';
        if (channelName.startsWith('pedido-')) {
          contextOrderId = channelName.replace('pedido-', '').toUpperCase();
          prompts[0].content += `\n[SISTEMA]: Toma en cuenta que estás operando en el contexto de la orden con ID: ${contextOrderId}. Utiliza este ID si debes actualizar el pedido.`;
        }
      } catch (e) {
        logger.debug('No channel name found for order ID extraction', e);
      }

      await callLLM(client, streamer, prompts, extraBlocks, { channel, thread_ts, user: userId, orderId: contextOrderId });
      await streamer.stop({ blocks: [...extraBlocks, feedbackBlock] });
    }
  } catch (e) {
    logger.error(`Failed to handle a user message event: ${e}`);
    await say(`:warning: Something went wrong! (${e})`);
  }
};
