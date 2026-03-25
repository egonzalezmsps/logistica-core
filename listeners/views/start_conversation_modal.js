export const startConversationModalCallback = async ({ ack, body, view, client, logger }) => {
  await ack();
  try {
    const clickerUserId = body.user.id;
    const values = view.state.values;
    const message = values.message_input_block.message_input.value;

    let metadata = {};
    if (view.private_metadata) {
      try {
        metadata = JSON.parse(view.private_metadata);
      } catch (e) {
        logger.error('Error parsing private_metadata in start_conversation_modal', e);
      }
    }

    const { orderId, requesterUserId, product, channelId, messageTs } = metadata;

    if (!orderId) {
      logger.error('No valid orderId found in the modal metadata.');
      return;
    }

    // Re-fetch the original message and keep all blocks except the actions row
    let summaryBlocks = [];
    let summaryAttachments = [];
    if (channelId && messageTs) {
      try {
        const historyResp = await client.conversations.history({
          channel: channelId,
          latest: messageTs,
          inclusive: true,
          limit: 1
        });
        if (historyResp.messages && historyResp.messages.length > 0) {
          const msg = historyResp.messages[0];
          if (msg.blocks && msg.blocks.length > 0) {
            summaryBlocks = msg.blocks.filter(b => b.type !== 'actions');
          }
          if (msg.attachments && msg.attachments.length > 0) {
            summaryAttachments = msg.attachments.map(att => {
              if (att.blocks) {
                return { ...att, blocks: att.blocks.filter(b => b.type !== 'actions') };
              }
              return att;
            });
          }
        }
      } catch (err) {
        logger.error('Error fetching original message for summary', err);
      }
    }

    // Nombre del canal: pedido-XXXX (4 digitos en teoria, max 80, minusculas)
    const channelName = `pedido-${orderId.toLowerCase().replace(/[^a-z0-9-_]/g, '')}`;

    let newChannelId;
    try {
      const createResponse = await client.conversations.create({
        name: channelName.substring(0, 80),
        is_private: true
      });
      newChannelId = createResponse.channel.id;
    } catch (createErr) {
      if (createErr.data && createErr.data.error === 'name_taken') {
        logger.info(`Channel ${channelName} already exists. Attempting to fetch it.`);
        // Try to find the existing channel ID
        try {
          const channelsResp = await client.conversations.list({
            types: 'public_channel,private_channel',
            exclude_archived: true
          });
          const existingChannel = channelsResp.channels.find(c => c.name === channelName);
          if (existingChannel) {
            newChannelId = existingChannel.id;
          } else {
             logger.error('Channel supposedly name_taken but not found in list.');
          }
        } catch (listErr) {
          logger.error('Error listing channels to find existing one:', listErr);
        }
      } else {
        throw createErr;
      }
    }

    // Si pasamos la creación o lo encontramos:
    if (newChannelId) {
      // Obtener el ID del bot (aplicación) para auto-invitarse
      let botUserId;
      try {
        const authResp = await client.auth.test();
        botUserId = authResp.user_id;
      } catch (authErr) {
        logger.error('Error fetching bot user ID:', authErr);
      }

      // Invitar a los usuarios (y al bot)
      const usersToInvite = new Set([clickerUserId, requesterUserId]);
      // Removemos al bot de los invitados explícitos
      if (botUserId) {
        usersToInvite.delete(botUserId);
      }
      
      // Filter out empty/falsy values
      const validUsersToInvite = Array.from(usersToInvite).filter(id => id);
      
      try {
        if (validUsersToInvite.length > 0) {
          await client.conversations.invite({
            channel: newChannelId,
            users: validUsersToInvite.join(',')
          });
        }
      } catch (inviteErr) {
        logger.error(`Error inviting users: ${inviteErr.message}`);
      }

      // 1. Mandar resumen de la solicitud
      await client.chat.postMessage({
        channel: newChannelId,
        text: '',
        ...(summaryBlocks.length > 0 ? { blocks: summaryBlocks } : {}),
        ...(summaryAttachments.length > 0 ? { attachments: summaryAttachments } : {})
      });

      // 2. Mandar el mensaje que el usuario escribió
      if (message && message.trim().length > 0) {
        await client.chat.postMessage({
          channel: newChannelId,
          text: `<@${clickerUserId}> ha iniciado la conversación:\n${message}`
        });
      }
    }

  } catch (error) {
    logger.error('Error in startConversationModalCallback:', error);
  }
};