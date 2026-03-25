import { feedbackActionCallback } from './feedback.js';
import { confirmOrderCallback } from './confirm_order.js';
import { reviewOrderCallback } from './review_order.js';
import { acceptOrderCallback, rejectOrderCallback, fieldsActionCallback, acceptOrderDirectlyCallback, rejectOrderDirectlyCallback } from './process_order.js';
import { openOrderFormCallback } from './open_order_form.js';
import { submitOrderCallback } from './submit_order.js';
import { startConversationCallback } from './start_conversation.js';

/**
 * @param {import("@slack/bolt").App} app
 */
export const register = (app) => {
  app.action('feedback', feedbackActionCallback);
  app.action('confirm_order_approval', confirmOrderCallback);
  app.action('review_order', reviewOrderCallback);
  app.action('accept_order_btn', acceptOrderCallback);
  app.action('reject_order_btn', rejectOrderCallback);
  app.action('accept_order', acceptOrderDirectlyCallback);
  app.action('reject_order', rejectOrderDirectlyCallback);
  app.action('fields_action', fieldsActionCallback);
  app.action('open_order_form_btn', openOrderFormCallback);
  app.action('submit_order_to_channel', submitOrderCallback);  app.action('start_conversation', startConversationCallback);};
