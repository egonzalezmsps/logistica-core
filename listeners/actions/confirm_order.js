/**
 * The `confirmOrderCallback` action responds to the `confirm_order_approval` button
 * that displays a confirmation button after gathering materials.
 *
 * @param {Object} params
 * @param {import("@slack/bolt").AckFn} params.ack - Acknowledgement function.
 * @param {import("@slack/bolt").SlackAction} params.body - Action payload.
 * @param {import("@slack/web-api").WebClient} params.client - Slack web client.
 * @param {import("@slack/logger").Logger} params.logger - Logger instance.
 */
import { getUserRegion } from '../../utils/get_user_region.js';

export const confirmOrderCallback = async ({ ack, body, client, logger }) => {
  await ack();

  try {
    const action = body.actions[0];
    const materialsData = JSON.parse(action.value);
    const { materials } = materialsData;

    if (!materials || !Array.isArray(materials)) {
      throw new Error('Invalid materials data');
    }

    const materialList = materials.map((m) => `• *${m.name}*: ${m.quantity} ${m.unit}`).join('\n');

    // Respond to the user confirming the order
    await client.chat.postMessage({
      channel: body.channel.id,
      thread_ts: body.message.thread_ts || body.message.ts,
      text: `✅ *Pedido Confirmado*\n\nSe ha enviado la orden de producción con los siguientes materiales:\n${materialList}`,
    });

    const region = await getUserRegion(client, body.user.id);

    // Send notification to #pedidos channel with Block Kit
    try {
      await client.chat.postMessage({
        channel: `#pedidos-${region}`,
        blocks: [
          {
            type: 'header',
            text: {
              type: 'plain_text',
              text: '🚨 Nueva Orden de Producción Confirmada',
              emoji: true,
            },
          },
          {
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: `*Solicitada por:* <@${body.user.id}>\n\n*Materiales:*\n${materialList}`,
            },
          },
          {
            type: 'actions',
            elements: [
              {
                type: 'button',
                text: {
                  type: 'plain_text',
                  text: 'Revisar',
                  emoji: true,
                },
                style: 'primary',
                action_id: 'review_order',
                value: JSON.stringify({ user: body.user.id, materials: materials }),
              },
            ],
          },
        ],
      });
    } catch (e) {
      logger.error(`Error posting to #pedidos-${region}: ${e.message}`);
    }

    // Optionally update the original message to remove the button or disable it
    // For now, we will just post a confirmation message in the thread.
  } catch (error) {
    logger.error(error);
  }
};
